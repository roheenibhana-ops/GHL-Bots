/** The KPIs, Trends and Christmas vs permanent pages of the old scoreboard, worked out with its own maths. */
import type { Handler, Row } from "./data";
import { body, cfgAll, cfgSet, dailyRows, dayOf, events, fromDay, sbAll, today as todayLA } from "./data";
import { DEFAULT_PLAN, leadsBySource, planNumbers, planShare, sourcesFromBudget, weeklyPlan } from "./kpi";
import { payLine, tone } from "./sales";
import { mergeShortNames } from "./names";
import { computeScoreboard } from "./scoreboard";
import { daysBetween, prettyDate, shortDate } from "./dates";
import { addDays, closeRateByWeek, costPerLeadByWeek, cumulativeByDay, laborMarginByWeek, shiftYear, weeklyTotals, withBooks } from "./trends";
import { productReport } from "./productReport";
import { seasonSplit } from "./seasons";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const bySort = (list: unknown): Row[] => (Array.isArray(list) ? [...list] : []).sort((a, b) => (Number(a?.sort) || 0) - (Number(b?.sort) || 0));

// ---- KPIs -----------------------------------------------------------------------------------------------------------

export type PlanForm = { start_date: string; weeks: string; revenue_target: string; avg_ticket: string; rep_goal: string; lead_to_appt: string; appt_to_quote: string; quote_to_sold: string; source_mix: { name: string; share: string }[] };

/** A saved plan as the text the inputs show (percentages as whole numbers). The old KPIs page's toForm. */
export function toForm(p: Row): PlanForm {
  return {
    start_date: p.start_date, weeks: String(p.weeks), revenue_target: String(Number(p.revenue_target)), avg_ticket: String(Number(p.avg_ticket)), rep_goal: String(Number(p.rep_goal)),
    lead_to_appt: String(Math.round(Number(p.lead_to_appt) * 100)), appt_to_quote: String(Math.round(Number(p.appt_to_quote) * 100)), quote_to_sold: String(Math.round(Number(p.quote_to_sold) * 100)),
    source_mix: (p.source_mix ?? []).map((s: Row) => ({ name: s.name, share: String(s.share) })),
  };
}

/** What was typed, as a plan. The old KPIs page's fromForm, with the same limits. */
export function fromForm(f: PlanForm) {
  const rate = (v: string) => Math.min(1, Math.max(0.01, (parseFloat(v) || 1) / 100));
  return {
    start_date: f.start_date, weeks: Math.max(1, parseFloat(f.weeks) || 1), revenue_target: parseFloat(f.revenue_target) || 0, avg_ticket: parseFloat(f.avg_ticket) || 1, rep_goal: parseFloat(f.rep_goal) || 0,
    lead_to_appt: rate(f.lead_to_appt), appt_to_quote: rate(f.appt_to_quote), quote_to_sold: rate(f.quote_to_sold),
    source_mix: (f.source_mix ?? []).filter((s) => String(s.name ?? "").trim()).map((s) => ({ name: String(s.name).trim(), share: parseFloat(s.share) || 0 })),
  };
}

/** Tidies whatever the browser sent into a form of strings. */
export function asForm(x: Row): PlanForm {
  const s = (v: unknown) => (v == null ? "" : String(v));
  return {
    start_date: s(x.start_date), weeks: s(x.weeks), revenue_target: s(x.revenue_target), avg_ticket: s(x.avg_ticket), rep_goal: s(x.rep_goal),
    lead_to_appt: s(x.lead_to_appt), appt_to_quote: s(x.appt_to_quote), quote_to_sold: s(x.quote_to_sold),
    source_mix: (Array.isArray(x.source_mix) ? x.source_mix : []).map((m: Row) => ({ name: s(m?.name), share: s(m?.share) })),
  };
}

/** The form to show: the saved plan (or what is being typed), with the lead sources taken from the marketing budget's channels when there are any. */
export function planForm(saved: Row | null, draft: PlanForm | null, budgetRows: Row[]): PlanForm {
  const form = draft ?? toForm({ ...DEFAULT_PLAN, ...(saved ?? {}) });
  if (!budgetRows.length) return form;
  const next = sourcesFromBudget(budgetRows.map((b) => String(b.channel ?? "")), form.source_mix) as { name: string; share: number }[];
  return { ...form, source_mix: next.map((x) => ({ name: x.name, share: String(x.share) })) };
}

/** The bar colour on "How we're tracking": against the share of the plan that has gone by. */
const barTone = (value: number, pace: number) => (value >= pace * 0.95 ? "green" : value >= pace * 0.75 ? "orange" : "red");
const sinceMs = (day: string) => Date.parse(`${day}T00:00:00-08:00`);

