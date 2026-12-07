// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/tagRules.js); only the import paths differ.
/** "tag text = Lead source" pairs, comma or line separated (the same rules the Jobber sync applies). */
export function parseTagRules(text) {
  const out = []
  for (const part of String(text ?? '').split(/[,\n]/)) {
    const i = part.indexOf('=')
    if (i < 1) continue
    const key = part.slice(0, i).trim().toLowerCase()
    const source = part.slice(i + 1).trim()
    if (key && source) out.push({ key, source })
  }
  return out
}

const squash = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
/** Tags that tell paid Facebook ads from organic Facebook, used BEFORE the rules written in Settings (the same order the Jobber sync applies). */
const PRIORITY_RULES = [
  { key: 'ride the wave', source: 'Ride The Wave (Organic Facebook Groups)' },
  { key: 'meta ads', source: 'Meta Ads' },
  { key: 'facebook funnel', source: 'Meta Ads' },
  { key: 'facebook campaign', source: 'Meta Ads' },
  { key: 'facebook', source: 'Facebook' },
  { key: 'instagram', source: 'Instagram' },
]
/** Tags that name a lead source outright, used after the rules written in Settings (the same ones the Jobber sync applies). */
const BUILT_IN_RULES = [
  { key: 'self generated', source: 'Self Generated' },
  { key: 'heard other', source: 'Other' },
  { key: 'jobber lead', source: '(jobber)' },
]
/** Tags that only suggest a source: the sync uses them only when Jobber's Lead source field is empty. */
const GUESS_RULES = [
  { key: 'early bird', source: 'Meta Ads' },
  { key: 'free xmas lights lead', source: 'Meta Ads' },
  { key: 'service page', source: 'Website Contact Form' },
  { key: 'homepage quick quote', source: 'Website Contact Form' },
  { key: 'quote request', source: 'Website Contact Form' },
  { key: 'form submitted lead', source: 'Website Contact Form' },
  { key: 'ai visualizer', source: 'Website Contact Form' },
  { key: 'roof virtual walkthrough', source: 'Website Contact Form' },
  { key: 'renders only', source: 'Website Contact Form' },
  { key: 'chatbot', source: 'Website Contact Form' },
  { key: 'lights guide hub', source: 'Website Contact Form' },
]

/** The lead source one tag counts as under the rules, or null when no rule matches it. */
export function sourceForTag(label, rules) {
  const t = squash(label)
  if (!t) return null
  const hit = [...PRIORITY_RULES, ...rules, ...BUILT_IN_RULES, ...GUESS_RULES].find((r) => t.includes(squash(r.key)))
  if (!hit) return null
  return hit.source.trim().toLowerCase() === '(jobber)' ? "Jobber's Lead source field" : hit.source
}

/** The kind of lighting one tag says, the same reading the Jobber sync uses (Christmas, Permanent, Bistro & patio, Events, Commercial), or null. */
export function productForTag(label) {
  const t = squash(label)
  if (/christmas|holiday|xmas|early bird/.test(t)) return 'Christmas'
  if (/permanent|roof/.test(t)) return 'Permanent'
  if (/bistro|patio/.test(t)) return 'Bistro & patio'
  if (/event/.test(t)) return 'Events'
  if (/commercial/.test(t)) return 'Commercial'
  return null
}

/** Tags that only say where a client is in the process, so they are neither a lead source nor a kind of lighting. */
const STATUS_TAGS = ['contact details updated', 'photos received', 'new customer', 'quote sent', 'no quote', 'lights lost', 'contact in 2027', 'ghost', 'santas lights']
export const isStatusTag = (label) => STATUS_TAGS.some((k) => squash(label).includes(k))
