// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/sales.js) so the maths is identical while the two run side by side.
import { seasonSplit } from './seasons'
import { daysBetween, mondayOf } from './dates'
import { addDays } from './trends'

const num = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}

const blank = (name) => ({ name, quotes: 0, sold: 0, revenue: 0, completed: 0, revenueCompleted: 0 })

function add(p, r) {
  p.quotes += num(r.quotes)
  p.sold += num(r.jobs_sold)
  p.revenue += num(r.revenue_sold)
  p.completed += num(r.jobs_completed)
  p.revenueCompleted += num(r.revenue_completed)
}

/**
 * One row per salesperson for dates in [from, to]. Everyone who has been active in the last `recentDays`
 * days is listed even with zeros, so someone who did nothing today still shows up (and shows red).
 */
export function salesBoard(rows, from, to, today, recentDays = 30) {
  const people = new Map()
  const since = addDays(today, -recentDays)
  for (const r of rows) {
    if (r.date >= since && r.date <= today && !people.has(r.salesperson)) people.set(r.salesperson, blank(r.salesperson))
  }
  for (const r of rows) {
    if (r.date < from || r.date > to) continue
    if (!people.has(r.salesperson)) people.set(r.salesperson, blank(r.salesperson))
    add(people.get(r.salesperson), r)
  }
  const list = [...people.values()].map((p) => ({
    ...p,
    closeRate: p.quotes ? p.sold / p.quotes : null,
    avgJob: p.sold ? p.revenue / p.sold : null,
  }))
  return list.sort((a, b) => b.revenue - a.revenue || b.quotes - a.quotes || a.name.localeCompare(b.name))
}

/** The three views the screen offers. Week = Monday to today. */
export function periods(today, salesStart, seasonStart = null) {
  const seasonStartDay = seasonStart
  const split = seasonSplit(salesStart, today, seasonStartDay)
  return {
    today: { from: today, to: today },
    week: { from: mondayOf(today), to: today },
    inseason: split.inn,
    offseason: split.out,
    season: { from: salesStart, to: today },
  }
}

/** Last n days (newest first) as { date, byPerson: { name: row } } for the daily grid. */
export function recentDays(rows, today, n = 14) {
  const out = []
  for (let i = 0; i < n; i++) {
    const date = addDays(today, -i)
    const byPerson = {}
    for (const r of rows) if (r.date === date) byPerson[r.salesperson] = r
    out.push({ date, byPerson })
  }
  return out
}

/**
 * red / orange / green against a target, or null when there is no target.
 * `share` is how much of the target should be done by now (1 for a daily target; day-of-week / 7 for a weekly one).
 */
export function tone(actual, target, share = 1) {
  if (!(target > 0)) return null
  const ratio = actual / (target * share)
  if (ratio >= 0.95) return 'green'
  if (ratio >= 0.75) return 'orange'
  return 'red'
}

/** How far through the Monday-to-Sunday week `today` is, as a fraction (Mon = 1/7 ... Sun = 1). */
export function weekShare(today) {
  const [y, m, d] = today.split('-').map(Number)
  const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7 // Mon = 0
  return (dow + 1) / 7
}

/** The pay line for a salesperson: matched on full name, or on a first name typed in the list. */
export function payLine(name, people) {
  if (!name || name === 'Unassigned') return null
  const n = name.trim().toLowerCase()
  return (people ?? []).find((p) => {
    const x = String(p.name ?? '').trim().toLowerCase()
    return x && (x === n || n.startsWith(x + ' '))
  }) ?? null
}

/**
 * The sales team lines for people who left before `from` (default today; the last day still counts as on the team). A period that
 * started on or before someone's last day still shows them, so what they sold stays visible until that period is over.
 */
export const leftTeam = (people, today, from = today) => (people ?? []).filter((p) => p.end_date && p.end_date < from)

/** A board (or list) of people without anyone who has left the team, matched the way pay lines are (full name or first name). */
export function dropLeft(list, left, nameOf = (x) => x.name) {
  return left?.length ? list.filter((x) => !payLine(nameOf(x), left)) : list
}

/**
 * What a salesperson earns for [from, to]: their own base pay (a monthly amount, shared out by the day from their
 * start date) plus their own commission on the revenue they sold in the period. Null when they have no pay line.
 */
export function payFor(person, from, to, people) {
  const line = payLine(person.name, people)
  // A line with no base and no commission (the owner) counts as a rep on the KPIs tab but is not paid through here.
  if (!line || (num(line.base_monthly) === 0 && num(line.commission_rate) === 0)) return null
  const days = payDays(from, to, line.start_date)
  const base = (num(line.base_monthly) * 12 / 365) * days
  const commission = person.revenue * num(line.commission_rate)
  return { base, commission, total: base + commission, rate: num(line.commission_rate) }
}

/** Days in [from, to] on or after the pay start date (no start date = all of them). */
export function payDays(from, to, start) {
  const first = start && start > from ? start : from
  return first > to ? 0 : daysBetween(first, to) + 1
}

/** Monday-to-Sunday range of the week before the one `today` is in. */
export function lastWeekRange(today) {
  const mon = mondayOf(today)
  return { from: addDays(mon, -7), to: addDays(mon, -1) }
}

/** Days in a row (ending today, or yesterday if nothing yet today) on which the person sold at least one job. */
export function sellingStreak(rows, name, today) {
  const sold = new Set(rows.filter((r) => r.salesperson === name && num(r.jobs_sold) > 0).map((r) => r.date))
  let d = sold.has(today) ? today : addDays(today, -1)
  let n = 0
  while (sold.has(d)) { n++; d = addDays(d, -1) }
  return n
}

/** Revenue sold and quotes sent per day for the last `n` days, oldest first. */
export function dailySeries(rows, name, today, n = 14) {
  const out = []
  for (let i = n - 1; i >= 0; i--) {
    const date = addDays(today, -i)
    const day = rows.filter((r) => r.date === date && r.salesperson === name)
    out.push({ date, revenue: day.reduce((a, r) => a + num(r.revenue_sold), 0), quotes: day.reduce((a, r) => a + num(r.quotes), 0), sold: day.reduce((a, r) => a + num(r.jobs_sold), 0) })
  }
  return out
}

/** Where the person finishes the period if they keep this pace (null before there is any of the period to judge by). */
export function projection(revenue, share) {
  return share > 0 ? revenue / share : null
}

/**
 * Adds everyone on the sales team list who has no activity yet (new starters) as a row of zeros, so they show on the
 * board and leaderboard from day one. Someone already listed under their full Jobber name is not added twice.
 */
export function addTeam(board, people) {
  const out = [...board]
  for (const line of people ?? []) {
    const name = String(line.name ?? '').trim()
    if (!name) continue
    const have = out.some((p) => payLine(p.name, [line]) || p.name.trim().toLowerCase() === name.toLowerCase())
    if (!have) out.push({ ...blank(name), closeRate: null, avgJob: null })
  }
  return out
}
