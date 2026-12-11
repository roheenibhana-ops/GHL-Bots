// Dunzo Gutters: the app schedules approved jobs itself (Roheeni, 2026-12-11), the way the takedowns are kept.
//
// Jobber turns an approved quote into a job with one unscheduled visit within minutes. Today Clark puts each one on a
// day by hand. Every evening from DZ_SCHED_AT (16:05 Pacific) this reads every job still waiting, what is already on
// the calendar, and the visits the app booked before, and works out the next two weeks or so:
//  - Clark's own visits never move. Only visits the app booked are moved, and one Clark moved by hand becomes his.
//  - Today is locked. Until 4:30pm Pacific tomorrow is open for the app's own visits (owner via Roheeni, 2026-12-11:
//    "until 5 p.m. the day before, you still have the power to shuffle things around"). At and after 4:30pm nothing
//    for tomorrow is created, moved or changed, because Jobber's reminders for tomorrow go at 5pm.
//  - Rollover: a visit the app booked for today that is still not complete at run time was not done. It goes back into
//    the plan first, on the next open slot (tomorrow first while it is open), and later app visits are pushed out to make
//    room. The same visit is moved in Jobber (visitEditSchedule), never a second one made.
//  - Each job should be done within 14 days of approval (the approval text says we are booked out about 2 weeks).
//  - A day runs 8am to 4:30pm with half an hour for lunch, Monday to Friday, around the days off.
//  - Jobs go by route: a day starts from the job waiting longest and is filled with the nearest jobs that fit.
//  - A job the app booked stays on its day when it still fits, so customers are not moved about for nothing.
//  - Big jobs (over 4 hours), return visits, and jobs with notes about timing or being home go to Clark, not on a day.
// Mode (DZ_SCHEDULE): off, plan (works it out and shows it on the Schedule plan page, writes nothing) or live (books
// the visits in Jobber and puts the crew on them). With DZ_BOOK_TEXT on, a visit put on a day or moved to another day
// is marked for a text to the customer (src/dzbooktext.ts sends it once the evening run is done); a new time on the
// same day is not. Jobber's own reminder still goes the day before. The crew closes the jobs, as now; the app never
// completes anything.
import type { Env } from "./types";
import { sb } from "./db";
import { gql } from "./jobber";
import { isTestJob } from "./lightsload";
import { btMode, nextTell, textFields, type Heard, type Tell, type Told } from "./dzbooktext";
import { km, driveMin, estimate, learn, visitsBetween, SHOP, type RJob, type RVisit } from "./routeplan";

const TZ = "America/Los_Angeles";
const E = (env: Env) => env as unknown as Record<string, string | undefined>;
const MAX_KM = 20; // a stop further than this from the rest of the day goes on another day
const MAX_SPREAD_KM = 30; // and no stop further than this from the job that started the day
const LUNCH_AT = 11 * 60 + 30, LUNCH = 30;
/** Nothing for tomorrow changes at or after 4:30pm Pacific: Jobber's reminders for tomorrow go at 5pm. */
export const CUTOFF_MIN = 16 * 60 + 30;
/** Notes that mean a person should pick the day. */
const ASK = /call (me |us )?(first|before|ahead)|must be home|need to be home|be (home|there|present)|only (on|after|before)|not (on|before|until)|after \d|before \d|appointment|specific (day|date|time)|weekend|saturday|sunday|morning only|afternoon only|let (me|us) know (when|before)|text (me |us )?before|schedule with/i;

