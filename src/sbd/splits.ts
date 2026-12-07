// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/splits.js) so the maths is identical while the two run side by side.
const num = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}

/** Groups split rows ({ external_id, salesperson, share }) by quote number. */
export function splitsByQuote(rows) {
  const m = new Map()
  for (const r of rows ?? []) {
    const k = String(r.external_id)
    if (!m.has(k)) m.set(k, [])
    m.get(k).push({ salesperson: r.salesperson, share: num(r.share) })
  }
  return m
}

/**
 * Turns each sold quote into one entry per person who gets credit: a plain sale stays as it is, a split sale becomes one
 * entry for each person with their share of the value. Split entries get the id "<quote>~<name>" and say which quote and share they are.
 * Returns the expanded sales and a map from entry id to the person credited.
 */
export function expandSales(sold, sellerOf, splits) {
  const out = []
  const credit = new Map(sellerOf)
  for (const s of sold) {
    const id = String(s.external_id)
    const parts = splits.get(id)
    if (!parts?.length) { out.push(s); continue }
    for (const p of parts) {
      const eid = `${id}~${p.salesperson}`
      out.push({ ...s, external_id: eid, value: num(s.value) * p.share, quote: id, share: p.share })
      credit.set(eid, p.salesperson)
    }
  }
  return { sold: out, credit }
}

/** The quote number on an entry id, with the "~name" of a split removed. */
export const quoteNumber = (id) => String(id).split('~')[0]

/**
 * The shared-sales report: one row per sold quote that has a split, with the full amount and each person's share, in dollars, the
 * date it closed and the client. Newest first. `sales` are { external_id, salesperson, value, occurred_at }.
 */
export function splitReport({ sales, splits, clientOf, own = new Map(), clients = [], dayOf }) {
  const byClient = new Map()
  for (const c of clients) if (!byClient.has(c.client_id)) byClient.set(c.client_id, c)
  const rows = []
  for (const s of sales ?? []) {
    const id = String(s.external_id)
    const parts = splits?.get(id)
    const full = num(s.value)
    if (!parts?.length || full <= 0) continue
    const cid = clientOf?.get(id)
    rows.push({
      id,
      day: dayOf(s.occurred_at),
      client: own.get(id)?.client_name || (cid && byClient.get(cid)?.client_name) || null,
      url: own.get(id)?.client_url || (cid && byClient.get(cid)?.client_url) || null,
      seller: String(s.salesperson ?? '').trim() || 'No salesperson set',
      full,
      parts: parts.map((p) => ({ name: String(p.salesperson ?? '').trim() || 'No salesperson set', share: num(p.share), amount: full * num(p.share) })),
    })
  }
  return rows.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
}
