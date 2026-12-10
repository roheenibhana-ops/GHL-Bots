/** Forecast, Goals and Settings for the scoreboard pages. Endpoints under /admin/dash/sbd/plan/<name>. */
import type { Env } from "../types";
import { type Handler, type Row, today, cfgAll, cfgGet, cfgSet, dailyRows, events, fromDay, dayOf, body, sbAll } from "./data";
import { computeScoreboard } from "./scoreboard";
import { jobTime } from "./jobtime";
import { mergeShortNames } from "./names";
import { daysBetween, mondayOf } from "./dates";
import { seasonSplit } from "./seasons";
import * as forecastLib from "./forecast";
import * as orgGoalsLib from "./orgGoals";
import * as warehouseLib from "./warehouse";
import * as salesLib from "./sales";
import * as slipsLib from "./slips";
import * as channelLib from "./channelReport";
import * as tagLib from "./tagRules";

// The copied files are plain JavaScript, so they are used untyped here.
const F: any = forecastLib, OG: any = orgGoalsLib, WH: any = warehouseLib, SL: any = salesLib, SP: any = slipsLib, CH: any = channelLib, TG: any = tagLib;
const score = computeScoreboard as any, jt = jobTime as any, split = seasonSplit as any;

type Any = Record<string, any>;

// ---- checking what was typed ------------------------------------------------------------------------

/** A real calendar day written YYYY-MM-DD. */
export function isDay(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}
const blank = (v: unknown) => v == null || String(v).trim() === "";

/** A number someone typed ("1,200", "$45", 12). Empty gives `empty`. Anything that is not a number is refused, never read as zero. */
export function numberOf(v: unknown, label: string, o: { min?: number | null; max?: number; int?: boolean; empty?: number | null | "" } = {}): any {
  if (blank(v)) return o.empty === undefined ? 0 : o.empty;
  const x = Number(String(v).replace(/[$,\s]/g, ""));
  if (!Number.isFinite(x)) throw new Error(`${label} must be a number.`);
  const min = o.min === undefined ? 0 : o.min;
  if (min != null && x < min) throw new Error(`${label} cannot be below ${min}.`);
  if (o.max != null && x > o.max) throw new Error(`${label} cannot be above ${o.max}.`);
  if (o.int && !Number.isInteger(x)) throw new Error(`${label} must be a whole number.`);
  return x;
}
/** A day someone typed. Empty gives null, or is refused when the day is needed. */
export function dayOrNull(v: unknown, label: string, required = false): string | null {
  if (blank(v)) { if (required) throw new Error(`${label} needs a date.`); return null; }
  const s = String(v).trim();
  if (!isDay(s)) throw new Error(`${label} is not a real date.`);
  return s;
}
const newId = (): string => crypto.randomUUID();
const list = (v: unknown): Any[] => (Array.isArray(v) ? (v as Any[]) : []);

// ---- Forecast ---------------------------------------------------------------------------------------

export const KINDS = ["Permanent", "Bistro & patio", "Events"];
// Used until a kind has 3 or more sold jobs with product tags, or a figure is typed: the estimate of an average permanent job.
const FALLBACK_AVG: Record<string, number> = { Permanent: 3500 };
export const DEFAULT_PLAN: Any = {
  target: 3000000, seasonal: "", months: 6, startMonth: 1, spread: "level", perMonth: 45, crews: 2, workDays: 21, sizes: F.DEFAULT_SIZES,
  ov: { 0: 0 }, mix: { Permanent: 100, "Bistro & patio": 0, Events: 0 }, avg: { Permanent: "", "Bistro & patio": "", Events: "" },
};