export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const pDate = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));
const pMin = (iso: string) => { const p = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "numeric", hour12: false }).formatToParts(new Date(iso)); return (Number(p.find((x) => x.type === "hour")?.value) % 24) * 60 + Number(p.find((x) => x.type === "minute")?.value); };
export const pacific = (now: number) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: (Number(p.hour) % 24) * 60 + Number(p.minute) };
};
/** Days from a to b (calendar dates). Pure. */
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86_400_000);
/** May a visit on this date be created, moved or changed now? Never today or earlier; tomorrow only before 4:30pm Pacific. Pure. */
export function mayChange(date: string, now: number): boolean {
  const p = pacific(now);
  if (date <= p.date) return false;
  if (date === addDays(p.date, 1)) return p.min < CUTOFF_MIN;
  return true;
}
export const clock = (m: number) => { const h = Math.floor(m / 60), mm = m % 60; return `${((h + 11) % 12) + 1}:${String(mm).padStart(2, "0")}${h < 12 ? "am" : "pm"}`; };
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00`;

// ---------- Settings ----------
const hm = (v: string | undefined, d: number) => { const m = /^(\d{1,2}):(\d{2})$/.exec((v ?? "").trim()); const x = m ? Number(m[1]) * 60 + Number(m[2]) : d; return x >= 5 * 60 && x <= 21 * 60 ? x : d; };
export type Rules = { startMin: number; endMin: number; maxMin: number; deadlineDays: number; weekdays: number[]; off: Set<string>; nDays: number; until?: string };
export function rulesOf(env: Env): Rules {
  const wd = (E(env).DZ_WORKDAYS ?? "1,2,3,4,5").split(",").map((x) => Number(x.trim())).filter((x) => x >= 0 && x <= 6);
  // The crew's own days off when they are set; otherwise the days no texts go out (the crew can work a day the app does not text).
  const own = (E(env).DZ_DAYS_OFF ?? "").trim();
  const off = new Set((own || (E(env).BLACKOUT_DATES ?? "")).split(/[,\s]+/).map((x) => x.trim()).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)));
  const max = Number(E(env).DZ_MAX_MIN);
  return { startMin: hm(E(env).DZ_DAY_START, 8 * 60), endMin: hm(E(env).DZ_DAY_END, 16 * 60 + 30), maxMin: max >= 60 && max <= 600 ? max : 240, deadlineDays: 14, weekdays: wd.length ? wd : [1, 2, 3, 4, 5], off, nDays: 30 };
}
export const schedMode = (env: Env): "off" | "plan" | "live" => { const m = (E(env).DZ_SCHEDULE ?? "plan").trim(); return m === "live" || m === "off" ? m : "plan"; };

// ---------- The plan (pure) ----------
/** A job waiting for a day, or one the app booked before. */
export type WJob = RJob & { visitId: string; title: string; notes: string; approvedAt: string; doneVisits: number; min: number; why: string };
/** A visit the app booked: by job id. */
export type Ours = Record<string, { visitId: string; jobNumber: string; client: string; date: string; start: number; min: number; crew?: boolean;
  /** The last time the app moved this visit to a later day: when, from which date, and by how many days (the check in texts read this). */
  pushed?: { at: string; from: string; days: number };
  /** The day the customer still has to be told about (DZ_BOOK_TEXT, src/dzbooktext.ts), set only after Jobber took the change. */
  tell?: Tell;
  /** The last text written about this visit: the day, booked or moved, and its message id, so a day is never texted twice. */
  told?: Told;
  /** The last day a text about this visit was actually sent, and the day already marked once more after a lost text. */
  heard?: Heard; retried?: string }>;
/** A visit already on the calendar that the app does not own (Clark's). */
export type Fixed = { date: string; start: number; end: number; allDay: boolean; lat: number | null; lng: number | null; client: string; jobNumber: string };
export type PStop = { jobId: string; visitId: string; jobNumber: string; client: string; city: string; street: string; lat: number | null; lng: number | null; min: number; startMin: number; driveMin: number;
  kind: "new" | "move" | "stay" | "locked" | "roll"; was?: string; wasDate?: string; pushedDays?: number; by: string; late: boolean; why: string };
/** How the evening run may plan: tomorrow open (before 4:30pm) and today's unfinished app visits rolled over. */
export type PlanOpts = { tomorrowOpen?: boolean; rollover?: boolean };
/** One change the evening run made in Jobber, or did not make and why. */
export type Change = { at: string; jobNumber: string; client: string; kind: string; from?: string; to?: string; note?: string };
export type PDay = { date: string; stops: PStop[]; fixed: { client: string; jobNumber: string; start: string; startMin: number; min: number; lat: number | null; lng: number | null }[]; endMin: number; driveMin: number };
export type DzPlan = { at: string; mode: string; firstDate: string; today?: string; tomorrowOpen?: boolean; days: PDay[]; held: { jobNumber: string; client: string; why: string }[]; unplaced: { jobNumber: string; client: string; by: string; why: string }[];
  counts: { new: number; move: number; stay: number; locked: number; late: number; held: number; roll?: number; pushed?: number }; rules: string[]; crew?: string[];
  /** Today's unfinished app visits put on a new day, and app visits pushed to a later day. */
  rolled?: { jobId: string; jobNumber: string; client: string; from: string; to: string; days: number }[];
  pushed?: { jobId: string; jobNumber: string; client: string; from: string; to: string; days: number }[];
  /** The evening's changes in Jobber (live), added by the dashboard read from the run's state. */
  log?: Change[];
  /** Work days the app put nothing on, and the visits already there, so the reason a day is empty can be seen. */
  blocked?: { date: string; why: string; fixed: ReturnType<typeof fx>[] }[] };

/** Why a job should be picked by a person, or null when the app can book it. Pure. */
export function holdWhy(j: Pick<WJob, "lat" | "min" | "doneVisits" | "notes" | "title">, maxMin: number): string | null {
  if (j.lat == null) return "Jobber has no map position for the address";
  if (j.doneVisits > 0) return "a return visit on a job already started, so Clark picks the day";
  if (j.min > maxMin) return `a big job (about ${Math.round(j.min / 6) / 10} hours), so Clark picks the day`;
  const m = ASK.exec(j.notes);
  if (m) return `the job notes say "${m[0]}", so a person picks the day`;
  return null;
}

/** The working dates from `from` on: chosen weekdays, not days off. Pure. */
export function workDates(from: string, r: Pick<Rules, "weekdays" | "off" | "nDays" | "until">): string[] {
  const out: string[] = [];
  for (let d = from; out.length < r.nDays && (!r.until || d <= r.until); d = addDays(d, 1)) if (r.weekdays.includes(new Date(d + "T12:00:00Z").getUTCDay()) && !r.off.has(d)) out.push(d);
  return out;
}

type LL = { lat: number | null; lng: number | null };
/** Times a day: nearest first from the shop, lunch once past 11:30, stepping round Clark's visits. Null when it does not fit. Pure. */
export function lay<T extends LL & { min: number }>(stops: T[], fixed: Fixed[], r: Pick<Rules, "startMin" | "endMin">): { order: (T & { startMin: number; driveMin: number })[]; end: number; drive: number } | null {
  if (fixed.some((f) => f.allDay)) return stops.length ? null : { order: [], end: r.startMin, drive: 0 };
  const busy = fixed.map((f) => [f.start, f.end] as [number, number]).sort((a, b) => a[0] - b[0]);
  const rest = stops.slice();
  const order: (T & { startMin: number; driveMin: number })[] = [];
  let at: LL = SHOP, t = r.startMin, lunch = false, drive = 0;
  while (rest.length) {
    const a2 = at;
    rest.sort((x, y) => km(a2, x) - km(a2, y));
    const s = rest.shift()!;
    const d = order.length ? driveMin(km(at, s)) : 0; // the drive out from the shop is before the day starts
    t += d; drive += d;
    if (!lunch && t >= LUNCH_AT) { t += LUNCH; lunch = true; }
    t = Math.ceil(t / 15) * 15; // visits start on the quarter hour
    for (const [b0, b1] of busy) if (t < b1 && t + s.min > b0) t = Math.ceil(Math.max(t, b1) / 15) * 15;
    if (t + s.min > r.endMin) return null;
    order.push({ ...s, startMin: t, driveMin: d });
    t += s.min; at = s;
  }
  return { order, end: t, drive };
}

/**
 * Works out the days. Today is locked; tomorrow is locked too unless `tomorrowOpen` (before 4:30pm Pacific). With
 * `rollover`, an app visit for today (or earlier) that is still not complete goes back into the plan first, on the
 * first day it fits, and app visits already there are pushed on if they no longer fit. Jobs the app booked keep their
 * day when it still fits; the rest go by route from the job waiting longest, nearest first. Pure.
 */
export function dzPlan(jobs: WJob[], ours: Ours, fixed: Fixed[], today: string, r: Rules, opts: PlanOpts = {}): DzPlan {
  const tomorrow = addDays(today, 1);
  const firstDate = opts.tomorrowOpen ? tomorrow : addDays(today, 2);
  const by = (j: { approvedAt: string }) => addDays(pDate(j.approvedAt), r.deadlineDays);
  const held: DzPlan["held"] = [];
  const pool: WJob[] = [];
  const locked: PStop[] = [];
  const rolledIds = new Set<string>();
  for (const j of jobs) {
    const o = ours[j.id];
    // Yesterday or earlier and still not complete: never done. Today's only once the evening run says so.
    const roll = !!o && (o.date < today || (o.date === today && !!opts.rollover));
    if (o && !roll && o.date < firstDate) { locked.push({ jobId: j.id, visitId: o.visitId, jobNumber: j.jobNumber, client: j.client, city: j.city, street: j.street, lat: j.lat, lng: j.lng, min: o.min, startMin: o.start, driveMin: 0, kind: "locked", by: by(j), late: o.date > by(j), why: o.date <= today ? "today, so it stays put" : "tomorrow, after the 4:30pm cut off, so it stays put" }); continue; }
    if (roll) rolledIds.add(j.id);
    const h = o ? null : holdWhy(j, r.maxMin);
    if (h) { held.push({ jobNumber: j.jobNumber, client: j.client, why: h }); continue; }
    pool.push(j);
  }
  pool.sort((a, b) => a.approvedAt.localeCompare(b.approvedAt));
  const dates = workDates(firstDate, r);
  const fixedOn = (d: string) => fixed.filter((f) => f.date === d);
  const placed = new Map<string, WJob[]>(dates.map((d) => [d, []]));
  const fits = (d: string, list: WJob[]) => !!lay(list, fixedOn(d), r);
  const take = (j: WJob) => pool.splice(pool.indexOf(j), 1);
  // Rolled over first: the next open slot, tomorrow first while it is open. Whatever was there may be pushed on below.
  for (const j of pool.filter((x) => rolledIds.has(x.id))) {
    const d = dates.find((x) => fits(x, [...placed.get(x)!, j]));
    if (d) { placed.get(d)!.push(j); take(j); }
  }
  // Jobs the app booked before stay on their day when it still fits, waiting longest first.
  for (const j of pool.slice()) {
    const o = ours[j.id];
    if (!o || rolledIds.has(j.id) || !placed.has(o.date)) continue;
    const next = [...placed.get(o.date)!, j];
    if (fits(o.date, next)) { placed.set(o.date, next); take(j); }
  }
  for (const d of dates) {
    if (!pool.length) break;
    const list = placed.get(d)!;
    const anchors: LL[] = [...list, ...fixedOn(d).filter((f) => f.lat != null)];
    if (!anchors.length) {
      // An empty day starts from the job waiting longest that fits.
      const seed = pool.find((j) => fits(d, [j]));
      if (!seed) continue;
      list.push(seed); take(seed); anchors.push(seed);
    }
    for (;;) {
      let best: WJob | null = null, bestKm = Infinity;
      for (const j of pool) {
        const k = Math.min(...anchors.map((a) => km(a, j)));
        if (k < bestKm && k <= MAX_KM && km(anchors[0], j) <= MAX_SPREAD_KM && fits(d, [...list, j])) { best = j; bestKm = k; }
      }
      if (!best) break;
      list.push(best); take(best); anchors.push(best);
    }
  }
  const days: PDay[] = [];
  const counts = { new: 0, move: 0, stay: 0, locked: locked.length, late: locked.filter((s) => s.late).length, held: held.length, roll: 0, pushed: 0 };
  const rolled: NonNullable<DzPlan["rolled"]> = [], pushed: NonNullable<DzPlan["pushed"]> = [];
  const lockedDays = [...new Set(locked.map((s) => ours[s.jobId].date))].sort();
  for (const d of lockedDays) {
    const ls = locked.filter((s) => ours[s.jobId].date === d).sort((a, b) => a.startMin - b.startMin);
    days.push({ date: d, stops: ls, fixed: fixedOn(d).map(fx), endMin: Math.max(...ls.map((s) => s.startMin + s.min)), driveMin: 0 });
  }
  for (const d of dates) {
    const list = placed.get(d)!;
    if (!list.length) continue;
    const l = lay(list, fixedOn(d), r)!;
    const stops: PStop[] = l.order.map((s) => {
      const o = ours[s.id];
      const kind: PStop["kind"] = rolledIds.has(s.id) ? "roll" : !o ? "new" : o.date === d && o.start === s.startMin ? "stay" : "move";
      if (kind === "roll") counts.roll++; else counts[kind]++;
      const late = d > by(s);
      if (late) counts.late++;
      const later = o && d > o.date ? daysBetween(o.date, d) : undefined;
      if (o && kind === "roll") rolled.push({ jobId: s.id, jobNumber: s.jobNumber, client: s.client, from: o.date, to: d, days: later ?? 0 });
      else if (o && later) { pushed.push({ jobId: s.id, jobNumber: s.jobNumber, client: s.client, from: o.date, to: d, days: later }); counts.pushed++; }
      return { jobId: s.id, visitId: o?.visitId ?? s.visitId, jobNumber: s.jobNumber, client: s.client, city: s.city, street: s.street, lat: s.lat, lng: s.lng, min: s.min, startMin: s.startMin, driveMin: s.driveMin,
        kind, was: o && (kind === "move" || kind === "roll") ? `${o.date} ${clock(o.start)}` : undefined, wasDate: o && kind !== "stay" ? o.date : undefined, pushedDays: later,
        by: by(s), late, why: kind === "roll" ? `not finished on ${o!.date}, so it goes on the next open slot` : s.why };
    });
    days.push({ date: d, stops, fixed: fixedOn(d).map(fx), endMin: l.end, driveMin: l.drive });
  }
  // A job the app booked that now fits nowhere keeps its old time (it is still booked there in Jobber), so nothing else may take that slot: plan again with it held where it is.
  const stuck = pool.filter((j) => ours[j.id]);
  if (stuck.length) {
    const keep: Fixed[] = stuck.map((j) => { const o = ours[j.id]; return { date: o.date, start: o.start, end: o.start + o.min, allDay: false, lat: j.lat, lng: j.lng, client: `${j.client} (app booked, clashes, left where it is)`, jobNumber: j.jobNumber }; });
    const again = dzPlan(jobs.filter((j) => !stuck.includes(j)), Object.fromEntries(Object.entries(ours).filter(([k]) => !stuck.some((j) => j.id === k))), [...fixed, ...keep], today, r, opts);
    again.unplaced.push(...stuck.map((j) => ({ jobNumber: j.jobNumber, client: j.client, by: by(j), why: rolledIds.has(j.id)
      ? `booked by the app on ${ours[j.id].date} ${clock(ours[j.id].start)} and not finished, and no day ahead has room: Clark to look`
      : `booked by the app on ${ours[j.id].date} ${clock(ours[j.id].start)}, which now clashes with another visit, and no other day has room: Clark to look` })));
    return again;
  }
  const unplaced = pool.map((j) => ({ jobNumber: j.jobNumber, client: j.client, by: by(j), why: `no room in the working days ahead` }));
  const blocked = dates.filter((d) => !placed.get(d)!.length && !days.some((x) => x.date === d)).map((d) => {
    const f = fixedOn(d);
    const why = f.some((x) => x.allDay) ? "a visit already in Jobber takes the whole day" : f.length ? "the visits already in Jobber leave no room" : "no job left to fit here";
    return { date: d, why, fixed: f.map(fx) };
  });
  return { at: new Date().toISOString(), mode: "", firstDate, today, tomorrowOpen: !!opts.tomorrowOpen, days: days.sort((a, b) => a.date.localeCompare(b.date)), held, unplaced, counts, rules: rulesText(r, opts), blocked, rolled, pushed };
}
const fx = (f: Fixed) => ({ client: f.client, jobNumber: f.jobNumber, start: f.allDay ? "All day" : clock(f.start), startMin: f.start, min: f.allDay ? 0 : f.end - f.start, lat: f.lat, lng: f.lng });
function rulesText(r: Rules, opts: PlanOpts = {}): string[] {
  const wd = r.weekdays.map((w) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][w]).join(", ");
  return [
    `Work days ${wd}, from ${clock(r.startMin)} with the last job done by ${clock(r.endMin)}, and half an hour for lunch.`,
    "Today never changes. Tomorrow's app visits may still be moved until 4:30pm Pacific; at and after 4:30pm nothing for tomorrow is created, moved or changed, because Jobber reminds those customers at 5pm.",
    opts.tomorrowOpen ? "This plan was worked out before 4:30pm, so tomorrow was open." : "This plan was worked out with tomorrow locked.",
    ...(opts.rollover ? ["A visit the app booked for today that is still not complete is treated as not done: it goes on the next open slot (tomorrow first while it is open), and the same visit is moved in Jobber. Later app visits are pushed on to make room."] : []),
    `Each job should be done within ${r.deadlineDays} days of approval. A job past that is marked late.`,
    "Clark's own visits never move. A visit the app booked that Clark moves by hand becomes his.",
    "A job the app booked keeps its day when it still fits. The rest go by route: a day starts from the job waiting longest and is filled with the nearest jobs that fit.",
    `Big jobs (over ${Math.round(r.maxMin / 6) / 10} hours), return visits and jobs whose notes are about timing or being home are left for Clark.`,
    "A job is sized from the same kind of job before at a similar price, or else from its price.",
    ...(r.off.size ? [`Days off: ${[...r.off].sort().join(", ")}.`] : []),
  ];
}

/** The usual crew: everyone on at least a third of the last month's visits that had someone on them (at most four), as Jobber user ids. Pure. */
export function usualCrew(hist: RVisit[], since: string): { ids: string[]; names: string[] } {
  const n = new Map<string, { c: number; name: string }>();
  let total = 0;
  for (const v of hist) {
    if (!v.crewIds?.length || v.start < since) continue;
    total++;
    v.crewIds.forEach((id, k) => { const e = n.get(id) ?? { c: 0, name: v.crew[k] ?? "" }; e.c++; n.set(id, e); });
  }
  const pick = [...n.entries()].filter(([, e]) => e.c >= total / 3).sort((a, b) => b[1].c - a[1].c).slice(0, 4);
  return { ids: pick.map(([id]) => id).sort(), names: pick.map(([, e]) => e.name) };
}

/** Clark's visits as blocks on each date they cover: a visit over several days blocks every day it runs. Pure. */
export function fixedFrom(vs: RVisit[]): Fixed[] {
  const out: Fixed[] = [];
  for (const v of vs) {
    const d0 = pDate(v.start), s = pMin(v.start);
    const d1 = v.end ? pDate(v.end) : d0;
    const base = { lat: v.lat, lng: v.lng, client: v.client ?? "", jobNumber: v.jobNumber ?? "" };
    if (d1 <= d0) { out.push({ ...base, date: d0, start: s, end: v.allDay ? 24 * 60 : s + (v.minutes ?? 60), allDay: v.allDay || (v.minutes ?? 0) >= 420 }); continue; }
    for (let d = d0, i = 0; d <= d1 && i < 60; d = addDays(d, 1), i++) {
      const first = d === d0, last = d === d1;
      out.push({ ...base, date: d, start: first ? s : 0, end: last && !v.allDay ? pMin(v.end!) : 24 * 60, allDay: v.allDay || (!first && !last) });
    }
  }
  return out;
}

// ---------- Reading Jobber ----------
type GJ = { id: string; jobNumber: number; title: string | null; instructions: string | null; total: number; createdAt: string; quote: { transitionedAt: string | null } | null; client: { name: string } | null;
  property: { address: { street1: string | null; city: string | null; coordinates: { latitude: number; longitude: number } | null } } | null; lineItems: { nodes: { name: string }[] }; visits: { nodes: { id: string; startAt: string | null; isComplete: boolean }[] } };
const JOBF = "id jobNumber title instructions total createdAt quote { transitionedAt } client { name } property { address { street1 city coordinates { latitude longitude } } } lineItems(first: 4) { nodes { name } } visits(first: 6) { nodes { id startAt isComplete } }";
const toJob = (j: GJ, hist: RVisit[], rate: number, dayMin: number, waiting = true): WJob | null => {
  const open = j.visits.nodes.filter((v) => !v.isComplete);
  if (open.length !== 1) return null;
  // Waiting means the one open visit has no time yet. One with a time is on the calendar already (Jobber's status can lag), and is never taken.
  if (waiting && open[0].startAt) return null;
  const rj: RJob = { id: j.id, jobNumber: String(j.jobNumber), client: j.client?.name ?? "", street: j.property?.address.street1 ?? "", city: j.property?.address.city ?? "", lat: j.property?.address.coordinates?.latitude ?? null, lng: j.property?.address.coordinates?.longitude ?? null, total: j.total ?? 0, items: j.lineItems.nodes.map((x) => x.name), createdAt: j.createdAt };
  const est = estimate(rj, hist, rate, dayMin);
  return { ...rj, visitId: open[0].id, title: j.title ?? "", notes: `${j.title ?? ""}\n${j.instructions ?? ""}`, approvedAt: j.quote?.transitionedAt ?? j.createdAt, doneVisits: j.visits.nodes.length - open.length, min: est.minutes, why: est.why };
};

export async function loadOurs(env: Env): Promise<{ id: number | null; body: Ours }> {
  const [row] = await sb<{ id: number; body: Ours }[]>(env, "GET", "library?kind=eq.dzbooked&company=eq.dunzo&select=id,body&order=id.desc&limit=1");
  return { id: row?.id ?? null, body: row?.body ?? {} };
}
export async function saveOurs(env: Env, id: number | null, body: Ours): Promise<number | null> {
  if (id) { await sb(env, "PATCH", `library?id=eq.${id}`, { body }, "return=minimal"); return id; }
  return (await sb<{ id: number }[]>(env, "POST", "library", { kind: "dzbooked", company: "dunzo", body }, "return=representation"))[0]?.id ?? null;
}

/**
 * Reads Jobber (about ten calls) and works out the plan. Writes nothing to Jobber. Jobs the app booked that are done,
 * gone, or were moved by hand are dropped from the app's list here (a moved one is Clark's from then on).
 */
export async function workOut(env: Env, now = Date.now(), opts?: PlanOpts): Promise<{ plan: DzPlan; ours: Ours; oursId: number | null; jobs: WJob[] }> {
  const p = pacific(now);
  const today = p.date;
  // Unless told: tomorrow is open until a few minutes before the cut off, and today's unfinished visits roll over only once the evening run has started.
  const o2: PlanOpts = { tomorrowOpen: opts?.tomorrowOpen ?? p.min < CUTOFF_MIN - 5, rollover: opts?.rollover ?? p.min >= schedAt(env) };
  const r = rulesOf(env);
  const hist = await visitsBetween(env, "dunzo", new Date(now - 90 * 86_400_000).toISOString(), new Date(now).toISOString(), 4);
  const L = learn(hist);
  const jd = await gql<{ jobs: { nodes: GJ[] } }>(env, "dunzo", `query { jobs(first: 100, filter: { status: unscheduled }) { nodes { ${JOBF} } } }`);
  const { id: oursId, body: ours0 } = await loadOurs(env);
  // Test jobs (a client or job named with the word test or testing) are never booked.
  const jobs = jd.jobs.nodes.filter((j) => !ours0[j.id] && !isTestJob(j.title, j.client?.name)).map((j) => toJob(j, hist, L.rate, L.dayMin)).filter((j): j is WJob => !!j);
  const ours: Ours = {};
  const ids = Object.keys(ours0);
  const read = async (chunk: string[]): Promise<Record<string, GJ | null>> => {
    const q = `query { ${chunk.map((id, k) => `j${k}: job(id: "${id.replace(/"/g, "")}") { ${JOBF} }`).join(" ")} }`;
    try { return await gql<Record<string, GJ | null>>(env, "dunzo", q, {}); } catch (e) {
      // One deleted job fails the whole read: read them one by one, and a job that cannot be read is no longer the app's.
      if (chunk.length === 1) return { j0: null };
      const out: Record<string, GJ | null> = {};
      for (let k = 0; k < chunk.length; k++) out[`j${k}`] = (await read([chunk[k]])).j0;
      return out;
    }
  };
  for (let i = 0; i < ids.length; i += 20) {
    const chunk = ids.slice(i, i + 20);
    const res = await read(chunk);
    chunk.forEach((id, k) => {
      const g = res[`j${k}`], o = ours0[id];
      const v = g?.visits.nodes.find((x) => x.id === o.visitId);
      if (!g || !v || v.isComplete || !v.startAt) return; // done, gone or unscheduled again: no longer the app's
      if (pDate(v.startAt) !== o.date || pMin(v.startAt) !== o.start) return; // moved by hand: Clark's now
      const w = toJob(g, hist, L.rate, L.dayMin, false);
      if (w) { ours[id] = { ...o, min: o.min }; jobs.push({ ...w, visitId: o.visitId, min: o.min }); }
    });
  }
  const oursVisits = new Set(Object.values(ours).map((o) => o.visitId));
  // From a week back, so a visit over several days that started before today still holds its days.
  const PAGES = 8;
  const ahead = await visitsBetween(env, "dunzo", new Date(Date.parse(addDays(today, -7) + "T08:00:00Z")).toISOString(), new Date(now + 45 * 86_400_000).toISOString(), PAGES);
  // A full last page means the read was cut short: plan only up to the day before the last one read, so no day is planned over visits not seen.
  if (ahead.length >= PAGES * 60) r.until = addDays(ahead.map((v) => pDate(v.start)).sort().pop()!, -1);
  const fixed = fixedFrom(ahead.filter((v) => !v.done && !(v.id && oursVisits.has(v.id))));
  // Saved without the ones that are done, gone or moved by hand, so the list does not grow for ever.
  // Read again first and only the dropped visits are taken out, so a booking text settled meanwhile (src/dzbooktext.ts,
  // which can run while "Work it out again now" reads Jobber) is never written back over with the old copy.
  const dropped = ids.filter((id) => !ours[id]);
  if (dropped.length) {
    const fresh = await loadOurs(env);
    for (const id of dropped) if (fresh.body[id]?.visitId === ours0[id].visitId) delete fresh.body[id];
    await saveOurs(env, fresh.id ?? oursId, fresh.body);
    for (const id of Object.keys(ours)) if (fresh.body[id]) ours[id] = fresh.body[id];
  }
  const plan = dzPlan(jobs, ours, fixed, today, r, o2);
  if (jd.jobs.nodes.length >= 100) plan.rules.push("More than 100 jobs are waiting: only the first 100 were read.");
  plan.mode = schedMode(env);
  const crew = usualCrew(hist, new Date(now - 30 * 86_400_000).toISOString());
  plan.crew = crew.names;
  return { plan, ours, oursId, jobs };
}

export async function savePlan(env: Env, plan: DzPlan) {
  const [row] = await sb<{ id: number }[]>(env, "GET", "library?kind=eq.dzplan&company=eq.dunzo&select=id&order=id.desc&limit=1");
  if (row) await sb(env, "PATCH", `library?id=eq.${row.id}`, { body: plan }, "return=minimal");
  else await sb(env, "POST", "library", { kind: "dzplan", company: "dunzo", body: plan }, "return=minimal");
}
export async function loadPlan(env: Env): Promise<DzPlan | null> {
  const [row] = await sb<{ body: DzPlan }[]>(env, "GET", "library?kind=eq.dzplan&company=eq.dunzo&select=body&order=id.desc&limit=1");
  return row?.body ?? null;
}

// ---------- Booking (live only) ----------
type VNow = { id: string; startAt: string | null; isComplete: boolean } | null;
/** Reads the visits about to be changed, in one call (one by one when one of them fails). Null: gone. Missing: could not be read. */
async function readVisits(env: Env, ids: string[]): Promise<Record<string, VNow | undefined>> {
  if (!ids.length) return {};
  const q = (list: string[]) => `query { ${list.map((id, k) => `v${k}: visit(id: "${id.replace(/"/g, "")}") { id startAt isComplete }`).join(" ")} }`;
  try { const r = await gql<Record<string, VNow>>(env, "dunzo", q(ids), {}); return Object.fromEntries(ids.map((id, k) => [id, r[`v${k}`] ?? null])); } catch {
    const out: Record<string, VNow | undefined> = {};
    for (const id of ids) out[id] = await gql<Record<string, VNow>>(env, "dunzo", q([id]), {}).then((r) => r.v0 ?? null).catch((e: Error) => (/not found|could not be found|doesn.t exist|does not exist/i.test(e.message) ? null : undefined));
    return out;
  }
}

/**
 * Why a planned change may not be made now, or null when it may. Pure. Never a visit that is complete, gone or changed
 * by someone else since the app booked it; never today (except today's unfinished app visit rolling over); never
 * tomorrow at or after 4:30pm Pacific, whether moving onto tomorrow or off it.
 */
export function blockWhy(s: Pick<PStop, "kind">, date: string, o: Ours[string] | undefined, v: VNow | undefined, now: number): string | null {
  if (v === undefined) return "could not read the visit from Jobber, so it was left for the next minute";
  if (v === null) return "the visit is gone from Jobber";
  if (v?.isComplete) return "the visit is already complete";
  {
    if (o && (!v.startAt || pDate(v.startAt) !== o.date || pMin(v.startAt) !== o.start)) return "someone changed the visit in Jobber since the app booked it";
    if (!o && v.startAt) return "someone put the visit on the calendar already";
  }
  if (!mayChange(date, now)) return date <= pacific(now).date ? "today is locked" : "it is 4:30pm or later, so tomorrow is locked";
  if (o && s.kind !== "roll" && !mayChange(o.date, now)) return o.date <= pacific(now).date ? "today is locked" : "it is 4:30pm or later, so tomorrow is locked";
  return null;
}

/**
 * Puts up to `max` planned visits on their day and time in Jobber and the usual crew on them. Each visit is read again
 * first, and each change is checked against the clock right before it is made (the 4:30pm cut off for tomorrow).
 * Changes touching tomorrow go first, so they are done before the cut off.
 */
export async function bookPlan(env: Env, plan: DzPlan, crewIds: string[], max = 8, clockNow: () => number = Date.now): Promise<{ booked: number; left: number; errors: string[]; log: Change[]; tomorrowLeft: number }> {
  const { id, body: ours } = await loadOurs(env);
  let oid = id;
  const there = (s: PStop, date: string) => !!ours[s.jobId] && ours[s.jobId].date === date && ours[s.jobId].start === s.startMin;
  const tomorrow = addDays(plan.today ?? pacific(clockNow()).date, 1);
  const touchesTomorrow = (s: PStop, date: string) => date === tomorrow || ours[s.jobId]?.date === tomorrow;
  // Every change to a visit now on tomorrow goes first (off tomorrow, then a new time on tomorrow), then visits onto
  // tomorrow. A visit onto tomorrow is only made once every change to tomorrow's own visits is made (see `frees` below).
  const rank = (s: PStop, date: string) => (ours[s.jobId]?.date === tomorrow ? (date !== tomorrow ? 3 : 2) : date === tomorrow ? 1 : 0);
  /** A change that clears or moves a slot on tomorrow: until it is made, nothing new may go onto tomorrow. */
  const frees = (s: PStop, date: string) => rank(s, date) >= 2 && !there(s, date);
  // To book or move, or booked already but the crew could not be put on it last time.
  const todo = plan.days.filter((d) => d.date >= plan.firstDate).flatMap((d) => d.stops.filter((s) => s.kind !== "locked").map((s) => ({ s, date: d.date })))
    .filter(({ s, date }) => !there(s, date) || (crewIds.length > 0 && !ours[s.jobId]?.crew))
    .sort((a, b) => rank(b.s, b.date) - rank(a.s, a.date) || Number(b.s.kind === "roll") - Number(a.s.kind === "roll") || a.date.localeCompare(b.date));
  const out = { booked: 0, left: 0, errors: [] as string[], log: [] as Change[], tomorrowLeft: 0 };
  let done = 0; // crew put on a visit already in place
  let skipped = 0; // could not be changed now (complete, changed by hand, or past the cut off)
  const batch = todo.slice(0, max);
  const now0 = await readVisits(env, batch.map((x) => x.s.visitId));
  // Tomorrow's own visits still to clear or retime (this step and later ones). While any is left, nothing goes onto tomorrow.
  let freeLeft = todo.filter((x) => frees(x.s, x.date)).length;
  // One of them could not be made (refused, changed by hand, done, an error): tomorrow is planned again as it stands.
  let tomorrowBroken = false;
  for (const { s, date } of batch) {
    if (rank(s, date) === 1 && (freeLeft > 0 || tomorrowBroken)) {
      if (tomorrowBroken) out.tomorrowLeft++;
      out.log.push({ at: new Date(clockNow()).toISOString(), jobNumber: s.jobNumber, client: s.client, kind: "not changed", from: ours[s.jobId] ? `${ours[s.jobId].date} ${clock(ours[s.jobId].start)}` : "not booked", to: `${date} ${clock(s.startMin)}`,
        note: tomorrowBroken ? "a change to another of tomorrow's visits could not be made, so tomorrow is planned again as it stands" : "waiting until tomorrow's other visits are moved first, so two visits never share a slot" });
      continue;
    }
    const at = (m: number) => ({ date, time: hhmm(m), timezone: TZ });
    const moving = !there(s, date);
    const o = ours[s.jobId];
    const from = o ? `${o.date} ${clock(o.start)}` : "not booked";
    const to = `${date} ${clock(s.startMin)}`;
    const why = blockWhy(s, date, o, now0[s.visitId], clockNow());
    if (why) {
      const unread = /could not read/.test(why);
      if (!unread) skipped++;
      if (!unread && frees(s, date)) tomorrowBroken = true;
      if (touchesTomorrow(s, date) && /tomorrow is locked/.test(why)) out.tomorrowLeft++;
      out.log.push({ at: new Date(clockNow()).toISOString(), jobNumber: s.jobNumber, client: s.client, kind: "not changed", from, to, note: why });
      // A visit that is done, gone or was changed by hand is no longer the app's.
      if (o && !unread && !/locked/.test(why)) { delete ours[s.jobId]; oid = await saveOurs(env, oid, ours); }
      continue;
    }
    try {
      if (moving) {
      const m = await gql<{ visitEditSchedule: { visit: { id: string } | null; userErrors: { message: string }[] } }>(env, "dunzo",
        `mutation($id: EncodedId!, $i: VisitEditScheduleInput!) { visitEditSchedule(id: $id, input: $i) { visit { id } userErrors { message } } }`,
        { id: s.visitId, i: { startAt: at(s.startMin), endAt: at(Math.min(s.startMin + Math.max(15, s.min), 23 * 60 + 59)) } });
      if (!m.visitEditSchedule.visit) { if (frees(s, date)) tomorrowBroken = true; out.errors.push(`#${s.jobNumber} ${s.client}: ${m.visitEditSchedule.userErrors.map((e) => e.message).join("; ").slice(0, 160)}`); continue; }
      }
      let crew = false;
      // The crew is a change to the visit too: on tomorrow, only before the cut off.
      if (crewIds.length && !o?.crew && mayChange(date, clockNow())) {
        const a = await gql<{ visitEditAssignedUsers: { visit: { id: string } | null; userErrors: { message: string }[] } }>(env, "dunzo",
          `mutation($id: EncodedId!, $i: VisitEditAssignedUsersInput!) { visitEditAssignedUsers(visitId: $id, input: $i) { visit { id } userErrors { message } } }`, { id: s.visitId, i: { assignedUserIds: crewIds } });
        crew = !!a.visitEditAssignedUsers.visit;
        if (!crew) out.errors.push(`#${s.jobNumber} crew: ${a.visitEditAssignedUsers.userErrors.map((e) => e.message).join("; ").slice(0, 120)}`);
      }
      if (moving && rank(s, date) >= 2) freeLeft--;
      const later = o && date > o.date ? daysBetween(o.date, date) : 0;
      const pushed = moving && o && later > 0 ? { at: new Date(clockNow()).toISOString(), from: o.date, days: later } : o?.pushed;
      // The customer is told about a new day (DZ_BOOK_TEXT on): marked here, only once Jobber took the change, and texted
      // once the evening run is done, so several moves in one evening make one text with the final day. A new time on
      // the same day keeps whatever mark the visit had; back on the day they were told, there is nothing to tell.
      const tell = moving && btMode(env) !== "off" ? nextTell(o, date, new Date(clockNow()).toISOString()) : o?.tell;
      ours[s.jobId] = { visitId: s.visitId, jobNumber: s.jobNumber, client: s.client, date, start: s.startMin, min: s.min, crew: crew || !!o?.crew, ...(pushed ? { pushed } : {}), ...(tell ? { tell } : {}), ...textFields(o) };
      // Saved after every visit, so a run cut short knows what it already did.
      oid = await saveOurs(env, oid, ours);
      if (moving) {
        out.booked++;
        out.log.push({ at: new Date(clockNow()).toISOString(), jobNumber: s.jobNumber, client: s.client, kind: s.kind === "roll" ? "rolled over" : !o ? "booked" : later > 0 ? `pushed ${later} day${later > 1 ? "s" : ""}` : "moved", from, to });
      } else if (crew) done++;
    } catch (e) { if (frees(s, date)) tomorrowBroken = true; out.errors.push(`#${s.jobNumber}: ${(e as Error).message.slice(0, 160)}`); break; }
  }
  // Visits onto tomorrow not reached in this step, when tomorrow has to be planned again.
  if (tomorrowBroken) out.tomorrowLeft += todo.slice(max).filter((x) => rank(x.s, x.date) === 1).length;
  // Left counts every one not done yet, failures included; the evening run stops when a minute makes no headway.
  out.left = Math.max(0, todo.length - out.booked - done - skipped);
  // Anything touching tomorrow still to do after the cut off cannot be done any more.
  if (!mayChange(tomorrow, clockNow())) out.tomorrowLeft += todo.slice(max).filter((x) => touchesTomorrow(x.s, x.date)).length;
  return out;
}

