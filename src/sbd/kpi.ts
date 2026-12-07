// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/kpi.js) so the maths is identical while the two run side by side.
import { addDays } from './trends'

const num = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}

export const WORK_DAYS_PER_WEEK = 5

export const DEFAULT_PLAN = {
  start_date: '2026-10-12', weeks: 10, revenue_target: 800000, avg_ticket: 2500, rep_goal: 150000,
  lead_to_appt: 0.6, appt_to_quote: 0.9, quote_to_sold: 0.5,
  source_mix: [
    { name: 'Yard signs', share: 25 }, { name: 'Meta ads', share: 25 }, { name: 'Referral', share: 15 },
    { name: 'Existing CRMs', share: 15 }, { name: 'Google Business Profile (organic)', share: 10 },
    { name: 'Ride the Wave (organic Facebook groups)', share: 10 },
  ],
}

/** Everything needed to hit `revenue` selling at `ticket`, worked back up the funnel. */
export function funnel(revenue, p) {
  const ticket = num(p.avg_ticket) || 1
  const jobs = Math.ceil(num(revenue) / ticket)
  const quotes = Math.ceil(jobs / (num(p.quote_to_sold) || 1))
  const appts = Math.ceil(quotes / (num(p.appt_to_quote) || 1))
  const leads = Math.ceil(appts / (num(p.lead_to_appt) || 1))
  return { revenue: num(revenue), leads, appts, quotes, jobs }
}

/** The whole plan in numbers. `repCount` is how many reps are on the team (each has the same goal). */
export function planNumbers(p, repCount) {
  const weeks = Math.max(1, num(p.weeks))
  const days = weeks * WORK_DAYS_PER_WEEK
  const team = funnel(p.revenue_target, p)
  const rep = funnel(p.rep_goal, p)
  const per = (f, d) => ({ leads: f.leads / d, appts: f.appts / d, quotes: f.quotes / d, jobs: f.jobs / d, revenue: f.revenue / d })
  const mix = p.source_mix ?? []
  const mixTotal = mix.reduce((a, s) => a + num(s.share), 0)
  const sources = mix.map((s) => {
    const share = num(s.share) / 100
    return { name: s.name, share: num(s.share), leads: team.leads * share, appts: team.appts * share, jobs: team.jobs * share, revenue: team.revenue * share, leadsPerWeek: (team.leads * share) / weeks }
  })
  const repsTotal = num(p.rep_goal) * repCount
  return {
    weeks, days, team, rep, teamPerWeek: per(team, weeks), teamPerDay: per(team, days), repPerWeek: per(rep, weeks), repPerDay: per(rep, days), teamPerCalDay: per(team, Math.max(1, Math.round(weeks * 7))), repPerCalDay: per(rep, Math.max(1, Math.round(weeks * 7))),
    sources, mixTotal, repCount, repsTotal, gap: Math.max(0, num(p.revenue_target) - repsTotal),
    endDate: addDays(p.start_date, Math.round(weeks * 7) - 1),
    endToEnd: num(p.lead_to_appt) * num(p.appt_to_quote) * num(p.quote_to_sold),
  }
}

/** How far through the plan `today` is (0 to 1), by calendar days. */
export function planShare(p, today) {
  const total = num(p.weeks) * 7
  if (!total || today < p.start_date) return 0
  const elapsed = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${p.start_date}T00:00:00Z`)) / 86400000) + 1
  return Math.max(0, Math.min(1, elapsed / total))
}

// ---- real numbers from Jobber, set against the plan ---------------------------------------------

const KEYWORDS = [
  ['yard', ['yard', 'sign']],
  ['meta', ['meta', 'facebook ad', 'fb ad', 'instagram']],
  ['referr', ['referr', 'word of mouth']],
  ['crm', ['crm', 'existing', 'past customer', 'repeat', 'returning']],
  ['google', ['google', 'gmb', 'gbp', 'maps']],
  ['wave', ['wave', 'facebook group', 'fb group']],
  ['eddm', ['eddm', 'direct mail', 'postcard', 'mailer']],
  ['door', ['door', 'hanger', 'canvass']],
]

/** Which plan source a Jobber lead source text belongs to (by name), or null when none fits. */
export function matchSource(text, planNames) {
  const t = String(text ?? '').trim().toLowerCase()
  if (!t) return null
  for (const name of planNames) if (name.trim().toLowerCase() === t) return name
  for (const [key, words] of KEYWORDS) {
    if (!words.some((w) => t.includes(w))) continue
    const hit = planNames.find((n) => n.toLowerCase().includes(key))
    if (hit) return hit
  }
  return null
}

/** Counts leads by plan source. Leads with no source set, or one that fits no plan source, are counted separately. */
export function leadsBySource(leads, planNames) {
  const by = Object.fromEntries(planNames.map((n) => [n, 0]))
  let notSet = 0
  let other = 0
  for (const l of leads) {
    if (!String(l.lead_source ?? '').trim()) { notSet++; continue }
    const m = matchSource(l.lead_source, planNames)
    if (m) by[m]++
    else other++
  }
  return { by, notSet, other }
}

/**
 * One row per week of the plan up to the current week: what the plan says should happen that week against what
 * Jobber shows. `share` is how much of the week's plan should be done by `today` (1 for finished weeks).
 */
export function weeklyPlan(plan, nums, rows, appts, today) {
  const out = []
  for (let i = 0; i < Math.ceil(nums.weeks); i++) {
    const start = addDays(plan.start_date, i * 7)
    if (start > today) break
    const end = addDays(start, 6)
    const through = end < today ? end : today
    const days = Math.round((Date.parse(`${through}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1
    const inWeek = (r) => r.date >= start && r.date <= end
    const sum = (k) => rows.filter(inWeek).reduce((a, r) => a + num(r[k]), 0)
    out.push({
      week: i + 1, start, end, share: Math.min(1, days / 7),
      leads: sum('leads'), quotes: sum('quotes'), jobs: sum('jobs_sold'), revenue: sum('revenue_sold'),
      appts: appts.filter((d) => d >= start && d <= end).length,
    })
  }
  return out
}

/**
 * The plan's lead sources are the marketing budget's channels, so a channel added to the budget shows up here too.
 * Shares are kept by channel name (case-insensitive); a new channel starts at 0%.
 */
export function sourcesFromBudget(budgetNames, savedMix) {
  const share = new Map((savedMix ?? []).map((s) => [String(s.name).trim().toLowerCase(), Number(s.share) || 0]))
  return budgetNames.map((name) => ({ name, share: share.get(name.trim().toLowerCase()) ?? 0 }))
}
