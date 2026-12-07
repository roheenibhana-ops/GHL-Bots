/** The Sales team pages of the scoreboard: leaderboard, closed jobs and splits, commission and pay, weekly review, rep scoreboard. */
import type { Env } from "../types";
import { type Handler, type Row, today as todayNow, cfgAll, cfgGet, cfgSet, body, fromDay, sb, sbAll } from "./data";
import { mergeShortNames } from "./names";
import { daysBetween, mondayOf } from "./dates";
import { addDays, shiftYear } from "./trends";
import { seasonSplit } from "./seasons";
import * as salesLib from "./sales";
import * as commissionLib from "./commission";
import * as compLib from "./compensation";
import * as splitsLib from "./splits";
import * as closedLib from "./closedJobs";
import * as reviewLib from "./weeklyReview";
import * as pageLib from "./salesPage";
import * as kpiLib from "./kpi";

// The copied files are plain JavaScript, so they are used untyped here.
/* eslint-disable @typescript-eslint/no-explicit-any */
const { addTeam, dailySeries, dropLeft, leftTeam, lastWeekRange, payLine, periods, projection, recentDays, salesBoard, sellingStreak, tone, weekShare } = salesLib as Record<string, any>;
const { DEFAULT_COMP } = commissionLib as Record<string, any>;
const { statementsFrom, periodPay, onTeam, dayOf: dayOfRaw } = compLib as Record<string, any>;
const { expandSales, splitsByQuote, quoteNumber, splitReport } = splitsLib as Record<string, any>;
const { closedJobs } = closedLib as Record<string, any>;
const { weeklyReview } = reviewLib as Record<string, any>;
const { salesPageData, weeksFor, totalsFor } = pageLib as Record<string, any>;
const { planShare } = kpiLib as Record<string, any>;

type Comp = { comp: Row; people: Row[]; team: Row[]; byPerson: Record<string, Row> };
const num = (v: unknown): number => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

/** The same day lookup as the old scoreboard, remembered per timestamp so a long list is quick. */
function dayMemo(): (iso: string) => string {
  const seen = new Map<string, string>();
  return (iso) => { let d = seen.get(iso); if (!d) seen.set(iso, (d = dayOfRaw(iso) as string)); return d; };
}

// ---- the agreement: terms and people ----------------------------------------------------------------

/** The agreement's terms as numbers, on top of the defaults (the old scoreboard's useCompensation does the same). */
export function compTerms(c: Row | null | undefined): Row {
  if (!c) return { ...DEFAULT_COMP };
  const out: Row = { ...DEFAULT_COMP, ...c };
  for (const k of ["weekly_allowance", "threshold", "accelerator", "company_rate", "self_rate", "company_rate_accel", "self_rate_accel"]) out[k] = c[k] == null ? DEFAULT_COMP[k] : Number(c[k]);
  out.change_from = c.change_from || null;
  out.after_allowance = c.after_allowance == null ? null : Number(c.after_allowance);
  out.after_threshold = c.after_threshold == null ? null : Number(c.after_threshold);
  return out;
}

/** The sales team list in its saved order. */
export const peopleOf = (list: unknown): Row[] => (Array.isArray(list) ? (list as Row[]) : []).map((p, i) => ({ p, i })).sort((a, b) => num(a.p.sort) - num(b.p.sort) || a.i - b.i).map((x) => x.p);

/** [key, kind] for every box on the agreement form, in the old order. */
export const COMP_FIELDS: [string, "num" | "pct" | "date" | "text"][] = [
  ["weekly_allowance", "num"], ["threshold", "num"], ["cycle_days", "num"], ["change_from", "date"], ["after_allowance", "num"], ["after_threshold", "num"], ["cycle_starts", "text"],
  ["company_rate", "pct"], ["self_rate", "pct"], ["accelerator", "num"], ["company_rate_accel", "pct"], ["self_rate_accel", "pct"], ["term_end", "date"], ["self_sources", "text"],
];

/** The saved terms as the text that goes in the form boxes (rates as percents). */
export function compToForm(c: Row): Record<string, string> {
  return Object.fromEntries(COMP_FIELDS.map(([k, kind]) => [k, kind === "pct" ? String(Math.round(Number(c[k]) * 10000) / 100) : kind === "num" ? (c[k] == null ? "" : String(Number(c[k]))) : String(c[k] ?? "")]));
}