// ---------- The evening run ----------
type State = { day: string; step: "plan" | "book" | "tell" | "done"; booked?: number; fails?: number; lastLeft?: number; errors?: string[];
  /** Planned again with tomorrow locked, because the cut off came before tomorrow's changes were all made. */
  replanned?: boolean; log?: Change[] };
/** When the evening run starts, Pacific minutes: DZ_SCHED_AT (16:05), between 15:00 and 16:25 so tomorrow's changes are made before the 4:30pm cut off. */
export const schedAt = (env: Env) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec((E(env).DZ_SCHED_AT ?? "").trim());
  const v = m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
  return v >= 15 * 60 && v <= 16 * 60 + 25 ? v : 16 * 60 + 5;
};
async function loadState(env: Env) {
  const [row] = await sb<{ id: number; body: State }[]>(env, "GET", "library?kind=eq.dzsched&company=eq.dunzo&select=id,body&order=id.desc&limit=1");
  return row ?? null;
}
async function saveState(env: Env, id: number | null, body: State) {
  if (id) await sb(env, "PATCH", `library?id=eq.${id}`, { body }, "return=minimal");
  else await sb(env, "POST", "library", { kind: "dzsched", company: "dunzo", body }, "return=minimal");
}
/** Tonight's run: the changes made in Jobber, for the Schedule plan page. */
export async function loadRun(env: Env): Promise<{ day: string; step: string; booked: number; replanned: boolean; log: Change[]; errors: string[] } | null> {
  const st = await loadState(env);
  if (!st) return null;
  return { day: st.body.day, step: st.body.step, booked: st.body.booked ?? 0, replanned: !!st.body.replanned, log: st.body.log ?? [], errors: st.body.errors ?? [] };
}

