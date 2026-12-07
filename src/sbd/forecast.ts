// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/forecast.js); only the import paths differ.
import { daysBetween } from './dates'
import { addDays } from './trends'

const num = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}

/** Starting points for the three cases, as changes on this year. Everything here is a guess to be changed, not a prediction. */
export const DEFAULT_SCENARIOS = [
  { key: 'low', name: 'Cautious', leads: -10, close: -10, job: -5, repeat: -10 },
  { key: 'base', name: 'Steady', leads: 10, close: 0, job: 3, repeat: 5 },
  { key: 'high', name: 'Growth', leads: 25, close: 5, job: 5, repeat: 15 },
]

/**
 * What this year looks like, from the scoreboard's own numbers: new leads, jobs sold and revenue sold from the start of the sales year to today,
 * split into new customers and returning ones (the same flag the Returning customers tile uses), plus an estimate for the rest of the season at the
 * pace of the last 4 weeks. `rows` are the daily totals.
 */
export function baseline({ rows, today, salesStart, seasonEnd }) {
  const within = (a, b) => (rows ?? []).filter((d) => d.date >= a && d.date <= b)
  const sum = (list, k) => list.reduce((t, d) => t + num(d[k]), 0)
  const ytdRows = within(salesStart, today)
  const recent = within(addDays(today, -27), today)
  const weeksLeft = seasonEnd && seasonEnd > today ? daysBetween(today, seasonEnd) / 7 : 0
  const pick = (list) => ({ rev: sum(list, 'revenue_sold'), jobs: sum(list, 'jobs_sold'), leads: sum(list, 'leads'), retRev: sum(list, 'revenue_sold_returning'), retJobs: sum(list, 'jobs_sold_returning') })
  const ytd = pick(ytdRows)
  const pace = pick(recent)
  const rest = { rev: (pace.rev / 4) * weeksLeft, jobs: (pace.jobs / 4) * weeksLeft, leads: (pace.leads / 4) * weeksLeft, retRev: (pace.retRev / 4) * weeksLeft, retJobs: (pace.retJobs / 4) * weeksLeft }
  const full = { rev: ytd.rev + rest.rev, jobs: ytd.jobs + rest.jobs, leads: ytd.leads + rest.leads, retRev: ytd.retRev + rest.retRev, retJobs: ytd.retJobs + rest.retJobs }
  full.newRev = Math.max(0, full.rev - full.retRev)
  full.newJobs = Math.max(0, full.jobs - full.retJobs)
  return {
    ytd, rest, full, weeksLeft,
    // Jobs from new customers over new leads: approximate, since some jobs come from leads that landed earlier.
    closeRate: full.leads ? full.newJobs / full.leads : 0,
    avgNew: full.newJobs ? full.newRev / full.newJobs : 0,
    avgReturning: full.retJobs ? full.retRev / full.retJobs : 0,
    returningShare: full.rev ? full.retRev / full.rev : 0,
  }
}

/**
 * Next year for one case. New customers: leads x close rate x average job, each changed by the case's percentages. Returning customers: this year's
 * returning revenue, changed by the case's percentage (the customers won this year are next year's returning ones, so it can rise). Crew labor at this
 * year's labor rate leaves the margin before materials and overhead.
 */
export function project(base, sc, laborRate = null) {
  const leads = base.full.leads * (1 + num(sc.leads) / 100)
  const close = Math.min(1, Math.max(0, base.closeRate * (1 + num(sc.close) / 100)))
  const avgNew = base.avgNew * (1 + num(sc.job) / 100)
  const newJobs = leads * close
  const newRev = newJobs * avgNew
  const retRev = base.full.retRev * (1 + num(sc.repeat) / 100)
  const avgRet = base.avgReturning * (1 + num(sc.job) / 100)
  const retJobs = avgRet ? retRev / avgRet : 0
  const rev = newRev + retRev
  const labor = laborRate != null ? rev * laborRate : null
  return {
    leads, close, avgNew, newJobs, newRev, retRev, retJobs, rev, jobs: newJobs + retJobs,
    change: base.full.rev ? rev / base.full.rev - 1 : null,
    labor, margin: labor != null ? rev - labor : null,
  }
}

/**
 * Working backwards from a revenue goal: what the goal needs beyond the seasonal business, and how many jobs of each off-season kind that takes.
 * `mix` is [{ name, pct, avg }] (the share of the gap each kind should cover and its average job); `months` is how many months those jobs are sold over;
 * `closeRate` turns jobs into leads.
 */
