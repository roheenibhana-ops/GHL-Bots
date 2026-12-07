// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/commission.js) so the maths is identical while the two run side by side.
import { daysBetween } from './dates'
import { addDays } from './trends'

const num = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}
const cents = (v) => Math.round(v * 100) / 100

/** The terms of the Sales Representative Agreement (the same for every rep), as the database stores them. */
export const DEFAULT_COMP = {
  weekly_allowance: 600, company_rate: 0.08, self_rate: 0.13, company_rate_accel: 0.10, self_rate_accel: 0.15,
  threshold: 25000, cycle_days: 30, cycle_starts: '', change_from: null, after_allowance: null, after_threshold: null, accelerator: 150000, term_end: '2027-01-15', self_sources: '',
}

/** The dates typed in "Cycle start dates" (YYYY-MM-DD, any separators), oldest first. */
export const parseCycleStarts = (text) => [...new Set(String(text ?? '').split(/[\s,;]+/).filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t)))].sort()

/** The fixed 30-day cycle (counted from the rep's start date) that `date` falls in, with its threshold. */
function plainCycle(start, date, comp) {
  const len = Math.max(1, num(comp.cycle_days))
  const last = Math.max(0, Math.floor(daysBetween(start, comp.term_end) / len))
  const idx = Math.min(last, Math.max(0, Math.floor(daysBetween(start, date) / len)))
  const from = addDays(start, idx * len)
  const natural = addDays(from, len - 1)
  const to = natural > comp.term_end ? comp.term_end : natural
  const days = daysBetween(from, to) + 1
  // A final cycle cut short by the end of the term has a pro-rated threshold.
  const threshold = days >= len ? num(comp.threshold) : (num(comp.threshold) * days) / len
  return { index: idx, from, to, days, full: days >= len, threshold }
}

/**
 * The cycle `date` falls in for a rep, with its threshold. Without "Cycle start dates" these are consecutive 30-day cycles from the rep's start
 * date. With them, each listed date starts a cycle for everyone that runs to the day before the next listed date (the full threshold each).
 * The cycle running when the first date arrives is cut short the day before it, with its threshold in proportion to its days; but when
 * that leaves only a few days (under half a cycle), those days are added to the cycle before it instead, at the full threshold.
 * After the last listed date, cycles carry on every 30 days from it until the next date is added.
 */
function cycleBase(start, date, comp) {
  const marks = parseCycleStarts(comp.cycle_starts).filter((m) => m > start)
  if (!marks.length) return plainCycle(start, date, comp)
  const len = Math.max(1, num(comp.cycle_days))
  const first = marks[0]
  const cut = addDays(first, -1)
  const last = plainCycle(start, cut, comp) // the plain cycle running the day before the first listed date
  const stub = last.to > cut ? daysBetween(last.from, cut) + 1 : null // that cycle is cut short by the listed date
  const merge = stub !== null && last.index > 0 && stub < len / 2 // a very short leftover joins the cycle before it
  const prevFrom = merge ? plainCycle(start, addDays(last.from, -1), comp).from : null
  if (date < first) {
    if (merge && date >= prevFrom) return { index: last.index - 1, from: prevFrom, to: cut, days: daysBetween(prevFrom, cut) + 1, full: true, threshold: num(comp.threshold) }
    const c = plainCycle(start, date, comp)
    if (c.to <= cut) return c
    const days = daysBetween(c.from, cut) + 1
    return { ...c, to: cut, days, full: days >= len, threshold: days >= len ? num(comp.threshold) : (num(comp.threshold) * days) / len }
  }
  const base = merge ? last.index : last.index + 1 // number of the first cycle that starts on a listed date
  let i = 0
  while (i + 1 < marks.length && marks[i + 1] <= date) i++
  let from = marks[i]
  let natural
  let index = base + i
  if (marks[i + 1]) natural = addDays(marks[i + 1], -1)
  else {
    const k = Math.floor(daysBetween(from, date) / len)
    from = addDays(from, k * len)
    natural = addDays(from, len - 1)
    index += k
  }
  const to = natural > comp.term_end ? comp.term_end : natural
  const days = daysBetween(from, to) + 1
  // A listed cycle keeps the full threshold whatever its length; only the end of the agreement cuts it short.
  const cutByTerm = to < natural
  const threshold = cutByTerm && days < len ? (num(comp.threshold) * days) / len : num(comp.threshold)
  return { index, from, to, days, full: !cutByTerm, threshold }
}

/** Whether the new terms (a changed allowance and threshold) apply on `day`: they start on `change_from` and run from then on. */
export const newTerms = (comp, day) => !!comp.change_from && day >= comp.change_from

/** The cycle `date` falls in, with the threshold that applies on that day: the new one from the day the new terms start. */
export function cycleOf(start, date, comp) {
  const c = cycleBase(start, date, comp)
  if (newTerms(comp, date) && comp.after_threshold !== null && comp.after_threshold !== undefined) return { ...c, threshold: num(comp.after_threshold), full: true }
  return c
}

/**
 * The weekly allowance earned from the start date up to `to` (full weeks, and part weeks by the day). From the day the new terms start it is paid at the new
 * rate (none, if that is zero); the days before stay at the old rate.
 */
