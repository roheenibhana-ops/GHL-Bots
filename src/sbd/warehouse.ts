// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/warehouse.js) so the maths is identical while the two run side by side.
import { daysBetween, mondayOf } from './dates'
import { addDays, shiftYear } from './trends'
import { payLine } from './sales'
import { weekShare } from './sales'

const num = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}
const sum = (list, f) => list.reduce((a, r) => a + num(f(r)), 0)
const within = (rows, from, to) => rows.filter((r) => r.date >= from && r.date <= to)

/** Working days (Monday to Saturday; Sunday off) from `from` to `to`, both included. */
export function workdaysBetween(from, to) {
  if (to < from) return 0
  let n = 0
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const [y, m, day] = d.split('-').map(Number)
    if (new Date(Date.UTC(y, m - 1, day)).getUTCDay() !== 0) n++
  }
  return n
}

/** ahead / on / close / behind (or reached) from how much is done against how much should be done by now. */
export function paceWord(done, expected, goalReached = false) {
  if (goalReached) return { key: 'reached', text: 'Goal reached' }
  if (!(expected > 0)) return { key: 'on', text: 'On track' }
  const r = done / expected
  if (r >= 1.1) return { key: 'ahead', text: 'Ahead of schedule' }
  if (r >= 0.95) return { key: 'on', text: 'On track' }
  if (r >= 0.75) return { key: 'close', text: 'Slightly behind' }
  return { key: 'behind', text: 'Behind schedule' }
}

/**
 * The sales team's week (Monday to today): the team's goal, what has been sold, what is left, and each person's progress
 * against their own weekly target as a percentage (no dollar amounts per person).
 */
export function salesWeek({ rows, salesRows, people, left = [], plan, today, weeklyTarget = 0 }) {
  const weeks = num(plan?.weeks) || 10
  const goal = (num(plan?.revenue_target) || 800000) / weeks
  // Each person's weekly target: the "Revenue each person sells per week" setting when it is set, else the KPI plan's minimum spread over its weeks.
  const repWeekly = num(weeklyTarget) > 0 ? num(weeklyTarget) : (num(plan?.rep_goal) || 150000) / weeks
  const from = mondayOf(today)
  const sold = sum(within(rows, from, today), (r) => r.revenue_sold)
  const share = weekShare(today)
  const team = {
    goal, sold, remaining: Math.max(0, goal - sold), pct: goal ? sold / goal : 0, share,
    expected: goal * share, pace: paceWord(sold, goal * share, sold >= goal),
    jobsToday: sum(rows.filter((r) => r.date === today), (r) => r.jobs_sold),
    quotesToday: sum(rows.filter((r) => r.date === today), (r) => r.quotes),
  }
  // Only people who have sold in the last 45 days, so someone who left last season doesn't linger on the TV.
  const recent = addDays(today, -45)
  // Anyone who has left the team is not listed, even if they sent quotes before they went.
  const names = [...new Set(salesRows.filter((r) => r.date >= recent && r.date <= today).map((r) => r.salesperson))].filter((n) => n !== 'Unassigned' && !payLine(n, left))
  const list = []
  for (const name of names) {
    const mine = within(salesRows.filter((r) => r.salesperson === name), from, today)
    list.push({ name, pct: repWeekly ? sum(mine, (r) => r.revenue_sold) / repWeekly : 0, jobs: sum(mine, (r) => r.jobs_sold) })
  }
  for (const p of people ?? []) {
    const n = String(p.name ?? '').trim()
    if (n && !list.some((x) => x.name.toLowerCase() === n.toLowerCase() || x.name.toLowerCase().startsWith(n.toLowerCase() + ' '))) list.push({ name: n, pct: 0, jobs: 0 })
  }
  list.sort((a, b) => b.pct - a.pct || a.name.localeCompare(b.name))
  return { team, reps: list, from }
}

