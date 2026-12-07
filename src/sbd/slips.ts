// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/slips.js); only the import paths differ.
import { addDays } from './trends'

/** Weeks in the tracker run Saturday to Friday (Oct 10-16, Oct 17-23, ...). Gives the Saturday on or before a date. */
export function satOf(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay() // Sun 0 ... Sat 6
  return addDays(iso, -((dow + 1) % 7))
}

/** First and last day of the month containing `iso`. */
export function monthRange(iso) {
  const [y, m] = iso.split('-').map(Number)
  const first = `${y}-${String(m).padStart(2, '0')}-01`
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
  return { from: first, to: last }
}

/** The Saturday-to-Friday weeks that touch the month, each trimmed to the days inside it. */
export function weeksInMonth(iso) {
  const { from, to } = monthRange(iso)
  const out = []
  for (let s = satOf(from); s <= to; s = addDays(s, 7)) {
    const end = addDays(s, 6)
    out.push({ start: s, end, from: s < from ? from : s, to: end > to ? to : end })
  }
  return out
}

/** Slips per employee per week of the month, with the month total. Only slips dated inside the month count. */
export function slipTable(slips, employees, iso) {
  const weeks = weeksInMonth(iso)
  const rows = employees.map((name) => {
    const mine = slips.filter((s) => s.employee === name)
    const perWeek = weeks.map((w) => mine.filter((s) => s.slip_date >= w.from && s.slip_date <= w.to).length)
    return { name, perWeek, total: perWeek.reduce((a, n) => a + n, 0) }
  })
  return { weeks, rows, total: rows.reduce((a, r) => a + r.total, 0) }
}

/** green below 2 short of the limit, orange from 2 short, red at the limit (the escalation point). */
export function slipTone(total, threshold) {
  if (total >= threshold) return 'red'
  if (total >= threshold - 2) return 'orange'
  return 'green'
}
