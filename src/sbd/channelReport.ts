// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/channelReport.js); only the import paths differ.
import { existingKind } from './existing'
const num = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}
const NOT_SET = 'Not set'
export const EXISTING = 'Existing customers'

/** Letters and numbers only, lower case, single spaces: "Door-to-door / door hangers" and "Door To Door / Door Hangers" are the same. */
const daysApart = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000)
export const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** The channel group a lead source belongs to (a starting point: Google is treated as organic). */
export function channelOf(source) {
  const s = String(source ?? '').trim().toLowerCase()
  if (!s || s === NOT_SET.toLowerCase()) return 'Not set'
  // Paid ads are Meta Ads (the meta ads and facebook funnel leads tags) and Ride the Wave. A source called Facebook is organic Facebook.
  if (/meta|funnel|paid|ride the wave/.test(s) && !/google business/.test(s)) return 'Paid advertising'
  if (/yard|door|vehicle|truck|trailer|eddm|direct mail|sign|flyer|hanger/.test(s)) return 'Local marketing'
  // Free, unpaid ways people find us: our own prospecting, word of mouth, walk-bys and press (Good Day Sacramento).
  if (/self generated|neighbou?r|walk by|good day|news/.test(s)) return 'Organic and online'
  if (/existing|crm|repeat|returning/.test(s)) return 'Existing customers'
  if (/referr|self/.test(s)) return 'Referral'
  if (/website|google|facebook|instagram|chat|grok|gemini|\bai\b|email|social/.test(s)) return 'Organic and online'
  return 'Other'
}
const CHANNEL_ORDER = ['Paid advertising', 'Organic and online', 'Local marketing', 'Referral', 'Existing customers', 'Other', 'Not set']

/** "budget line = Lead source" pairs, comma separated (settings.spend_map): for a budget line whose name isn't the same as its source. */
export function parseSpendMap(text) {
  const out = new Map()
  for (const part of String(text ?? '').split(/[,\n]/)) {
    const i = part.indexOf('=')
    if (i < 1) continue
    const line = norm(part.slice(0, i))
    const source = part.slice(i + 1).trim()
    if (line && source) out.set(line, source)
  }
  return out
}

/**
 * Which channels work, counted the same way as the Lead sources report so the two always agree: new leads are the clients added in
 * the period, and jobs and revenue are the sales closed in the period under the lead source of their client (the lead record, then the
 * sale's own copy). Spend is the marketing budget line whose name is the same as the source (ignoring capitals and punctuation), or
 * the one the spend map points to. A budget line that matches no source is listed, never guessed at.
 */
