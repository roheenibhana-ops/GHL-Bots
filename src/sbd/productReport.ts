// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/productReport.js) so the maths is identical while the two run side by side.
const num = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}
const NONE = 'Not tagged'
const ORDER = ['Christmas', 'Permanent', 'Both', 'Bistro & patio', 'Events', 'Commercial', 'Other lighting', NONE]
// Shown only when something is in them.
const OPTIONAL = new Set(['Both', 'Bistro & patio', 'Events', 'Commercial', 'Other lighting'])

/**
 * Christmas against permanent lights. `leads` are { client_id, product, occurred_at }; `soldProduct` maps a quote number to the product on
 * its own sold row; `data` is what the closed-jobs loader returns (sales, clientOf). A client's product comes from their tags, so a sale
 * takes the product on its own row first, then the one on its client's lead record, and is "Not tagged" when neither says.
 * New leads are the clients added in the period; jobs and revenue are the sales closed in it (a $0 sale never counts).
 */
export function productReport({ leads, soldProduct, data, dayOf, from, to = null }) {
  const rows = new Map(ORDER.map((p) => [p, { product: p, leads: 0, sold: 0, revenue: 0 }]))
  const get = (p) => rows.get(p && rows.has(p) ? p : NONE)
  const leadProduct = new Map()
  const seen = new Set()
  for (const l of leads ?? []) {
    if (l.client_id != null && l.product && !leadProduct.has(l.client_id)) leadProduct.set(l.client_id, l.product)
    const day = dayOf(l.occurred_at)
    if ((from && day < from) || (to && day > to)) continue
    const key = l.client_id ?? `${l.product}|${l.occurred_at}`
    if (seen.has(key)) continue
    seen.add(key)
    get(l.product).leads++
  }
  for (const s of data?.sales ?? []) {
    const value = num(s.value)
    if (value <= 0) continue
    const day = dayOf(s.occurred_at)
    if ((from && day < from) || (to && day > to)) continue
    const id = String(s.external_id)
    const cid = data.clientOf?.get(id)
    const r = get(soldProduct?.get(id) || (cid && leadProduct.get(cid)) || null)
    r.sold++
    r.revenue += value
  }
  const list = [...rows.values()].filter((r) => r.leads || r.sold || !OPTIONAL.has(r.product)).map((r) => ({ ...r, avgJob: r.sold ? r.revenue / r.sold : null }))
  const totals = list.reduce((a, r) => ({ leads: a.leads + r.leads, sold: a.sold + r.sold, revenue: a.revenue + r.revenue }), { leads: 0, sold: 0, revenue: 0 })
  return { rows: list.map((r) => ({ ...r, leadShare: totals.leads ? r.leads / totals.leads : 0, revenueShare: totals.revenue ? r.revenue / totals.revenue : 0 })), totals }
}
