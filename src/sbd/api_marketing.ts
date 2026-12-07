/** The Marketing pages of the scoreboard: channels, lead sources, the new leads list and the weekly spend. Maths is the standalone scoreboard's own. */
import type { Env } from "../types";
import { type Handler, type Row, today, cfgAll, cfgGet, cfgSet, dailyRows, fromDay, dayOf, body, sbAll } from "./data";
import { channelReport as channelReportJs, parseSpendMap } from "./channelReport";
import { leadReport as leadReportJs } from "./leadReport";
import { leadsInRange } from "./leadList";
import { seasonSplit as seasonSplitJs } from "./seasons";
import { baseline, monthTotals, goalPlan, crewDays, marketingPlan, DEFAULT_SIZES, DEFAULT_GROWTH } from "./forecast";
import { daysBetween, mondayOf, saturdayOf } from "./dates";
import { addDays } from "./trends";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const num = (v: unknown): number => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
// The copied files are plain JavaScript, so their arguments are loosely typed here.
const channelReport = channelReportJs as unknown as (a: Row) => Row;
const leadReport = leadReportJs as unknown as (a: Row) => Row;
const seasonSplit = seasonSplitJs as unknown as (salesStart: string, today: string, inseasonStart?: string | null) => Row;
const RANGES = ["inseason", "year", "offseason"] as const;
type Span = { from: string; to: string | null };

/**
 * What the old scoreboard's closed-jobs loader hands the reports, built from four reads. `sales` are the sold rows of sales_activity,
 * `sold` the sold events, `allLeads` every lead event (any status, any date) and `before` the active quotes and sales from before the
 * sales year. The old loader asks for the clients 40 at a time; here they are picked out of the full lists instead, same rows. Pure.
 */
export function closedData(sales: Row[], sold: Row[], allLeads: Row[], before: Row[]) {
  const clientOf = new Map(sold.map((s) => [String(s.external_id), s.client_id]));
  const own = new Map(sold.map((s) => [String(s.external_id), { client_name: s.client_name, client_url: s.client_url, lead_source: s.lead_source, returning_customer: s.returning_customer }]));
  const ids = new Set(sold.map((s) => s.client_id).filter(Boolean));
  const clients = allLeads.filter((l) => ids.has(l.client_id));
  const history = new Map<string, { sold: boolean; quoted: boolean }>();
  for (const r of before) {
    if (!ids.has(r.client_id)) continue;
    if (!history.has(r.client_id)) history.set(r.client_id, { sold: false, quoted: false });
    const h = history.get(r.client_id)!;
    if (r.stage === "sold" && Number(r.value) > 0) h.sold = true;
    else if (r.stage === "quote") h.quoted = true;
  }
  return { history, sales: sales.map((s) => ({ ...s, external_id: String(s.external_id) })), clientOf, own, clients };
}

/** The active leads from the start of a day (midnight at -08:00, as the old scoreboard asks for them), oldest first. Pure. */
export function leadsSince(allLeads: Row[], day: string): Row[] {
  const t = new Date(`${day}T00:00:00-08:00`).getTime();
  return allLeads.filter((l) => l.status === "active" && new Date(l.occurred_at).getTime() >= t);
}

/** The three periods the Channels and Lead sources pages switch between. Pure. */
export function spans(salesFrom: string, day: string, seasonStart: string | null): Record<(typeof RANGES)[number], Span> {
  const split = seasonSplit(salesFrom, day, seasonStart);
  return { inseason: { from: split.inn.from, to: null }, year: { from: salesFrom, to: null }, offseason: { from: split.out.from, to: split.out.to } };
}

/** The word beside each lead source. Pure. */
export function verdict(r: Row): [string | null, string] {
  if (r.source === "Not set") return [null, ""];
  if (r.spend > 0 && r.leads === 0 && r.sold === 0) return ["o", "No leads yet"];
  if (r.spend > 0) return r.returnOnSpend >= 5 ? ["g", "Strong"] : r.returnOnSpend >= 2 ? ["o", "OK"] : ["r", "Weak"];
  if (r.revenue > 0) return ["g", "Free, paying"];
  return r.leads >= 5 ? ["o", "Free, no sales"] : [null, "Too few"];
}