/** The form boxes turned back into what is saved. Empty "from then" boxes mean no change, not zero. */
export function compPatch(form: Record<string, unknown>): Row {
  const patch: Row = {};
  for (const [k, kind] of COMP_FIELDS) {
    const v = form[k] == null ? "" : String(form[k]);
    patch[k] = kind === "date" || kind === "text" ? v : kind === "pct" ? (parseFloat(v) || 0) / 100 : parseFloat(v) || 0;
  }
  if (!patch.term_end) delete patch.term_end;
  patch.change_from = form.change_from ? String(form.change_from) : null;
  for (const k of ["after_allowance", "after_threshold"]) patch[k] = form[k] === "" || form[k] == null ? null : parseFloat(String(form[k])) || 0;
  for (const k of ["change_from", "term_end"]) if (patch[k] && !/^\d{4}-\d{2}-\d{2}$/.test(patch[k])) throw new Error("Dates must look like 2026-12-07.");
  return patch;
}

/**
 * The sales team list after an edit. Each row says which saved line it was (`was`, its place in the saved order, with the name it had), so
 * anything else kept on that line (base pay, an id) stays. Lines not sent are removed. Rows with no name are dropped.
 */
export function peopleSave(existing: Row[], rows: Row[], newId: () => string = () => crypto.randomUUID()): Row[] {
  const out: Row[] = [];
  for (const r of rows ?? []) {
    const name = String(r.name ?? "").trim();
    if (!name) continue;
    let base: Row = { id: newId(), base_monthly: 0, commission_rate: 0 };
    if (r.was != null && r.was !== "") {
      const old = existing[Number(r.was)];
      if (!old || String(old.name ?? "") !== String(r.wasName ?? "")) throw new Error("The sales team list changed since you opened it. Reload and try again.");
      base = old;
    }
    for (const k of ["start", "end"]) if (r[k] && !/^\d{4}-\d{2}-\d{2}$/.test(String(r[k]))) throw new Error("Dates must look like 2026-12-07.");
    out.push({ ...base, name, start_date: r.start || null, end_date: r.end || null, on_agreement: r.on !== false, sort: out.length + 1 });
  }
  return out;
}

/** The older base pay settings (the old sales_pay table) from the form boxes. */
export function payPatch(form: Row): Row {
  const rate = (parseFloat(String(form.commission_rate ?? "")) || 0) / 100;
  if (rate < 0 || rate > 1) throw new Error("The commission must be between 0 and 100%.");
  const start = form.pay_start ? String(form.pay_start) : null;
  if (start && !/^\d{4}-\d{2}-\d{2}$/.test(start)) throw new Error("Dates must look like 2026-12-07.");
  return { base_monthly: Math.max(0, parseFloat(String(form.base_monthly ?? "")) || 0), commission_rate: rate, paid_people: String(form.paid_people ?? ""), pay_start: start };
}

/** Each rep's statement under the agreement, worked out the way the old scoreboard's useCompensation does. */
async function loadComp(env: Env, cfg: Record<string, any>, day: string): Promise<Comp> {
  const comp = compTerms(cfg.sales_comp);
  const people = peopleOf(cfg.sales_people);
  const starts = people.filter((x) => x.on_agreement !== false && x.start_date).map((x) => String(x.start_date)).sort();
  if (!starts.length) return { comp, people, team: onTeam(people, day), byPerson: {} };
  const since = fromDay(addDays(starts[0], -1));
  const [sold, sellers, payments, sources, splitRows] = await Promise.all([
    sbAll<Row>(env, `sbd_events?select=external_id,client_id,value,occurred_at&stage=eq.sold&status=eq.active&occurred_at=gte.${since}&order=occurred_at,id`),
    sbAll<Row>(env, `sbd_sales_activity?select=external_id,salesperson&stage=eq.sold&occurred_at=gte.${since}&order=occurred_at,external_id`),
    sbAll<Row>(env, `sbd_events?select=client_id,occurred_at&stage=eq.payment&status=eq.active&occurred_at=gte.${since}&order=occurred_at,id`),
    sbAll<Row>(env, `sbd_events?select=client_id,lead_source&stage=eq.lead&lead_source=not.is.null&order=occurred_at,id`),
    sbAll<Row>(env, `sbd_sale_splits?select=*&order=external_id,salesperson`),
  ]);
  // A sale shared between people counts for each of them at their share of its value.
  const x = expandSales(sold, new Map(sellers.map((s) => [String(s.external_id), s.salesperson])), splitsByQuote(splitRows));
  const byPerson = statementsFrom({ comp, people, sold: x.sold, sellers: [...x.credit].map(([external_id, salesperson]: [string, string]) => ({ external_id, salesperson })), payments, sources, today: day });
  return { comp, people, team: onTeam(people, day), byPerson };
}