/** What is saved in settings.forecast_plan (text holding JSON, as the old scoreboard writes it), or null. */
export function savedForecast(settings: Any | null | undefined): Any | null {
  try {
    const raw = settings?.forecast_plan;
    const v = typeof raw === "string" ? JSON.parse(raw || "null") : raw ?? null;
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch { return null; }
}

/** Sold jobs of each off season kind, from the product tags on sold quotes. */
export function productStats(sold: { product?: string | null; value?: number | string | null }[]): Record<string, { jobs: number; rev: number; values: number[] }> {
  const by: Record<string, { jobs: number; rev: number; values: number[] }> = {};
  for (const x of sold) {
    const k = String(x.product ?? "");
    if (!KINDS.includes(k) || !(Number(x.value) > 0)) continue;
    const b = by[k] ?? (by[k] = { jobs: 0, rev: 0, values: [] });
    b.jobs++; b.rev += Number(x.value); b.values.push(Number(x.value));
  }
  return by;
}

/** The three cases as typed: a percentage or blank for each box. Names and keys stay the scoreboard's own. */
export function cleanScenarios(input: unknown): Any[] {
  const inp = list(input);
  if (inp.length !== F.DEFAULT_SCENARIOS.length) throw new Error("The forecast needs all three cases.");
  return F.DEFAULT_SCENARIOS.map((d: Any, i: number) => {
    const out: Any = { key: d.key, name: d.name };
    for (const [k, label] of [["leads", "New leads"], ["close", "Close rate"], ["job", "Average job"], ["repeat", "Returning revenue"]]) out[k] = numberOf(inp[i]?.[k], `${label} (${d.name})`, { min: -100, max: 1000, empty: "" });
    return out;
  });
}

/** The goal planner's boxes as typed. A blank box stays blank, the way the old scoreboard keeps it. */
export function cleanPlan(input: unknown, current: Any = DEFAULT_PLAN): Any {
  const p = { ...DEFAULT_PLAN, ...current, ...((input && typeof input === "object" ? input : {}) as Any) };
  const n = (v: unknown, label: string, o: Any = {}) => numberOf(v, label, { empty: "", ...o });
  const out: Any = {
    target: n(p.target, "Revenue goal"), seasonal: current.seasonal ?? "", months: n(p.months, "Months", { max: 60 }),
    startMonth: numberOf(p.startMonth, "First month", { min: 1, max: 12, int: true, empty: 1 }),
    spread: p.spread === "even" ? "even" : "level", perMonth: n(p.perMonth, "Permanent jobs a month"), crews: n(p.crews, "Crews"), workDays: n(p.workDays, "Working days a month", { max: 31 }),
  };
  const sizes = list(p.sizes).length ? list(p.sizes) : F.DEFAULT_SIZES;
  if (sizes.length > 12) throw new Error("Too many job sizes.");
  out.sizes = sizes.map((x: Any, i: number) => ({ name: String(x?.name ?? "").trim().slice(0, 40), share: n(x?.share, `Share of jobs, size ${i + 1}`), avg: n(x?.avg, `Average price, size ${i + 1}`), days: n(x?.days, `Crew days, size ${i + 1}`) }));
  out.ov = {};
  for (let i = 0; i < 12; i++) if (p.ov && p.ov[i] !== undefined && p.ov[i] !== null && !blank(p.ov[i])) out.ov[i] = numberOf(p.ov[i], `${F.MONTHS[i]} revenue`);
  out.mix = {}; out.avg = {};
  for (const k of KINDS) { out.mix[k] = n(p.mix?.[k], `Share of the gap, ${k}`); out.avg[k] = n(p.avg?.[k], `Average job, ${k}`); }
  return out;
}

/** Growth percentages for the channels table: a number or blank for each channel. */
export function cleanGrowth(input: unknown): Any {
  const out: Any = {};
  for (const [k, v] of Object.entries((input && typeof input === "object" ? input : {}) as Any).slice(0, 40)) out[String(k).slice(0, 80)] = numberOf(v, `Growth, ${k}`, { min: -100, max: 10000, empty: "" });
  return out;
}

/** Everything the Forecast page shows, worked out with the old scoreboard's own forecast maths. Pure. */
export function forecastView(a: { rows: Any[]; today: string; settings: Any; laborRate: number | null; sold: Any[]; saved?: Any | null }): Any {
  const { rows, today, settings, laborRate } = a;
  const saved = a.saved === undefined ? savedForecast(settings) : a.saved;
  const sc: Any[] = Array.isArray(saved?.sc) && saved!.sc.length === F.DEFAULT_SCENARIOS.length ? saved!.sc : F.DEFAULT_SCENARIOS;
  const plan: Any = { ...DEFAULT_PLAN, ...(saved?.plan ?? {}) };
  plan.mix = { ...DEFAULT_PLAN.mix, ...(plan.mix ?? {}) }; plan.avg = { ...DEFAULT_PLAN.avg, ...(plan.avg ?? {}) };
  const found = productStats(a.sold);
  const salesStart = settings.sales_start || settings.season_start;
  const base = F.baseline({ rows, today, salesStart, seasonEnd: settings.season_end });
  const out = sc.map((s) => F.project(base, s, laborRate));
  const avgOf = (k: string): number => (plan.avg[k] !== "" && plan.avg[k] != null ? Number(plan.avg[k]) : found[k]?.jobs >= 3 ? found[k].rev / found[k].jobs : FALLBACK_AVG[k] ?? 0);
  // Christmas and returning revenue in each month: this year's real figure for that month, unless one was typed in for it.
  const thisYear: number[] = F.monthTotals({ rows, today, salesStart, seasonEnd: settings.season_end });
  const ov = plan.ov ?? {};
  const xmasMonths = thisYear.map((t, i) => (ov[i] !== undefined && ov[i] !== "" ? Number(ov[i]) : t));
  const seasonal = xmasMonths.reduce((x, y) => x + y, 0);
  const gp = F.goalPlan({ target: plan.target, seasonal, months: plan.months, closeRate: base.closeRate, mix: KINDS.map((k) => ({ name: k, pct: plan.mix[k], avg: avgOf(k) })) });
  const crew = F.crewPlan({ jobsPerMonth: plan.perMonth, crews: plan.crews, avgJob: avgOf("Permanent"), gap: gp.gap, closeRate: base.closeRate, months: 12 });
  const lv = F.levelMonths({ xmas: xmasMonths, target: plan.target });
  const sizes = plan.sizes?.length ? plan.sizes : F.DEFAULT_SIZES;
  const cd = F.crewDays({ crews: plan.crews, daysPerMonth: plan.workDays ?? 21, sizes, gap: gp.gap, closeRate: base.closeRate });
  const monthly = gp.covered ? [] : F.monthlyPlan(gp, plan.months, Number(plan.startMonth) || 1);
  const used: Any[] = gp.rows.filter((r: Any) => r.pct > 0);
  const level = lv.months.map((mo: Any, i: number) => {
    const jobs: Any = Object.fromEntries(used.map((r) => [r.name, r.avg > 0 ? (mo.add * r.pct / 100) / r.avg : null]));
    const vals = Object.values(jobs) as (number | null)[];
    return { ...mo, typed: ov[i] !== undefined && ov[i] !== "", jobs, leads: base.closeRate > 0 && vals.every((v) => v != null) ? (vals as number[]).reduce((x, y) => x + y, 0) / base.closeRate : null };
  });
  const kinds = KINDS.map((k) => {
    const f = found[k];
    let stats = null;
    if (f?.jobs > 0) {
      const v = [...f.values].sort((x, y) => x - y);
      stats = { jobs: f.jobs, avg: f.rev / f.jobs, mid: v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2, min: v[0], max: v[v.length - 1], tooFew: f.jobs < 3 };
    }
    return { name: k, avg: avgOf(k), stats };
  });
  return {
    today, year: Number(today.slice(0, 4)) + 1, savedForAll: !!saved, sc, plan: { ...plan, sizes }, defaults: { sc: F.DEFAULT_SCENARIOS, sizes: F.DEFAULT_SIZES }, months: F.MONTHS,
    base, laborRate, out, kinds, seasonal, gp, crew, cd, spread: plan.spread === "even" ? "even" : "level", levelTo: lv.level, level, monthly, usedKinds: used.map((r) => r.name),
    evenLeads: gp.rows.every((r: Any) => r.pct === 0 || r.leads != null) ? gp.rows.reduce((x: number, r: Any) => x + (r.leads ?? 0), 0) : null,
  };
}

async function forecastData(env: Env): Promise<{ cfg: Any; settings: Any; day: string; rows: Row[]; view: Any }> {
  const cfg = await cfgAll(env);
  const settings = cfg.settings as Any | undefined;
  if (!settings) throw new Error("The scoreboard's goals and settings have not been copied in yet.");
  const day = today();
  const rows = await dailyRows(env, day);
  const sbd = score(settings, rows, day, cfg.marketing_spend ?? [], cfg.payroll_labor ?? []);
  const salesStart = settings.sales_start || settings.season_start;
  const inKinds = encodeURIComponent(`in.(${KINDS.map((k) => `"${k}"`).join(",")})`);
  const sold = await events(env, "product,value", `stage=eq.sold&status=eq.active&value=gt.0&product=${inKinds}&occurred_at=gte.${fromDay(salesStart)}`);
  return { cfg, settings, day, rows, view: forecastView({ rows, today: day, settings, laborRate: sbd?.labor?.tracked ? sbd.labor.rate : null, sold }) };
}

/** Changes part of what is saved in settings.forecast_plan and leaves the rest of the settings alone. */
async function saveForecast(env: Env, change: (cur: Any) => Any): Promise<void> {
  const settings = await cfgGet<Any | null>(env, "settings", null);
  if (!settings) throw new Error("The scoreboard's goals and settings have not been copied in yet.");
  const cur = savedForecast(settings) ?? {};
  await cfgSet(env, "settings", { ...settings, forecast_plan: JSON.stringify({ ...cur, ...change(cur) }) });
}

// ---- Forecast: where the leads would come from ----------------------------------------------------------

/** The channels table under the forecast: each channel's results this year, grown by the typed percentages, against what the crews need. Pure. */
export function channelsView(a: { leadRows: Any[]; sales: Any[]; sold: Any[]; before: Any[]; budget: Any[]; settings: Any; today: string; period: string; growth?: Any; need: { jobs: number | null; leads: number | null; avgJob: number | null } }): Any {
  const { settings, today } = a;
  const salesFrom: string = settings.sales_start || settings.season_start;
  const since = Date.parse(`${salesFrom}T00:00:00-08:00`);
  const leads = a.leadRows.filter((l) => (l.status ?? "active") === "active" && Date.parse(l.occurred_at) >= since);
  const ids = new Set(a.sold.map((s) => s.client_id).filter(Boolean));
  // What we hold from before the start: a client who bought then, or only had a quote, is an existing customer.
  const history = new Map<string, { sold: boolean; quoted: boolean }>();
  for (const r of a.before) {
    if (!ids.has(r.client_id)) continue;
    const h = history.get(r.client_id) ?? { sold: false, quoted: false };
    if (r.stage === "sold" && Number(r.value) > 0) h.sold = true; else if (r.stage === "quote") h.quoted = true;
    history.set(r.client_id, h);
  }
  const data = {
    history, sales: (mergeShortNames(a.sales) as Any[]).map((s) => ({ ...s, external_id: String(s.external_id) })),
    clientOf: new Map(a.sold.map((s) => [String(s.external_id), s.client_id])),
    own: new Map(a.sold.map((s) => [String(s.external_id), { client_name: s.client_name, client_url: s.client_url, lead_source: s.lead_source, returning_customer: s.returning_customer }])),
    clients: a.leadRows.filter((l) => ids.has(l.client_id)),
  };
  // The quiet months (before the season starts) are when the permanent work has to be found, so they are the default.
  const sp = split(salesFrom, today, settings.season_start);
  const quiet = a.period !== "year" && sp.out.to >= sp.out.from;
  const span = quiet ? { from: sp.out.from, to: sp.out.to } : { from: salesFrom, to: null };
  const rep = CH.channelReport({ leads, data, budget: a.budget, spendMap: CH.parseSpendMap(settings.spend_map), dayOf, from: span.from, to: span.to });
  const months = Math.max(1, ((daysBetween as any)(span.from, span.to ?? today) + 1) / 30.44);
  const growth = { ...F.DEFAULT_GROWTH, ...(a.growth ?? {}) };
  const plan = F.marketingPlan({ channels: rep.channels, months, growth, needJobs: a.need.jobs, needLeads: a.need.leads, avgJob: a.need.avgJob });
  return { period: quiet ? "quiet" : "year", from: span.from, to: span.to ?? today, months, growth, need: a.need, ...plan };
}

async function channelsData(env: Env, period: string): Promise<Any> {
  const f = await forecastData(env);
  const salesFrom: string = f.settings.sales_start || f.settings.season_start;
  const from = fromDay(salesFrom);
  const CAP = 12000;
  // Every client record, oldest first: the ones from this year are the new leads, and the older ones give a returning customer's source.
  const leadRows = await sbAll<Any>(env, "sbd_events?select=client_id,lead_source,occurred_at,status&stage=eq.lead&order=occurred_at,external_id", CAP);
  const sales = await sbAll<Any>(env, `sbd_sales_activity?select=external_id,salesperson,value,occurred_at&stage=eq.sold&status=eq.active&value=gt.0&occurred_at=gte.${from}&order=occurred_at,external_id`);
  const sold = await events(env, "external_id,client_id,client_name,client_url,lead_source,returning_customer", `stage=eq.sold&status=eq.active&occurred_at=gte.${from}`);
  const before = await sbAll<Any>(env, `sbd_events?select=client_id,stage,value&stage=in.(quote,sold)&status=eq.active&occurred_at=lt.${from}&order=occurred_at,external_id`, CAP);
  const view = channelsView({ leadRows, sales, sold, before, budget: list(f.cfg.marketing_budget), settings: f.settings, today: f.day, period, growth: savedForecast(f.settings)?.growth, need: { jobs: f.view.cd.jobsPerMonth, leads: f.view.cd.leadsPerMonth, avgJob: f.view.cd.avgJob } });
  return { ...view, partial: leadRows.length >= CAP || before.length >= CAP };
}

// ---- Goals ------------------------------------------------------------------------------------------

export const UNITS = ["sales", "marketing", "production", "admin"];
const GOAL_KINDS = ["number", "money", "percent"];
const bySort = (a: Any, b: Any) => (Number(a.sort) || 0) - (Number(b.sort) || 0);

/** Slips this month and anyone at or near the escalation limit (the summary the old scoreboard shows). */
export function slipSummary(slips: { employee: string }[], threshold: number): Any {
  const by: Record<string, number> = {};
  for (const r of slips) by[r.employee] = (by[r.employee] ?? 0) + 1;
  return { count: slips.length, threshold, over: Object.entries(by).filter(([, n]) => n >= threshold).map(([n]) => n), near: Object.entries(by).filter(([, n]) => n >= threshold - 2 && n < threshold).map(([n]) => n) };
}

/** The company goal and each team's goals, from the same inputs the old Goals page is given. Pure. */
export function goalsView(a: { cfg: Any; rows: Any[]; today: string; timed: Any[]; salesRows: Any[]; missing: { total: number; missing: number } | null; slips: { employee: string }[] }): Any {
  const { cfg, rows, today } = a;
  const settings = cfg.settings as Any;
  const sbd = score(settings, rows, today, cfg.marketing_spend ?? [], cfg.payroll_labor ?? []);
  const plan = (cfg.kpi_plan ?? null) as Any | null;
  const people = list(cfg.sales_people);
  const team = people.filter((p) => !p.end_date || p.end_date >= today);
  const budget = list(cfg.marketing_budget).reduce((x, r) => x + (Number(r.amount) || 0), 0);
  const slipInfo = slipSummary(a.slips, Number((cfg.slip_settings as Any)?.threshold) || 8);
  const salesRows = mergeShortNames(a.salesRows);
  const week = WH.salesWeek({ rows, salesRows, people: team, left: SL.leftTeam(people, today, (mondayOf as any)(today)), plan, today, weeklyTarget: Number(settings.sales_revenue_per_week) || 0 });
  const prod = WH.production({ salesRows, installed: sbd.revenue.installed, goal: Number(settings.revenue_goal) || 0, seasonStart: settings.season_start, seasonEnd: settings.season_end, today, fallbackJob: Number(plan?.avg_ticket) || 2500, slips: slipInfo.count });
  const custom = list(cfg.org_goals).slice().sort(bySort);
  const tree = OG.buildOrgGoals({ sb: sbd, plan, budget, today, week, prod, jobTime: jt(a.timed, today), slipInfo, missing: a.missing, rows, custom });
  return { today, company: tree.company, units: tree.units, custom };
}

/** One team's own goals as typed, replacing that team's rows and leaving the other teams' alone. Rows with no name are dropped. Pure. */
export function replaceUnitGoals(all: Any[], unit: string, drafts: unknown, makeId: () => string = newId): Any[] {
  if (!UNITS.includes(unit)) throw new Error("Unknown team.");
  const keep = list(drafts).filter((d) => String(d?.label ?? "").trim());
  if (keep.length > 40) throw new Error("Too many goals for one team.");
  const rows = keep.map((d, i) => {
    const label = String(d.label).trim().slice(0, 120);
    const start = dayOrNull(d.start_date, `Start of "${label}"`), due = dayOrNull(d.due_date, `Due date of "${label}"`);
    if (start && due && due < start) throw new Error(`"${label}" is due before it starts.`);
    return {
      id: d.id ? String(d.id) : makeId(), unit, label, kind: GOAL_KINDS.includes(d.kind) ? d.kind : "number",
      target: numberOf(d.target, `Target of "${label}"`, { min: null }), current: numberOf(d.current, `Where we are now for "${label}"`, { min: null }),
      lower_is_better: !!d.lower_is_better, start_date: start, due_date: due, sort: i,
    };
  });
  return [...list(all).filter((c) => c.unit !== unit), ...rows];
}

async function goalsData(env: Env): Promise<Any> {
  const cfg = await cfgAll(env);
  const settings = cfg.settings as Any | undefined;
  if (!settings) throw new Error("The scoreboard's goals and settings have not been copied in yet.");
  const day = today();
  const rows = await dailyRows(env, day);
  const from = fromDay(settings.labor_tracking_start || settings.season_start);
  const timed = await events(env, "occurred_at,labor_hours_per_person,job_kind", `stage=eq.installed&status=eq.active&labor_hours_per_person=gt.0&or=(job_kind.is.null,job_kind.neq.removal)&occurred_at=gte.${from}`);
  const salesRows = await sbAll<Any>(env, `sbd_sales_daily?select=*&date=gte.${settings.season_start}&order=date`);
  // New clients this season and how many still have no lead source (cancelled ones included, as the old page counts them).
  const leadRows = await events(env, "lead_source", `stage=eq.lead&occurred_at=gte.${fromDay(settings.season_start)}`);
  const month = SP.monthRange(day);
  const slips = await sbAll<{ employee: string }>(env, `sbd_slips?select=employee,slip_date&slip_date=gte.${month.from}&slip_date=lte.${month.to}&order=slip_date`);
  const missing = { total: leadRows.length, missing: leadRows.filter((l) => !l.lead_source).length };
  return goalsView({ cfg, rows, today: day, timed, salesRows, missing, slips });
}

// ---- Settings ---------------------------------------------------------------------------------------

type Kind = "date" | "num" | "pct" | "text";
type Spec = { kind: Kind; label: string; required?: boolean; keep?: boolean; int?: boolean; above0?: boolean; optional?: boolean };
/** Every field of the old settings row that is typed in by hand (forecast_plan is saved from the Forecast page). */
export const SETTING_FIELDS: Record<string, Spec> = {
  season_start: { kind: "date", label: "Season start", required: true },
  sales_start: { kind: "date", label: "Count sales from" },
  season_end: { kind: "date", label: "Season end", required: true },
  revenue_goal: { kind: "num", label: "Revenue goal" },
  close_rate_goal: { kind: "pct", label: "Close rate goal" },
  review_goal_monthly: { kind: "num", label: "Reviews per month", int: true },
  daily_capacity: { kind: "num", label: "Crew capacity", above0: true },
  backlog_low_days: { kind: "num", label: "Keep selling below" },
  backlog_high_days: { kind: "num", label: "Stop selling above" },
  labor_rate_target: { kind: "pct", label: "Labor rate target" },
  labor_tracking_start: { kind: "date", label: "Count labor and margin from" },
  labor_rates: { kind: "text", label: "Pay rates per hour" },
  labor_fixed_weekly: { kind: "num", label: "Fixed weekly pay" },
  labor_fixed_until: { kind: "date", label: "Fixed weekly pay ends" },
  labor_hourly_rate: { kind: "num", label: "Fallback pay per hour" },
  labor_excluded: { kind: "text", label: "Left out of labor" },
  lead_tag_rules: { kind: "text", label: "Lead source from tags" },
  spend_map: { kind: "text", label: "Budget line = lead source" },
  google_place_id: { kind: "text", label: "Google Place ID" },
  sales_quotes_per_day: { kind: "num", label: "Quotes each person sends per day", int: true },
  sales_revenue_per_week: { kind: "num", label: "Revenue each person sells per week" },
  sales_revenue_min: { kind: "num", label: "Weekly minimum for each rep" },
  review_start: { kind: "date", label: "First review week starts on" },
};
/** The sales agreement's terms (the old sales_comp row). */
export const COMP_FIELDS: Record<string, Spec> = {
  weekly_allowance: { kind: "num", label: "Weekly allowance" },
  threshold: { kind: "num", label: "Threshold per cycle" },
  cycle_days: { kind: "num", label: "Cycle length", int: true, above0: true },
  change_from: { kind: "date", label: "New terms start on" },
  after_allowance: { kind: "num", label: "Weekly allowance from then", optional: true },
  after_threshold: { kind: "num", label: "Threshold per cycle from then", optional: true },
  cycle_starts: { kind: "text", label: "Cycle start dates" },
  company_rate: { kind: "pct", label: "Commission on company leads" },
  self_rate: { kind: "pct", label: "Commission on self generated leads" },
  accelerator: { kind: "num", label: "Accelerator milestone" },
  company_rate_accel: { kind: "pct", label: "Company leads above the milestone" },
  self_rate_accel: { kind: "pct", label: "Self generated above the milestone" },
  term_end: { kind: "date", label: "Agreement ends", keep: true },
  self_sources: { kind: "text", label: "Lead sources that count as self generated" },
};

function typed(spec: Spec, v: unknown, was: unknown): unknown {
  if (spec.kind === "text") return String(v ?? "").slice(0, 4000);
  // A day that must always be there keeps what it had when the box is left empty.
  if (spec.kind === "date") return (spec.required || spec.keep) && blank(v) && (spec.keep || isDay(was)) ? was : dayOrNull(v, spec.label, spec.required);
  if (spec.kind === "pct") return Math.round(numberOf(v, spec.label, { max: 100 }) * 100) / 10000;
  if (spec.optional && blank(v)) return null;
  const x = numberOf(v, spec.label, { int: spec.int });
  if (spec.above0 && !(x > 0)) throw new Error(`${spec.label} must be above 0.`);
  return x;
}

/** The settings with only the sent fields changed. Percentages arrive as typed (30 for 30%) and are stored as fractions. Pure. */
export function applySettings(current: Any, fields: unknown): Any {
  const next: Any = { ...current };
  for (const [k, v] of Object.entries((fields && typeof fields === "object" ? fields : {}) as Any)) {
    const spec = SETTING_FIELDS[k];
    if (!spec) throw new Error(`"${k}" is not a setting.`);
    next[k] = typed(spec, v, current[k]);
  }
  if (!isDay(next.season_start) || !isDay(next.season_end)) throw new Error("The season needs a start and an end date.");
  if (next.season_end <= next.season_start) throw new Error("The season end must be after the season start.");
  if (!(Number(next.backlog_low_days) < Number(next.backlog_high_days))) throw new Error('"Keep selling below" must be less than "Stop selling above".');
  return next;
}

/** The sales agreement with only the sent fields changed. Pure. */
export function applyComp(current: Any, fields: unknown): Any {
  const next: Any = { ...current };
  for (const [k, v] of Object.entries((fields && typeof fields === "object" ? fields : {}) as Any)) {
    const spec = COMP_FIELDS[k];
    if (!spec) throw new Error(`"${k}" is not one of the agreement's terms.`);
    if (k === "cycle_days") next[k] = numberOf(v, spec.label, { int: true, min: 1, max: 366, empty: 30 });
    else if (k === "cycle_starts") {
      const bad = String(v ?? "").split(/[\s,;]+/).filter((t) => t && !isDay(t));
      if (bad.length) throw new Error(`Cycle start dates: "${bad[0]}" is not a date written like 2026-12-13.`);
      next[k] = String(v ?? "").trim();
    } else next[k] = typed(spec, v, current[k]);
  }
  return next;
}

/** Who is on the sales team, as typed. Lines with no name are dropped; anything else already on a person's line is kept. Pure. */
export function cleanPeople(current: Any[], rows: unknown, makeId: () => string = newId): Any[] {
  const old = new Map(list(current).filter((p) => p.id).map((p) => [String(p.id), p]));
  return list(rows).filter((r) => String(r?.name ?? "").trim()).map((r, n) => {
    const name = String(r.name).trim().slice(0, 80);
    const start = dayOrNull(r.start_date, `Start date for ${name}`), end = dayOrNull(r.end_date, `Last day for ${name}`);
    if (start && end && end < start) throw new Error(`${name} cannot leave before starting.`);
    const id = r.id ? String(r.id) : makeId();
    return { ...(old.get(id) ?? {}), id, name, start_date: start, end_date: end, on_agreement: r.on_agreement !== false, sort: n + 1 };
  });
}

/** Payroll lines as typed, oldest first. A line missing a date or an amount is dropped, as the old page does. Pure. */
export function cleanPayroll(rows: unknown, makeId: () => string = newId): Any[] {
  const out = list(rows).filter((r) => !blank(r?.from_date) && !blank(r?.to_date) && !blank(r?.amount)).map((r) => {
    const from = dayOrNull(r.from_date, "A payroll From date", true)!, to = dayOrNull(r.to_date, "A payroll Until date", true)!;
    if (to < from) throw new Error('An "Until" date is before its "From" date.');
    return { id: r.id ? String(r.id) : makeId(), from_date: from, to_date: to, amount: numberOf(r.amount, "On site labor"), note: String(r.note ?? "").trim().slice(0, 200) };
  });
  return out.sort((x, y) => (x.from_date < y.from_date ? -1 : x.from_date > y.from_date ? 1 : 0));
}

/** Marketing budget lines as typed, in the order shown. Lines with no channel are dropped. Pure. */
export function cleanBudget(rows: unknown, makeId: () => string = newId): Any[] {
  return list(rows).filter((r) => String(r?.channel ?? "").trim()).map((r, n) => {
    const channel = String(r.channel).trim().slice(0, 120);
    return { id: r.id ? String(r.id) : makeId(), channel, amount: numberOf(r.amount, `Budget for ${channel}`), detail: String(r.detail ?? "").slice(0, 300), sort: n + 1 };
  });
}

export const LAST_SEASON_COLS: [string, string, boolean][] = [["revenue_sold", "Revenue sold", false], ["revenue_completed", "Work completed", false], ["jobs_sold", "Jobs sold", true], ["jobs_completed", "Jobs completed", true], ["labor_cost", "Labor cost", false]];

/** The months of last season (the first of each month), from this season's dates a year back. */
export function lastSeasonMonths(seasonStart: string, seasonEnd: string): string[] {
  const back = (d: string) => `${Number(d.slice(0, 4)) - 1}${d.slice(4, 7)}-01`;
  const out: string[] = [];
  for (let m = back(seasonStart); m <= back(seasonEnd) && out.length < 36; ) {
    out.push(m);
    const [y, mo] = m.split("-").map(Number);
    m = mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, "0")}-01`;
  }
  return out;
}

/** Last season's figures with the sent months replaced; an empty box is "use Jobber's own record". Pure. */
export function mergeLastSeason(current: Any[], rows: unknown): Any[] {
  const by = new Map(list(current).map((r) => [String(r.month), r]));
  for (const r of list(rows)) {
    const month = dayOrNull(r?.month, "Month", true)!;
    if (!month.endsWith("-01")) throw new Error("A month must be the first day of the month.");
    const next: Any = { ...(by.get(month) ?? {}), month };
    for (const [k, label, int] of LAST_SEASON_COLS) next[k] = numberOf(r[k], `${label}, ${month.slice(0, 7)}`, { int, empty: null });
    by.set(month, next);
  }
  return [...by.values()].sort((x, y) => (x.month < y.month ? -1 : 1));
}

/** What each Jobber tag would be read as under the rules typed: a lead source, a kind of lighting, a status tag, or nothing. Pure. */
export function readTags(tags: unknown, rulesText: unknown): Any[] {
  const rules = TG.parseTagRules(rulesText);
  return String(tags ?? "").split(/[,\n]/).map((t) => t.trim()).filter(Boolean).slice(0, 60).map((label) => ({ tag: label, source: TG.sourceForTag(label, rules), lighting: TG.productForTag(label), status: !!TG.isStatusTag(label) }));
}

async function settingsData(env: Env): Promise<Any> {
  const cfg = await cfgAll(env);
  const settings = cfg.settings as Any | undefined;
  if (!settings) throw new Error("The scoreboard's goals and settings have not been copied in yet.");
  const { forecast_plan: _f, ...shown } = settings;
  const budget = list(cfg.marketing_budget).slice().sort(bySort);
  const spent = list(cfg.marketing_spend).filter((w) => String(w.week_start) >= String(settings.season_start)).reduce((x, w) => x + (Number(w.amount) || 0), 0);
  const months = lastSeasonMonths(String(settings.season_start), String(settings.season_end));
  const last = new Map(list(cfg.last_season).map((r) => [String(r.month).slice(0, 10), r]));
  return {
    today: today(), settings: shown, fields: Object.keys(SETTING_FIELDS),
    payroll: list(cfg.payroll_labor).slice().sort((x, y) => (String(x.from_date) < String(y.from_date) ? -1 : 1)),
    comp: cfg.sales_comp ?? {}, people: list(cfg.sales_people).slice().sort(bySort),
    budget, budgetTotal: budget.reduce((x, r) => x + (Number(r.amount) || 0), 0), spent,
    lastSeason: months.map((m) => ({ month: m, ...Object.fromEntries(LAST_SEASON_COLS.map(([k]) => [k, last.get(m)?.[k] ?? null])) })),
    tagRules: TG.parseTagRules(settings.lead_tag_rules).length,
  };
}

const post = (req: Request) => req.method === "POST";

export const handlers: Record<string, Handler> = {
  /** GET: the forecast. POST { sc, plan }: saves the three cases and the goal planner for everyone, then works it out again. */
  forecast: async (env, req) => {
    if (post(req)) {
      const b = await body<Any>(req);
      await saveForecast(env, (cur) => ({ ...(b.sc !== undefined ? { sc: cleanScenarios(b.sc) } : {}), ...(b.plan !== undefined ? { plan: cleanPlan(b.plan, { ...DEFAULT_PLAN, ...(cur.plan ?? {}) }) } : {}) }));
    }
    return (await forecastData(env)).view;
  },
  /** GET ?period=quiet|year: where the leads would come from. POST { growth, period }: saves the growth percentages first. */
  channels: async (env, req, url) => {
    let period = url.searchParams.get("period") ?? "quiet";
    if (post(req)) {
      const b = await body<Any>(req);
      if (b.period) period = String(b.period);
      if (b.growth !== undefined) { const growth = cleanGrowth(b.growth); await saveForecast(env, (cur) => ({ growth: { ...(cur.growth ?? {}), ...growth } })); }
    }
    return channelsData(env, period);
  },
  /** GET: the company goal and every team's goals. POST { unit, goals }: replaces that team's own goals. */
  goals: async (env, req) => {
    if (post(req)) {
      const b = await body<Any>(req);
      await cfgSet(env, "org_goals", replaceUnitGoals(await cfgGet<Any[]>(env, "org_goals", []), String(b.unit ?? ""), b.goals));
    }
    return goalsData(env);
  },
  /** GET: everything the Settings page edits. POST { fields }: changes only the settings sent. */
  settings: async (env, req) => {
    if (post(req)) {
      const b = await body<Any>(req);
      const cur = await cfgGet<Any | null>(env, "settings", null);
      if (!cur) throw new Error("The scoreboard's goals and settings have not been copied in yet.");
      await cfgSet(env, "settings", { ...applySettings(cur, b.fields), updated_at: new Date().toISOString() });
    }
    return settingsData(env);
  },
  /** POST { rows }: the payroll labor lines, all of them. */
  payroll: async (env, req) => {
    if (!post(req)) throw new Error("Send the payroll lines to save them.");
    await cfgSet(env, "payroll_labor", cleanPayroll((await body<Any>(req)).rows));
    return settingsData(env);
  },
  /** POST { comp, people }: the sales agreement's terms and who is on the sales team. */
  salespay: async (env, req) => {
    if (!post(req)) throw new Error("Send the sales pay to save it.");
    const b = await body<Any>(req);
    if (b.comp !== undefined) await cfgSet(env, "sales_comp", applyComp(await cfgGet<Any>(env, "sales_comp", {}), b.comp));
    if (b.people !== undefined) await cfgSet(env, "sales_people", cleanPeople(await cfgGet<Any[]>(env, "sales_people", []), b.people));
    return settingsData(env);
  },
  /** POST { rows }: the marketing budget lines, all of them. */
  budget: async (env, req) => {
    if (!post(req)) throw new Error("Send the budget lines to save them.");
    await cfgSet(env, "marketing_budget", cleanBudget((await body<Any>(req)).rows));
    return settingsData(env);
  },
  /** POST { rows }: last season's figures for the months sent. */
  lastseason: async (env, req) => {
    if (!post(req)) throw new Error("Send the months to save them.");
    await cfgSet(env, "last_season", mergeLastSeason(await cfgGet<Any[]>(env, "last_season", []), (await body<Any>(req)).rows));
    return settingsData(env);
  },
  /** POST { tags, rules }: what each tag would be read as. Saves nothing. */
  tags: async (_env, req) => {
    const b = post(req) ? await body<Any>(req) : {};
    return { tags: readTags(b.tags, b.rules) };
  },
};