/**
 * Production against the Christmas Eve target: how much of the season's production is done, how many jobs a working day it
 * takes to finish, how fast the crews are going now (the last 14 days), and how much faster they would need to go.
 */
export function production({ salesRows, installed, goal, seasonStart, seasonEnd, today, fallbackJob = 2500, slips = 0 }) {
  const jobsDone = sum(within(salesRows, seasonStart, today), (r) => r.jobs_completed)
  const avgJob = jobsDone >= 8 ? installed / jobsDone : fallbackJob
  const remainingRevenue = Math.max(0, goal - installed)
  const jobsLeft = avgJob > 0 ? Math.ceil(remainingRevenue / avgJob) : 0
  const daysLeft = workdaysBetween(today, seasonEnd)
  const required = daysLeft > 0 ? jobsLeft / daysLeft : jobsLeft
  const since = addDays(today, -13)
  const recent = within(salesRows, since < seasonStart ? seasonStart : since, today)
  const recentDays = workdaysBetween(since < seasonStart ? seasonStart : since, today)
  const current = recentDays > 0 ? sum(recent, (r) => r.jobs_completed) / recentDays : 0
  const monthFrom = `${today.slice(0, 7)}-01`
  const monthJobs = sum(within(salesRows, monthFrom, today), (r) => r.jobs_completed)
  const total = daysBetween(seasonStart, seasonEnd) + 1
  const elapsed = Math.max(0, Math.min(total, daysBetween(seasonStart, today) + 1))
  return {
    pct: goal ? installed / goal : 0, jobsDone, jobsLeft, jobsTotal: jobsDone + jobsLeft, avgJob,
    daysLeft, calendarDaysLeft: Math.max(0, daysBetween(today, seasonEnd)), required, current,
    improvement: current > 0 ? Math.max(0, required / current - 1) : null,
    pace: paceWord(installed / (goal || 1), elapsed / total, installed >= goal),
    weekJobs: sum(within(salesRows, mondayOf(today), today), (r) => r.jobs_completed),
    callbacks: slips, monthJobs, callbackRate: monthJobs > 0 ? slips / monthJobs : null,
  }
}

const growth = (now, then) => (then > 0 ? now / then - 1 : null)

const monthDays = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).getUTCDate() }

/**
 * Last season's own figures (entered by month from the books) for the dates from `from` to `to`.
 * A month that only partly falls in the window counts for the matching share of its days. A column nobody filled in is null.
 */
export function manualTotals(months, from, to) {
  const out = { revenueSold: null, revenueCompleted: null, jobsSold: null, jobsCompleted: null, laborCost: null }
  const cols = [['revenueSold', 'revenue_sold'], ['revenueCompleted', 'revenue_completed'], ['jobsSold', 'jobs_sold'], ['jobsCompleted', 'jobs_completed'], ['laborCost', 'labor_cost']]
  for (const m of months ?? []) {
    const first = m.month
    // The season closes 15 December and nothing is completed after it (Clark confirmed $0 for 16–31 Dec), so December's whole entry sits in its first 15 days.
    const days = first.slice(5, 7) === '12' ? 15 : monthDays(first)
    const last = addDays(first, days - 1)
    const a = from > first ? from : first
    const b = to < last ? to : last
    if (b < a) continue
    const share = (daysBetween(a, b) + 1) / days
    for (const [k, c] of cols) if (m[c] != null && m[c] !== '') out[k] = (out[k] ?? 0) + num(m[c]) * share
  }
  return out
}