// ---- leaderboard ------------------------------------------------------------------------------------

const nameOnly = (rows: Row[]) => rows.filter((p) => p.name !== "Unassigned");
const METRICS = ["revenue", "sold", "quotes", "closeRate"];

/**
 * The leaderboard for every period, the way the old Leaderboard screen works it out: each person's own cycle, this week, the plan,
 * in season, out of season and the year. Each row has its target, how far through the period it should be, the pace colour and where they
 * finish at this pace. `order` gives the ranking for each thing you can rank by. Pure.
 */
export function leaderboardData({ rows, today, seasonStart, inSeasonStart = null, plan, people = [], comp }: { rows: Row[]; today: string; seasonStart: string; inSeasonStart?: string | null; plan: Row | null; people?: Row[]; comp: Comp | null }) {
  const goal = Number(plan?.rep_goal) || 0;
  const split = seasonSplit(seasonStart, today, inSeasonStart as never);
  const ranges: Record<string, { from: string; to: string }> = {
    week: { from: mondayOf(today), to: today }, plan: { from: plan?.start_date ?? seasonStart, to: today }, inseason: split.inn, offseason: split.out, season: { from: seasonStart, to: today },
  };
  const byPerson: Row[] = comp ? Object.values(comp.byPerson) : [];
  const names: string[] = [...new Set(rows.map((r) => r.salesperson as string))];
  const paid = byPerson.filter((st) => !st.end || st.end >= today).map((st) => {
    const jobberName = names.find((n) => payLine(n, [st.line])) ?? st.line.name;
    const mine = rows.filter((r) => r.salesperson === jobberName && r.date >= st.progress.from && r.date <= today);
    const quotes = mine.reduce((a, r) => a + Number(r.quotes), 0);
    const sold = mine.reduce((a, r) => a + Number(r.jobs_sold), 0);
    return { name: jobberName, revenue: st.progress.sold, sold, quotes, closeRate: quotes ? sold / quotes : null, avgJob: null, cycle: st.progress, allowance: st.allowance, commission: st.commission, pending: st.pending.reduce((a: number, x: Row) => a + x.value, 0) } as Row;
  });
  // People who sell but are not paid on the agreement (the owner, for one) still show, over the last 30 days, with no pay.
  const recent = addDays(today, -45);
  const from30 = addDays(today, -29);
  const threshold = comp?.comp?.threshold ?? 25000;
  const others = comp ? [...new Set(rows.filter((r) => r.date >= recent && r.date <= today).map((r) => r.salesperson as string))]
    .filter((n) => n !== "Unassigned" && !byPerson.some((st) => payLine(n, [st.line])) && !(comp.people ?? []).some((p) => p.end_date && p.end_date < today && payLine(n, [p])))
    .map((n) => {
      const mine = rows.filter((r) => r.salesperson === n && r.date >= from30 && r.date <= today);
      const revenue = mine.reduce((a, r) => a + Number(r.revenue_sold), 0);
      const quotes = mine.reduce((a, r) => a + Number(r.quotes), 0);
      const sold = mine.reduce((a, r) => a + Number(r.jobs_sold), 0);
      return { name: n, revenue, sold, quotes, closeRate: quotes ? sold / quotes : null, avgJob: null, pending: 0, cycle: { from: from30, to: today, days: 30, index: 0, daysLeft: 0, threshold, unlocked: false, toGo: Math.max(0, threshold - revenue), noPay: true } } as Row;
    }) : [];
  const cycleBoard = comp ? [...paid, ...others].sort((a, c) => c.revenue - a.revenue || a.name.localeCompare(c.name)) : [];

  const views: Record<string, Row> = {};
  views.cycle = {
    rows: cycleBoard.map((p) => {
      const cyc = p.cycle;
      const tgt = num(cyc.threshold);
      const shr = Math.min(1, (daysBetween(cyc.from, today) + 1) / cyc.days);
      const t = tgt > 0 ? (cyc.unlocked ? "green" : cyc.noPay ? null : tone(p.revenue, tgt, shr)) : null;
      return { ...p, tgt, shr, tone: t, proj: null, day: Math.min(cyc.days, daysBetween(cyc.from, today) + 1) };
    }),
    noThreshold: cycleBoard.some((p) => p.cycle && !p.cycle.noPay && p.cycle.threshold === 0),
    threshold,
  };
  for (const [view, range] of Object.entries(ranges)) {
    const target = view === "plan" ? goal : 0;
    const share = view === "plan" ? planShare(plan ?? {}, today) : 1;
    const base: Row[] = dropLeft(nameOnly(addTeam(salesBoard(rows, range.from, range.to, today, 60), people)), leftTeam(comp?.people, today, range.from));
    const sorted = (metric: string) => [...base].sort((a, c) => (metric === "closeRate" ? (c.closeRate ?? -1) - (a.closeRate ?? -1) : c[metric] - a[metric]) || c.revenue - a.revenue || a.name.localeCompare(c.name));
    const board = sorted("revenue");
    const list = board.map((p) => ({ ...p, tgt: target, shr: share, tone: target > 0 ? tone(p.revenue, target, share) : null, proj: target > 0 ? projection(p.revenue, share) : null }));
    const order: Record<string, number[]> = {};
    for (const m of METRICS) order[m] = sorted(m).map((p) => board.indexOf(p));
    views[view] = { from: range.from, to: range.to, rows: list, order, target };
  }
  // Rank movement against the week before (weekly view, ranked by revenue).
  const lw = lastWeekRange(today);
  const lastBoard: Row[] = nameOnly(salesBoard(rows, lw.from, lw.to, today, 60));
  const before = Object.fromEntries(lastBoard.filter((p) => p.revenue > 0).sort((a, c) => c.revenue - a.revenue).map((p, i) => [p.name, i + 1]));
  views.week.rows.forEach((p: Row, i: number) => { p.moved = before[p.name] ? before[p.name] - (i + 1) : null; });
  // The shout-out: this week's leader and last week's winner.
  const cur = nameOnly(salesBoard(rows, mondayOf(today), today, today, 60)).sort((a, c) => c.revenue - a.revenue)[0];
  const prev = [...lastBoard].sort((a, c) => c.revenue - a.revenue)[0];
  const pick = (p: Row | undefined) => (p && p.revenue > 0 ? { name: p.name, revenue: p.revenue } : null);
  // Each person's last 14 days and selling streak (the detail under a row).
  const facts: Record<string, Row> = {};
  for (const v of Object.values(views)) for (const p of v.rows as Row[]) {
    if (facts[p.name]) continue;
    const series: Row[] = dailySeries(rows, p.name, today, 14);
    facts[p.name] = { streak: sellingStreak(rows, p.name, today), series: series.map((d) => ({ date: d.date, revenue: d.revenue, quotes: d.quotes })), quotes14: series.reduce((a, d) => a + d.quotes, 0), revenue14: series.reduce((a, d) => a + d.revenue, 0) };
  }
  return { views, shout: { cur: pick(cur), prev: pick(prev) }, facts };
}