export function goalPlan({ target, seasonal, mix, months, closeRate }) {
  const gap = Math.max(0, num(target) - num(seasonal))
  const m = Math.max(1, num(months))
  const rows = (mix ?? []).map((x) => {
    const revenue = gap * (num(x.pct) / 100)
    const jobs = num(x.avg) > 0 ? revenue / num(x.avg) : null
    return { name: x.name, pct: num(x.pct), avg: num(x.avg), revenue, jobs, perMonth: jobs != null ? jobs / m : null, perWeek: jobs != null ? jobs / (m * 4.345) : null, leads: jobs != null && num(closeRate) > 0 ? jobs / num(closeRate) : null }
  })
  // Only kinds that carry some of the gap count; one with a share but no average job makes the total unknown.
  const used = rows.filter((r) => r.pct > 0)
  const jobs = used.length && used.every((r) => r.jobs != null) ? used.reduce((a, r) => a + r.jobs, 0) : null
  return { gap, covered: gap === 0, rows, jobs, perMonth: jobs != null ? jobs / m : null, mixTotal: rows.reduce((a, r) => a + r.pct, 0) }
}

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/**
 * The goal plan split into months: the same amount of each kind of work every month, starting in `startMonth` (1 = January), with a running total.
 * `plan` is what goalPlan returns. Months wrap past December.
 */
export function monthlyPlan(plan, months, startMonth = 1) {
  const m = Math.max(1, Math.round(num(months)))
  const out = []
  let running = 0
  for (let i = 0; i < m; i++) {
    const revenue = plan.rows.reduce((a, r) => a + r.revenue, 0) / m
    running += revenue
    out.push({
      name: MONTHS[(startMonth - 1 + i) % 12],
      jobs: Object.fromEntries(plan.rows.map((r) => [r.name, r.jobs != null ? r.jobs / m : null])),
      revenue, running,
      leads: plan.rows.every((r) => r.pct === 0 || r.leads != null) ? plan.rows.reduce((a, r) => a + (r.leads ?? 0), 0) / m : null,
    })
  }
  return out
}

/**
 * Revenue sold in each of the 12 months this year: the months so far as they were, and the rest of the season at the pace of the last 4 weeks
 * (nothing after the season ends). This is the starting figure for Christmas and returning revenue in each month.
 */
export function monthTotals({ rows, today, salesStart, seasonEnd }) {
  const totals = Array(12).fill(0)
  const list = rows ?? []
  for (const d of list) if (d.date >= salesStart && d.date <= today) totals[Number(d.date.slice(5, 7)) - 1] += num(d.revenue_sold)
  const recent = list.filter((d) => d.date >= addDays(today, -27) && d.date <= today).reduce((a, d) => a + num(d.revenue_sold), 0)
  const daily = recent / 28
  if (seasonEnd && seasonEnd > today) {
    for (let day = addDays(today, 1); day <= seasonEnd; day = addDays(day, 1)) totals[Number(day.slice(5, 7)) - 1] += daily
  }
  return totals
}

/** The same as shares that add to 1. */
export function monthShape(args) {
  const totals = monthTotals(args)
  const all = totals.reduce((a, b) => a + b, 0)
  return all ? totals.map((t) => t / all) : totals.map(() => 1 / 12)
}

/**
 * Fills the quiet months first. `xmas` is the revenue expected in each of the 12 months from Christmas and returning customers. The gap to `target`
 * is added to the lowest months until they reach a common level, so a month Christmas already fills gets nothing and the year comes out as even as it can.
 */
export function levelMonths({ xmas, target }) {
  const base = xmas.map(num)
  const have = base.reduce((a, b) => a + b, 0)
  const gap = Math.max(0, num(target) - have)
  if (gap === 0) return { level: null, gap: 0, months: base.map((x, i) => ({ name: MONTHS[i], xmas: x, add: 0, total: x })) }
  const need = (L) => base.reduce((a, x) => a + Math.max(0, L - x), 0)
  let lo = Math.min(...base)
  let hi = Math.max(...base) + gap
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2
    if (need(mid) < gap) lo = mid
    else hi = mid
  }
  const level = (lo + hi) / 2
  const months = base.map((x, i) => { const add = Math.max(0, level - x); return { name: MONTHS[i], xmas: x, add, total: x + add } })
  return { level, gap, months }
}

/**
 * What a steady number of permanent jobs a month means for the crews and the goal. `gap` is what the goal needs from off-season work in the year;
 * `months` is how many months a year they are sold (12 for year round).
 */
export function crewPlan({ jobsPerMonth, crews, avgJob, gap, closeRate, months = 12 }) {
  const perMonth = num(jobsPerMonth)
  const m = Math.max(1, num(months))
  const perYear = perMonth * m
  const c = Math.max(1, num(crews))
  const revenueYear = num(avgJob) > 0 ? perYear * num(avgJob) : null
  return {
    perYear,
    perWeek: perMonth / 4.345,
    perCrewWeek: perMonth / 4.345 / c,
    perCrewMonth: perMonth / c,
    revenueYear,
    revenueMonth: revenueYear != null ? revenueYear / m : null,
    shareOfGap: revenueYear != null && num(gap) > 0 ? revenueYear / num(gap) : null,
    neededAvg: perYear > 0 && num(gap) > 0 ? num(gap) / perYear : null,
    leadsPerMonth: num(closeRate) > 0 ? perMonth / num(closeRate) : null,
  }
}