/** One step a minute from DZ_SCHED_AT Pacific: plan > book (live only) > tell. True when it did something. */
export async function schedTick(env: Env, now = Date.now()): Promise<boolean> {
  try { return await schedStep(env, now); } catch (e) {
    const st = await loadState(env).catch(() => null);
    const today = pacific(now).date;
    const base: State = st?.body.day === today ? st.body : { day: today, step: "plan" };
    const fails = (base.fails ?? 0) + 1;
    await saveState(env, st?.id ?? null, fails >= 5 ? { ...base, step: "done", fails } : { ...base, fails }).catch(() => undefined);
    if (fails >= 5 && schedMode(env) === "live") { const { alertTeam } = await import("./convo"); await alertTeam(env, `Dunzo schedule: tonight's run stopped (${(e as Error).message.slice(0, 100)}). Nothing more was changed in Jobber.`).catch(() => undefined); }
    return true;
  }
}
async function schedStep(env: Env, now: number): Promise<boolean> {
  const mode = schedMode(env);
  if (mode === "off") return false;
  const { date: today, min } = pacific(now);
  if (min < schedAt(env) || min >= 23 * 60) return false;
  const st = await loadState(env);
  if (st?.body.day === today && st.body.step === "done") return false;
  let s: State = st?.body.day === today ? st.body : { day: today, step: "plan" };
  if (s.step === "plan") {
    // Tomorrow is open only while there is time to make its changes before 4:30pm; after a re-plan it stays locked.
    const { plan } = await workOut(env, now, { tomorrowOpen: !s.replanned && min < CUTOFF_MIN - 5, rollover: true });
    await savePlan(env, plan);
    s = { ...s, step: mode === "live" ? "book" : "done", fails: 0, lastLeft: undefined };
  } else if (s.step === "book") {
    const plan = await loadPlan(env);
    if (!plan) { s = { ...s, step: "done" }; }
    else {
      // The crew is worked out again from the history, so a new crew member is picked up without a setting.
      const hist = await visitsBetween(env, "dunzo", new Date(now - 30 * 86_400_000).toISOString(), new Date(now).toISOString(), 2);
      const crew = usualCrew(hist, new Date(now - 30 * 86_400_000).toISOString());
      const r = await bookPlan(env, plan, crew.ids, 6); // about 3 calls a visit plus one read of them all: inside the 50 call limit
      const booked = (s.booked ?? 0) + r.booked;
      const errors = [...new Set([...(s.errors ?? []), ...r.errors])].slice(-10);
      const log = [...(s.log ?? []), ...r.log].slice(-80);
      const stuck = s.lastLeft !== undefined && r.left >= s.lastLeft && !r.booked;
      // The cut off came with tomorrow's changes not all made: plan again with tomorrow locked as it now stands, then book the later days.
      if (r.tomorrowLeft > 0 && plan.tomorrowOpen && !s.replanned) s = { ...s, booked, errors, log, step: "plan", replanned: true };
      else s = { ...s, booked, errors, log, lastLeft: r.left, step: r.left === 0 || stuck ? "tell" : "book" };
    }
  } else if (s.step === "tell") {
    const plan = await loadPlan(env);
    if (plan && (s.booked || plan.held.length || plan.counts.late || s.errors?.length)) {
      const { alertTeam } = await import("./convo");
      const bits = [`Dunzo schedule: ${s.booked ?? 0} visits booked or moved in Jobber.`];
      if (plan.counts.roll) bits.push(`${plan.counts.roll} not finished today, rolled over.`);
      if (plan.counts.pushed) bits.push(`${plan.counts.pushed} pushed later.`);
      if (plan.held.length) bits.push(`${plan.held.length} left for Clark: ${plan.held.slice(0, 4).map((h) => "#" + h.jobNumber).join(", ")}.`);
      if (plan.counts.late) bits.push(`${plan.counts.late} past 2 weeks.`);
      if (s.errors?.length) bits.push(`${s.errors.length} could not be booked.`);
      bits.push("See Schedule plan.");
      await alertTeam(env, bits.join(" ").slice(0, 320)).catch(() => undefined);
    }
    s = { ...s, step: "done" };
  }
  await saveState(env, st?.id ?? null, s);
  return true;
}