/** The sales team table for each period (quotes, sold, revenue, close rate, average job, pay), the 14 day grid and how many quotes have no salesperson. Pure. */
export function teamTable({ rows, settings, comp, today }: { rows: Row[]; settings: Row; comp: Comp | null; today: string }) {
  const people = comp?.team ?? [];
  const salesStart = settings.sales_start || settings.season_start;
  const P = periods(today, salesStart, settings.season_start);
  const stOf = (name: string) => Object.values(comp?.byPerson ?? {}).find((st) => payLine(name, [st.line]));
  const qTarget = Number(settings.sales_quotes_per_day) || 0;
  const wTarget = Number(settings.sales_revenue_per_week) || 0;
  const views: Record<string, Row> = {};
  const all = new Set<string>();
  for (const view of ["today", "week", "inseason", "offseason", "season"]) {
    const range = P[view];
    const board: Row[] = dropLeft(addTeam(salesBoard(rows, range.from, range.to, today), people), leftTeam(comp?.people, today, range.from));
    const showPay = board.some((p) => stOf(p.name));
    views[view] = {
      from: range.from, to: range.to, showPay, names: [...new Set(board.map((p) => p.name as string))],
      rows: board.map((p) => {
        const isPerson = p.name !== "Unassigned";
        all.add(p.name);
        return {
          name: p.name, quotes: p.quotes, sold: p.sold, revenue: p.revenue, closeRate: p.closeRate, avgJob: p.avgJob,
          qTone: view === "today" && isPerson ? tone(p.quotes, qTarget) : null, rTone: view === "week" && isPerson ? tone(p.revenue, wTarget, weekShare(today)) : null,
          pay: showPay ? periodPay(stOf(p.name), range.from, range.to) : null,
        };
      }),
    };
  }
  const days = (recentDays(rows, today, 14) as Row[]).map((d) => ({
    date: d.date,
    by: Object.fromEntries([...all].map((n) => { const r = d.byPerson[n]; const q = r ? Number(r.quotes) : 0; return [n, { q, s: r ? Number(r.jobs_sold) : 0, tone: qTarget && n !== "Unassigned" ? tone(q, qTarget) : null }]; })),
  }));
  // How complete Jobber's salesperson field is for this season's quotes.
  const seasonRows = rows.filter((r) => r.date >= salesStart && r.date <= today);
  const seasonQuotes = seasonRows.reduce((a, r) => a + Number(r.quotes), 0);
  const unassigned = seasonRows.filter((r) => r.salesperson === "Unassigned").reduce((a, r) => a + Number(r.quotes), 0);
  return { views, days, qTarget, wTarget, unassignedShare: seasonQuotes > 0 && unassigned / seasonQuotes > 0.1 ? unassigned / seasonQuotes : null };
}

