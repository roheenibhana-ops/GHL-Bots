// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/scoreboard.js) so the maths is identical while the two run side by side.
import { dayOfMonth, daysBetween, monthBounds, saturdayOf } from './dates'
import { addDays, shiftYear } from './trends'

const num = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}

/**
 * Scoreboard math, ported from the prototype.
 *
 * settings: the `settings` row (rates as fractions, e.g. 0.30)
 * rows:     `daily_totals` rows (date as YYYY-MM-DD)
 * today:    YYYY-MM-DD in Pacific time
 * marketingRows: optional `marketing_spend` rows (week_start = the Monday, amount)
 */
/**
 * `payroll` is the real on-site labor cost from payroll for stretches of days ({ from_date, to_date, amount }). For those days
 * the real figure replaces the timesheet-and-rate estimate (and the fixed weekly pay), set against all the work completed in them.
 * Days with no payroll entry keep using the estimate.
 */
export function computeScoreboard(settings, rows, today, marketingRows = [], payroll = []) {
  const cfg = {
    seasonStart: settings.season_start,
    seasonEnd: settings.season_end,
    revGoal: num(settings.revenue_goal),
    closeGoal: num(settings.close_rate_goal) * 100,
    laborTarget: num(settings.labor_rate_target) * 100,
    laborStart: settings.labor_tracking_start || settings.season_start,
    // Selling starts earlier than the season (deposits are taken from January), so sales numbers count from here.
    salesStart: settings.sales_start || settings.season_start,
    dailyCapacity: num(settings.daily_capacity),
    backlogLow: num(settings.backlog_low_days),
    backlogHigh: num(settings.backlog_high_days),
    reviewGoal: num(settings.review_goal_monthly),
  }

  const entries = (payroll ?? []).map((e) => ({ from: e.from_date, to: e.to_date && e.to_date < today ? e.to_date : today, amount: num(e.amount) })).filter((e) => e.from && e.to && e.to >= e.from)
  const covered = (k) => entries.some((e) => k >= e.from && k <= e.to)
  const pr = { rev: 0, materials: 0, expenses: 0, labor: entries.reduce((a, e) => a + e.amount, 0), through: entries.reduce((a, e) => (e.to > a ? e.to : a), '') }

  // Season to date: inside the season and not in the future.
  const s = { leads: 0, quotes: 0, jobs: 0, revSold: 0, revInst: 0, revCosted: 0, revInstTimed: 0, instSales: 0, labor: 0, laborHours: 0, laborHoursUnrated: 0, laborActual: 0, materials: 0, expenses: 0, payments: 0,
    soldRet: 0, soldKnown: 0, revSoldRet: 0, revSoldKnown: 0, monthReviews: 0 }
  const month = monthBounds(today)
  // Last season, the same dates a year earlier, for the average job value comparison.
  const prevStart = shiftYear(cfg.salesStart, -1) // last year's average job over the same stretch of the year as this year's
  const prevEnd = shiftYear(cfg.seasonEnd, -1)
  let prevRev = 0
  let prevJobs = 0
  for (const d of rows) {
    const k = d.date
    if (k >= cfg.seasonStart && k <= cfg.seasonEnd && k <= today) {
      s.leads += num(d.leads)
      s.revInst += num(d.revenue_installed)
      const paid = covered(k)
      if (paid) { pr.rev += num(d.revenue_installed); pr.materials += num(d.materials); pr.expenses += num(d.expenses) }
      const timed = k >= cfg.laborStart && !paid // timesheets only count from the day the crews started using them, and not for days payroll covers
      if (timed) s.revInstTimed += num(d.revenue_installed)
      s.labor += timed ? num(d.labor) : 0
      // Revenue of installed jobs that have job costing recorded (older views without the column: all of it).
      s.revCosted += timed ? num(d.revenue_costed ?? d.revenue_installed) : 0
      s.laborHours += timed ? num(d.labor_hours) : 0
      s.laborHoursUnrated += timed ? num(d.labor_hours_unrated ?? d.labor_hours) : 0
      s.materials += timed ? num(d.materials) : 0
      s.expenses += timed ? num(d.expenses) : 0
      s.laborActual += timed ? num(d.labor_actual ?? d.labor) : 0
    }
    // Sales-side numbers count from the sales start, which can be earlier than the season.
    if (k >= cfg.salesStart && k <= cfg.seasonEnd && k <= today) {
      s.instSales += num(d.revenue_installed)
      s.quotes += num(d.quotes)
      s.jobs += num(d.jobs_sold)
      s.revSold += num(d.revenue_sold)
      s.payments += num(d.payments)
      s.soldRet += num(d.jobs_sold_returning)
      s.soldKnown += num(d.jobs_sold_known)
      s.revSoldRet += num(d.revenue_sold_returning)
      s.revSoldKnown += num(d.revenue_sold_known)
    }
    if (k >= prevStart && k <= prevEnd) {
      prevRev += num(d.revenue_sold)
      prevJobs += num(d.jobs_sold)
    }
    // Reviews count the current calendar month only.
    if (k >= month.start && k <= month.end) s.monthReviews += num(d.reviews)
  }

  // Marketing spend for weeks that overlap the season so far (a week counts if any of it is in the season).
  let marketing = 0
  for (const w of marketingRows) {
    if (daysBetween(w.week_start, cfg.seasonStart) <= 6 && w.week_start <= today && w.week_start <= cfg.seasonEnd) marketing += num(w.amount)
  }

  // 1. Revenue vs goal
  const seasonDays = Math.max(1, daysBetween(cfg.seasonStart, cfg.seasonEnd) + 1)
  const elapsed = Math.max(0, Math.min(seasonDays, daysBetween(cfg.seasonStart, today) + 1))
  const daysLeft = today <= cfg.seasonEnd ? Math.max(1, daysBetween(today, cfg.seasonEnd) + 1) : 1
  const remaining = Math.max(0, cfg.revGoal - s.revInst)
  const revPct = cfg.revGoal ? s.revInst / cfg.revGoal : 0
  // Red / orange / green against where the season should be by now (how far through the season we are).
  // Reaching the full goal is always green.
  const paceRatio = elapsed > 0 ? revPct / (elapsed / seasonDays) : 1
  let status = 'red'
  let statusText = 'Behind pace'
  if (revPct >= 1) { status = 'green'; statusText = 'Goal reached' }
  else if (paceRatio >= 0.95) { status = 'green'; statusText = 'On pace' }
  else if (paceRatio >= 0.75) { status = 'orange'; statusText = 'Close to pace' }
  const revenue = {
    installed: s.revInst,
    goal: cfg.revGoal,
    remaining,
    pct: revPct,
    daysLeft,
    dailyPace: remaining / daysLeft,
    onPace: revPct >= (elapsed / seasonDays) * 0.95,
    paceRatio,
    seasonShare: elapsed / seasonDays,
    // Sold since sales began, less what has been finished since then: work that is lined up but not done (about right, as a
    // finished job isn't matched to the exact sale it came from).
    booked: Math.max(0, s.revSold - s.instSales),
    status,
    statusText,
  }

  // 2. Close rate
  const closeRate = s.quotes ? s.jobs / s.quotes : 0
  const close = {
    rate: closeRate,
    jobs: s.jobs,
    quotes: s.quotes,
    goal: cfg.closeGoal,
    ok: s.quotes ? closeRate * 100 >= cfg.closeGoal : null,
  }

  // Fixed weekly pay (not tied to hours): $ per week for every week of the season so far, shared across all
  // revenue in proportion to the part of it that has job costing, so the labor rate and margin stay on one basis.
  // It stops counting after the last day set in "Fixed weekly pay ends" (someone who has left), and keeps what was already counted before that.
  const fixedEnd = settings.labor_fixed_until && settings.labor_fixed_until < today ? settings.labor_fixed_until : today
  let timedDays = fixedEnd >= cfg.laborStart ? Math.max(0, Math.min(elapsed, daysBetween(cfg.laborStart, fixedEnd) + 1)) : 0
  if (entries.length) for (let k = cfg.laborStart; k <= fixedEnd; k = addDays(k, 1)) if (covered(k) && timedDays > 0) timedDays--
  const fixedTotal = (num(settings.labor_fixed_weekly) * timedDays) / 7
  const fixedShare = s.revInstTimed > 0 ? fixedTotal * Math.min(1, s.revCosted / s.revInstTimed) : 0
  s.labor += fixedShare
  s.laborActual += fixedShare
  // Then the real payroll figure and the work completed in the days it covers.
  s.labor += pr.labor
  s.laborActual += pr.labor
  s.revCosted += pr.rev
  s.materials += pr.materials
  s.expenses += pr.expenses

  // 3. Labor rate (lower is better)
  // Only jobs with costing recorded count: Jobber tracks costs from the day job costing was switched on.
  const tracked = s.revCosted > 0
  const laborRate = tracked ? s.labor / s.revCosted : 0
  const labor = {
    rate: laborRate,
    labor: s.labor,
    installed: s.revInst,
    costed: s.revCosted,
    hours: s.laborHours,
    estimatedHours: s.laborHoursUnrated,
    actual: Math.min(s.labor, s.laborActual),
    estimated: Math.max(0, s.labor - s.laborActual),
    hourlyRate: num(settings.labor_hourly_rate),
    payroll: pr.labor, payrollThrough: pr.through,
    tracked,
    target: cfg.laborTarget,
    ok: tracked ? laborRate * 100 <= cfg.laborTarget : null,
  }

  // Margin: only over jobs that have costs recorded, so jobs without time logged don't inflate it.
  const cost = s.labor + s.materials + s.expenses
  const marginTracked = s.revCosted > 0
  const margin = {
    tracked: marginTracked,
    revenue: s.revCosted,
    cost,
    profit: s.revCosted - cost,
    pct: marginTracked ? (s.revCosted - cost) / s.revCosted : 0,
    labor: s.labor, materials: s.materials, expenses: s.expenses,
  }

  // Returning customers: share of jobs sold to clients who already had a job before the season.
  const returning = {
    known: s.soldKnown,
    jobs: s.soldRet,
    revenue: s.revSoldRet,
    knownRevenue: s.revSoldKnown,
    pct: s.soldKnown ? s.soldRet / s.soldKnown : 0,
    revenuePct: s.revSoldKnown ? s.revSoldRet / s.revSoldKnown : 0,
    since: cfg.salesStart,
  }

  // Average job value: revenue sold / jobs sold, this season so far against all of last season.
  const avgValue = s.jobs ? s.revSold / s.jobs : 0
  const lastValue = prevJobs ? prevRev / prevJobs : 0
  const avgJob = {
    value: avgValue, jobs: s.jobs, revenue: s.revSold,
    lastValue, lastJobs: prevJobs, lastRevenue: prevRev,
    change: avgValue && lastValue ? avgValue / lastValue - 1 : null,
  }

  // 4. Backlog
  // Booked work still to do: jobs Jobber has scheduled to end after today. (Revenue only counts jobs up to today.)
  const backlogDollars = rows.reduce((a, d) => a + (d.date > today ? num(d.revenue_installed) : 0), 0)
  const backlogDays = cfg.dailyCapacity ? backlogDollars / cfg.dailyCapacity : 0
  let message = 'Healthy backlog'
  if (backlogDays < cfg.backlogLow) message = 'Keep selling'
  else if (backlogDays > cfg.backlogHigh) message = "Stop selling, you're overbooked"
  const backlog = {
    dollars: backlogDollars,
    days: backlogDays,
    capacity: cfg.dailyCapacity,
    message,
    ok: message === 'Healthy backlog',
  }

  // 5. Reviews vs monthly goal
  const daysLeftMonth = Math.max(1, month.days - dayOfMonth(today) + 1)
  const need = Math.max(0, cfg.reviewGoal - s.monthReviews)
  const reviews = {
    count: s.monthReviews,
    goal: cfg.reviewGoal,
    need,
    perDay: need / daysLeftMonth,
    pct: cfg.reviewGoal ? s.monthReviews / cfg.reviewGoal : 0,
    ok:
      s.monthReviews >= cfg.reviewGoal ||
      (cfg.reviewGoal > 0 && s.monthReviews / cfg.reviewGoal >= (dayOfMonth(today) / month.days) * 0.9),
  }

  return {
    revenue,
    close,
    labor,
    margin,
    returning,
    avgJob,
    backlog,
    reviews,
    // New leads (new clients, every source): today, and since Saturday morning (Clark's weekend check).
    recentLeads: (() => {
      const sat = saturdayOf(today)
      let todayN = 0
      let sinceSat = 0
      for (const d of rows) {
        const n = num(d.leads)
        if (d.date === today) todayN += n
        if (d.date >= sat && d.date <= today) sinceSat += n
      }
      return { today: todayN, sinceSaturday: sinceSat, saturday: sat }
    })(),
    strip: {
      leads: s.leads, quotes: s.quotes, jobs: s.jobs, revSold: s.revSold, payments: s.payments,
      marketing, costPerLead: s.leads && marketing ? marketing / s.leads : null,
    },
  }
}
