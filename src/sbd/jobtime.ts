// @ts-nocheck
// Copied unchanged from the standalone scoreboard (src/lib/jobtime.js) so the maths is identical while the two run side by side.
import { addDays } from './trends'

const num = (v) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}
/** The middle value, so one timesheet left running overnight can't drag the figure up the way an average would. */
export function median(values) {
  const v = values.map(num).filter((x) => x > 0).sort((a, b) => a - b)
  if (!v.length) return null
  const m = Math.floor(v.length / 2)
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
}
const avg = (list) => median(list.map((e) => e.labor_hours_per_person))

/**
 * Install speed: the hours each person put in on a finished job (so a crew of three isn't counted three times), then the
 * typical (median) job across the jobs that have it, overall and for Christmas and permanent lights separately.
 * `events` are completed jobs ({ occurred_at, labor_hours_per_person, job_kind }); dates are read in the LA day they finished.
 */
export function jobTime(events, today) {
  const dayOf = (e) => new Date(e.occurred_at).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
  // Takedowns are not installs, so they stay out of install speed (their labor still counts as a cost).
  const mine = (events ?? []).filter((e) => e.job_kind !== 'removal' && num(e.labor_hours_per_person) > 0 && dayOf(e) <= today)
  const since = addDays(today, -13)
  const recent = mine.filter((e) => dayOf(e) >= since)
  const kind = (k) => {
    const list = mine.filter((e) => e.job_kind === k)
    return { jobs: list.length, hours: avg(list) }
  }
  return {
    jobs: mine.length, hours: avg(mine), recentJobs: recent.length, recentHours: avg(recent),
    christmas: kind('christmas'), permanent: kind('permanent'),
  }
}