export function channelReport({ leads, data, budget, spendMap = new Map(), dayOf, from, to = null, openQuotes = [], asOf = null }) {
  const rows = new Map()
  const row = (label) => {
    const raw = String(label ?? '').trim()
    const k = raw ? raw.toLowerCase() : NOT_SET.toLowerCase()
    if (!rows.has(k)) rows.set(k, { source: raw || NOT_SET, channel: channelOf(raw), leads: 0, sold: 0, revenue: 0, spend: null, lines: [], openCount: 0, openValue: 0, openOld: 0 })
    return rows.get(k)
  }
  const seen = new Set()
  for (const l of leads ?? []) {
    const day = dayOf(l.occurred_at)
    if ((from && day < from) || (to && day > to)) continue
    const key = l.client_id ?? `${l.lead_source}|${l.occurred_at}`
    if (seen.has(key)) continue
    seen.add(key)
    row(l.lead_source).leads++
  }
  // When each client first landed in Jobber, to tell a new client's sale from a returning customer's.
  const addedOn = new Map()
  for (const l of leads ?? []) {
    if (l.client_id == null) continue
    const d = dayOf(l.occurred_at)
    if (!addedOn.has(l.client_id) || d < addedOn.get(l.client_id)) addedOn.set(l.client_id, d)
  }
  const noSource = { newJobs: 0, newRevenue: 0, earlierJobs: 0, earlierRevenue: 0 }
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
      // No source recorded: a client added before this period is a returning customer; a client added in it still needs a source.
      const added = cid ? addedOn.get(cid) : null
      if (added && (!from || added >= from) && (!to || added <= to)) { noSource.newJobs++; noSource.newRevenue += value } else { source = EXISTING; noSource.earlierJobs++; noSource.earlierRevenue += value }
    }
    const r = row(source)
    r.sold++
    r.revenue += value
  }
  // Quotes sent in the period that are still waiting for an answer, by the client's lead source (a returning customer, or a client with no
  // lead record because they were added before the records began, counts as an existing customer). Old ones are flagged: they rarely close.
  const leadSource = new Map()
  for (const l of leads ?? []) if (l.client_id != null && l.lead_source && !leadSource.has(l.client_id)) leadSource.set(l.client_id, l.lead_source)
  for (const c of data?.clients ?? []) if (c.client_id != null && c.lead_source && !leadSource.has(c.client_id)) leadSource.set(c.client_id, c.lead_source)
  for (const q of openQuotes ?? []) {
    const day = dayOf(q.occurred_at)
    if ((from && day < from) || (to && day > to)) continue
    const src = q.returning_customer === true ? EXISTING : (q.client_id != null && leadSource.get(q.client_id)) || (q.client_id != null && addedOn.has(q.client_id) ? '' : EXISTING)
    const r = row(src)
    r.openCount++
    r.openValue += num(q.value)
    if (asOf && daysApart(day, asOf) > 30) r.openOld++
  }
  // Spend: a budget line goes to the source with the same name, or the one the spend map names.
  const unmatched = []
  for (const b of budget ?? []) {
    const wanted = spendMap.get(norm(b.channel)) ?? b.channel
    const real = [...rows.values()].filter((r) => r.source !== NOT_SET)
    let hit = real.find((r) => norm(r.source) === norm(wanted))
    if (!hit) {
      // No exact name: accept the one source whose whole name sits inside the budget line's name ("EDDM" in "EDDM direct mail"), if only one does.
      const w = ` ${norm(wanted)} `
      const inside = real.filter((r) => norm(r.source).length > 2 && w.includes(` ${norm(r.source)} `))
      if (inside.length === 1) hit = inside[0]
      else if (inside.length === 0) {
        // Or one name is the start of the other ("Eddm Direct Mai" and "EDDM direct mail"), so a typo at the end doesn't lose the spend.
        const want = norm(wanted)
        const close = real.filter((r) => { const n = norm(r.source); return Math.min(n.length, want.length) >= 6 && (n.startsWith(want) || want.startsWith(n)) })
        if (close.length === 1) hit = close[0]
      }
    }
    const amount = num(b.amount)
    if (hit) { hit.spend = (hit.spend ?? 0) + amount; hit.lines.push(b.channel) } else if (amount > 0) {
      // A budget line nobody has come in through yet: it still cost money, so it gets its own row with no leads and its spend counts in its channel.
      unmatched.push({ line: b.channel, amount })
      const r = row(b.channel)
      r.spend = (r.spend ?? 0) + amount
      r.lines.push(b.channel)
      r.noLeadsYet = true
    }
  }
  const finish = (r) => ({
    ...r,
    avgJob: r.sold ? r.revenue / r.sold : null,
    // Jobs closed in the period over new leads in it: an approximate close rate (some jobs come from leads that landed earlier). Needs a few leads to mean anything.
    closeRate: r.leads >= 5 ? r.sold / r.leads : null,
    costPerLead: r.spend > 0 && r.leads ? r.spend / r.leads : null,
    costPerSale: r.spend > 0 && r.sold ? r.spend / r.sold : null,
    returnOnSpend: r.spend > 0 ? r.revenue / r.spend : null,
  })
  const sources = [...rows.values()].map(finish).sort((a, b) => (a.source === NOT_SET) - (b.source === NOT_SET) || b.revenue - a.revenue || b.leads - a.leads)
  const channels = new Map()
  for (const r of rows.values()) {
    if (!channels.has(r.channel)) channels.set(r.channel, { channel: r.channel, leads: 0, sold: 0, revenue: 0, spend: 0, hasSpend: false, openCount: 0, openValue: 0, openOld: 0 })
    const c = channels.get(r.channel)
    c.leads += r.leads; c.sold += r.sold; c.revenue += r.revenue
    c.openCount += r.openCount; c.openValue += r.openValue; c.openOld += r.openOld
    if (r.spend != null) { c.spend += r.spend; c.hasSpend = true }
  }
  const channelList = [...channels.values()]
    .map((c) => ({ ...finish({ ...c, spend: c.hasSpend ? c.spend : null }), channel: c.channel }))
    .sort((a, b) => CHANNEL_ORDER.indexOf(a.channel) - CHANNEL_ORDER.indexOf(b.channel))
  return { sources, channels: channelList, noSource, unmatched, spendTotal: (budget ?? []).reduce((a, b) => a + num(b.amount), 0), spendMatched: sources.reduce((a, r) => a + (r.spend ?? 0), 0) }
}