/**
 * Everything the KPIs page shows. `rows` are the daily totals, `sold` the per person daily sales, `leads` the lead rows
 * ({ lead_source, occurred_at }) going back to the earlier of the plan start and the season start, `appts` the days appointments were booked for.
 */
export function kpiPage(inp: { saved: Row | null; draft?: PlanForm | null; people: Row[]; budgetRows: Row[]; rows: Row[]; sold: Row[]; leads: Row[]; appts: string[]; today: string; seasonStart: string; actuals: { closeRate: number; avgJob: number } }) {
  const { today, rows, seasonStart } = inp;
  const form = planForm(inp.saved, inp.draft ?? null, inp.budgetRows);
  const live = fromForm(form);
  const people = inp.people.filter((p) => !p.end_date || p.end_date >= today);
  const repCount = people.length || 3;
  const nums = planNumbers(live, repCount);
  const share: number = planShare(live, today);
  const names = live.source_mix.map((x) => x.name);
  const planLeads = inp.leads.filter((l) => Date.parse(l.occurred_at) >= sinceMs(live.start_date));
  const seasonLeads = inp.leads.filter((l) => Date.parse(l.occurred_at) >= sinceMs(seasonStart));
  const bySrc = leadsBySource(planLeads, names);
  const seasonSrc = leadsBySource(seasonLeads, names);
  const budgetOf = (name: string) => Number(inp.budgetRows.find((b) => String(b.channel ?? "").trim().toLowerCase() === name.trim().toLowerCase())?.amount ?? 0);
  const wk = nums.teamPerWeek;
  const sold = (mergeShortNames(inp.sold) as Row[]).filter((r) => r.date >= live.start_date);

  const sources = form.source_mix.map((s, i) => {
    const row = nums.sources[i] as Row | undefined;
    const actual = bySrc.by[s.name] ?? 0;
    const budget = budgetOf(s.name);
    return {
      name: s.name, share: s.share, leads: row ? row.leads : null, leadsPerWeek: row ? row.leadsPerWeek : null, planToDate: row ? row.leads * share : null,
      actual, tone: tone(actual, row ? row.leads * share : 0) ?? "green", season: seasonSrc.by[s.name] ?? 0, jobs: row ? row.jobs : null, revenue: row ? row.revenue : null,
      budget, budgetPerLead: row && row.leads > 0 && budget > 0 ? budget / row.leads : null,
    };
  });
  const weeks = (weeklyPlan(live, nums, rows, inp.appts, today) as Row[]).map((w) => {
    const cell = (actual: number, plan: number) => ({ actual, plan, tone: tone(actual, plan, w.share) ?? "green" });
    return { week: w.week, start: w.start, end: w.end, leads: cell(w.leads, wk.leads), appts: cell(w.appts, wk.appts), quotes: cell(w.quotes, wk.quotes), jobs: cell(w.jobs, wk.jobs), revenue: cell(w.revenue, wk.revenue) };
  });
  const teamSold = rows.filter((r) => r.date >= live.start_date && r.date <= today).reduce((a, r) => a + Number(r.revenue_sold), 0);
  const track = (name: string, soldSoFar: number, goal: number) => ({ name, sold: soldSoFar, goal, pct: soldSoFar / (goal || 1), pace: goal * share, tone: barTone(soldSoFar / (goal || 1), share) });
  return {
    ready: true, today, form, plan: live, hasSaved: !!inp.saved, start: live.start_date, end: nums.endDate as string, weeks: Math.round(nums.weeks * 10) / 10,
    nums: { team: nums.team, rep: nums.rep, teamPerWeek: nums.teamPerWeek, teamPerDay: nums.teamPerDay, teamPerCalDay: nums.teamPerCalDay, repPerWeek: nums.repPerWeek, repPerDay: nums.repPerDay, repPerCalDay: nums.repPerCalDay, mixTotal: nums.mixTotal, repCount, repsTotal: nums.repsTotal, gap: nums.gap, gapShare: nums.repsTotal / (live.revenue_target || 1), endToEnd: nums.endToEnd },
    share, sources,
    unmatched: { plan: bySrc.notSet + bySrc.other, season: seasonSrc.notSet + seasonSrc.other, seasonNotSet: seasonSrc.notSet, seasonOther: seasonSrc.other },
    weekRows: weeks,
    tracking: { team: track("Team", teamSold, live.revenue_target), reps: people.map((line) => track(String(line.name), sold.filter((r) => r.date <= today && payLine(r.salesperson, [line])).reduce((a, r) => a + Number(r.revenue_sold), 0), live.rep_goal)) },
    actuals: inp.actuals,
  };
}

