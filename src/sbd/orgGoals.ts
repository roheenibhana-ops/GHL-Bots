// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/orgGoals.js); only the import paths differ.
import { money, pct } from './format'
import { planNumbers, planShare } from './kpi'

const num = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}
const sum = (list, f) => list.reduce((a, r) => a + num(f(r)), 0)
const TONE = { red: 'bad', orange: 'warn', green: 'good', ahead: 'good', reached: 'good', on: 'good', close: 'warn', behind: 'bad' }
const hrs = (h) => (h == null ? 'n/a' : `${h.toFixed(1)} hrs`)

/** One goal. `pct` fills the bar (0 to 1), `mark` is where the calendar says it should be, `tone` is good, warn or bad. */
const goal = (label, value, o = {}) => ({ label, value, target: null, pct: null, mark: null, tone: null, note: '', ...o })
/** Higher is better, set against where it should be by now. */
const pace = (done, expected) => (expected > 0 ? (done / expected >= 0.95 ? 'good' : done / expected >= 0.75 ? 'warn' : 'bad') : null)
const cap = (v) => Math.max(0, Math.min(1, v))

const fmt = (kind, v) => (kind === 'money' ? money(v) : kind === 'percent' ? `${Math.round(num(v) * 10) / 10}%` : (Math.round(num(v) * 100) / 100).toLocaleString('en-US'))
const day = (iso) => Date.parse(`${iso}T00:00:00Z`)

/** A goal typed in by hand. With a start and due date the bar gets a tick for where it should be today and a pace label; without them only done, close or not. */
export function customGoal(c, today) {
  const target = num(c.target)
  const cur = num(c.current)
  const g = goal(c.label, fmt(c.kind, cur), { target: fmt(c.kind, target), custom: true, id: c.id })
  if (target <= 0) return { ...g, target: null }
  if (c.lower_is_better) {
    g.pct = cap(cur / target)
    g.tone = cur <= target ? 'good' : cur <= target * 1.1 ? 'warn' : 'bad'
    g.note = cur <= target ? 'Within the limit' : 'Over the limit'
  } else {
    g.pct = cap(cur / target)
    if (c.start_date && c.due_date && day(c.due_date) > day(c.start_date)) {
      const share = cap((day(today) - day(c.start_date)) / (day(c.due_date) - day(c.start_date)))
      g.mark = share
      g.tone = cur >= target ? 'good' : pace(cur, target * share)
      g.note = `Due ${c.due_date}`
    } else if (cur >= target) g.tone = 'good'
  }
  return g
}

/**
 * The company goal and each team's goals, from numbers the scoreboard already works out.
 * Teams: Sales, Marketing, Production, Administrative.
 */
