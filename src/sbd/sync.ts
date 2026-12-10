// Copied from the standalone scoreboard (santas-lights-scoreboard, supabase/functions/jobber-sync/sync.ts) so the app reads Jobber
// exactly the same way while the two run side by side. Change the logic there first, then copy it here.
// Pulls current clients, requests, quotes and jobs from Jobber and turns them into `events` rows,
// using the SAME external ids the Zapier zaps use, so the two sources update one row instead of duplicating.
//   lead      external_id = client id          occurred_at = client created
//   request   external_id = request id         occurred_at = request created
//   quote     external_id = quote number       occurred_at = quote sent
//   sold      external_id = quote number       value = quote total, occurred_at = approved
//   installed external_id = job number         value = job total, costs from job costing, occurred_at = completed
//   payment   external_id = payment id         value = amount received, occurred_at = payment date
// quote / sold / installed rows also carry returning_customer: did the client have any job before a cutoff date?
export const STAGES = ["request", "lead", "quote", "sold", "installed", "payment"] as const;
export type Stage = (typeof STAGES)[number];

export interface EventRow {
  stage: Stage;
  value: number;
  source: string | null;
  external_id: string | null;
  occurred_at: string;
  // Optional: left out of the upsert when a source doesn't send them, so a later
  // update from another zap can't wipe what an earlier one stored.
  client_id?: string | null;
  status?: Status;
  labor_cost?: number;
  labor_hours?: number;
  /** Hours with no labour rate in Jobber; the dashboard prices these at the blended hourly rate. */
  labor_hours_unrated?: number;
  /** Average hours per person on the job: total hours divided by the people who logged time. */
  labor_hours_per_person?: number;
  /** Christmas or permanent lights, read from the approved quote (jobs only). */
  job_kind?: "christmas" | "permanent" | "removal" | null;
  /** What the client enquired about, read from their Jobber tags: Christmas, Permanent, Both, Bistro & patio, Events or Commercial (lead and sold rows). */
  product?: string | null;
  /** The quote's status in Jobber (awaiting_response, approved ...), on quote rows, so quotes still waiting for an answer can be counted. */
  quote_status?: string | null;
  returning_customer?: boolean | null;
  material_cost?: number;
  expense_cost?: number;
  /** Jobber's lead source on the client (lead rows). */
  lead_source?: string | null;
  /** When the appointment (assessment) on a request is booked for (request rows). */
  appointment_at?: string | null;
  /** The client's name and Jobber web link (lead rows), so a list of clients to fix can link straight to them. */
  client_name?: string | null;
  client_url?: string | null;
}

export const STATUSES = ["active", "cancelled"] as const;
export type Status = (typeof STATUSES)[number];



export interface SalesRow { external_id: string; stage: "quote" | "sold" | "installed"; salesperson: string | null; value: number; occurred_at: string; status: "active" | "cancelled" }
export type Gql = (query: string, variables?: Record<string, unknown>) => Promise<{ data?: unknown; errors?: unknown }>;
export const SYNC_TYPES = ["clients", "requests", "quotes", "jobs", "payments"] as const;
export type SyncType = (typeof SYNC_TYPES)[number];