/** One period of the Channels page: the report, its totals, and each source's verdict. Pure. */
export function channelView(args: { leads: Row[]; data: unknown; budget: Row[]; spendMap: Map<string, string>; openQuotes: Row[]; today: string }, span: Span) {
  const rep = channelReport({ leads: args.leads, data: args.data, budget: args.budget, spendMap: args.spendMap, dayOf, from: span.from, to: span.to, openQuotes: args.openQuotes, asOf: args.today });
  const tot = rep.channels.reduce((a: Row, c: Row) => ({ leads: a.leads + c.leads, sold: a.sold + c.sold, revenue: a.revenue + c.revenue, openCount: a.openCount + c.openCount, openValue: a.openValue + c.openValue, openOld: a.openOld + c.openOld }), { leads: 0, sold: 0, revenue: 0, openCount: 0, openValue: 0, openOld: 0 });
  const over = (r: Row) => r.spend > 0 && r.revenue < r.spend;
  return {
    from: span.from, to: span.to ?? args.today,
    channels: rep.channels.map((c: Row) => ({ ...c, over: over(c) })),
    sources: rep.sources.map((r: Row) => ({ ...r, over: over(r), verdict: verdict(r) })),
    tot: { ...tot, closeRate: tot.leads >= 5 ? tot.sold / tot.leads : null },
    noSource: rep.noSource, unmatched: rep.unmatched, unmatchedTotal: rep.unmatched.reduce((a: number, u: Row) => a + u.amount, 0), spendMatched: rep.spendMatched, spendTotal: rep.spendTotal,
  };
}

const KINDS = ["Permanent", "Bistro & patio", "Events"];
const FALLBACK_AVG: Record<string, number> = { Permanent: 3500 };
const DEFAULT_PLAN = { target: 3000000, seasonal: "", months: 6, startMonth: 1, spread: "level", perMonth: 45, crews: 2, workDays: 21, sizes: DEFAULT_SIZES, ov: { 0: 0 } as Row, mix: { Permanent: 100, "Bistro & patio": 0, Events: 0 } as Row, avg: { Permanent: "", "Bistro & patio": "", Events: "" } as Row };

/**
 * The jobs and leads a month the crews need and their average job, the way the old Forecast page works them out before handing them to
 * "Where the leads would come from": from the plan saved for everyone (settings.forecast_plan), or the starting guesses. `found` are the
 * sold jobs with a product tag ({ product, value }). Pure.
 */
export function crewNeed(settings: Row, rows: Row[], day: string, found: Row[]) {
  let shared: Row | null = null;
  try { const v = typeof settings.forecast_plan === "string" ? JSON.parse(settings.forecast_plan || "null") : settings.forecast_plan; shared = v && typeof v === "object" ? v : null; } catch { shared = null; }
  const plan: Row = { ...DEFAULT_PLAN, ...(shared?.plan ?? {}) };
  const by: Record<string, { jobs: number; rev: number }> = {};
  for (const x of found) { const b = by[x.product] ?? (by[x.product] = { jobs: 0, rev: 0 }); b.jobs++; b.rev += Number(x.value); }
  const salesStart = settings.sales_start || settings.season_start;
  const base = baseline({ rows, today: day, salesStart, seasonEnd: settings.season_end });
  const avgOf = (k: string) => (plan.avg?.[k] !== "" && plan.avg?.[k] != null ? Number(plan.avg[k]) : by[k]?.jobs >= 3 ? by[k].rev / by[k].jobs : FALLBACK_AVG[k] ?? 0);
  const thisYear: number[] = monthTotals({ rows, today: day, salesStart, seasonEnd: settings.season_end });
  const ov: Row = plan.ov ?? {};
  const seasonal = thisYear.map((t, i) => (ov[i] !== undefined && ov[i] !== "" ? Number(ov[i]) : t)).reduce((a, b) => a + b, 0);
  const gp = goalPlan({ target: plan.target, seasonal, months: plan.months, closeRate: base.closeRate, mix: KINDS.map((k) => ({ name: k, pct: plan.mix?.[k], avg: avgOf(k) })) });
  const sizes = plan.sizes?.length ? plan.sizes : DEFAULT_SIZES;
  const cd = crewDays({ crews: plan.crews, daysPerMonth: plan.workDays ?? 21, sizes, gap: gp.gap, closeRate: base.closeRate });
  return { needJobs: cd.jobsPerMonth as number | null, needLeads: cd.leadsPerMonth as number | null, avgJob: cd.avgJob as number, fromSaved: !!shared?.plan };
}

/** Adds or replaces one week's spend. The week is the Monday of any day in it; the amount is never below zero. Pure. */
export function saveWeek(rows: Row[], date: string, amount: unknown, now = new Date().toISOString()): { rows: Row[]; week: string; amount: number } {
  if (!DAY.test(String(date ?? ""))) throw new Error("Pick a date in the week.");
  const week: string = mondayOf(date);
  const value = Math.round(Math.max(0, parseFloat(String(amount)) || 0) * 100) / 100;
  const out = (rows ?? []).filter((r) => r.week_start !== week);
  out.push({ week_start: week, amount: value, updated_at: now });
  out.sort((a, b) => (a.week_start < b.week_start ? -1 : a.week_start > b.week_start ? 1 : 0));
  return { rows: out, week, amount: value };
}

