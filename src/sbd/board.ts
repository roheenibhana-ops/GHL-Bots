/** The scoreboard page's numbers, worked out with the standalone scoreboard's own maths from the app's own copy of the data. */
import type { Env } from "../types";
import { sb, sbAll } from "./data";
import { computeScoreboard } from "./scoreboard";
import { byPeriod, seasonSplit } from "./seasons";
import { jobTime } from "./jobtime";
import { mergeShortNames } from "./names";
import { mondayOf, todayLA } from "./dates";
import { shiftYear } from "./trends";

type Cfg = Record<string, unknown>;
type RepDay = { date: string; salesperson: string; quotes: number; jobs_sold: number; revenue_sold: number; jobs_completed: number; revenue_completed: number };

/** One line per salesperson for a stretch of days. Pure. */
export function repTotals(rows: RepDay[], from: string, to: string) {
  const by = new Map<string, { name: string; quotes: number; sold: number; revenue: number; completed: number }>();
  for (const r of mergeShortNames(rows) as RepDay[]) {
    if (r.date < from || r.date > to) continue;
    const x = by.get(r.salesperson) ?? { name: r.salesperson, quotes: 0, sold: 0, revenue: 0, completed: 0 };
    x.quotes += Number(r.quotes) || 0; x.sold += Number(r.jobs_sold) || 0; x.revenue += Number(r.revenue_sold) || 0; x.completed += Number(r.revenue_completed) || 0;
    by.set(r.salesperson, x);
  }
  return [...by.values()].filter((x) => x.quotes || x.sold || x.revenue).sort((a, b) => b.revenue - a.revenue)
    .map((x) => ({ ...x, sold: Math.round(x.sold * 100) / 100, revenue: Math.round(x.revenue * 100) / 100, closeRate: x.quotes ? x.sold / x.quotes : null, avgJob: x.sold ? x.revenue / x.sold : null }));
}

/**
 * New clients, quotes, sales and revenue by lead source, the way the old scoreboard does it: a sale to a client who had a job
 * before the sales year is an existing customer whatever their source says; otherwise the source is the one on the client's
 * lead record, then the sale's own. `leads` go back to the start of the sales year; only those from `from` on are counted as new. Pure.
 */
export function sourceTotals(leads: { client_id: string | null; lead_source: string | null; occurred_at: string }[], deals: { stage: string; client_id: string | null; value: number; returning_customer?: boolean | null; lead_source?: string | null }[], from: string) {
  const EXISTING = "Existing customers", NOT_SET = "Not set";
  const of = new Map<string, string>();
  const by = new Map<string, { source: string; leads: number; quotes: number; sold: number; revenue: number }>();
  const row = (label: string) => { const k = label.toLowerCase(); let x = by.get(k); if (!x) by.set(k, (x = { source: label, leads: 0, quotes: 0, sold: 0, revenue: 0 })); return x; };
  for (const l of leads) {
    const s = (l.lead_source ?? "").trim();
    if (l.client_id && s && !of.has(l.client_id)) of.set(l.client_id, s);
    if (new Date(l.occurred_at).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }) >= from) row(s || NOT_SET).leads++;
  }
  const known = new Set(leads.map((l) => l.client_id).filter(Boolean));
  for (const d of deals) {
    const src = d.returning_customer === true ? EXISTING : (d.client_id && of.get(d.client_id)) || (d.lead_source ?? "").trim() || (d.client_id && known.has(d.client_id) ? NOT_SET : EXISTING);
    if (d.stage === "quote") row(src).quotes++;
    else if (d.stage === "sold" && Number(d.value) > 0) { const x = row(src); x.sold++; x.revenue += Number(d.value); }
  }
  return [...by.values()].sort((a, b) => b.revenue - a.revenue || b.leads - a.leads).map((x) => ({ ...x, revenue: Math.round(x.revenue * 100) / 100, closeRate: x.quotes && x.sold <= x.quotes ? x.sold / x.quotes : null }));
}

/** The season week by week (Monday to Sunday), newest first. Pure. */
export function weekTotals(rows: Record<string, number | string>[], from: string, to: string) {
  const by = new Map<string, { week: string; leads: number; quotes: number; jobs: number; sold: number; done: number; labor: number; hours: number; costed: number }>();
  for (const r of rows) {
    const d = String(r.date);
    if (d < from || d > to) continue;
    const w: string = mondayOf(d);
    const x = by.get(w) ?? { week: w, leads: 0, quotes: 0, jobs: 0, sold: 0, done: 0, labor: 0, hours: 0, costed: 0 };
    x.leads += Number(r.leads) || 0; x.quotes += Number(r.quotes) || 0; x.jobs += Number(r.jobs_sold) || 0; x.sold += Number(r.revenue_sold) || 0;
    x.done += Number(r.revenue_installed) || 0; x.labor += Number(r.labor) || 0; x.hours += Number(r.labor_hours) || 0; x.costed += Number(r.revenue_costed) || 0;
    by.set(w, x);
  }
  return [...by.values()].sort((a, b) => (a.week < b.week ? 1 : -1));
}

