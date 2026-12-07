// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/existing.js); only the import paths differ.
export const EXISTING_CUSTOMER = 'Existing customers'

/**
 * Whether a sale's client is not new. `returning` is the sale's own flag from Jobber (a job, or this very quote, from before the sales year),
 * and `history` maps a client id to what our own records hold from before the sales year: { sold, quoted }.
 * A client who bought before, or who only had a quote before, is an existing customer; otherwise null (new).
 */
export function existingKind({ returning, history, cid }) {
  if (returning === true) return EXISTING_CUSTOMER
  const h = cid ? history?.get(cid) : null
  if (h?.sold) return EXISTING_CUSTOMER
  if (h?.quoted) return EXISTING_CUSTOMER
  return null
}
