// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/weeklyReview.js) so the maths is identical while the two run side by side.
import { addDays } from './trends'
import { daysBetween } from './dates'
import { payLine } from './sales'

const num = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}

/**
 * The 7-day review weeks for each rep, from `start` (the first review day) up to the week containing `today`. `rows` are the daily sales rows
 * ({ date, salesperson, revenue_sold }), `reps` are the people on the agreement ({ name }) and a row belongs to a rep the way pay lines are matched (full name or first
 * name). A finished week is the goal, met (at or over the minimum) or below the minimum. The week still running shows what has been sold, what is still
 * needed to reach the minimum, and how many days are left.
 */
export function weeklyReview({ rows, reps, start, today, goal, minimum }) {
  if (!start || today < start) return { started: false, start, weeks: [], reps: [] }
  const count = Math.floor(daysBetween(start, today) / 7) + 1
  const weeks = Array.from({ length: count }, (_, i) => { const from = addDays(start, i * 7); return { from, to: addDays(from, 6), current: i === count - 1 } })
  const min = num(minimum)
  const g = num(goal)
  const people = (reps ?? []).map((rep) => {
    const mine = (rows ?? []).filter((r) => payLine(r.salesperson, [rep]))
    const list = weeks.map((w) => {
      const sold = mine.filter((r) => r.date >= w.from && r.date <= w.to && r.date <= today).reduce((a, r) => a + num(r.revenue_sold), 0)
      const status = w.current ? null : g > 0 && sold >= g ? 'goal' : sold >= min ? 'met' : 'below'
      return { ...w, sold, status, daysLeft: w.current ? Math.max(0, daysBetween(today, w.to)) : 0, needed: w.current ? Math.max(0, min - sold) : 0 }
    })
    // Finished weeks below the minimum, in a row, counted back from the latest finished week.
    let streak = 0
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].current) continue
      if (list[i].status === 'below') streak++
      else break
    }
    return { name: rep.name, weeks: list, streak, current: list[list.length - 1] }
  })
  return { started: true, start, weeks, reps: people, goal: g, minimum: min }
}
