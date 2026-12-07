// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/names.js) so the maths is identical while the two run side by side.
/**
 * Puts rows that name a salesperson by first name only under their full name when exactly one full name starts with it
 * ("Kristina" and "Kristina Stewart" become one person), the same way pay lines match a first name to a full name.
 * Rows are { salesperson, ... }; anything else is left alone.
 */
export function mergeShortNames(rows) {
  const list = rows ?? []
  const names = [...new Set(list.map((r) => String(r.salesperson ?? '').trim()).filter(Boolean))]
  const map = new Map()
  for (const n of names) {
    if (n.includes(' ') || n === 'Unassigned') continue
    const full = names.filter((x) => x !== n && x.toLowerCase().startsWith(`${n.toLowerCase()} `))
    if (full.length === 1) map.set(n, full[0])
  }
  if (!map.size) return list
  return list.map((r) => (map.has(String(r.salesperson ?? '').trim()) ? { ...r, salesperson: map.get(String(r.salesperson).trim()) } : r))
}