/** This season so far against the same days a year ago, as percentages. */
export function yearOverYear({ rows, salesRows, seasonStart, today, lastSeason = [], speeds = {} }) {
  const lastFrom = shiftYear(seasonStart, -1)
  const lastTo = shiftYear(today, -1)
  const now = (list, f) => sum(within(list, seasonStart, today), f)
  const then = (list, f) => sum(within(list, lastFrom, lastTo), f)
  const man = manualTotals(lastSeason, lastFrom, lastTo)
  // Last season's own figures win where they were entered; otherwise Jobber's records are used.
  const pick = (entered, fromJobber) => (entered != null ? entered : fromJobber)
  return {
    lastFrom, lastTo, usedBooks: Object.values(man).some((v) => v != null),
    sales: growth(now(rows, (r) => r.revenue_sold), pick(man.revenueSold, then(rows, (r) => r.revenue_sold))),
    production: growth(now(rows, (r) => r.revenue_installed), pick(man.revenueCompleted, then(rows, (r) => r.revenue_installed))),
    jobs: growth(now(salesRows, (r) => r.jobs_completed), pick(man.jobsCompleted, then(salesRows, (r) => r.jobs_completed))),
    // Install speed, Christmas and permanent separately: hours per person per job against last year (lower is faster).
    // Each is null until both years have timesheets for that kind of job.
    speed: Object.fromEntries(['christmas', 'permanent'].map((k) => {
      const now = speeds[k]?.now ?? null
      const then = speeds[k]?.then ?? null
      return [k, { now, then, v: num(now) > 0 && num(then) > 0 ? growth(num(now), num(then)) : null }]
    })),
    soldJobs: growth(now(rows, (r) => r.jobs_sold), pick(man.jobsSold, then(rows, (r) => r.jobs_sold))),
  }
}

/** Last season's whole-season labor cost as a share of the work completed, from the books (null until both are entered). */
export function lastSeasonLabor(lastSeason) {
  const labor = (lastSeason ?? []).reduce((a, m) => a + (m.labor_cost != null && m.labor_cost !== '' ? num(m.labor_cost) : 0), 0)
  const rev = (lastSeason ?? []).reduce((a, m) => a + (m.revenue_completed != null && m.revenue_completed !== '' ? num(m.revenue_completed) : 0), 0)
  const any = (lastSeason ?? []).some((m) => m.labor_cost != null && m.labor_cost !== '')
  return any && rev > 0 ? labor / rev : null
}

/** Labor as a share of revenue against the target, jobs per labor hour, and whether the weekly share is improving. */
export function laborView({ rows, laborStart, today, target, costedJobs = 0, laborHours = 0 }) {
  const weeks = []
  for (let s = mondayOf(laborStart > today ? today : laborStart); s <= today; s = addDays(s, 7)) {
    const w = within(rows, s < laborStart ? laborStart : s, addDays(s, 6) > today ? today : addDays(s, 6))
    const costed = sum(w, (r) => r.revenue_costed)
    weeks.push(costed > 0 ? sum(w, (r) => r.labor) / costed : null)
  }
  const have = weeks.filter((x) => x != null)
  let trend = null
  if (have.length >= 2) {
    const d = have[have.length - 1] - have[have.length - 2]
    trend = d <= -0.01 ? 'improving' : d >= 0.01 ? 'declining' : 'steady'
  }
  const allCosted = sum(within(rows, laborStart, today), (r) => r.revenue_costed)
  const rate = allCosted > 0 ? sum(within(rows, laborStart, today), (r) => r.labor) / allCosted : null
  return {
    rate, target, ok: rate == null ? null : rate <= target, trend, weeks,
    jobsPerHour: laborHours > 0 ? costedJobs / laborHours : null,
  }
}

/**
 * How many more jobs have to be sold, and per week, to reach the goal once the work already done and the work already
 * scheduled are counted. (installed = completed so far, scheduled = booked to finish after today, both in dollars.)
 */
export function sellingGap({ goal, installed, scheduled, avgTicket, today, deadline }) {
  const gap = Math.max(0, num(goal) - num(installed) - num(scheduled))
  const jobs = avgTicket > 0 ? Math.ceil(gap / avgTicket) : 0
  const days = Math.max(1, daysBetween(today, deadline))
  return { gap, jobs, perWeek: jobs / (days / 7), weeksLeft: days / 7, reached: gap <= 0 }
}