const money = (n: unknown): number => {
  const v = typeof n === "number" ? n : Number(n);
  return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : 0;
};
const iso = (s: unknown): string | null => {
  if (!s) return null;
  const d = new Date(String(s));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

function row(stage: EventRow["stage"], external_id: string, occurred_at: string, extra: Partial<EventRow> = {}): EventRow {
  // Every key is always present so a batched upsert writes the same columns for every row.
  return {
    stage, value: 0, source: "jobber", external_id, occurred_at,
    status: "active", labor_cost: 0, labor_hours: 0, labor_hours_unrated: 0, labor_hours_per_person: 0, job_kind: null, product: null, quote_status: null, material_cost: 0, expense_cost: 0, returning_customer: null, lead_source: null, appointment_at: null, client_name: null, client_url: null,
    ...extra,
    client_id: extra.client_id ?? null,
  };
}

type ClientRef = { id?: string; name?: string | null; jobberWebUri?: string | null; leadSource?: string | null; tags?: { nodes?: { label?: string | null }[] | null } | null; jobs?: { totalCount?: number } | null } | null | undefined;

/** "tag text contains this" -> "this lead source". The first tag that matches a rule decides, rules are tried in the order written. */
export type TagRule = { key: string; source: string };
export function parseTagRules(text: string | null | undefined): TagRule[] {
  const out: TagRule[] = [];
  for (const part of String(text ?? "").split(/[,\n]/)) {
    const i = part.indexOf("=");
    if (i < 1) continue;
    const key = part.slice(0, i).trim().toLowerCase();
    const source = part.slice(i + 1).trim();
    if (key && source) out.push({ key, source });
  }
  return out;
}
/** Lower case, with every run of punctuation or spaces as one space, so "ride-the-wave", "Ride The Wave" and "ride_the_wave" are the same. */
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/**
 * Facebook, told apart as Clark asked: a tag that says meta ads, facebook funnel leads or facebook campaign is a paid ad lead (Meta Ads); any other tag that mentions
 * Facebook is organic (Facebook). These come BEFORE the rules written in Settings, so an older "facebook = Meta Ads" line there cannot turn every
 * Facebook tag into paid.
 */
const PRIORITY_RULES: readonly TagRule[] = [
  { key: "ride the wave", source: "Ride The Wave (Organic Facebook Groups)" },
  { key: "meta ads", source: "Meta Ads" },
  { key: "facebook funnel", source: "Meta Ads" },
  { key: "facebook campaign", source: "Meta Ads" },
  { key: "facebook", source: "Facebook" },
  { key: "instagram", source: "Instagram" },
];
/** Tags that name a lead source outright, used after the rules written in Settings. They win over Jobber's Lead source field. */
const BUILT_IN_RULES: readonly TagRule[] = [
  { key: "self generated", source: "Self Generated" },
  { key: "heard other", source: "Other" },
  { key: "jobber lead", source: "(jobber)" },
];
/** Tags that only suggest where a client came from (a promo, or a page or tool on the website). They fill a gap and are used only
 * when Jobber's Lead source field is empty, so a promo tag never overrides a source someone chose. */
const GUESS_RULES: readonly TagRule[] = [
  { key: "early bird", source: "Meta Ads" },
  { key: "free xmas lights lead", source: "Meta Ads" },
  { key: "service page", source: "Website Contact Form" },
  { key: "homepage quick quote", source: "Website Contact Form" },
  { key: "quote request", source: "Website Contact Form" },
  { key: "form submitted lead", source: "Website Contact Form" },
  { key: "ai visualizer", source: "Website Contact Form" },
  { key: "roof virtual walkthrough", source: "Website Contact Form" },
  { key: "renders only", source: "Website Contact Form" },
  { key: "chatbot", source: "Website Contact Form" },
  { key: "lights guide hub", source: "Website Contact Form" },
];
/**
 * A client's lead source from their Jobber tags, or null when no tag matches a rule. The rules are tried in the order they are
 * written and the first rule that matches ANY of the client's tags decides, so the order of the rules sets which source wins
 * when a client has several (a client's tags are listed alphabetically, which says nothing about which came first).
 */
export function leadFromTags(c: ClientRef, rules: readonly TagRule[]): string | null {
  const labels = (c?.tags?.nodes ?? []).map((t) => squash(String(t?.label ?? ""))).filter(Boolean);
  // Your own rules come first; these built-in ones only apply when none of them matches.
  for (const r of [...PRIORITY_RULES, ...rules, ...BUILT_IN_RULES]) {
    // A (jobber) rule says a tag (like "internal lead") tells us nothing about the source, so it never decides: another tag that does
    // say where the client came from wins, and only when no tag does is Jobber's own Lead source field used.
    if (r.source.trim().toLowerCase() === USE_JOBBER_FIELD) continue;
    if (!labels.some((l) => l.includes(squash(r.key)))) continue;
    return r.source;
  }
  // Only when nobody has chosen a Lead source in Jobber: the weaker, suggested tags.
  if (!String(c?.leadSource ?? "").trim()) {
    for (const r of GUESS_RULES) if (labels.some((l) => l.includes(squash(r.key)))) return r.source;
  }
  return null;
}
/** The "source" a rule can name to stop the tag rules and fall back to Jobber's own Lead source field. */
export const USE_JOBBER_FIELD = "(jobber)";
/**
 * What a client enquired about, from their tags: Christmas (christmas, holiday, xmas or the early bird offer), Permanent (permanent or
 * roof), Both when the tags say both, Bistro & patio, Events or Commercial. null when no tag says. Christmas and permanent come first
 * because they are most of the work.
 */
export function productFromTags(c: ClientRef): string | null {
  const labels = (c?.tags?.nodes ?? []).map((t) => squash(String(t?.label ?? ""))).filter(Boolean);
  const has = (re: RegExp) => labels.some((l) => re.test(l));
  const xmas = has(/christmas|holiday|xmas|early bird/);
  const perm = has(/permanent|roof/);
  if (xmas && perm) return "Both";
  if (xmas) return "Christmas";
  if (perm) return "Permanent";
  if (has(/bistro|patio/)) return "Bistro & patio";
  if (has(/event/)) return "Events";
  return has(/commercial/) ? "Commercial" : null;
}
/** The client details a sale carries, so a list of closed jobs can show who it was even for clients with no "new client" record. */
const clientInfo = (c: ClientRef, rules: readonly TagRule[] = []) => ({
  client_name: String(c?.name ?? "").trim() || null,
  client_url: String(c?.jobberWebUri ?? "").trim() || null,
  // Tags first (they are applied automatically), the lead source field only when no tag says where they came from.
  lead_source: leadFromTags(c, rules) ?? (String(c?.leadSource ?? "").trim() || null),
  product: productFromTags(c),
});
/** true = the client had a job before the cutoff; false = they did not; null = not asked. */
const returningOf = (c: ClientRef): boolean | null => (typeof c?.jobs?.totalCount === "number" ? c.jobs.totalCount > 0 : null);

// ---- mappers (pure) -------------------------------------------------------------------------

export function clientRows(c: { id: string; createdAt?: string; leadSource?: string | null; name?: string | null; jobberWebUri?: string | null; tags?: { nodes?: { label?: string | null }[] | null } | null }, rules: readonly TagRule[] = []): EventRow[] {
  const at = iso(c.createdAt);
  const src = leadFromTags(c as ClientRef, rules) ?? String(c.leadSource ?? "").trim();
  return at ? [row("lead", c.id, at, { client_id: c.id, lead_source: src || null, product: productFromTags(c as ClientRef), client_name: String(c.name ?? "").trim() || null, client_url: String(c.jobberWebUri ?? "").trim() || null })] : [];
}

export function requestRows(r: { id: string; createdAt?: string; client?: { id?: string } | null; assessment?: { startAt?: string | null } | null }): EventRow[] {
  const at = iso(r.createdAt);
  if (!at) return [];
  // An archived request was still received, so it still counts.
  return [row("request", r.id, at, { client_id: r.client?.id, appointment_at: iso(r.assessment?.startAt) })];
}

export function quoteRows(q: {
  quoteNumber?: string | number; quoteStatus?: string; sentAt?: string; transitionedAt?: string; salesperson?: { name?: { full?: string } | null } | null;
  amounts?: { total?: number } | null; client?: ClientRef; createdAt?: string;
  lastTransitioned?: { approvedAt?: string; convertedAt?: string } | null;
}, rules: readonly TagRule[] = [], returningBefore?: string): EventRow[] {
  if (q.quoteNumber === undefined || q.quoteNumber === null) return [];
  const id = String(q.quoteNumber);
  const client_id = q.client?.id;
  // A client is an existing customer when they had a job before the sales year, or when this quote itself was made before it
  // (a quote from last year that is only being approved now).
  const createdAt = iso(q.createdAt);
  const oldQuote = !!(returningBefore && createdAt && createdAt < returningBefore);
  const returning_customer = oldQuote ? true : returningOf(q.client);
  const out: EventRow[] = [];
  const sent = iso(q.sentAt);
  // A quote that was sent still counts as sent when it is later archived (lost or declined);
  // only revenue sold is taken back, below.
  const approvedAt = iso(q.lastTransitioned?.approvedAt) ?? iso(q.lastTransitioned?.convertedAt);
  const isSold = q.quoteStatus === "approved" || q.quoteStatus === "converted";
  // A quote approved without ever being emailed from Jobber (agreed in person or by phone) has no sent date. Jobber's own
  // Salesperson performance report counts it as a sent quote, so it counts here too, on the day it was made (owner, 2026-12-07).
  const asSent = sent ?? (isSold ? createdAt ?? approvedAt ?? iso(q.transitionedAt) : null);
  // A quote's own total is kept as Jobber has it, even below zero (a credit), so quote value adds up to Jobber's report.
  const quoted = Number(q.amounts?.total);
  if (asSent) out.push(row("quote", id, asSent, { client_id, returning_customer, value: Number.isFinite(quoted) ? Math.round(quoted * 100) / 100 : 0, quote_status: q.quoteStatus ?? null }));

  if (isSold) {
    const value = money(q.amounts?.total);
    // An approved quote worth $0 is a mistake (or a placeholder), not a closed job: keep the row but don't count it as sold.
    out.push(row("sold", id, approvedAt ?? iso(q.transitionedAt) ?? sent ?? new Date().toISOString(), { value, client_id, returning_customer, ...clientInfo(q.client, rules), ...(value > 0 ? {} : { status: "cancelled" as const }) }));
  } else if (approvedAt) {
    // Was approved once, but is archived or re-opened now: take it out of revenue sold.
    out.push(row("sold", id, approvedAt, { value: money(q.amounts?.total), client_id, returning_customer, ...clientInfo(q.client, rules), status: "cancelled" }));
  }
  return out;
}

type Nodes<T> = { nodes?: T[] | null } | null | undefined;
const sum = <T,>(list: Nodes<T>, f: (t: T) => number): number => (list?.nodes ?? []).reduce((a, n) => a + f(n), 0);
const pos = (n: unknown): number => { const v = Number(n); return Number.isFinite(v) && v > 0 ? v : 0; };

/** Christmas or permanent lights, read from the approved quote's title and line item names. null when the job has no quote text to go on. */
export function jobKindOf(q: { title?: string | null; lineItems?: Nodes<{ name?: string | null }> } | null | undefined): "christmas" | "permanent" | null {
  const text = [q?.title, ...(q?.lineItems?.nodes ?? []).map((l) => l.name)].map((t) => String(t ?? "").trim()).filter(Boolean).join(" ");
  if (!text) return null;
  return /perm|trimlight|gemstone|year[- ]?round/i.test(text) ? "permanent" : "christmas";
}

/** A takedown: a $0 job titled Removal, takedown or take down. Not an install, so the scoreboard leaves it out. Pure. */
export function isRemovalJob(j: { title?: string | null; total?: number | null }): boolean {
  const t = String(j.title ?? "").toLowerCase().replace(/\s+/g, " ");
  return Number(j.total ?? 0) === 0 && ["removal", "takedown", "take down"].some((w) => t.includes(w));
}

export function jobRows(j: {
  jobNumber?: number; title?: string | null; jobStatus?: string; endAt?: string; total?: number; salesperson?: { name?: { full?: string } | null } | null;
  client?: ClientRef; quote?: { quoteNumber?: string | number; title?: string | null; lineItems?: Nodes<{ name?: string | null }> } | null;
  jobCosting?: { labourCost?: number; labourDuration?: number; lineItemCost?: number; expenseCost?: number } | null;
  timeSheetEntries?: Nodes<{ finalDuration?: number | string | null; labourRate?: number | null; user?: { name?: { full?: string } | null } | null }>;
  expenses?: Nodes<{ total?: number | null }>;
  lineItems?: Nodes<{ totalCost?: number | null }>;
}, excluded: ReadonlySet<string> = new Set(), rates: ReadonlyMap<string, number> = new Map()): EventRow[] {
  if (j.jobNumber === undefined || j.jobNumber === null) return [];
  // Takedowns are not installs: the scoreboard leaves them out altogether (owner, 2026-12-10).
  if (isRemovalJob(j)) return [];
  const client_id = j.client?.id;
  const returning_customer = returningOf(j.client);
  const done = iso(j.endAt);
  if (done) {
    // Prefer Jobber's own job costing. Where it has nothing (jobs from before costing was switched on),
    // add up the raw records: timesheet hours x labour rate, line item costs, and expenses.
    // People who aren't employees (set in Goals and settings) are left out of labor entirely: their hours and their cost.
    const who = (e: { user?: { name?: { full?: string } | null } | null }) => String(e.user?.name?.full ?? "").trim().toLowerCase();
    const entries = (j.timeSheetEntries?.nodes ?? []).filter((e) => !excluded.has(who(e)));
    const hasExcluded = (j.timeSheetEntries?.nodes ?? []).length !== entries.length;
    // Pay rates set in Goals and settings win over Jobber's own labour rate: by full name, then first name, then the "*" default.
    // A rate of 0 means the person is paid a fixed weekly amount that the dashboard adds separately.
    const setRate = (e: { user?: { name?: { full?: string } | null } | null }): number | undefined => {
      const full = who(e);
      return rates.get(full) ?? rates.get(full.split(" ")[0]) ?? rates.get("*");
    };
    const rateOf = (e: { labourRate?: number | null; user?: { name?: { full?: string } | null } | null }) => setRate(e) ?? pos(e.labourRate);
    const hasRules = rates.size > 0 && entries.length > 0 && entries.some((e) => setRate(e) !== undefined);
    const ratedCost = entries.reduce((a, e) => a + (pos(e.finalDuration) / 3600) * rateOf(e), 0);
    const ratedHours = entries.reduce((a, e) => a + (setRate(e) !== undefined || pos(e.labourRate) > 0 ? pos(e.finalDuration) / 3600 : 0), 0);
    const entryHours = entries.reduce((a, e) => a + pos(e.finalDuration), 0) / 3600;
    // Time on the job as a person sees it: everyone's hours divided by the number of people who logged time.
    const people = new Set(entries.filter((e) => pos(e.finalDuration) > 0).map(who));
    const perPerson = people.size ? entryHours / people.size : 0;
    const fromRecords = {
      labor: ratedCost,
      materials: sum(j.lineItems, (l) => pos(l.totalCost)),
      expenses: sum(j.expenses, (x) => pos(x.total)),
    };
    // Hours worked: Jobber's own total when present, otherwise the sum of the timesheet entries.
    // When someone is excluded, Jobber's job-wide totals include them, so use the entries instead.
    const hours = hasExcluded || hasRules ? entryHours : (pos(j.jobCosting?.labourDuration) || entryHours * 3600) / 3600;
    const laborCost = hasExcluded || hasRules ? fromRecords.labor : pos(j.jobCosting?.labourCost) || fromRecords.labor;
    return [row("installed", String(j.jobNumber), done, {
      value: money(j.total), client_id, returning_customer,
      labor_hours: money(hours),
      labor_hours_per_person: money(perPerson),
      job_kind: isRemovalJob(j) ? "removal" : jobKindOf(j.quote),
      // Hours nobody has a rate for: these are priced at the blended rate on the dashboard.
      labor_hours_unrated: money(Math.max(0, hours - ratedHours)),
      labor_cost: money(laborCost),
      material_cost: money(pos(j.jobCosting?.lineItemCost) || fromRecords.materials),
      expense_cost: money(pos(j.jobCosting?.expenseCost) || fromRecords.expenses),
    })];
  }
  // Archived before it was ever completed = cancelled: take its quote out of revenue sold.
  if (j.jobStatus === "archived" && j.quote?.quoteNumber != null) {
    return [row("sold", String(j.quote.quoteNumber), new Date().toISOString(), { client_id, returning_customer, status: "cancelled" })];
  }
  return [];
}

export function paymentRows(p: { id?: string; amount?: number; rawAmount?: number; entryDate?: string; adjustmentType?: string; client?: { id?: string } | null }): EventRow[] {
  const type = String(p.adjustmentType ?? "").toUpperCase();
  const received = type === "PAYMENT" || type === "DEPOSIT";
  const reversed = type === "VOIDED" || type === "FAILED_ACH_PAYMENT";
  const at = iso(p.entryDate);
  if (!p.id || !at || (!received && !reversed)) return []; // refunds, invoices and adjustments are not money received
  return [row("payment", p.id, at, { value: money(p.amount ?? p.rawAmount), client_id: p.client?.id, status: received ? "active" : "cancelled" })];
}

/** The cancelled-jobs sweep only looks at jobs that were never completed; completed ones are handled (with their costing) by the main jobs pull. */
export function cancelledJobRows(j: Parameters<typeof jobRows>[0]): EventRow[] {
  return iso(j.endAt) ? [] : jobRows(j);
}

// ---- fetching -------------------------------------------------------------------------------

export interface Window { since: string; until?: string; /** Read quotes and requests by when they last changed, even with an end date (the default with an end date is when they were created). */ byUpdated?: boolean }
const range = (w: Window) => (w.until ? { after: w.since, before: w.until } : { after: w.since });
// With an end date (history mode) records are picked by when they were created; without one (nightly mode)
// by when they last changed, so edits and cancellations are caught.
const byChange = (w: Window, field: "createdAt" | "updatedAt") => ({ [w.until && !w.byUpdated ? "createdAt" : field]: range(w) });

/** The salesperson's name on a Jobber quote or job, or null. */
export const salespersonOf = (n: { salesperson?: { name?: { full?: string } | null } | null }): string | null => {
  const s = String(n.salesperson?.name?.full ?? "").trim();
  return s || null;
};

/** Copies the quote / sold / installed events onto a per-salesperson row. */
export function salesRowsFrom(rows: EventRow[], salesperson: string | null): SalesRow[] {
  return rows
    .filter((r) => (r.stage === "quote" || r.stage === "sold" || r.stage === "installed") && r.external_id)
    .map((r) => ({ external_id: r.external_id as string, stage: r.stage as SalesRow["stage"], salesperson, value: r.value, occurred_at: r.occurred_at, status: r.status ?? "active" }));
}

interface Spec { salesOf?: boolean; query: string; field: string; filter: (w: Window) => Record<string, unknown>; map: (n: never, excluded: ReadonlySet<string>, rates: ReadonlyMap<string, number>, rules: readonly TagRule[], returningBefore?: string) => EventRow[]; first: number; usesRb?: boolean }

const PAGE = "pageInfo { hasNextPage endCursor }";
// A client's tags. If Jobber rejects this field, the query is retried without it (see pull) and only the lead source field is used.
const TAGS = " tags{ nodes{ label } }";
/** The quote's own creation date, kept apart so the sync can drop it if Jobber ever refuses the field. */
const QUOTE_CREATED = " createdAt ";
const CLIENT_RET = `client{ id name jobberWebUri leadSource${TAGS} jobs(first:1, filter:{ createdAt:{ before:$rb } }){ totalCount } }`;
// The jobs query reads the approved quote's title and line item names to tell Christmas from permanent lights.
// If Jobber ever rejects those fields, the sync falls back to the plain query (the job then has no kind).
const JOBS_QUERY = `query($first:Int!,$after:String,$filter:JobFilterAttributes,$rb:ISO8601DateTime){ jobs(first:$first,after:$after,filter:$filter){ nodes{ jobNumber title jobStatus endAt total salesperson{ name{ full } } ${CLIENT_RET} quote{ quoteNumber title lineItems(first:20){ nodes{ name } } } jobCosting{ labourCost labourDuration lineItemCost expenseCost } timeSheetEntries(first:50){ nodes{ finalDuration labourRate user{ name{ full } } } } expenses(first:50){ nodes{ total } } lineItems(first:50){ nodes{ totalCost } } } ${PAGE} } }`;
const JOBS_QUERY_BASE = `query($first:Int!,$after:String,$filter:JobFilterAttributes,$rb:ISO8601DateTime){ jobs(first:$first,after:$after,filter:$filter){ nodes{ jobNumber title jobStatus endAt total salesperson{ name{ full } } ${CLIENT_RET} quote{ quoteNumber } jobCosting{ labourCost labourDuration lineItemCost expenseCost } timeSheetEntries(first:50){ nodes{ finalDuration labourRate user{ name{ full } } } } expenses(first:50){ nodes{ total } } lineItems(first:50){ nodes{ totalCost } } } ${PAGE} } }`;
const SPECS: Record<SyncType, Spec> = {
  clients: {
    field: "clients", first: 50, map: ((c: never, _excluded: ReadonlySet<string>, _rates: ReadonlyMap<string, number>, rules: readonly TagRule[]) => clientRows(c, rules)) as never,
    filter: (w) => ({ createdAt: range(w) }),
    query: `query($first:Int!,$after:String,$filter:ClientFilterAttributes){ clients(first:$first,after:$after,filter:$filter){ nodes{ id createdAt leadSource name jobberWebUri${TAGS} } ${PAGE} } }`,
  },
  requests: {
    field: "requests", first: 50, map: requestRows as never,
    filter: (w) => byChange(w, "updatedAt"),
    query: `query($first:Int!,$after:String,$filter:RequestFilterAttributes){ requests(first:$first,after:$after,filter:$filter){ nodes{ id createdAt requestStatus client{ id } assessment{ startAt } } ${PAGE} } }`,
  },
  quotes: {
    field: "quotes", first: 25, map: ((q: never, _excluded: ReadonlySet<string>, _rates: ReadonlyMap<string, number>, rules: readonly TagRule[], returningBefore?: string) => quoteRows(q, rules, returningBefore)) as never, usesRb: true, salesOf: true,
    filter: (w) => byChange(w, "updatedAt"),
    query: `query($first:Int!,$after:String,$filter:QuoteFilterAttributes,$rb:ISO8601DateTime){ quotes(first:$first,after:$after,filter:$filter){ nodes{ quoteNumber quoteStatus${QUOTE_CREATED}sentAt transitionedAt salesperson{ name{ full } } amounts{ total } ${CLIENT_RET} lastTransitioned{ approvedAt convertedAt } } ${PAGE} } }`,
  },
  jobs: {
    field: "jobs", first: 10, map: jobRows as never, usesRb: true, salesOf: true,
    filter: (w) => ({ jobType: "ONE_OFF", endAt: range(w) }),
    query: JOBS_QUERY,
  },
  payments: {
    field: "paymentRecords", first: 50, map: paymentRows as never,
    filter: (w) => ({ entryDate: range(w) }),
    query: `query($first:Int!,$after:String,$filter:PaymentRecordFilterAttributes){ paymentRecords(first:$first,after:$after,filter:$filter){ nodes{ id amount entryDate adjustmentType client{ id } } ${PAGE} } }`,
  },
};
// Jobs archived with no end date are found by creation date instead.
const CANCELLED_JOBS_QUERY = `query($first:Int!,$after:String,$filter:JobFilterAttributes,$rb:ISO8601DateTime){ jobs(first:$first,after:$after,filter:$filter){ nodes{ jobNumber jobStatus endAt total salesperson{ name{ full } } ${CLIENT_RET} quote{ quoteNumber } } ${PAGE} } }`;

export interface RunOptions {
  /** Lead source rules, "tag text = Lead source", comma separated (settings.lead_tag_rules). */
  tagRules?: string;
  since: string; until?: string; byUpdated?: boolean; types: SyncType[]; maxPages?: number; deadline?: number; now?: () => number;
  skipCancelledJobs?: boolean;
  /** ISO date: a client with any job created before this counts as a returning customer. */
  returningBefore?: string;
  /** Names of people whose timesheets are left out of labor (not employees). Matched case-insensitively. */
  excludedPeople?: string[];
  /** Pay rates, "Name=25, Other=23, *=23" (full name or first name; "*" is everyone else). */
  laborRates?: string;
}

/** Parses "Tyler=25, Carlos=0, *=23" into lower-case name -> $ per hour. */
export function parseRates(text: string | null | undefined): Map<string, number> {
  const m = new Map<string, number>();
  for (const part of String(text ?? "").split(/[,\n]/)) {
    const [k, v] = part.split("=");
    const n = Number(String(v ?? "").replace(/[$\s]/g, ""));
    if (k && k.trim() && v !== undefined && Number.isFinite(n) && n >= 0) m.set(k.trim().toLowerCase(), n);
  }
  return m;
}
export interface RunResult { sales: SalesRow[]; rows: EventRow[]; counts: Record<string, number>; errors: string[]; breakdown?: Record<string, { rows: number; value: number }> }

async function pull(gql: Gql, query: string, field: string, filter: Record<string, unknown>, first: number, map: (n: never, excluded: ReadonlySet<string>, rates: ReadonlyMap<string, number>, rules: readonly TagRule[], returningBefore?: string) => EventRow[], opts: RunOptions, out: RunResult, label: string, usesRb = false, salesOf = false) {
  const excluded = new Set((opts.excludedPeople ?? []).map((n) => n.trim().toLowerCase()).filter(Boolean));
  const rates = parseRates(opts.laborRates);
  const rules = parseTagRules(opts.tagRules);
  let after: string | null = null;
  let strippedTags = false;
  let strippedCreated = false;
  for (let page = 0; page < (opts.maxPages ?? 20); page++) {
    if ((opts.now?.() ?? Date.now()) > (opts.deadline ?? Infinity)) { out.errors.push(`${label}: stopped at the time limit`); return; }
    const vars: Record<string, unknown> = { first, after, filter };
    if (usesRb) vars.rb = opts.returningBefore ?? opts.since;
    const r = await gql(query, vars);
    // Jobber doesn't offer client tags here: carry on without them (the lead source field is used) instead of failing the sync.
    if (r.errors && !strippedTags && query.includes(TAGS) && /tags|label/i.test(JSON.stringify(r.errors)) && /undefinedField|doesn't exist on type|Cannot query field/i.test(JSON.stringify(r.errors))) {
      strippedTags = true;
      query = query.split(TAGS).join("");
      page--;
      continue;
    }
    // The same for the quote's creation date: carry on without it (only quotes made before the sales year are then missed).
    if (r.errors && !strippedCreated && query.includes(QUOTE_CREATED) && /createdAt/.test(JSON.stringify(r.errors)) && /undefinedField|doesn't exist on type|Cannot query field/i.test(JSON.stringify(r.errors))) {
      strippedCreated = true;
      query = query.split(QUOTE_CREATED).join(" ");
      page--;
      continue;
    }
    if (r.errors) { out.errors.push(`${label}: ${JSON.stringify(r.errors).slice(0, 300)}`); return; }
    const conn = (r.data as Record<string, { nodes?: never[]; pageInfo?: { hasNextPage?: boolean; endCursor?: string } }> | undefined)?.[field];
    for (const n of conn?.nodes ?? []) {
      const rows = map(n, excluded, rates, rules, usesRb ? (vars.rb as string | undefined) : undefined);
      if (salesOf) out.sales.push(...salesRowsFrom(rows, salespersonOf(n as never)));
      out.rows.push(...rows);
      out.counts[label] = (out.counts[label] ?? 0) + rows.length;
    }
    if (!conn?.pageInfo?.hasNextPage) return;
    after = conn.pageInfo.endCursor ?? null;
    if (!after) return;
  }
  out.errors.push(`${label}: stopped after ${opts.maxPages ?? 20} pages, re-run with an earlier "since" in smaller steps`);
}

export async function collect(gql: Gql, opts: RunOptions): Promise<RunResult> {
  const out: RunResult = { sales: [], rows: [], counts: {}, errors: [] };
  for (const type of opts.types) {
    const s = SPECS[type];
    if (type === "jobs") {
      const tried: RunResult = { sales: [], rows: [], counts: {}, errors: [] };
      await pull(gql, JOBS_QUERY, s.field, s.filter({ since: opts.since, until: opts.until, byUpdated: opts.byUpdated }), s.first, s.map, opts, tried, type, s.usesRb, s.salesOf);
      if (tried.errors.some((e) => /undefinedField|doesn't exist on type|Cannot query field/i.test(e))) {
        await pull(gql, JOBS_QUERY_BASE, s.field, s.filter({ since: opts.since, until: opts.until, byUpdated: opts.byUpdated }), s.first, s.map, opts, out, type, s.usesRb, s.salesOf);
      } else {
        out.sales.push(...tried.sales); out.rows.push(...tried.rows); out.errors.push(...tried.errors);
        for (const [k, v] of Object.entries(tried.counts)) out.counts[k] = (out.counts[k] ?? 0) + v;
      }
    } else await pull(gql, s.query, s.field, s.filter({ since: opts.since, until: opts.until, byUpdated: opts.byUpdated }), s.first, s.map, opts, out, type, s.usesRb, s.salesOf);
    if (type === "jobs" && !opts.skipCancelledJobs) {
      await pull(gql, CANCELLED_JOBS_QUERY, "jobs", { createdAt: range({ since: opts.since, until: opts.until }), status: "archived" }, 10, cancelledJobRows as never, opts, out, "cancelled_jobs", true, true);
    }
  }
  // One row per (external_id, stage) in a batch; the later one wins.
  const byKey = new Map<string, EventRow>();
  for (const r of out.rows) byKey.set(`${r.external_id}|${r.stage}`, r);
  out.rows = [...byKey.values()];
  const salesByKey = new Map<string, SalesRow>();
  for (const r of out.sales) salesByKey.set(`${r.external_id}|${r.stage}`, r);
  out.sales = [...salesByKey.values()];
  // What would be stored, by stage and status, with the dollar value (a sanity check before writing).
  out.breakdown = {};
  for (const r of out.rows) {
    const k = `${r.stage}:${r.status}`;
    const b = (out.breakdown[k] ??= { rows: 0, value: 0 });
    b.rows++;
    b.value = Math.round((b.value + r.value) * 100) / 100;
  }
  return out;
}

/**
 * Every quote number Jobber still has that changed since `since`, any status. Read-only. A sale in our database whose quote
 * is missing from this list was deleted in Jobber. `complete` is false when it could not read everything, and then nothing
 * should be concluded from the list.
 */
export async function quoteNumbersSince(gql: Gql, since: string, opts: { deadline?: number; now?: () => number } = {}): Promise<{ ids: Set<string>; complete: boolean; error?: string }> {
  const ids = new Set<string>();
  let after: string | null = null;
  for (let page = 0; page < 300; page++) {
    if ((opts.now?.() ?? Date.now()) > (opts.deadline ?? Infinity)) return { ids, complete: false, error: "stopped at the time limit" };
    const r = await gql(`query($first:Int!,$after:String,$filter:QuoteFilterAttributes){ quotes(first:$first,after:$after,filter:$filter){ nodes{ quoteNumber } ${PAGE} } }`, { first: 50, after, filter: { updatedAt: { after: since } } });
    if (r.errors) return { ids, complete: false, error: JSON.stringify(r.errors).slice(0, 300) };
    const conn = (r.data as { quotes?: { nodes?: { quoteNumber?: string | number }[]; pageInfo?: { hasNextPage?: boolean; endCursor?: string } } } | undefined)?.quotes;
    for (const n of conn?.nodes ?? []) if (n.quoteNumber !== undefined && n.quoteNumber !== null) ids.add(String(n.quoteNumber));
    if (!conn?.pageInfo?.hasNextPage) return { ids, complete: true };
    after = conn.pageInfo.endCursor ?? null;
    if (!after) return { ids, complete: false, error: "no cursor" };
  }
  return { ids, complete: false, error: "too many pages" };
}

/**
 * Every client id Jobber still has that was created since `since`. Read-only. A new-client record in our database whose id is missing
 * from this list was deleted in Jobber. `complete` is false when it could not read everything, and then nothing should be concluded.
 */
export async function clientIdsSince(gql: Gql, since: string, opts: { deadline?: number; now?: () => number } = {}): Promise<{ ids: Set<string>; complete: boolean; error?: string }> {
  const ids = new Set<string>();
  let after: string | null = null;
  for (let page = 0; page < 300; page++) {
    if ((opts.now?.() ?? Date.now()) > (opts.deadline ?? Infinity)) return { ids, complete: false, error: "stopped at the time limit" };
    const r = await gql(`query($first:Int!,$after:String,$filter:ClientFilterAttributes){ clients(first:$first,after:$after,filter:$filter){ nodes{ id } ${PAGE} } }`, { first: 50, after, filter: { createdAt: { after: since } } });
    if (r.errors) return { ids, complete: false, error: JSON.stringify(r.errors).slice(0, 300) };
    const conn = (r.data as { clients?: { nodes?: { id?: string }[]; pageInfo?: { hasNextPage?: boolean; endCursor?: string } } } | undefined)?.clients;
    for (const n of conn?.nodes ?? []) if (n.id) ids.add(String(n.id));
    if (!conn?.pageInfo?.hasNextPage) return { ids, complete: true };
    after = conn.pageInfo.endCursor ?? null;
    if (!after) return { ids, complete: false, error: "no cursor" };
  }
  return { ids, complete: false, error: "too many pages" };
}

/**
 * Reads recent clients and counts the tags and lead sources they actually have, so the tag rules can be written from facts.
 * Read-only. `tagsSupported` is false when Jobber won't give us tags on a client.
 */
export async function tagSurvey(gql: Gql, since: string, opts: { deadline?: number; now?: () => number; maxPages?: number } = {}): Promise<{
  clients: number; withTags: number; tagsSupported: boolean; tags: { label: string; clients: number }[]; sources: { source: string; clients: number }[]; error?: string; complete: boolean;
}> {
  const tags = new Map<string, number>();
  const sources = new Map<string, number>();
  let clients = 0;
  let withTags = 0;
  let tagsSupported = true;
  let after: string | null = null;
  let complete = false;
  let error: string | undefined;
  let query = (withTagsField: boolean) => `query($first:Int!,$after:String,$filter:ClientFilterAttributes){ clients(first:$first,after:$after,filter:$filter){ nodes{ id leadSource${withTagsField ? TAGS : ""} } ${PAGE} } }`;
  for (let page = 0; page < (opts.maxPages ?? 60); page++) {
    if ((opts.now?.() ?? Date.now()) > (opts.deadline ?? Infinity)) { error = "stopped at the time limit"; break; }
    let r = await gql(query(tagsSupported), { first: 50, after, filter: { createdAt: { after: since } } });
    if (r.errors && tagsSupported && /undefinedField|doesn't exist on type|Cannot query field/i.test(JSON.stringify(r.errors))) {
      tagsSupported = false;
      r = await gql(query(false), { first: 50, after, filter: { createdAt: { after: since } } });
    }
    if (r.errors) { error = JSON.stringify(r.errors).slice(0, 300); break; }
    const conn = (r.data as { clients?: { nodes?: ClientRef[]; pageInfo?: { hasNextPage?: boolean; endCursor?: string } } } | undefined)?.clients;
    for (const c of conn?.nodes ?? []) {
      clients++;
      const labels = [...new Set((c?.tags?.nodes ?? []).map((t) => String(t?.label ?? "").trim()).filter(Boolean))];
      if (labels.length) withTags++;
      for (const l of labels) tags.set(l, (tags.get(l) ?? 0) + 1);
      const src = String(c?.leadSource ?? "").trim() || "(none)";
      sources.set(src, (sources.get(src) ?? 0) + 1);
    }
    if (!conn?.pageInfo?.hasNextPage) { complete = true; break; }
    after = conn.pageInfo.endCursor ?? null;
    if (!after) break;
  }
  const top = <T,>(m: Map<string, number>, key: string, n: number) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ [key]: k, clients: v })) as T[];
  return { clients, withTags, tagsSupported, tags: top<{ label: string; clients: number }>(tags, "label", 80), sources: top<{ source: string; clients: number }>(sources, "source", 40), error, complete };
}
