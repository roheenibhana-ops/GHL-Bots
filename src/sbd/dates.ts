// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/dates.js) so the maths is identical while the two run side by side.
// The business is in Sacramento, so "today" is always the Pacific-time date,
// whatever timezone the phone or server is in.
export const TZ = 'America/Los_Angeles'

const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })

/** YYYY-MM-DD for the given instant, in Pacific time. */
export function todayLA(now = new Date()) {
  return fmt.format(now)
}

/** Parse YYYY-MM-DD as a UTC midnight (no DST surprises when subtracting). */
function utc(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

/** Whole days from a to b (b - a). */
export function daysBetween(a, b) {
  return Math.round((utc(b) - utc(a)) / 86400000)
}

/** { start, end, days } of the calendar month containing iso. */
export function monthBounds(iso) {
  const [y, m] = iso.split('-').map(Number)
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const mm = String(m).padStart(2, '0')
  return { start: `${y}-${mm}-01`, end: `${y}-${mm}-${String(days).padStart(2, '0')}`, days }
}

export function dayOfMonth(iso) {
  return Number(iso.slice(8, 10))
}

export function prettyDate(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC',
  })
}

/** The Monday on or before iso (YYYY-MM-DD). Marketing spend is entered per week, keyed by its Monday. */
export function mondayOf(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  const back = (dt.getUTCDay() + 6) % 7 // Mon=0 ... Sun=6
  dt.setUTCDate(dt.getUTCDate() - back)
  return dt.toISOString().slice(0, 10)
}

/** "Sep 1" */
export function shortDate(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/** The Saturday on or before iso (YYYY-MM-DD): today when it is a Saturday. */
export function saturdayOf(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 1) % 7)) // Sat=0 ... Fri=6
  return dt.toISOString().slice(0, 10)
}
