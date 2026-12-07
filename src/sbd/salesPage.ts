// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/salesPage.js) so the maths is identical while the two run side by side.
import { salesBoard, sellingStreak, weekShare } from './sales'
import { salesWeek } from './warehouse'
import { leftTeam } from './sales'
import { byPeriod, seasonSplit } from './seasons'
import { daysBetween, mondayOf } from './dates'
import { addDays } from './trends'

const num = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}

/**
 * Everything the sales page shows, and nothing confidential: no pay, no company revenue, no labor or margin, and no
 * dollar amounts for any one person (only percentages and counts). The team's weekly target is the one dollar figure.
 *   rows        daily totals (for the team's week), salesRows per-person daily rows, comp the pay engine's output (used only
 *   for how far each person is toward unlocking commission), settings, plan, today.
 */
export function salesPageData({ rows, salesRows, comp, settings, plan, today }) {
  const left = leftTeam(comp?.people, today, mondayOf(today))
  const week = salesWeek({ rows, salesRows, people: comp?.team ?? [], left, plan, today, weeklyTarget: Number(settings?.sales_revenue_per_week) || 0 })
  const quotesTarget = num(settings?.sales_quotes_per_day)
  const names = week.reps.map((r) => r.name)
  const salesStart = settings?.sales_start || settings?.season_start
  const season = seasonSplit(salesStart, today, settings?.season_start).inn
  const board = salesBoard(salesRows, season.from, season.to, today, 60)
  const quotesToday = (name) => salesRows.filter((r) => r.date === today && r.salesperson === name).reduce((a, r) => a + num(r.quotes), 0)
  const people = week.reps.map((r, i) => {
    const stat = board.find((b) => b.name === r.name)
    const st = Object.values(comp?.byPerson ?? {}).find((x) => x.line && (r.name.toLowerCase() === String(x.line.name).trim().toLowerCase() || r.name.toLowerCase().startsWith(String(x.line.name).trim().toLowerCase() + ' ')))
    const cyc = st && (!st.end || st.end >= today) ? st.progress : null
    return {
      name: r.name,
      rank: i + 1,
      weekPct: r.pct,
      jobsThisWeek: r.jobs,
      quotesToday: quotesToday(r.name),
      closeRate: stat?.closeRate ?? null,
      streak: sellingStreak(salesRows, r.name, today),
      // Progress toward the commission threshold this cycle, as a share only (no dollar amounts).
      cycle: cyc ? { pct: cyc.threshold ? cyc.sold / cyc.threshold : 0, expected: Math.min(1, (daysBetween(cyc.from, today) + 1) / cyc.days), unlocked: cyc.unlocked, daysLeft: cyc.daysLeft } : null,
    }
  })
  return { team: week.team, people, quotesTarget, names, weekShare: weekShare(today), seasonFrom: season.from }
}

/**
 * One person's figures week by week, newest first, from the sales start to today (weeks with nothing show as zeros so no
 * week is missing). Weeks run Monday to Sunday.
 */
export function weeksFor(salesRows, name, from, today) {
  const weeks = new Map()
  for (let d = mondayOf(from); d <= today; d = addDays(d, 7)) weeks.set(d, { week: d, quotes: 0, jobs: 0, revenue: 0 })
  for (const r of salesRows) {
    if (r.salesperson !== name || r.date < from || r.date > today) continue
    const w = weeks.get(mondayOf(r.date))
    if (!w) continue
    w.quotes += num(r.quotes)
    w.jobs += num(r.jobs_sold)
    w.revenue += num(r.revenue_sold)
  }
  return [...weeks.values()].map((w) => ({ ...w, closeRate: w.quotes ? w.jobs / w.quotes : null })).sort((a, b) => (a.week < b.week ? 1 : -1))
}

/** One person's totals for out of season, in season and the year so far. */
export function totalsFor(salesRows, name, ranges) {
  return byPeriod(salesRows.filter((r) => r.salesperson === name), ranges)
}
