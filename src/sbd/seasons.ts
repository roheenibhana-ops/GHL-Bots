// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/seasons.js) so the maths is identical while the two run side by side.
import { addDays } from './trends'

const num = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}

/**
 * The year split into the out-of-season stretch (from the sales start to the day before the season) and the in-season
 * stretch (from the first day of July). Both end at today at the latest. Only the figures are split: the season goal and
 * the season bar are not touched.
 */
export function seasonSplit(salesStart, today, inseasonStart = null) {
  const inn = inseasonStart || `${String(salesStart).slice(0, 4)}-07-01`
  const outTo = addDays(inn, -1)
  return {
    out: { from: salesStart, to: outTo < today ? outTo : today },
    inn: { from: inn, to: today },
    year: { from: salesStart, to: today },
    started: today >= inn,
  }
}

/** Sales and production totals for each of the given ranges, from the daily rows. */
export function byPeriod(rows, ranges) {
  const out = {}
  for (const [key, r] of Object.entries(ranges)) {
    if (!r || !r.from) continue
    const t = { quotes: 0, jobs: 0, revSold: 0, payments: 0, completed: 0 }
    for (const d of rows) {
      if (d.date < r.from || d.date > r.to) continue
      t.quotes += num(d.quotes)
      t.jobs += num(d.jobs_sold)
      t.revSold += num(d.revenue_sold)
      t.payments += num(d.payments)
      t.completed += num(d.revenue_installed)
    }
    out[key] = { ...t, from: r.from, to: r.to, closeRate: t.quotes ? t.jobs / t.quotes : null, avgJob: t.jobs ? t.revSold / t.jobs : null }
  }
  return out
}
