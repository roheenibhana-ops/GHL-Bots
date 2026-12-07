/**
 * Money owed: invoices in Jobber that still have a balance, in the same buckets as Jobber's Projected Income report
 * (late, due today, under 7 days, 7 to 30 days, over 30 days). Read live from Jobber each time, nothing is stored.
 */
import type { Handler, Row } from "./data";
import { dayOf, today } from "./data";
import { sbdGql } from "./run";

const QUERY = `query Owed($status: InvoiceStatusTypeEnum, $after: String) { invoices(first: 50, after: $after, filter: { status: $status }) {
  nodes { id invoiceNumber invoiceStatus dueDate issuedDate jobberWebUri amounts { total invoiceBalance } client { name } }
  pageInfo { hasNextPage endCursor } } }`;

export const BUCKETS = [["late", "Late"], ["today", "Due today"], ["week", "Due in less than 7 days"], ["month", "Due in 7 to 30 days"], ["later", "Due in more than 30 days"]] as const;

const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Sorts unpaid invoices into Jobber's buckets. An invoice with no due date counts as due today, as it is payable now. Pure. */
export function owedView(invoices: Row[], day: string) {
  const seen = new Set<string>();
  const list = invoices.filter((i) => i?.id && !seen.has(i.id) && seen.add(i.id) && Number(i.amounts?.invoiceBalance) > 0).map((i) => {
    const due = i.dueDate ? dayOf(i.dueDate) : null;
    const left = due ? days(day, due) : 0;
    return {
      number: String(i.invoiceNumber ?? ""), client: String(i.client?.name ?? ""), total: Number(i.amounts?.total) || 0, balance: Number(i.amounts.invoiceBalance),
      due, issued: i.issuedDate ? dayOf(i.issuedDate) : null, daysLate: left < 0 ? -left : 0, url: String(i.jobberWebUri ?? ""),
      bucket: left < 0 ? "late" : left === 0 ? "today" : left < 7 ? "week" : left <= 30 ? "month" : "later",
    };
  }).sort((a, b) => (a.due ?? day).localeCompare(b.due ?? day));
  const sum = (rows: typeof list) => Math.round(rows.reduce((s, r) => s + r.balance, 0) * 100) / 100;
  return {
    day, count: list.length, total: sum(list),
    /** The invoices' full amounts, before payments. Jobber's Projected Income overview adds these up, not what is still owed. */
    invoiced: Math.round(list.reduce((s, r) => s + r.total, 0) * 100) / 100,
    buckets: BUCKETS.map(([key, label]) => { const rows = list.filter((r) => r.bucket === key); return { key, label, count: rows.length, total: sum(rows) }; }),
    invoices: list,
  };
}

export const handlers: Record<string, Handler> = {
  owed: async (env) => {
    const gql = sbdGql(env);
    const all: Row[] = [];
    for (const status of ["past_due", "awaiting_payment"]) {
      let after: string | null = null;
      for (let page = 0; page < 6; page++) {
        const r = (await gql(QUERY, { status, after })) as { data?: any; errors?: any[] };
        if (r.errors || !r.data?.invoices) return { error: `Could not read invoices from Jobber. ${String(r.errors?.[0]?.message ?? "")}`.trim() };
        all.push(...r.data.invoices.nodes);
        if (!r.data.invoices.pageInfo.hasNextPage) break;
        after = r.data.invoices.pageInfo.endCursor;
      }
    }
    return owedView(all, today());
  },
};

/** Plain lists straight from Jobber, for checking the stored scoreboard rows against the source. Read only, admin only. */
const RAW: Record<string, { field: string; type: string; nodes: string }> = {
  quotes: { field: "quotes", type: "QuoteFilterAttributes", nodes: "quoteNumber quoteStatus createdAt sentAt transitionedAt salesperson{ name{ full } } amounts{ total } client{ id } lastTransitioned{ approvedAt convertedAt }" },
  jobs: { field: "jobs", type: "JobFilterAttributes", nodes: "jobNumber jobStatus jobType createdAt startAt endAt completedAt total salesperson{ name{ full } } client{ id } quote{ quoteNumber }" },
  payments: { field: "paymentRecords", type: "PaymentRecordFilterAttributes", nodes: "id amount entryDate adjustmentType client{ id }" },
  clients: { field: "clients", type: "ClientFilterAttributes", nodes: "id createdAt leadSource name isLead isArchived" },
  invoices: { field: "invoices", type: "InvoiceFilterAttributes", nodes: "invoiceNumber invoiceStatus issuedDate dueDate createdAt amounts{ total invoiceBalance paymentsTotal } client{ id }" },
};
handlers.raw = async (env, _req, url) => {
  const spec = RAW[url.searchParams.get("type") ?? ""];
  if (!spec) return { error: `type must be one of ${Object.keys(RAW).join(", ")}` };
  const filter = JSON.parse(url.searchParams.get("filter") ?? "{}");
  const gql = sbdGql(env);
  let after: string | null = url.searchParams.get("after");
  const nodes: Row[] = [];
  const stop = Date.now() + 20_000;
  for (let page = 0; page < 12; page++) {
    const r = (await gql(`query($after:String,$filter:${spec.type}){ ${spec.field}(first:50,after:$after,filter:$filter){ nodes{ ${spec.nodes} } pageInfo{ hasNextPage endCursor } } }`, { after, filter })) as { data?: any; errors?: any[] };
    if (r.errors || !r.data?.[spec.field]) return { error: JSON.stringify(r.errors ?? "no data").slice(0, 400), nodes, after };
    nodes.push(...r.data[spec.field].nodes);
    after = r.data[spec.field].pageInfo.hasNextPage ? r.data[spec.field].pageInfo.endCursor : null;
    if (!after || Date.now() > stop) break;
  }
  return { nodes, after };
};
/** The stored scoreboard rows since a day, for the same check. Read only, admin only. */
handlers.stored = async (env, _req, url) => {
  const { sbAll } = await import("./data");
  const since = encodeURIComponent(`${url.searchParams.get("since") ?? "2026-01-01"}T00:00:00-08:00`);
  return {
    events: await sbAll<Row>(env, `sbd_events?select=stage,external_id,occurred_at,value,status,client_id,quote_status,lead_source,returning_customer&occurred_at=gte.${since}&order=id`),
    sales: await sbAll<Row>(env, `sbd_sales_activity?select=stage,external_id,occurred_at,value,status,salesperson&occurred_at=gte.${since}&order=external_id`),
  };
};