/** Starting guesses for the size mix of permanent jobs (share of jobs, average price, crew-days to install). Change them to what is true. */
export const DEFAULT_SIZES = [
  { name: 'Small', share: 70, avg: 3500, days: 1 },
  { name: 'Medium', share: 25, avg: 9000, days: 2 },
  { name: 'Large', share: 5, avg: 20000, days: 4 },
]

/**
 * Working in crew-days. A size mix gives the average job and the average crew-days a job takes; the crews' days in a month then say how many jobs fill them,
 * the revenue that earns, and what each crew-day earns. Against `gap` (what the goal needs from this work in a year) it shows how full the crews would have to be.
 */
export function crewDays({ crews, daysPerMonth, sizes, gap, closeRate }) {
  const list = sizes ?? []
  const shareTotal = list.reduce((a, x) => a + num(x.share), 0)
  const w = (k) => (shareTotal > 0 ? list.reduce((a, x) => a + (num(x.share) / shareTotal) * num(x[k]), 0) : 0)
  const avgJob = w('avg')
  const avgDays = w('days')
  const availableDays = Math.max(0, num(crews)) * Math.max(0, num(daysPerMonth))
  const jobsPerMonth = avgDays > 0 ? availableDays / avgDays : null
  const revenueMonth = jobsPerMonth != null ? jobsPerMonth * avgJob : null
  const perCrewDay = avgDays > 0 ? avgJob / avgDays : null
  const neededMonth = num(gap) / 12
  return {
    shareTotal, avgJob, avgDays, availableDays, jobsPerMonth, revenueMonth,
    revenueYear: revenueMonth != null ? revenueMonth * 12 : null,
    perCrewDay,
    neededPerCrewDay: availableDays > 0 ? neededMonth / availableDays : null,
    // How many of the crews' days the goal's gap would take at this mix, as a share of the days they have.
    daysNeededShare: perCrewDay && availableDays > 0 ? neededMonth / perCrewDay / availableDays : null,
    shareOfGap: revenueMonth != null && neededMonth > 0 ? revenueMonth / neededMonth : null,
    leadsPerMonth: jobsPerMonth != null && num(closeRate) > 0 ? jobsPerMonth / num(closeRate) : null,
  }
}

/** Starting guesses for how much each channel's leads could grow, in percent. */
export const DEFAULT_GROWTH = { 'Paid advertising': 0, 'Organic and online': 50, 'Local marketing': 25, Referral: 100, Other: 0 }

/**
 * Where the leads would come from. `channels` are the Channels report rows for the year so far (leads, sold, spend) over `months` months;
 * `growth` is the percent each channel's leads could grow. Jobs come from each channel's own close rate, and are compared with the jobs and leads the crews
 * need. Only new customers count here, not Christmas customers coming back.
 */
export function marketingPlan({ channels, months, growth = {}, needJobs, needLeads, avgJob }) {
  const m = Math.max(1, num(months))
  const rows = (channels ?? []).filter((c) => c.channel !== 'Existing customers' && c.channel !== 'Not set' && (c.leads > 0 || c.spend > 0)).map((c) => {
    const now = c.leads / m
    const g = num(growth[c.channel])
    const then = now * (1 + g / 100)
    const close = c.leads >= 5 ? c.sold / c.leads : 0
    const costPerLead = c.spend > 0 && c.leads > 0 ? c.spend / c.leads : null
    return { channel: c.channel, now, g, then, close, jobs: then * close, costPerLead, extraSpend: costPerLead != null ? Math.max(0, then - now) * costPerLead : null }
  })
  const leadsNow = rows.reduce((a, r) => a + r.now, 0)
  const leadsThen = rows.reduce((a, r) => a + r.then, 0)
  const jobsThen = rows.reduce((a, r) => a + r.jobs, 0)
  const jobsNow = rows.reduce((a, r) => a + r.now * r.close, 0)
  return {
    rows, leadsNow, leadsThen, jobsNow, jobsThen,
    extraSpend: rows.reduce((a, r) => a + (r.extraSpend ?? 0), 0),
    revenueThen: num(avgJob) > 0 ? jobsThen * num(avgJob) : null,
    shortJobs: needJobs != null ? Math.max(0, num(needJobs) - jobsThen) : null,
    shortLeads: needLeads != null ? Math.max(0, num(needLeads) - leadsThen) : null,
    coverage: num(needJobs) > 0 ? jobsThen / num(needJobs) : null,
  }
}