export function allowanceFor(start, to, comp) {
  if (!start) return 0
  const end = to > comp.term_end ? comp.term_end : to
  if (end < start) return 0
  const oldRate = num(comp.weekly_allowance)
  const hasNew = !!comp.change_from && comp.after_allowance !== null && comp.after_allowance !== undefined
  // New terms that began before the rep started apply to all of their days.
  if (hasNew && comp.change_from <= start) return (num(comp.after_allowance) * (daysBetween(start, end) + 1)) / 7
  const switchTo = hasNew ? comp.change_from : null
  if (!switchTo || end < switchTo) return (oldRate * (daysBetween(start, end) + 1)) / 7
  const before = daysBetween(start, addDays(switchTo, -1)) + 1
  const after = daysBetween(switchTo, end) + 1
  return (oldRate * before + num(comp.after_allowance) * after) / 7
}

const SELF_WORDS = (comp) => String(comp.self_sources ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)

/** 'self' when the lead source is one listed as self-generated, otherwise 'company'. */
export function leadType(source, comp) {
  const s = String(source ?? '').trim().toLowerCase()
  if (!s) return 'company'
  return SELF_WORDS(comp).some((w) => s === w || s.includes(w)) ? 'self' : 'company'
}

const byOrder = (a, b) => (a.qualifiedAt < b.qualifiedAt ? -1 : a.qualifiedAt > b.qualifiedAt ? 1 : num(a.id) - num(b.id) || String(a.id).localeCompare(String(b.id)))

/**
 * One rep's commission. `sales` are their qualifying sales (contract accepted and deposit cleared):
 * { id, value, qualifiedAt: 'YYYY-MM-DD', lead: 'company' | 'self' }. They are taken in qualifying order
 * (ties by contract number). The first threshold dollars of each cycle earn nothing and only the amount above it
 * earns the rate; everything above the accelerator milestone (cumulative since the start date) earns the higher rate.
 */
export function commissionFor(start, sales, comp) {
  let cumulative = 0
  const inCycle = new Map()
  const rows = []
  for (const s of [...sales].filter((x) => x.qualifiedAt >= start).sort(byOrder)) {
    const value = num(s.value)
    const cyc = cycleOf(start, s.qualifiedAt, comp)
    const soFar = inCycle.get(cyc.index) ?? 0
    const above = cents(Math.max(0, soFar + value - cyc.threshold) - Math.max(0, soFar - cyc.threshold))
    const overMilestone = cents(Math.max(0, cumulative + value - num(comp.accelerator)) - Math.max(0, cumulative - num(comp.accelerator)))
    const accelPart = Math.min(above, overMilestone)
    const basePart = cents(above - accelPart)
    const self = s.lead === 'self'
    const rate = self ? num(comp.self_rate) : num(comp.company_rate)
    const accelRate = self ? num(comp.self_rate_accel) : num(comp.company_rate_accel)
    const commission = cents(basePart * rate + accelPart * accelRate)
    rows.push({ ...s, value, cycle: cyc.index + 1, cycleFrom: cyc.from, cycleTo: cyc.to, threshold: cyc.threshold, inThreshold: value - above, commissionable: above, accelerated: accelPart, rate, accelRate, commission })
    inCycle.set(cyc.index, soFar + value)
    cumulative += value
  }
  return { rows, cumulative, total: rows.reduce((a, r) => a + r.commission, 0) }
}

/** How far through the current cycle `today` is for a rep: qualified sales so far against the threshold. */
export function cycleProgress(start, sales, comp, today) {
  const cyc = cycleOf(start, today < start ? start : today, comp)
  const sold = sales.filter((s) => s.qualifiedAt >= cyc.from && s.qualifiedAt <= cyc.to && s.qualifiedAt >= start).reduce((a, s) => a + num(s.value), 0)
  return { ...cyc, sold, unlocked: sold >= cyc.threshold, toGo: Math.max(0, cyc.threshold - sold), daysLeft: Math.max(0, daysBetween(today, cyc.to)) }
}

/**
 * Works out who each accepted contract belongs to and when it qualifies.
 * sold:     [{ external_id, client_id, value, occurred_at }]   accepted contracts (active only)
 * sellerOf: Map external_id -> salesperson name
 * payments: [{ client_id, occurred_at }]                        money received (deposit or payment)
 * sourceOf: Map client_id -> lead source text
 * A contract qualifies on the first payment from that client on or after the day it was accepted (the deposit
 * clearing). Contracts with no payment yet are returned as pending.
 */
export function qualify(sold, sellerOf, payments, sourceOf, comp, dayOf) {
  const firstPay = new Map()
  for (const p of [...payments].sort((a, b) => (a.occurred_at < b.occurred_at ? -1 : 1))) {
    if (!firstPay.has(p.client_id)) firstPay.set(p.client_id, [])
    firstPay.get(p.client_id).push(dayOf(p.occurred_at))
  }
  const qualified = []
  const pending = []
  for (const s of sold) {
    const seller = sellerOf.get(s.external_id) ?? null
    const accepted = dayOf(s.occurred_at)
    const pay = (firstPay.get(s.client_id) ?? []).find((d) => d >= accepted)
    const base = { id: s.external_id, value: num(s.value), seller, acceptedAt: accepted, lead: leadType(sourceOf.get(s.client_id), comp), source: sourceOf.get(s.client_id) ?? null, client_id: s.client_id }
    if (pay) qualified.push({ ...base, qualifiedAt: pay })
    else pending.push(base)
  }
  return { qualified, pending }
}