/** One rep's pay statement, ready to draw. Pure. */
export function statementView(st: Row) {
  const p = st.progress;
  return {
    name: st.line.name, start: st.start, end: st.end, cycle: p.index + 1, from: p.from, to: p.to, daysLeft: p.daysLeft, sold: p.sold, threshold: p.threshold, unlocked: p.unlocked, toGo: p.toGo,
    cumulative: st.cumulative, accelerator: st.comp.accelerator, allowance: st.allowance, commission: st.commission, total: st.allowance + st.commission,
    pending: st.pending.length, pendingValue: st.pending.reduce((a: number, x: Row) => a + x.value, 0),
    rows: (st.rows as Row[]).map((r) => ({ qualifiedAt: r.qualifiedAt, quote: quoteNumber(r.id), shared: String(r.id).includes("~"), lead: r.lead, source: r.source ?? null, value: r.value, inThreshold: r.inThreshold, commissionable: r.commissionable, accelerated: r.accelerated, accelRate: r.accelRate, commission: r.commission })),
  };
}

/** The reps' 7 day reviews against the weekly goal and minimum, or null when no review start or targets are set. Pure. */
export function reviewData({ rows, team, settings, today }: { rows: Row[]; team: Row[]; settings: Row; today: string }) {
  const goal = Number(settings.sales_revenue_per_week) || 0;
  const minimum = Number(settings.sales_revenue_min) || 0;
  const start = settings.review_start || null;
  if (!start || (!goal && !minimum)) return null;
  const rep = weeklyReview({ rows, reps: team ?? [], start, today, goal, minimum });
  return {
    started: rep.started, start, goal, minimum,
    reps: (rep.reps as Row[]).map((r) => ({ name: r.name, streak: r.streak, current: r.current, weeks: [...r.weeks].reverse().map((w: Row) => ({ ...w, pct: goal ? Math.round((w.sold / goal) * 100) : null })) })),
  };
}

// ---- closed jobs and splits -------------------------------------------------------------------------

/** Client ids cut into lists short enough to go in one address each. */
export function idChunks(ids: string[], budget = 6000): string[][] {
  const out: string[][] = [];
  let cur: string[] = [];
  let len = 0;
  for (const id of ids) {
    const n = inValue(id).length + 1;
    if (cur.length && len + n > budget) { out.push(cur); cur = []; len = 0; }
    cur.push(id);
    len += n;
  }
  if (cur.length) out.push(cur);
  return out;
}
const inValue = (id: string) => encodeURIComponent(/^[A-Za-z0-9_+/=-]+$/.test(id) ? id : `"${id.replace(/(["\\])/g, "\\$1")}"`);