export function buildOrgGoals({ sb, plan, budget = 0, today, week, prod, jobTime, slipInfo, missing, rows = [], custom = [] }) {
  const r = sb.revenue
  const company = goal('Revenue completed', money(r.installed), {
    target: money(r.goal), pct: cap(r.pct), mark: cap(r.seasonShare), tone: TONE[r.status] ?? null,
    note: `${money(r.remaining)} to go, ${r.daysLeft} days left. Needs ${money(r.dailyPace)} a day.`,
  })

  const c = sb.close
  const a = sb.avgJob
  const t = week.team
  const sales = [
    goal('Team sales this week', money(t.sold), { target: money(t.goal), pct: cap(t.pct), mark: cap(t.share), tone: TONE[t.pace.key] ?? null, note: `${money(t.remaining)} left to sell` }),
    goal('Close rate', pct(c.rate), { target: `${c.goal}%`, pct: cap(c.goal ? (c.rate * 100) / c.goal : 0), tone: c.ok ? 'good' : 'bad', note: `${c.jobs} sold of ${c.quotes} quotes` }),
  ]
  const ticket = num(plan?.avg_ticket)
  if (a.jobs) sales.push(goal('Average job value', money(a.value), ticket > 0 ? { target: money(ticket), pct: cap(a.value / ticket), tone: a.value >= ticket ? 'good' : a.value >= ticket * 0.9 ? 'warn' : 'bad', note: `across ${a.jobs} jobs sold` } : { note: `across ${a.jobs} jobs sold` }))

  if (missing && missing.total > 0) {
    const share = (missing.total - missing.missing) / missing.total
    sales.push(goal('New clients with a lead source', pct(share), { target: '100%', pct: cap(share), tone: missing.missing === 0 ? 'good' : share >= 0.9 ? 'warn' : 'bad', note: missing.missing === 0 ? 'Every new client has one' : `${missing.missing} still missing` }))
  }

  const marketing = []
  if (plan?.start_date) {
    const planned = planNumbers(plan, 1).team.leads * planShare(plan, today)
    const leads = sum(rows.filter((d) => d.date >= plan.start_date && d.date <= today), (d) => d.leads)
    if (planned > 0) marketing.push(goal('New clients (plan to date)', String(Math.round(leads)), { target: String(Math.round(planned)), pct: cap(leads / planned), tone: pace(leads, planned), note: 'Since the plan started' }))
  }
  if (budget > 0) {
    const spent = sb.strip.marketing
    const share = r.seasonShare
    marketing.push(goal('Marketing spend', money(spent), { target: money(budget), pct: cap(spent / budget), mark: cap(share), tone: spent <= budget * share * 1.05 ? 'good' : spent <= budget * share * 1.25 ? 'warn' : 'bad', note: 'Budget used against the season so far' }))
  }
  if (sb.strip.costPerLead != null) marketing.push(goal('Cost per new client', money(sb.strip.costPerLead), { note: 'Marketing spend divided by new clients' }))

  const l = sb.labor
  const b = sb.backlog
  const production = []
  if (prod && prod.required > 0) production.push(goal('Jobs finished per working day', prod.current.toFixed(1), { target: prod.required.toFixed(1), pct: cap(prod.current / prod.required), tone: pace(prod.current, prod.required), note: 'Last 14 days, against what the season needs' }))
  production.push(goal('Backlog', `${b.days.toFixed(1)} days`, { tone: b.ok ? 'good' : 'warn', note: `${b.message}. ${money(b.dollars)} of work booked` }))
  if (l.tracked) production.push(goal('Labor rate', pct(l.rate), { target: `${l.target}% or less`, pct: cap(l.target ? (l.rate * 100) / l.target : 0), tone: l.ok ? 'good' : 'bad', note: 'Labor cost as a share of revenue' }))
  if (jobTime && (jobTime.christmas.jobs > 0 || jobTime.permanent.jobs > 0)) production.push(goal('Install speed', `Xmas ${hrs(jobTime.christmas.hours)} · Perm ${hrs(jobTime.permanent.hours)}`, { note: 'Average hours per person per job' }))
  else if (jobTime?.hours != null) production.push(goal('Install speed', hrs(jobTime.hours), { note: 'Average hours per person per job' }))
  if (slipInfo) production.push(goal('Yellow slips this month', String(slipInfo.count), { tone: slipInfo.over.length ? 'bad' : slipInfo.near.length ? 'warn' : 'good', note: slipInfo.over.length ? `Escalate: ${slipInfo.over.join(', ')}` : slipInfo.near.length ? `Close to the limit of ${slipInfo.threshold} each: ${slipInfo.near.join(', ')}` : `Nobody near the limit of ${slipInfo.threshold} each` }))

  const v = sb.reviews
  const admin = [goal('Reviews this month', `${v.count} of ${v.goal}`, { pct: cap(v.pct), tone: v.ok ? 'good' : 'bad', note: v.need ? `Need ${v.need} more, about ${v.perDay.toFixed(1)} a day` : 'Monthly goal hit' })]
  if (sb.margin.tracked) admin.push(goal('Margin', pct(sb.margin.pct), { note: 'After labor, materials and expenses on jobs with costs' }))

  const units = [
    { key: 'sales', title: 'Sales', goals: sales },
    { key: 'marketing', title: 'Marketing', goals: marketing },
    { key: 'production', title: 'Production', goals: production },
    { key: 'admin', title: 'Administrative', goals: admin },
  ]
  for (const c of custom) units.find((u) => u.key === c.unit)?.goals.push(customGoal(c, today))
  return { company, units }
}
