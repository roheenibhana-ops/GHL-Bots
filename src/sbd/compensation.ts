// @ts-nocheck
// The pure parts of the standalone scoreboard's src/lib/useCompensation.js (statementsFrom, periodPay, onTeam, dayOf), copied unchanged. The React hook that read the database is replaced by loadComp in api_sales.ts.
import { addDays } from './trends'
import { allowanceFor, commissionFor, cycleProgress, qualify } from './commission'
import { payLine } from './sales'

const LA = 'America/Los_Angeles'
export const dayOf = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: LA })

/** Works out each rep's statement under the agreement from the contracts, payments and lead sources in the database. */
export function statementsFrom({ comp, people, sold, sellers, payments, sources, today }) {
  const sellerOf = new Map(sellers.map((s) => [s.external_id, s.salesperson]))
  const sourceOf = new Map(sources.filter((s) => s.lead_source).map((s) => [s.client_id, s.lead_source]))
  const { qualified, pending } = qualify(sold, sellerOf, payments, sourceOf, comp, dayOf)
  const byPerson = {}
  for (const line of people.filter((p) => p.on_agreement !== false)) {
    const start = line.start_date
    if (!start) continue
    const mine = qualified.filter((s) => payLine(s.seller, [line]))
    const owed = commissionFor(start, mine, comp)
    byPerson[line.name] = {
      line, start, comp,
      // Someone who has left is paid up to their last day; that stays in the sales cost.
      end: line.end_date ?? null,
      allowance: allowanceFor(start, line.end_date && line.end_date < today ? line.end_date : today, comp),
      commission: owed.total, rows: owed.rows, cumulative: owed.cumulative,
      pending: pending.filter((s) => payLine(s.seller, [line]) && s.acceptedAt >= start),
      progress: cycleProgress(start, mine, comp, today),
    }
  }
  return byPerson
}

/** What a rep earned within [from, to]: the allowance for those days and commission qualifying on those days. */
export function periodPay(st, from, toDay) {
  if (!st) return null
  const to = st.end && st.end < toDay ? st.end : toDay
  const first = from < st.start ? st.start : from
  const allowance = first > to ? 0 : allowanceFor(st.start, to, st.comp) - allowanceFor(st.start, addDays(first, -1), st.comp)
  const commission = st.rows.filter((r) => r.qualifiedAt >= from && r.qualifiedAt <= to).reduce((a, r) => a + r.commission, 0)
  return { allowance, commission, total: allowance + commission }
}

/** Who is on the sales team today: everyone who hasn't left (the last day still counts). */
export const onTeam = (people, today) => (people ?? []).filter((p) => !p.end_date || p.end_date >= today)