/** Stops a plan the old scoreboard's database would have refused. */
export function checkPlan(form: PlanForm): void {
  if (!DAY.test(form.start_date) || Number.isNaN(Date.parse(`${form.start_date}T00:00:00Z`))) throw new Error("Pick the day the plan starts.");
  const weeks = parseFloat(form.weeks);
  if (weeks > 52) throw new Error("Weeks must be between 1 and 52.");
  if (parseFloat(form.revenue_target) < 0 || parseFloat(form.rep_goal) < 0) throw new Error("The targets cannot be below zero.");
  if (parseFloat(form.avg_ticket) < 0) throw new Error("The average ticket cannot be below zero.");
}

// ---- Trends ---------------------------------------------------------------------------------------------------------

type Series = { key: string; label: string; color: string; values: (number | null)[]; endLabel?: boolean };
const pct0 = (v: number) => Math.round(v * 100) + "%";

/** Every chart on the Trends page, as ready series. The same sums as the old Trends page. */
export function trendsPage(settings: Row, rows: Row[], today: string, marketing: Row[], books: Row[]) {
  const start: string = settings.season_start;
  const end: string = settings.season_end;
  const prevStart: string = shiftYear(start, -1);
  const prevEnd: string = shiftYear(end, -1);
  const days: number = daysBetween(start, end) + 1;
  const asOf = today < end ? today : end;

  const thisSeason: (number | null)[] = cumulativeByDay(rows, start, end, "revenue_installed", asOf as never);
  const lastSeason: (number | null)[] = cumulativeByDay(withBooks(rows, books, prevStart, prevEnd), prevStart, prevEnd, "revenue_installed");
  const dayX = Array.from({ length: days }, (_, i) => `Day ${i + 1}, ${shortDate(addDays(start, i))}`);
  const dayTicks: { i: number; label: string }[] = [];
  for (let i = 0; i < days; i += 28) dayTicks.push({ i, label: shortDate(addDays(start, i)) });
  dayTicks.push({ i: days - 1, label: shortDate(end) });
  const offset = Math.min(days - 1, Math.max(0, daysBetween(start, asOf)));

  let lastSold = 0;
  let lastSoldJobs = 0;
  for (const d of rows) if (d.date >= prevStart && d.date <= prevEnd) { lastSold += Number(d.revenue_sold) || 0; lastSoldJobs += Number(d.jobs_sold) || 0; }
  const weeks: Row[] = weeklyTotals(rows, start, today);
  const weekX = weeks.map((w) => `Week of ${prettyDate(w.week)}`);
  const step = Math.max(1, Math.ceil(weeks.length / 6));
  const weekTicks = weeks.map((w, i) => ({ i, label: shortDate(w.week) as string })).filter((_, i) => i % step === 0);
  const close: (number | null)[] = closeRateByWeek(weeks);
  const goal = Number(settings.close_rate_goal) || 0;
  const cpl: (number | null)[] = costPerLeadByWeek(weeks, marketing);
  const lm: { labor: number | null; margin: number | null }[] = laborMarginByWeek(weeks);
  const laborTarget = Number(settings.labor_rate_target) || 0;
  const nowThis = thisSeason[offset] ?? 0;
  const nowLast = lastSeason[offset] ?? 0;
  const noMaterials = weeks.every((w) => w.materials === 0 && w.expenses === 0);

  const chart = (key: string, title: string, type: "line" | "bar", fmt: "moneyc" | "money" | "count" | "pct", series: Series[], note: string, more: { empty?: string | null; ref?: { value: number; label: string; left?: boolean } | null; x?: string[]; ticks?: { i: number; label: string }[] } = {}) =>
    ({ key, title, type, fmt, series, note, empty: more.empty ?? null, ref: more.ref ?? null, x: more.x ?? weekX, ticks: more.ticks ?? weekTicks });
  const charts = [
    chart("season", "Revenue completed, this season vs last", "line", "moneyc", [
      { key: "this", label: "This season", color: "blue", values: thisSeason, endLabel: true },
      { key: "last", label: "Last season", color: "mute", values: lastSeason },
    ], "Last season uses the books where entered, otherwise Jobber.", { x: dayX, ticks: dayTicks }),
    chart("money", "Weekly revenue, sold and completed", "bar", "moneyc", [
      { key: "sold", label: "Sold", color: "warn", values: weeks.map((w) => w.revSold) },
      { key: "done", label: "Completed", color: "blue", values: weeks.map((w) => w.revInst) },
    ], ""),
    chart("funnel", "Weekly new clients, quotes and jobs sold", "line", "count", [
      { key: "leads", label: "New clients", color: "warn", values: weeks.map((w) => w.leads) },
      { key: "quotes", label: "Quotes sent", color: "blue", values: weeks.map((w) => w.quotes) },
      { key: "sold", label: "Jobs sold", color: "brand", values: weeks.map((w) => w.sold) },
    ], "New clients are people added to Jobber that week."),
    chart("close", "Close rate, season to date", "line", "pct", [{ key: "close", label: "Close rate, season to date", color: "blue", values: close, endLabel: true }],
      `Jobs sold divided by quotes sent, as of each week. Goal ${pct0(goal)}.`, { ref: goal ? { value: goal, label: `Goal ${pct0(goal)}` } : null }),
    chart("pay", "Payments received by week", "bar", "moneyc", [{ key: "pay", label: "Payments received", color: "blue", values: weeks.map((w) => w.payments) }],
      "By the day each payment was entered in Jobber.", { empty: weeks.some((w) => w.payments > 0) ? null : "No payments recorded this season yet." }),
    chart("cpl", "Cost per new client by week", "line", "money", [{ key: "cpl", label: "Cost per new client", color: "blue", values: cpl, endLabel: true }],
      "That week's marketing spend divided by that week's new clients.", { empty: cpl.some((v) => v != null) ? null : "Needs a week of marketing spend." }),
    chart("lm", "Margin and labor rate by week", "line", "pct", [
      { key: "margin", label: "Margin", color: "blue", values: lm.map((v) => v.margin) },
      { key: "labor", label: "Labor rate", color: "warn", values: lm.map((v) => v.labor) },
    ], `Only jobs with timesheets or costs. ${noMaterials ? "No materials or expenses in Jobber yet, so margin is after labor only." : "Margin is after labor, materials and expenses."}`,
    { empty: lm.some((v) => v.margin != null) ? null : "Not tracked yet. Needs completed jobs with timesheets and a labor rate per hour in the settings.", ref: laborTarget ? { value: laborTarget, label: `Labor target ${pct0(laborTarget)}`, left: true } : null }),
    chart("ret", "Jobs sold, new vs returning clients", "bar", "count", [
      { key: "new", label: "New clients", color: "blue", values: weeks.map((w) => Math.max(0, w.soldKnown - w.soldReturning)) },
      { key: "ret", label: "Returning clients", color: "warn", values: weeks.map((w) => w.soldReturning) },
    ], `Returning means the client already had a job before ${shortDate(start)}.`, { empty: weeks.some((w) => w.soldKnown > 0) ? null : "Shown once each client's job history has been checked." }),
  ];
  return { ready: true, today, start, end, prevStart, prevEnd, asOf, nowThis, nowLast, ahead: nowThis - nowLast, lastSold, lastSoldJobs, booksMonths: (books ?? []).filter((m) => m.revenue_completed != null && m.revenue_completed !== "").length, charts };
}