/** What the closed jobs lists need (sales, their clients, payments and splits) from the sales start on, read the way the old scoreboard reads it. */
async function loadJobs(env: Env, salesStart: string): Promise<Row> {
  const since = fromDay(salesStart);
  const [sales, sold, payments, splitRows] = await Promise.all([
    sbAll<Row>(env, `sbd_sales_activity?select=external_id,salesperson,value,occurred_at&stage=eq.sold&status=eq.active&value=gt.0&occurred_at=gte.${since}&order=occurred_at,external_id`),
    sbAll<Row>(env, `sbd_events?select=external_id,client_id,client_name,client_url,lead_source,returning_customer&stage=eq.sold&status=eq.active&occurred_at=gte.${since}&order=occurred_at,id`),
    sbAll<Row>(env, `sbd_events?select=client_id,value,occurred_at&stage=eq.payment&status=eq.active&occurred_at=gte.${since}&order=occurred_at,id`),
    sbAll<Row>(env, `sbd_sale_splits?select=*&order=external_id,salesperson`),
  ]);
  const clientOf = new Map(sold.map((s) => [String(s.external_id), s.client_id]));
  const own = new Map(sold.map((s) => [String(s.external_id), { client_name: s.client_name, client_url: s.client_url, lead_source: s.lead_source, returning_customer: s.returning_customer }]));
  const ids = [...new Set(sold.map((s) => s.client_id as string).filter(Boolean))];
  const chunks = idChunks(ids);
  if (chunks.length > 18) throw new Error("There are too many clients to read in one go. Tell the developer: the closed jobs list needs to read clients in stages.");
  const parts = await Promise.all(chunks.map(async (c) => {
    const list = c.map(inValue).join(",");
    const [clients, past] = await Promise.all([
      sbAll<Row>(env, `sbd_events?select=client_id,client_name,client_url,lead_source,occurred_at,original_source&stage=eq.lead&client_id=in.(${list})&order=occurred_at,id`),
      // What we hold from before the start: a client who bought then, or only had a quote, is an existing customer.
      sbAll<Row>(env, `sbd_events?select=client_id,stage,value&client_id=in.(${list})&stage=in.(quote,sold)&status=eq.active&occurred_at=lt.${since}&order=occurred_at,id`),
    ]);
    return { clients, past };
  }));
  const clients = parts.flatMap((p) => p.clients);
  const history = new Map<string, { sold: boolean; quoted: boolean }>();
  for (const r of parts.flatMap((p) => p.past)) {
    if (!history.has(r.client_id)) history.set(r.client_id, { sold: false, quoted: false });
    const h = history.get(r.client_id)!;
    if (r.stage === "sold" && Number(r.value) > 0) h.sold = true;
    else if (r.stage === "quote") h.quoted = true;
  }
  return { history, sales: (mergeShortNames(sales) as Row[]).map((s) => ({ ...s, external_id: String(s.external_id) })), clientOf, own, splits: splitsByQuote(splitRows), payments, clients };
}

/**
 * Every job each salesperson closed, for each period the screen offers (this week, this month, in season, out of season, year to date),
 * the shared sales report and everyone who has sold. `data` is what loadJobs returns. Pure.
 */
export function jobsData(data: Row, { today, salesStart, inSeasonStart = null, dayOf }: { today: string; salesStart: string; inSeasonStart?: string | null; dayOf: (iso: string) => string }) {
  const split = seasonSplit(salesStart, today, inSeasonStart as never);
  const spans: Record<string, [string | null, string | null]> = { week: [mondayOf(today), null], month: [`${today.slice(0, 7)}-01`, null], inseason: [split.inn.from, null], offseason: [null, split.out.to], season: [null, null] };
  const ranges: Record<string, Row[]> = {};
  for (const [k, [from, to]] of Object.entries(spans)) {
    ranges[k] = (closedJobs({ ...data, dayOf, from, to, newSince: salesStart }) as Row[]).map((p) => ({ ...p, count: Math.round(p.jobs.reduce((a: number, j: Row) => a + j.share, 0) * 10) / 10 }));
  }
  const names = [...new Set((data.sales as Row[]).map((x) => String(x.salesperson ?? "").trim()).filter(Boolean))].sort();
  return { today, salesStart, ranges, shared: splitReport({ ...data, dayOf }) as Row[], names };
}

/**
 * The two rows that record a shared sale: the Jobber salesperson keeps the rest, the partner gets their share, given as a percent or a
 * dollar amount (kept as a share to four decimals). Throws in plain words when the share cannot be saved. Pure.
 */