/** What the spend form shows for a day: its week, what is saved for it, and what to start the box at. Pure. */
export function spendView(settings: Row | null, marketing: Row[], budgetRows: Row[], date: string) {
  const week: string = mondayOf(date);
  const budget = (budgetRows ?? []).reduce((a, r) => a + Number(r.amount), 0);
  const weeks = settings?.season_start && settings?.season_end ? (daysBetween(settings.season_start, settings.season_end) + 1) / 7 : 0;
  const weeklyBudget = weeks > 0 ? budget / weeks : 0;
  const w = (marketing ?? []).find((m) => m.week_start === week);
  const saved = w && Number(w.amount) ? Number(w.amount) : null;
  return {
    date, week, saved, budget, weeks, weeklyBudget,
    // A week with nothing saved starts at the budget's weekly share, so saving it records the budget.
    prefill: saved != null ? String(saved) : weeklyBudget > 0 ? String(Math.round(weeklyBudget)) : "",
    spentSeason: (marketing ?? []).filter((m) => !settings?.season_start || m.week_start >= settings.season_start).reduce((a, m) => a + Number(m.amount), 0),
    list: (marketing ?? []).slice().sort((a, b) => (a.week_start < b.week_start ? 1 : -1)).map((m) => ({ week: m.week_start, amount: Number(m.amount) })),
  };
}

/** New clients since the season started with no lead source, newest first (the old list stops at 1000). Pure. */
export function missingSources(allLeads: Row[], seasonStart: string) {
  return leadsSince(allLeads, seasonStart).filter((l) => l.lead_source == null || l.lead_source === "")
    .sort((a, b) => (a.occurred_at < b.occurred_at ? 1 : a.occurred_at > b.occurred_at ? -1 : 0)).slice(0, 1000)
    .map((c) => ({ id: c.external_id, name: c.client_name || null, day: dayOf(c.occurred_at), url: c.client_url || null }));
}

/** The new leads page for two days. Pure. */
export function newLeadsView(rows: Row[], from: string, to: string) {
  const rep = leadsInRange(rows, from, to, dayOf);
  const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" });
  return {
    from, to, total: rep.total as number, notSet: rep.notSet as number,
    sourceCount: rep.sources.filter((s: Row) => s.source !== "Not set").length as number,
    sources: rep.sources.map((s: Row) => ({ source: s.source, count: s.count, share: Math.round((s.count / rep.total) * 100) })),
    list: rep.list.map((l: Row) => ({ day: l.day, time: timeOf(l.occurred_at), name: l.client_name || null, url: l.client_url || null, source: l.source })),
  };
}

async function load(env: Env) {
  const day = today();
  const cfg = await cfgAll(env);
  const settings = (cfg.settings ?? null) as Row | null;
  const salesFrom: string | null = settings?.sales_start || settings?.season_start || null;
  if (!settings || !salesFrom) throw new Error("The scoreboard's goals and settings have not been copied in yet.");
  const since = fromDay(salesFrom);
  const [sales, sold, allLeads, before] = await Promise.all([
    sbAll<Row>(env, `sbd_sales_activity?select=external_id,value,occurred_at&stage=eq.sold&status=eq.active&value=gt.0&occurred_at=gte.${since}&order=occurred_at,external_id`),
    sbAll<Row>(env, `sbd_events?select=external_id,client_id,client_name,client_url,lead_source,returning_customer&stage=eq.sold&status=eq.active&occurred_at=gte.${since}&order=occurred_at,id`),
    sbAll<Row>(env, "sbd_events?select=external_id,client_id,client_name,client_url,lead_source,occurred_at,original_source,status&stage=eq.lead&order=occurred_at,id"),
    sbAll<Row>(env, `sbd_events?select=client_id,stage,value&stage=in.(quote,sold)&status=eq.active&client_id=not.is.null&occurred_at=lt.${since}&order=occurred_at,id`),
  ]);
  const budget = ((cfg.marketing_budget ?? []) as Row[]).slice().sort((a, b) => num(a.sort) - num(b.sort));
  return { day, cfg, settings, salesFrom, since, allLeads, budget, data: closedData(sales, sold, allLeads, before), leads: leadsSince(allLeads, salesFrom) };
}

