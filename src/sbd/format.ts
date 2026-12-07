// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/format.js); only the import paths differ.
export const money = (n) => '$' + Math.round(n).toLocaleString('en-US')
export const pct = (n) => (Number.isFinite(n) ? Math.round(n * 1000) / 10 : 0) + '%'
/** $1.2M, $66K, $850 — for chart axes where space is tight. */
export const moneyCompact = (n) => {
  const a = Math.abs(n)
  if (a >= 1e6) return '$' + (n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M'
  if (a >= 1e3) return '$' + (n / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'K'
  return '$' + Math.round(n)
}