export function splitRows(e: Row): { external_id: string; salesperson: string; share: number }[] {
  const id = String(e.id ?? "").trim(), seller = String(e.seller ?? "").trim(), partner = String(e.partner ?? "").trim();
  const full = Number(e.full) || 0;
  const usd = e.mode === "usd";
  const amount = Number(String(e.usd ?? "").replace(/[$,\s]/g, ""));
  const share = usd ? (full > 0 ? Math.round((amount / full) * 10000) / 10000 : NaN) : Number(e.pct) / 100;
  if (!id || !seller) throw new Error("That sale could not be found. Reload and try again.");
  if (!partner || partner === seller) throw new Error("Pick who it is shared with.");
  if (usd && !(full > 0)) throw new Error("This sale has no amount to split in dollars. Use a percent.");
  if (usd && !(amount > 0 && amount < full)) throw new Error(`Their share must be more than $0 and less than the sale total of $${Math.round(full).toLocaleString("en-US")}.`);
  if (!usd && !(share >= 0.01 && share <= 0.99)) throw new Error("Their share must be between 1 and 99%.");
  if (!(share > 0 && share < 1)) throw new Error("That share is too small or too large to save.");
  return [{ external_id: id, salesperson: seller, share: Math.round((1 - share) * 10000) / 10000 }, { external_id: id, salesperson: partner, share }];
}

// ---- the rep scoreboard -----------------------------------------------------------------------------

const PACE: Record<string, string> = { ahead: "good", reached: "good", on: "good", close: "warn", behind: "bad" };

/**
 * The sales team's own page: the team's week, each person against their weekly target, progress toward commission as a share only,
 * and each person's weeks and totals. No pay and no dollar amounts for any one person on the shared parts. Pure.
 */
export function repData({ rows, salesRows, comp, settings, plan, today }: { rows: Row[]; salesRows: Row[]; comp: Comp; settings: Row; plan: Row | null; today: string }) {
  const d = salesPageData({ rows, salesRows, comp, settings, plan, today });
  const salesFrom = settings.sales_start || settings.season_start;
  const split = seasonSplit(salesFrom, today, settings.season_start);
  const people: Row[] = (d.people as Row[]).map((p) => {
    const c = p.cycle;
    return { ...p, cycle: c ? { ...c, tone: c.unlocked ? "good" : c.pct >= c.expected * 0.95 ? "good" : c.pct >= c.expected * 0.75 ? "warn" : "bad" } : null };
  });
  const withCycle = people.filter((p) => p.cycle);
  const mine: Record<string, Row> = {};
  for (const n of d.names as string[]) mine[n] = { weeks: weeksFor(salesRows, n, salesFrom, today), totals: totalsFor(salesRows, n, split) };
  return {
    today, team: { ...d.team, tone: PACE[d.team.pace.key] ?? null }, people, quotesTarget: d.quotesTarget, names: d.names, weekShare: d.weekShare, mine,
    // 'none' no reps on commission, 'first' commission from the first dollar (nothing to unlock), 'cycle' a threshold to fill.
    commission: !withCycle.length ? "none" : withCycle.every((p) => p.cycle.unlocked && p.cycle.pct === 0) ? "first" : "cycle",
    rates: { company: num(comp.comp.company_rate), self: num(comp.comp.self_rate) },
  };
}

// ---- endpoints --------------------------------------------------------------------------------------

async function settingsOf(env: Env): Promise<{ cfg: Record<string, any>; settings: Row; day: string; salesStart: string }> {
  const cfg = await cfgAll(env);
  const settings = cfg.settings as Row | undefined;
  if (!settings) throw new Error("The scoreboard's goals and settings have not been copied in yet.");
  return { cfg, settings, day: todayNow(), salesStart: String(settings.sales_start || settings.season_start) };
}

