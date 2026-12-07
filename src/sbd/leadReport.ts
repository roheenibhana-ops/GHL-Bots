// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/leadReport.js); only the import paths differ.
import { existingKind } from './existing'
const num = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}
const NOT_SET = 'Not set'
const EXISTING = 'Existing customers'

/**
 * Where leads and sales came from, one row per lead source (matched without regard to capital letters), biggest first,
 * with "Not set" last. `leads` are { lead_source, occurred_at }; `data` is what the closed-jobs loader returns
 * (sales, clientOf, own, clients); `dayOf` turns a timestamp into its local day. A sale's source is the one on its lead record,
 * and the sale's own copy only when there is no lead record.
 */
export function leadReport({ leads, data, dayOf, from, to }) {
  const rows = new Map()
  const row = (label) => {
    const raw = String(label ?? '').trim()
    const key = raw ? raw.toLowerCase() : NOT_SET.toLowerCase()
    if (!rows.has(key)) rows.set(key, { source: raw || NOT_SET, leads: 0, jobs: 0, revenue: 0 })
    return rows.get(key)
  }
  for (const l of leads ?? []) {
    const day = dayOf(l.occurred_at)
    if ((from && day < from) || (to && day > to)) continue
    row(l.lead_source).leads++
  }
  const addedOn = new Map()
  for (const l of leads ?? []) {
    if (l.client_id == null) continue
    const d = dayOf(l.occurred_at)
    if (!addedOn.has(l.client_id) || d < addedOn.get(l.client_id)) addedOn.set(l.client_id, d)
  }
  const byClient = new Map()
  for (const c of data?.clients ?? []) if (!byClient.has(c.client_id)) byClient.set(c.client_id, c)
  for (const s of data?.sales ?? []) {
    const value = num(s.value)
    if (value <= 0) continue
    const day = dayOf(s.occurred_at)
    if ((from && day < from) || (to && day > to)) continue
    const cid = data.clientOf.get(String(s.external_id))
    // A client who had a job before the sales year is an existing customer, whatever their lead source says.
    const kind = existingKind({ returning: data.own?.get(String(s.external_id))?.returning_customer, history: data.history, cid })
    let source = kind || (cid && byClient.get(cid)?.lead_source) || data.own?.get(String(s.external_id))?.lead_source || ''
    if (!source) {
      // No source recorded and the client was added before this period: a returning customer.
      const added = cid ? addedOn.get(cid) : null
      if (!(added && (!from || added >= from) && (!to || added <= to))) source = EXISTING
    }
    const r = row(source)
    r.jobs++
    r.revenue += value
  }
  const list = [...rows.values()]
  const totals = list.reduce((a, r) => ({ leads: a.leads + r.leads, jobs: a.jobs + r.jobs, revenue: a.revenue + r.revenue }), { leads: 0, jobs: 0, revenue: 0 })
  const out = list.map((r) => ({ ...r, leadShare: totals.leads ? r.leads / totals.leads : 0, revenueShare: totals.revenue ? r.revenue / totals.revenue : 0 }))
  out.sort((a, b) => (a.source === NOT_SET) - (b.source === NOT_SET) || b.leads - a.leads || b.revenue - a.revenue || a.source.localeCompare(b.source))
  const missing = out.find((r) => r.source === NOT_SET)
  return { rows: out, totals, notSet: missing ? { leads: missing.leads, jobs: missing.jobs } : { leads: 0, jobs: 0 } }
}