// ---- Christmas vs permanent -----------------------------------------------------------------------------------------

/** The Christmas against permanent table for each of the three periods the old page offers. */
export function productsPage(inp: { leads: Row[]; sold: Row[]; sales: Row[]; salesFrom: string; seasonStart: string | null; today: string }) {
  const split = seasonSplit(inp.salesFrom, inp.today, inp.seasonStart as never);
  const soldProduct = new Map(inp.sold.filter((x) => x.product).map((x) => [String(x.external_id), x.product]));
  const data = { sales: inp.sales.map((s) => ({ ...s, external_id: String(s.external_id) })), clientOf: new Map(inp.sold.map((s) => [String(s.external_id), s.client_id])) };
  const spans: [string, string, { from: string; to: string | null }][] = [
    ["inseason", "In season", { from: split.inn.from, to: null }],
    ["year", "Year to date", { from: inp.salesFrom, to: null }],
    ["offseason", "Out of season", { from: split.out.from, to: split.out.to }],
  ];
  return {
    ready: true, today: inp.today,
    ranges: spans.map(([key, label, span]) => {
      const rep = productReport({ leads: inp.leads, soldProduct, data, dayOf, from: span.from, to: span.to as never });
      return { key, label, from: span.from, to: span.to ?? inp.today, rows: rep.rows as Row[], totals: { ...rep.totals, avgJob: rep.totals.sold ? rep.totals.revenue / rep.totals.sold : null } };
    }),
  };
}

// ---- endpoints ------------------------------------------------------------------------------------------------------

