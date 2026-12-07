/** The scoreboard page's numbers, worked out with the standalone scoreboard's own maths from the app's own copy of the data. */
import type { Env } from "../types";
import { sb, sbAll } from "../db";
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
  const timed = await sbAll<Record<string, unknown>>(env, `sbd_events?select=occurred_at,labor_hours_per_person,job_kind&stage=eq.installed&status=eq.active&labor_hours_per_person=gt.0&occurred_at=gte.${encodeURIComponent(`${from}T00:00:00-08:00`)}&order=occurred_at`);
  const repDays = await sbAll<RepDay>(env, `sbd_sales_daily?select=*&date=gte.${salesStart}&order=date`);
  // Average job, this season against the same July to December days last year (owner, 2026-12-08).
  const span = (from: string, to: string) => { let jobs = 0, revenue = 0; for (const r of rows) if (String(r.date) >= from && String(r.date) <= to) { jobs += Number(r.jobs_sold) || 0; revenue += Number(r.revenue_sold) || 0; } return { jobs, revenue, value: jobs ? revenue / jobs : 0, from, to }; };
  const avgNow = span(seasonStart, today), avgLast = span(shiftYear(seasonStart, -1), shiftYear(today, -1));
  const seasonAvg = { now: avgNow, last: avgLast, change: avgNow.value && avgLast.value ? avgNow.value / avgLast.value - 1 : null };
  const week = mondayOf(today);
  const syncs = cfgRows.filter((r) => r.key.startsWith("last_sync_")).map((r) => ({ what: r.key.slice(10), at: (r.body as { at?: string }).at ?? r.updated_at, errors: ((r.body as { errors?: string[] }).errors ?? []).length }));
  return {
    ready: true, today, settings: { season_start: seasonStart, season_end: settings.season_end, sales_start: salesStart, revenue_goal: settings.revenue_goal },
    score, periods, budget, seasonAvg, jobTime: jobTime(timed, today),
    reps: { season: repTotals(repDays, seasonStart, today), week: repTotals(repDays, week, today), year: repTotals(repDays, salesStart, today), weekFrom: week },
    days: rows.filter((r) => String(r.date) >= seasonStart && String(r.date) <= today).map((r) => ({ d: r.date, sold: r.revenue_sold, done: r.revenue_installed, leads: r.leads, quotes: r.quotes, jobs: r.jobs_sold })),
    syncs, rowsStored: rows.length,
  };
}
