// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/trends.js) so the maths is identical while the two run side by side.
import { daysBetween, mondayOf } from './dates'

const num = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}

export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

/** The same calendar date n years later (Feb 29 falls back to Feb 28). */
export function shiftYear(iso, n) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y + n, m - 1, d))
  if (dt.getUTCMonth() !== m - 1) dt.setUTCDate(0)
  return dt.toISOString().slice(0, 10)
}

/** One entry per Monday-started week from the season's first week up to today's. */
export function weeklyTotals(rows, seasonStart, today) {
  const weeks = []
  for (let w = mondayOf(seasonStart); w <= mondayOf(today); w = addDays(w, 7)) {
    weeks.push({ week: w, leads: 0, quotes: 0, sold: 0, revSold: 0, revInst: 0, payments: 0, labor: 0, costed: 0, materials: 0, expenses: 0, soldKnown: 0, soldReturning: 0 })
  }
  const index = new Map(weeks.map((w, i) => [w.week, i]))
  for (const d of rows) {
    if (d.date < seasonStart || d.date > today) continue
    const i = index.get(mondayOf(d.date))
    if (i === undefined) continue
    const w = weeks[i]
    w.leads += num(d.leads)
    w.quotes += num(d.quotes)
    w.sold += num(d.jobs_sold)
    w.revSold += num(d.revenue_sold)
    w.revInst += num(d.revenue_installed)
    w.payments += num(d.payments)
    w.labor += num(d.labor)
    w.costed += num(d.revenue_costed ?? d.revenue_installed)
    w.materials += num(d.materials)
    w.expenses += num(d.expenses)
    w.soldKnown += num(d.jobs_sold_known)
    w.soldReturning += num(d.jobs_sold_returning)
  }
  return weeks
}

/**
 * Running total of `field` for each day of a season, day 0 = season start.
 * Days after `stopAfter` (today, for the current season) are null so the line ends there.
 */
export function cumulativeByDay(rows, start, end, field, stopAfter = null) {
  const byDate = new Map()
  for (const d of rows) byDate.set(d.date, (byDate.get(d.date) ?? 0) + num(d[field]))
  const days = daysBetween(start, end) + 1
  const out = []
  let run = 0
  for (let i = 0; i < days; i++) {
    const date = addDays(start, i)
    if (stopAfter && date > stopAfter) out.push(null)
    else {
      run += byDate.get(date) ?? 0
      out.push(Math.round(run * 100) / 100)
    }
  }
  return out
}

/** Season-to-date close rate (jobs sold / quotes sent) as of the end of each week; null until a quote exists. */
export function closeRateByWeek(weeks) {
  let q = 0
  let s = 0
  return weeks.map((w) => {
    q += w.quotes
    s += w.sold
    return q ? s / q : null
  })
}

/** Marketing spend divided by leads for each week that has both; null otherwise. */
export function costPerLeadByWeek(weeks, marketing) {
  const spend = new Map(marketing.map((m) => [m.week_start, num(m.amount)]))
  return weeks.map((w) => {
    const sp = spend.get(w.week) ?? 0
    return sp > 0 && w.leads > 0 ? sp / w.leads : null
  })
}

/** Weekly labor rate and margin over the jobs that have costs recorded; null for weeks with none. */
export function laborMarginByWeek(weeks) {
  return weeks.map((w) => {
    if (!(w.costed > 0)) return { labor: null, margin: null }
    return { labor: w.labor / w.costed, margin: (w.costed - w.labor - w.materials - w.expenses) / w.costed }
  })
}

/**
 * Last season's daily completed revenue where the books were entered (each month spread evenly over its working days,
 * December over its first 15 because the season closes then); Jobber's own rows are kept for any month not entered.
 */
export function withBooks(rows, months, from, to) {
  const entered = new Map()
  for (const m of months ?? []) if (m.revenue_completed != null && m.revenue_completed !== '') entered.set(String(m.month).slice(0, 7), m)
  if (!entered.size) return rows
  const out = rows.filter((d) => !entered.has(d.date.slice(0, 7)))
  for (const [key, m] of entered) {
    const first = key + '-01'
    const [y, mo] = key.split('-').map(Number)
    const days = key.endsWith('-12') ? 15 : new Date(Date.UTC(y, mo, 0)).getUTCDate()
    for (let i = 0; i < days; i++) {
      const date = addDays(first, i)
      if (date >= from && date <= to) out.push({ date, revenue_installed: num(m.revenue_completed) / days })
    }
  }
  return out
}