const NOT_READY = { ready: false, why: "The scoreboard's goals and settings have not been copied in yet." };

/** Endpoints under /admin/dash/sbd/kpis/<name>. */
export const handlers: Record<string, Handler> = {
  /** GET: the KPIs page. POST { form }: the page for what is being typed, nothing saved. POST { form, save: true }: saves the plan. */
  plan: async (env, req) => {
    const today = todayLA();
    const cfg = await cfgAll(env);
    const settings = cfg.settings as Row | undefined;
    if (!settings) return NOT_READY;
    const budgetRows = bySort(cfg.marketing_budget);
    let saved = (cfg.kpi_plan ?? null) as Row | null;
    let draft: PlanForm | null = null;
    if (req.method === "POST") {
      const b = await body<{ form?: Row; save?: boolean }>(req);
      if (!b.form) throw new Error("No plan was sent.");
      draft = planForm(saved, asForm(b.form), budgetRows);
      checkPlan(draft);
      if (b.save) { saved = fromForm(draft); await cfgSet(env, "kpi_plan", saved); draft = null; }
    }
    const start = fromForm(planForm(saved, draft, budgetRows)).start_date;
    if (!DAY.test(start)) throw new Error("The saved plan has no start date. Pick one and save.");
    const seasonStart = String(settings.season_start);
    const first = start < seasonStart ? start : seasonStart;
    const rows = await dailyRows(env, today);
    const sold = await sbAll<Row>(env, `sbd_sales_daily?select=*&date=gte.${start}&order=date`);
    const leads = await events(env, "lead_source,occurred_at", `stage=eq.lead&occurred_at=gte.${fromDay(first)}`);
    const appts = await events(env, "appointment_at", `stage=eq.request&appointment_at=not.is.null&appointment_at=gte.${fromDay(start)}`);
    const score = computeScoreboard(settings, rows, today, (cfg.marketing_spend ?? []) as never, (cfg.payroll_labor ?? []) as never);
    return kpiPage({ saved, draft, people: bySort(cfg.sales_people), budgetRows, rows, sold, leads, appts: appts.map((r) => dayOf(r.appointment_at)), today, seasonStart, actuals: { closeRate: score.close.rate, avgJob: score.avgJob.value } });
  },

  /** New clients since the season started that have no lead source in Jobber, newest first. */
  missing: async (env) => {
    const settings = (await cfgAll(env)).settings as Row | undefined;
    if (!settings) return NOT_READY;
    const list = await sbAll<Row>(env, `sbd_events?select=client_name,client_url,occurred_at,external_id&stage=eq.lead&status=eq.active&or=(lead_source.is.null,lead_source.eq.)&occurred_at=gte.${fromDay(String(settings.season_start))}&order=occurred_at.desc`);
    return { ready: true, list: list.map((c) => ({ name: c.client_name || "", url: c.client_url || "", day: dayOf(c.occurred_at), id: c.external_id })) };
  },

  /** The Trends page: this season against last, and the season week by week. */
  trends: async (env) => {
    const today = todayLA();
    const cfg = await cfgAll(env);
    const settings = cfg.settings as Row | undefined;
    if (!settings) return NOT_READY;
    const marketing = (Array.isArray(cfg.marketing_spend) ? [...cfg.marketing_spend] : []).sort((a: Row, b: Row) => (String(a.week_start) < String(b.week_start) ? -1 : 1));
    return trendsPage(settings, await dailyRows(env, today), today, marketing, Array.isArray(cfg.last_season) ? cfg.last_season : []);
  },

  /** Christmas against permanent lights, from the product saved on each lead and sale. */
  products: async (env) => {
    const today = todayLA();
    const settings = (await cfgAll(env)).settings as Row | undefined;
    const salesFrom = settings ? String(settings.sales_start || settings.season_start || "") : "";
    if (!settings || !DAY.test(salesFrom)) return NOT_READY;
    const since = fromDay(salesFrom);
    const leads = await events(env, "client_id,product,occurred_at", `stage=eq.lead&status=eq.active&occurred_at=gte.${since}`);
    const sold = await events(env, "external_id,client_id,product", `stage=eq.sold&status=eq.active&occurred_at=gte.${since}`);
    const sales = await sbAll<Row>(env, `sbd_sales_activity?select=external_id,salesperson,value,occurred_at&stage=eq.sold&status=eq.active&value=gt.0&occurred_at=gte.${since}&order=occurred_at`);
    return productsPage({ leads, sold, sales, salesFrom, seasonStart: settings.season_start ? String(settings.season_start) : null, today });
  },
};