const channels: Handler = async (env) => {
  const L = await load(env);
  const [openQuotes, rows, found] = await Promise.all([
    sbAll<Row>(env, `sbd_events?select=client_id,value,occurred_at,returning_customer,quote_status&stage=eq.quote&status=eq.active&quote_status=in.(awaiting_response,changes_requested)&occurred_at=gte.${L.since}&order=occurred_at,id`),
    dailyRows(env, L.day),
    sbAll<Row>(env, `sbd_events?select=product,value&stage=eq.sold&status=eq.active&value=gt.0&product=in.(${KINDS.map((k) => encodeURIComponent(`"${k}"`)).join(",")})&occurred_at=gte.${L.since}&order=occurred_at,id`),
  ]);
  const spendMap = parseSpendMap(L.settings.spend_map);
  const sp = spans(L.salesFrom, L.day, L.settings.season_start ?? null);
  const args = { leads: L.leads, data: L.data, budget: L.budget, spendMap, openQuotes, today: L.day };
  const ranges: Row = {};
  for (const k of RANGES) ranges[k] = channelView(args, sp[k]);
  // "Where the leads would come from" starts from the quiet months when there are any, else the whole year so far.
  const base = (span: Span) => ({
    from: span.from, to: span.to ?? L.day, months: Math.max(1, (daysBetween(span.from, span.to ?? L.day) + 1) / 30.44),
    channels: channelReport({ leads: L.leads, data: L.data, budget: L.budget, spendMap, dayOf, from: span.from, to: span.to }).channels.map((c: Row) => ({ channel: c.channel, leads: c.leads, sold: c.sold, spend: c.spend })),
  });
  const out = sp.offseason;
  const year = base(sp.year);
  return { today: L.day, ranges, plan: { need: crewNeed(L.settings, rows, L.day, found), growth: DEFAULT_GROWTH, quiet: out.to != null && out.to >= out.from ? base(out) : year, year } };
};

/** POST { channels, months, growth, needJobs, needLeads, avgJob }: the plan for those growth figures. No reads. */
const plan: Handler = async (_env, req) => {
  if (req.method !== "POST") throw new Error("Send the growth figures.");
  const b = await body(req);
  const growth: Row = {};
  for (const [k, v] of Object.entries((b.growth ?? {}) as Row)) growth[k] = v;
  return marketingPlan({ channels: Array.isArray(b.channels) ? b.channels : [], months: b.months, growth, needJobs: b.needJobs ?? null, needLeads: b.needLeads ?? null, avgJob: b.avgJob });
};

const leadsources: Handler = async (env) => {
  const L = await load(env);
  const sp = spans(L.salesFrom, L.day, L.settings.season_start ?? null);
  const ranges: Row = {};
  for (const k of RANGES) {
    const rep = leadReport({ leads: L.leads, data: L.data, dayOf, from: sp[k].from, to: sp[k].to });
    ranges[k] = { from: sp[k].from, to: sp[k].to ?? L.day, rows: rep.rows, totals: rep.totals, notSet: rep.notSet, top: Math.max(1, ...rep.rows.map((r: Row) => r.leads)) };
  }
  return { today: L.day, ranges, seasonStart: L.settings.season_start, missing: L.settings.season_start ? missingSources(L.allLeads, L.settings.season_start) : [] };
};

const newleads: Handler = async (env, _req, url) => {
  const day = today();
  const from = url.searchParams.get("from") || day, to = url.searchParams.get("to") || day;
  if (!DAY.test(from) || !DAY.test(to)) throw new Error("Pick the days on the calendar.");
  if (from > to) throw new Error("The first day is after the last day.");
  // A day either side, so a timestamp near midnight is never missed; the exact days are applied after.
  const rows = await sbAll<Row>(env, `sbd_events?select=external_id,client_id,client_name,client_url,lead_source,occurred_at&stage=eq.lead&status=eq.active&occurred_at=gte.${addDays(from, -1)}T00:00:00Z&occurred_at=lte.${addDays(to, 2)}T00:00:00Z&order=occurred_at.desc,id`);
  const presets = [["Today", day, day], ["Since Saturday", saturdayOf(day), day], ["This week", mondayOf(day), day], ["This month", `${day.slice(0, 7)}-01`, day], ["Last 30 days", addDays(day, -29), day]];
  return { today: day, presets, ...newLeadsView(rows, from, to) };
};

const spend: Handler = async (env, req, url) => {
  if (req.method === "POST") {
    const b = await body(req);
    const next = saveWeek(await cfgGet<Row[]>(env, "marketing_spend", []), String(b.date ?? ""), b.amount);
    await cfgSet(env, "marketing_spend", next.rows);
    return { ok: true, week: next.week, amount: next.amount };
  }
  const day = today();
  const date = url.searchParams.get("date") || day;
  if (!DAY.test(date)) throw new Error("Pick a date in the week.");
  const cfg = await cfgAll(env);
  return { today: day, ...spendView((cfg.settings ?? null) as Row | null, (cfg.marketing_spend ?? []) as Row[], (cfg.marketing_budget ?? []) as Row[], date) };
};

/** Endpoints under /admin/dash/sbd/marketing/<name>. */
export const handlers: Record<string, Handler> = { channels, plan, leadsources, newleads, spend };
