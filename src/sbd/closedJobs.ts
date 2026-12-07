// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/closedJobs.js) so the maths is identical while the two run side by side.
import { existingKind } from './existing'
const num = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}

/**
 * The jobs each salesperson closed: one row per sold quote with its amount, the client, and what that client has paid since.
 * Sales worth $0 never count as closed. `sales` are { external_id, salesperson, value, occurred_at },
 * `splits` maps a quote number to who shares it ({ salesperson, share }), `clientOf` maps a quote number to its client id, `payments` are { client_id, value, occurred_at } and `clients` are
 * { client_id, client_name, client_url, lead_source }. `dayOf` turns a timestamp into its local day.
 */
export function closedJobs({ sales, clientOf, own = new Map(), splits = new Map(), payments, clients, dayOf, from = null, to = null, newSince = null, history = null }) {
  const byClient = new Map()
  for (const c of clients) if (!byClient.has(c.client_id)) byClient.set(c.client_id, c)
  const paidBy = new Map()
  for (const p of payments) {
    if (!paidBy.has(p.client_id)) paidBy.set(p.client_id, [])
    paidBy.get(p.client_id).push({ day: dayOf(p.occurred_at), value: num(p.value) })
  }
  // The source on the lead record, then the sale's own copy. With neither, a client added before this period is a returning customer
  // ("Existing customers", the same as the channel and lead source reports); a client added in the period still needs a source.
  const lo = from ?? newSince
  const source = (client, copy, cid) => {
    // A client who bought before the sales year or only had a quote then, is an existing customer, whatever their lead source says.
    const kind = existingKind({ returning: copy?.returning_customer, history, cid })
    if (kind) return kind
    const found = client?.lead_source || copy?.lead_source || null
    if (found) return found
    const added = client?.occurred_at ? dayOf(client.occurred_at) : null
    return added && (!lo || added >= lo) && (!to || added <= to) ? null : 'Existing customers'
  }
  const people = new Map()
  for (const s of sales) {
    const full = num(s.value)
    if (full <= 0) continue
    const day = dayOf(s.occurred_at)
    if (from && day < from) continue
    if (to && day > to) continue
    const clientId = clientOf.get(s.external_id) ?? null
    const client = clientId ? byClient.get(clientId) : null
    const pays = (clientId ? paidBy.get(clientId) ?? [] : []).filter((p) => p.day >= day)
    const paidAll = pays.reduce((a, p) => a + p.value, 0)
    const seller = String(s.salesperson ?? '').trim() || 'No salesperson set'
    // A sale shared between people shows up for each of them at their share of the amount and of what has been paid.
    const parts = splits.get(s.external_id)?.length ? splits.get(s.external_id) : [{ salesperson: seller, share: 1 }]
    for (const part of parts) {
      const name = String(part.salesperson ?? '').trim() || 'No salesperson set'
      const share = num(part.share) || 1
      if (!people.has(name)) people.set(name, { name, jobs: [], closed: 0, paid: 0 })
      const person = people.get(name)
      const value = full * share
      const paid = paidAll * share
      person.jobs.push({
        id: s.external_id, day, value, paid, full, share, seller, parts, depositOn: pays.length ? pays.map((p) => p.day).sort()[0] : null,
        // The sale's own client details (saved with it) come first; the client's "new client" record fills any gaps.
        client: own.get(s.external_id)?.client_name || client?.client_name || null,
        url: own.get(s.external_id)?.client_url || client?.client_url || null,
        // The lead source is the one on the lead record (read when the lead landed in Jobber). The sale's own copy is only a backup,
        // for a returning customer who has no lead record in the season.
        source: source(client, own.get(s.external_id), clientId),
        // Where the client first came from (locked in at year end), shown beside "Existing customers".
        originalSource: client?.original_source || client?.lead_source || null,
      })
      person.closed += value
      person.paid += paid
    }
  }
  const list = [...people.values()]
  for (const p of list) p.jobs.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
  return list.sort((a, b) => b.closed - a.closed || a.name.localeCompare(b.name))
}