export const handlers: Record<string, Handler> = {
  /** Leaderboard, the sales team table with pay, pay statements, the weekly review and the forms for the agreement. */
  team: async (env) => {
    const { cfg, settings, day, salesStart } = await settingsOf(env);
    const [comp, daily] = await Promise.all([
      loadComp(env, cfg, day),
      sbAll<Row>(env, `sbd_sales_daily?select=*&date=gte.${shiftYear(day, -1)}&order=date,salesperson`),
    ]);
    const rows = mergeShortNames(daily) as Row[];
    const plan = (cfg.kpi_plan ?? null) as Row | null;
    return {
      today: day, salesStart,
      leaderboard: leaderboardData({ rows, today: day, seasonStart: salesStart, inSeasonStart: settings.season_start, plan, people: comp.team, comp }),
      table: teamTable({ rows, settings, comp, today: day }),
      statements: Object.values(comp.byPerson).map(statementView),
      review: reviewData({ rows, team: comp.team, settings, today: day }),
      edit: {
        terms: compToForm(comp.comp),
        people: comp.people.map((p, i) => ({ was: i, wasName: String(p.name ?? ""), name: String(p.name ?? ""), start: p.start_date ?? "", end: p.end_date ?? "", on: p.on_agreement !== false })),
        pay: cfg.sales_pay ? { base_monthly: String(num(cfg.sales_pay.base_monthly)), commission_rate: String(Math.round(num(cfg.sales_pay.commission_rate) * 10000) / 100), paid_people: String(cfg.sales_pay.paid_people ?? ""), pay_start: cfg.sales_pay.pay_start ?? "" } : null,
      },
    };
  },

  /** Closed jobs by salesperson for every period, the shared sales, and who can share a sale. */
  jobs: async (env) => {
    const { settings, day, salesStart } = await settingsOf(env);
    return jobsData(await loadJobs(env, salesStart), { today: day, salesStart, inSeasonStart: settings.season_start, dayOf: dayMemo() });
  },

  /** The rep scoreboard. */
  rep: async (env) => {
    const { cfg, settings, day, salesStart } = await settingsOf(env);
    const [comp, daily, totals] = await Promise.all([
      loadComp(env, cfg, day),
      sbAll<Row>(env, `sbd_sales_daily?select=*&date=gte.${salesStart}&order=date,salesperson`),
      sbAll<Row>(env, `sbd_daily_totals?select=*&date=gte.${mondayOf(day)}&order=date`),
    ]);
    return repData({ rows: totals, salesRows: mergeShortNames(daily) as Row[], comp, settings, plan: (cfg.kpi_plan ?? null) as Row | null, today: day });
  },

  /** Share a sale between two people (or change how it is shared). POST { id, seller, partner, mode: 'pct' | 'usd', pct, usd, full }. */
  split: async (env, req) => {
    if (req.method !== "POST") throw new Error("Send the split as a POST.");
    const rows = splitRows(await body(req));
    await sb(env, "DELETE", `sbd_sale_splits?external_id=eq.${encodeURIComponent(rows[0].external_id)}`, undefined, "return=minimal");
    await sb(env, "POST", "sbd_sale_splits", rows, "return=minimal");
    return { ok: true, rows };
  },

  /** Stop sharing a sale. POST { id }. */
  unsplit: async (env, req) => {
    if (req.method !== "POST") throw new Error("Send it as a POST.");
    const id = String((await body(req)).id ?? "").trim();
    if (!id) throw new Error("That sale could not be found. Reload and try again.");
    await sb(env, "DELETE", `sbd_sale_splits?external_id=eq.${encodeURIComponent(id)}`, undefined, "return=minimal");
    return { ok: true };
  },

  /** Save the agreement's terms and who is on the sales team. POST { terms, people }. */
  comp: async (env, req) => {
    if (req.method !== "POST") throw new Error("Send it as a POST.");
    const b = await body(req);
    const patch = compPatch((b.terms ?? {}) as Row);
    const [oldComp, oldPeople] = await Promise.all([cfgGet<Row>(env, "sales_comp", {}), cfgGet<Row[]>(env, "sales_people", [])]);
    const people = peopleSave(peopleOf(oldPeople), Array.isArray(b.people) ? b.people : []);
    await cfgSet(env, "sales_comp", { ...oldComp, ...patch });
    await cfgSet(env, "sales_people", people);
    return { ok: true };
  },

  /** Save the older base pay settings (the old sales_pay table). POST { base_monthly, commission_rate (percent), paid_people, pay_start }. */
  pay: async (env, req) => {
    if (req.method !== "POST") throw new Error("Send it as a POST.");
    const patch = payPatch(await body(req));
    await cfgSet(env, "sales_pay", { ...(await cfgGet<Row>(env, "sales_pay", {})), ...patch });
    return { ok: true };
  },
};