export async function board(env: Env) {
  const today: string = todayLA();
  const cfgRows = await sb<{ key: string; body: unknown; updated_at: string }[]>(env, "GET", "sbd_config?select=key,body,updated_at");
  const cfg = Object.fromEntries(cfgRows.map((r) => [r.key, r.body])) as Record<string, unknown>;
  const settings = (cfg.settings ?? null) as Cfg | null;
  if (!settings) return { ready: false, why: "The scoreboard's goals and settings have not been copied in yet." };
  const rows = await sbAll<Record<string, number | string>>(env, `sbd_daily_totals?select=*&date=gte.${shiftYear(today, -2)}&order=date`);
  const marketing = (cfg.marketing_spend ?? []) as unknown[];
  const payroll = (cfg.payroll_labor ?? []) as unknown[];
  const budget = ((cfg.marketing_budget ?? []) as { amount?: number }[]).reduce((a, b) => a + (Number(b.amount) || 0), 0);
  const score = computeScoreboard(settings, rows, today, marketing as never, payroll as never);
  const seasonStart = String(settings.season_start);
  const salesStart = String(settings.sales_start || settings.season_start);
  const periods = byPeriod(rows, seasonSplit(salesStart, today, seasonStart as never));
  const from = String(settings.labor_tracking_start || settings.season_start);
  const timed = await sbAll<Record<string, unknown>>(env, `sbd_events?select=occurred_at,labor_hours_per_person,job_kind&stage=eq.installed&status=eq.active&labor_hours_per_person=gt.0&or=(job_kind.is.null,job_kind.neq.removal)&occurred_at=gte.${encodeURIComponent(`${from}T00:00:00-08:00`)}&order=occurred_at`);
  const repDays = await sbAll<RepDay>(env, `sbd_sales_daily?select=*&date=gte.${salesStart}&order=date`);
  // Average job, this season against the same July to December days last year (owner, 2026-12-08).
  const span = (from: string, to: string) => { let jobs = 0, revenue = 0; for (const r of rows) if (String(r.date) >= from && String(r.date) <= to) { jobs += Number(r.jobs_sold) || 0; revenue += Number(r.revenue_sold) || 0; } return { jobs, revenue, value: jobs ? revenue / jobs : 0, from, to }; };
  const avgNow = span(seasonStart, today), avgLast = span(shiftYear(seasonStart, -1), shiftYear(today, -1));
  const seasonAvg = { now: avgNow, last: avgLast, change: avgNow.value && avgLast.value ? avgNow.value / avgLast.value - 1 : null };
  // Lead sources this season: each new client's source, then the quotes and sales that belong to those clients.
  const sinceIso = encodeURIComponent(`${seasonStart}T00:00:00-08:00`);
  const leadRows = await sbAll<{ client_id: string | null; lead_source: string | null; occurred_at: string }>(env, `sbd_events?select=client_id,lead_source,occurred_at&status=eq.active&stage=eq.lead&occurred_at=gte.${encodeURIComponent(`${salesStart}T00:00:00-08:00`)}&order=occurred_at`);
  const deals = await sbAll<{ stage: string; client_id: string | null; value: number; returning_customer: boolean | null; lead_source: string | null }>(env, `sbd_events?select=stage,client_id,value,returning_customer,lead_source&status=eq.active&stage=in.(quote,sold)&occurred_at=gte.${sinceIso}&occurred_at=lt.${encodeURIComponent(`${today}T23:59:59-08:00`)}&order=occurred_at`);
  const sources = sourceTotals(leadRows, deals, seasonStart);
  const weeks = weekTotals(rows as never, seasonStart, today);
  const week = mondayOf(today);
  const syncs = cfgRows.filter((r) => r.key.startsWith("last_sync_")).map((r) => ({ what: r.key.slice(10), at: (r.body as { at?: string }).at ?? r.updated_at, errors: ((r.body as { errors?: string[] }).errors ?? []).length }));
  return {
    ready: true, today, settings: { season_start: seasonStart, season_end: settings.season_end, sales_start: salesStart, revenue_goal: settings.revenue_goal },
    score, periods, budget, seasonAvg, sources, weeks, config: { settings, people: cfg.sales_people ?? [], budget: cfg.marketing_budget ?? [] }, jobTime: jobTime(timed, today),
    reps: { season: repTotals(repDays, seasonStart, today), week: repTotals(repDays, week, today), year: repTotals(repDays, salesStart, today), weekFrom: week },
    days: rows.filter((r) => String(r.date) >= seasonStart && String(r.date) <= today).map((r) => ({ d: r.date, sold: r.revenue_sold, done: r.revenue_installed, leads: r.leads, quotes: r.quotes, jobs: r.jobs_sold })),
    syncs, rowsStored: rows.length,
  };
}
