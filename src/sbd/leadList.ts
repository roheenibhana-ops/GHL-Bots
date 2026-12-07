// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/leadList.js); only the import paths differ.
const NOT_SET = 'Not set'

/**
 * The new leads (new clients) that landed between two days, newest first, and how many came from each source. `rows` are lead events
 * { external_id, client_id, client_name, client_url, lead_source, occurred_at }; `dayOf` turns a timestamp into its local day. Both days are included.
 * A client appears once. Sources are matched without regard to capital letters, biggest first, with "Not set" last.
 */
export function leadsInRange(rows, from, to, dayOf) {
  const seen = new Set()
  const list = []
  for (const r of rows ?? []) {
    const day = dayOf(r.occurred_at)
    if (day < from || day > to) continue
    const key = r.client_id ?? r.external_id ?? `${r.client_name}|${r.occurred_at}`
    if (seen.has(key)) continue
    seen.add(key)
    list.push({ ...r, day, source: String(r.lead_source ?? '').trim() || NOT_SET })
  }
  list.sort((a, b) => (a.occurred_at < b.occurred_at ? 1 : a.occurred_at > b.occurred_at ? -1 : 0))
  const bySource = new Map()
  for (const l of list) {
    const k = l.source.toLowerCase()
    if (!bySource.has(k)) bySource.set(k, { source: l.source, count: 0 })
    const b = bySource.get(k)
    b.count++
    if (!/^[A-Z]/.test(b.source) && /^[A-Z]/.test(l.source)) b.source = l.source // show the capitalised spelling
  }
  const sources = [...bySource.values()].sort((a, b) => (a.source === NOT_SET) - (b.source === NOT_SET) || b.count - a.count || a.source.localeCompare(b.source))
  return { list, sources, total: list.length, notSet: bySource.get(NOT_SET.toLowerCase())?.count ?? 0 }
}
