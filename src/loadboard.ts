// The day by day board for Rivet (Dunzo material checklists) and Tinsel (Santa's Lights load) on Schedule plan
// (owner, 2026-12-12: "we just need to see the ones for jobs scheduled ... put it in a similar way like the schedule jobs
// tab"). Only jobs with a visit today or later (Pacific) are shown, grouped by day in visit time order with the crew; jobs
// approved but not booked yet sit in a collapsed list at the bottom. Past jobs (every visit done, or only visits before
// today) are NOT shown, but their records stay in the library (kinds `mat` and `ll`) exactly as they are: they are the
// learning data for later (what was worked out against what the crew really brought). Nothing here deletes anything.
//
// Visit times and the crew come from one Jobber visit read per company (at most 3 pages, so at most 3 calls), kept for
// 10 minutes in a library row (kind `boardvisits`). When Jobber is busy the last read is used; with no read at all the
// days come from the job list's own dates (no time or crew). Reads only: nothing is written to Jobber, texted or asked.
import type { Env, Account } from "./types";
import { sb } from "./db";
import { isThrottled, JOBBER_BUSY } from "./jobber";
import type { Checklist, F, MatKind } from "./materials";
import { addDays, colourWords, extraKey, extraLabel, isTestJob, pDate, withExtra, type Item, type Load } from "./lightsload";
import { lfText, tagWords } from "./matcard";
import { simChecks } from "./similar";

const TZ = "America/Los_Angeles";
const CACHE_MS = 10 * 60_000;
/** How far ahead the visit read looks, and how many pages of 60 it may take (one Jobber call each). */
export const AHEAD_DAYS = 28;
export const PAGES = 3;

// ---------- Days and times (pure) ----------
export const todayOf = (now: number) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(now));
const pMin = (iso: string) => {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "numeric", hour12: false }).formatToParts(new Date(iso));
  return (Number(p.find((x) => x.type === "hour")?.value) % 24) * 60 + Number(p.find((x) => x.type === "minute")?.value);
};
/** "8:00am". Pure. */
export const clock = (m: number) => { const h = Math.floor(m / 60), mm = m % 60; return `${((h + 11) % 12) + 1}:${mm < 10 ? "0" : ""}${mm}${h < 12 ? "am" : "pm"}`; };
/** "Monday, Dec 14". Pure. */
export const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" });
/** "Today", "Tomorrow" or "". Pure. */
export const relDay = (d: string, today: string) => (d === today ? "Today" : d === addDays(today, 1) ? "Tomorrow" : "");

// ---------- Visits ----------
/** One visit as the board needs it: its job, Pacific day and start, the crew on it and whether it is done. */
export type BVisit = { jobId: string; date: string; startMin: number | null; allDay: boolean; crew: string[]; done: boolean };
/** The visits read, and the last day the read is complete for (a day after it was not read, or the read was cut short). */
export type VisitSet = { list: BVisit[]; until: string };
/** Where a job is on the schedule: its next visit's day, start and crew, and whether that came from Jobber or the job list. */
export type Placed = { date: string; startMin: number | null; allDay: boolean; crew: string[]; from: "jobber" | "list" };

/** Where a job is on one upcoming day, and which of its upcoming days this is ("visit 2 of 2"). */
export type Upcoming<T> = T & { visit: Placed; visitNo: number; visitOf: number };
/** A job not on the schedule from today; `outside` when the job list had a date but Jobber has no visit for it in the read (moved past the read, or unscheduled). */
export type Unbooked<T> = T & { outside: boolean };

/**
 * Splits the jobs on the list into upcoming (a visit today or later, Pacific), not booked yet and past (every visit done,
 * or only visits before today: a visit never closed in Jobber is past too). A job with several upcoming days is upcoming
 * once per day (as Tinsel counts it on every visit day for Tyler's text), each with that day's first open visit. The days
 * come from Jobber's visits when they were read, plus the job list's dates after the last day the read is complete for
 * (`until`); with no read, every list date counts. For a job whose visits were read, list dates up to the last day the read
 * reached are not used (the visit read wins). A job with list dates from today but no visit in the read is not booked, marked
 * `outside` (booked past the read window, or unscheduled). Past jobs are not shown, but their records are kept as learning
 * data. Pure.
 */
export function splitJobs<T extends { jobId: string; dates: string[] }>(jobs: T[], visits: VisitSet | null, today: string): { upcoming: Upcoming<T>[]; unbooked: Unbooked<T>[]; past: T[] } {
  const by = new Map<string, BVisit[]>();
  for (const v of visits?.list ?? []) { const a = by.get(v.jobId) ?? []; a.push(v); by.set(v.jobId, a); }
  const reached = (visits?.list ?? []).reduce((m, v) => (v.date > m ? v.date : m), "");
  const upcoming: Upcoming<T>[] = [], unbooked: Unbooked<T>[] = [], past: T[] = [];
  for (const j of jobs) {
    const vs = (by.get(j.jobId) ?? []).slice().sort((a, b) => a.date.localeCompare(b.date) || (a.startMin ?? 1e4) - (b.startMin ?? 1e4));
    const days = new Map<string, Placed>();
    for (const v of vs) if (!v.done && v.date >= today && !days.has(v.date)) days.set(v.date, { date: v.date, startMin: v.allDay ? null : v.startMin, allDay: v.allDay, crew: v.crew, from: "jobber" });
    for (const d of j.dates) {
      if (d < today || days.has(d)) continue;
      // Without a read, every date on the list counts; with one, only dates after what it is complete for (and, for a
      // job the read has visits for, after the last day it reached).
      if (visits && (d <= visits.until || (vs.length > 0 && d <= reached))) continue;
      days.set(d, { date: d, startMin: null, allDay: false, crew: [], from: "list" });
    }
    if (days.size) {
      const list = [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
      list.forEach((visit, i) => upcoming.push({ ...j, visit, visitNo: i + 1, visitOf: list.length }));
      continue;
    }
    const doneSeen = vs.some((v) => v.done);
    if (doneSeen || (j.dates.length > 0 && j.dates.every((d) => d < today))) past.push(j);
    else unbooked.push({ ...j, outside: !!visits && j.dates.some((d) => d >= today) });
  }
  return { upcoming, unbooked, past };
}

/** Upcoming jobs by day, days in order and each day's jobs by start time (no time last), then job number. Pure. */
export function groupDays<T extends { job: number; visit: Placed }>(jobs: T[], today: string): { date: string; label: string; rel: string; jobs: T[] }[] {
  const m = new Map<string, T[]>();
  for (const j of jobs) { const a = m.get(j.visit.date) ?? []; a.push(j); m.set(j.visit.date, a); }
  return [...m.keys()].sort().map((date) => ({
    date, label: dayLabel(date), rel: relDay(date, today),
    jobs: m.get(date)!.slice().sort((a, b) => (a.visit.startMin ?? 1e4) - (b.visit.startMin ?? 1e4) || a.job - b.job),
  }));
}

/** The time line on a card: "8:00am", "All day", or "Time not read". Pure. */
export const timeText = (v: Placed) => (v.allDay ? "All day" : v.startMin !== null ? clock(v.startMin) : v.from === "list" ? "Time not read" : "No time set");

type Cached = { at: string; from: string; until: string; list: BVisit[] };
/**
 * The company's visits from today for AHEAD_DAYS, read from Jobber at most once every 10 minutes (one read, at most
 * PAGES calls) and kept in a library row. `fresh` reads again, but never twice within a minute. When the read fails the
 * last one is used and the error is given (Jobber's throttle as the friendly line); with none, the set is null.
 */
export async function boardVisits(env: Env, a: Account, now = Date.now(), fresh = false): Promise<{ set: VisitSet | null; at: string | null; stale: boolean; error: string | null }> {
  const today = todayOf(now);
  const [row] = await sb<{ id: number; body: Cached }[]>(env, "GET", `library?kind=eq.boardvisits&company=eq.${a}&select=id,body&order=id.desc&limit=1`).catch(() => []);
  const age = row ? now - Date.parse(row.body.at) : Infinity;
  if (row && row.body.from === today && (age < 60_000 || (!fresh && age < CACHE_MS))) return { set: { list: row.body.list, until: row.body.until }, at: row.body.at, stale: false, error: null };
  try {
    const { visitsBetween } = await import("./routeplan");
    const { pacOffset } = await import("./crewsheet");
    const end = addDays(today, AHEAD_DAYS + 1);
    const raw = await visitsBetween(env, a, `${today}T00:00:00${pacOffset(today)}`, `${end}T00:00:00${pacOffset(end)}`, PAGES);
    const list: BVisit[] = raw.filter((v) => v.jobId).map((v) => ({ jobId: v.jobId!, date: pDate(v.start), startMin: v.allDay ? null : pMin(v.start), allDay: v.allDay, crew: v.crew.filter(Boolean), done: !!v.done }));
    // A full read may have been cut short, and Jobber is not asked for date order, so a cut short read is complete for no
    // day: every list date from today then counts for a job the read has no visit for (see splitJobs).
    const until = raw.length >= PAGES * 60 ? addDays(today, -1) : addDays(today, AHEAD_DAYS);
    const body: Cached = { at: new Date(now).toISOString(), from: today, until, list };
    if (row) await sb(env, "PATCH", `library?id=eq.${row.id}`, { body }, "return=minimal").catch(() => undefined);
    else await sb(env, "POST", "library", { kind: "boardvisits", company: a, body }, "return=minimal").catch(() => undefined);
    return { set: { list, until }, at: body.at, stale: false, error: null };
  } catch (e) {
    const error = isThrottled(e) ? JOBBER_BUSY : String((e as Error)?.message ?? e).slice(0, 200);
    if (row) return { set: { list: row.body.list, until: row.body.until }, at: row.body.at, stale: true, error };
    return { set: null, at: null, stale: true, error };
  }
}

// ---------- Dunzo: the card and the day's totals (pure) ----------
/** A value on a card with its small tag ("from photo, check", "estimate", "default", "from Sam's note, Dec 12"). */
export type Bit = { t: string; tag?: string; src?: string };
export type BringRow = { label: string; bits: Bit[]; sub?: string };
export type DzCard = { kind: MatKind; bring: BringRow[]; chips: Bit[]; house: { label: string; v: string | null; tag?: string }[]; check: string[]; notes: string[]; sources: string; est: boolean };
const known = <T>(f: F<T> | undefined): f is F<T> & { v: T } => !!f && f.v !== null;
const bit = <T>(f: F<T> & { v: T }, show: (v: T) => string = (v) => String(v)): Bit => { const tag = tagWords(f); return { t: show(f.v), src: f.src, ...(tag ? { tag } : {}) }; };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Values to check before ordering: read off a photo or estimated (the owner's defaults are tagged, not counted). */
/** "similar": suggested from similar finished jobs (src/similar.ts), to check like a photo read or an estimate. */
const LOOSE = new Set(["photo", "estimate", "similar"]);
/** Is any value on the checklist read off a photo or an estimate (to check)? Pure. */
export const hasLoose = (c: Checklist | null | undefined) => !!c && (Object.values(c) as unknown[]).some((v) => !!v && typeof v === "object" && "src" in (v as object) && (v as F<unknown>).v !== null && LOOSE.has((v as F<unknown>).src));

/**
 * The compact card for a Dunzo job, from its checklist: what to bring (gutter feet as "40 + 20 ft", size, profile,
 * colour; downspouts count x size and colour; guards; filters; parts), the job in chips, the house, and what is still to
 * check on site. The same rules as the crew card (src/matcard.ts), as data for the dashboard. Pure.
 */
export function dzCard(c: Checklist | null | undefined): DzCard | null {
  if (!c) return null;
  const bring: BringRow[] = [], chips: Bit[] = [], check: string[] = [];
  if (c.kind === "install") {
    const work = c.work.v ?? [];
    const gutters = work.includes("new install") || work.includes("replacement");
    if (gutters || known(c.size) || known(c.gutterColour) || known(c.gutterFt)) {
      const b: Bit[] = [];
      if (known(c.gutterFt)) b.push({ ...bit(c.gutterFt), t: `${lfText(c.gutterFt)} ft` }); else check.push("Gutter feet: measure");
      if (known(c.size)) b.push(bit(c.size, (v) => `${v}"`)); else check.push("Gutter size");
      if (known(c.profile)) b.push(bit(c.profile)); else if (gutters) check.push("Gutter profile");
      if (known(c.gutterColour)) b.push(bit(c.gutterColour)); else check.push("Gutter colour");
      bring.push({ label: "Gutter", bits: b.length ? b : [{ t: "to measure" }] });
    }
    if (gutters) {
      const ec = [known(c.endCapsLeft) ? bit(c.endCapsLeft, (v) => `${v} left`) : null, known(c.endCapsRight) ? bit(c.endCapsRight, (v) => `${v} right`) : null].filter((x): x is Bit => !!x);
      const mi = [known(c.mitersInside) ? bit(c.mitersInside, (v) => `${v} inside`) : null, known(c.mitersOutside) ? bit(c.mitersOutside, (v) => `${v} outside`) : null].filter((x): x is Bit => !!x);
      if (ec.length) bring.push({ label: "End caps", bits: ec }); else check.push("End caps: count");
      if (mi.length) bring.push({ label: "Miters", bits: mi }); else check.push("Miters: count");
    }
    if (gutters || work.includes("downspouts") || known(c.downspouts) || known(c.downspoutSize)) {
      const b: Bit[] = [];
      if (known(c.downspouts) && known(c.downspoutSize)) {
        const t1 = tagWords(c.downspouts), t2 = tagWords(c.downspoutSize);
        const tag = [t1, t2 && t2 !== t1 ? `size ${t2}` : ""].filter(Boolean).join(", ");
        b.push({ t: `${c.downspouts.v} × ${c.downspoutSize.v}`, src: LOOSE.has(c.downspouts.src) ? c.downspouts.src : c.downspoutSize.src, ...(tag ? { tag } : {}) });
      } else if (known(c.downspouts)) b.push(bit(c.downspouts));
      else if (known(c.downspoutSize)) b.push(bit(c.downspoutSize));
      if (!known(c.downspouts)) check.push("Downspouts: count");
      if (!known(c.downspoutSize)) check.push("Downspout size");
      else if (c.downspoutSize.v === "round (size ?)") check.push("Round downspouts: size");
      if (known(c.downspoutColour)) b.push(bit(c.downspoutColour)); else check.push("Downspout colour");
      bring.push({ label: "Downspouts", bits: b.length ? b : [{ t: "to count" }] });
    }
    if (work.includes("guards") || known(c.guardProduct)) {
      const b = [known(c.guardProduct) ? bit(c.guardProduct) : null, known(c.guardFt) ? bit(c.guardFt, (v) => `${v} ft`) : null].filter((x): x is Bit => !!x);
      if (!known(c.guardProduct)) check.push("Guard product");
      if (!known(c.guardFt)) check.push("Guard feet: measure");
      bring.push({ label: "Guards", bits: b.length ? b : [{ t: "to confirm" }] });
    }
    if (known(c.filters) && c.filters.v) bring.push({ label: "Filters", bits: [bit(c.filters)] });
    if (c.partsSold.length) bring.push({ label: "Parts", bits: c.partsSold.map((t) => ({ t })) });
    for (const w of work) chips.push({ t: w === "new install" ? "New install" : cap(w) });
    if (known(c.tearOff)) chips.push({ ...bit(c.tearOff), t: `Tear off ${c.tearOff.v}` }); else if (gutters) check.push("Tear off: yes or no");
    if (c.removeOldGuards.v === true) chips.push({ t: "Remove old guards" });
    if (!work.length) check.push("What work");
  } else if (c.kind === "clean") {
    if (known(c.filters) && c.filters.v) bring.push({ label: "Filters", bits: [bit(c.filters)], sub: c.filters.src === "default" ? "One per downspout, no guards on" : undefined });
    else if (c.filters.v === null && c.guardsOn.v !== true) check.push("Filters: one per downspout if no guards");
    if (c.mitersReseal.v) bring.push({ label: "Miters to reseal", bits: [bit(c.mitersReseal as F<number> & { v: number })] });
    if (c.partsSold.length) bring.push({ label: "Parts", bits: c.partsSold.map((t) => ({ t })) });
    chips.push(known(c.clean) && c.clean.v === "thorough" ? { ...bit(c.clean), t: "Thorough hand clean" } : { t: "Standard clean" });
    if (known(c.guardsOn)) chips.push({ ...bit(c.guardsOn), t: `Guards ${c.guardsOn.v ? "on" : "off"}` }); else check.push("Guards on or off");
    if (known(c.downspouts)) chips.push({ ...bit(c.downspouts), t: `${c.downspouts.v} downspouts` }); else check.push("Downspouts: count");
    for (const x of c.extras) chips.push({ t: x });
  } else {
    if (known(c.filters)) bring.push({ label: "Filters", bits: [bit(c.filters)] });
    if (c.partsSold.length) bring.push({ label: "Parts", bits: c.partsSold.map((t) => ({ t })) }); else check.push("Which parts");
    chips.push({ t: "Parts job, no clean" });
    if (known(c.downspouts)) chips.push({ ...bit(c.downspouts), t: `${c.downspouts.v} downspouts` });
    for (const x of c.extras) chips.push({ t: x });
  }
  const tile = <T>(label: string, f: F<T>, show: (v: T) => string) => (known(f) ? { label, v: show(f.v), ...(tagWords(f) ? { tag: tagWords(f) } : {}) } : { label, v: null });
  const house = [tile("Stories", c.stories, (v) => (v >= 3 ? "3+" : String(v))), tile("Roof", c.roof, cap)];
  if (c.kind === "install") house.push(tile("Fascia", c.fascia, cap));
  if (c.kind === "clean") house.push(tile("High roof", c.highRoof, (v) => (v ? "Yes" : "No")));
  for (const h of house) if (h.v === null) check.push(h.label === "High roof" ? "High roof: yes or no" : h.label);
  const unsure = (c.unsure ?? "").split(/;\s*|\.\s+/).map((x) => x.trim().replace(/\.$/, "")).filter(Boolean).map(cap);
  return { kind: c.kind, bring, chips, house, check: [...new Set([...simChecks(c), ...check, ...unsure])], notes: c.notes.map(cap), sources: c.sources, est: hasLoose(c) };
}

export type DzTotals = {
  jobs: number; installs: number; cleans: number; parts: number; notRead: number;
  /** Measured gutter feet per size, profile and colour (the supplier adds 20 a job: shown, never summed in). */
  /** est: a photo read or an estimate in it; sim: a value from similar finished jobs in it (both to check). */
  gutter: { what: string; ft: number; jobs: number; est: boolean; sim?: boolean }[]; gutterToMeasure: number;
  downspouts: { what: string; n: number; est: boolean; sim?: boolean }[]; downspoutsToCount: number;
  /** filtersEst: some of the filters are the owner's default (one per downspout with no guards on). */
  filters: number; filtersEst: boolean; filtersSim?: boolean; guards: { what: string; ft: number; jobs: number; est: boolean; sim?: boolean }[];
};
/** A day's totals for Dunzo from the jobs' checklists. Pure. */
export function dzTotals(lists: (Checklist | null | undefined)[]): DzTotals {
  const t: DzTotals = { jobs: lists.length, installs: 0, cleans: 0, parts: 0, notRead: 0, gutter: [], gutterToMeasure: 0, downspouts: [], downspoutsToCount: 0, filters: 0, filtersEst: false, guards: [] };
  const g = new Map<string, DzTotals["gutter"][number]>(), d = new Map<string, DzTotals["downspouts"][number]>(), gd = new Map<string, DzTotals["guards"][number]>();
  const loose = (...fs: F<unknown>[]) => fs.some((f) => f.v !== null && (f.src === "photo" || f.src === "estimate"));
  const sim = (...fs: F<unknown>[]) => fs.some((f) => f.v !== null && f.src === "similar");
  for (const c of lists) {
    if (!c) { t.notRead++; continue; }
    if (c.kind === "install") t.installs++; else if (c.kind === "clean") t.cleans++; else t.parts++;
    if (c.filters.v) { t.filters += c.filters.v; if (c.filters.src === "default") t.filtersEst = true; if (c.filters.src === "similar") t.filtersSim = true; }
    if (c.kind !== "install") continue;
    const work = c.work.v ?? [];
    const gutters = work.includes("new install") || work.includes("replacement");
    if (gutters || c.gutterFt.v !== null) {
      if (c.gutterFt.v === null) t.gutterToMeasure++;
      else {
        const what = [c.size.v ? `${c.size.v}"` : "size ?", c.profile.v, c.gutterColour.v ?? "colour ?"].filter(Boolean).join(" ");
        const x = g.get(what) ?? { what, ft: 0, jobs: 0, est: false };
        x.ft += c.gutterFt.v; x.jobs++; x.est = x.est || loose(c.gutterFt, c.size, c.profile, c.gutterColour); if (sim(c.gutterFt)) x.sim = true;
        g.set(what, x);
      }
    }
    if (gutters || work.includes("downspouts") || c.downspouts.v !== null) {
      if (c.downspouts.v === null) t.downspoutsToCount++;
      else if (c.downspouts.v > 0) {
        const what = [c.downspoutSize.v ?? "size ?", c.downspoutColour.v].filter(Boolean).join(" ");
        const x = d.get(what) ?? { what, n: 0, est: false };
        x.n += c.downspouts.v; x.est = x.est || loose(c.downspouts, c.downspoutSize, c.downspoutColour); if (sim(c.downspouts)) x.sim = true;
        d.set(what, x);
      }
    }
    if (work.includes("guards") || c.guardProduct.v !== null) {
      const what = c.guardProduct.v ?? "Guards, product ?";
      const x = gd.get(what) ?? { what, ft: 0, jobs: 0, est: false };
      x.ft += c.guardFt.v ?? 0; x.jobs++; x.est = x.est || loose(c.guardFt, c.guardProduct); if (sim(c.guardFt)) x.sim = true;
      gd.set(what, x);
    }
  }
  t.gutter = [...g.values()].sort((a, b) => b.ft - a.ft);
  t.downspouts = [...d.values()].sort((a, b) => b.n - a.n);
  t.guards = [...gd.values()];
  return t;
}

// ---------- Santa's Lights: the card and the day's totals (pure) ----------
export type LlCard = { kind: "seasonal" | "permanent"; feet: number | null; est: boolean;
  /** The footage came from similar finished jobs (count and spread), shown with its tag. */
  sim: { n: number; lo: number; hi: number } | null; colour: string | null; colourWords: string | null; track: string | null; suggested: string | null; extras: string[]; check: string[]; sources: string; changed: string };
/** The compact card for a Lights job from its load. Null when it has not been read yet. Pure. */
export function llCard(l: Load | null | undefined, rooflineBought?: boolean): LlCard | null {
  if (!l) return null;
  const check: string[] = [];
  if (l.kind === "permanent") {
    if (!l.permanentFt) check.push("Footage: not known yet");
    else if (l.permanentEst) check.push("Footage is an estimate from photos");
    else if (l.permanentSim) check.push(`Footage: measure (similar jobs say about ${l.permanentFt} ft)`);
    if (!l.trackColour) check.push(l.trackSuggested ? "Track colour only suggested from photos" : "Track colour: not known yet");
  } else if (rooflineBought !== false || l.rooflineFt || l.rooflineColour) {
    if (!l.rooflineFt) check.push("Roofline footage: not known yet");
    else if (l.rooflineEst) check.push("Roofline footage is an estimate from photos");
    else if (l.rooflineSim) check.push(`Roofline footage: measure (similar jobs say about ${l.rooflineFt} ft)`);
    if (!l.rooflineColour) check.push("Colour: not known yet");
  }
  const unsure = (l.unsure ?? "").split(/;\s*|\.\s+/).map((x) => x.trim().replace(/\.$/, "")).filter(Boolean).map(cap);
  const perm = l.kind === "permanent";
  return {
    kind: l.kind, feet: perm ? l.permanentFt : l.rooflineFt, est: !!(perm ? l.permanentEst : l.rooflineEst), sim: (perm ? l.permanentSim : l.rooflineSim) ?? null,
    colour: perm ? null : l.rooflineColour, colourWords: !perm && l.rooflineColour ? colourWords(l.rooflineColour) : null,
    track: perm ? l.trackColour : null, suggested: perm && !l.trackColour ? l.trackSuggested ?? null : null,
    extras: l.items.map((i) => extraLabel(i, i.count ?? 1)), check: [...new Set([...check, ...unsure])], sources: l.sources, changed: l.changed,
  };
}

export type LlTotals = {
  jobs: number; notRead: number; extraPct: number; estJobs: number; toCheck: number;
  /** Roofline feet per colour as read, and with the extra percent in (rounded up to 10 ft, as in Tyler's text). */
  colours: { code: string; words: string; ft: number; withExtra: number; est: boolean; sim?: boolean; jobs: number }[];
  noFeet: number; permanent: { jobs: number; ft: number; est: boolean; sim?: boolean; noFeet: number; noTrack: number }; extras: string[];
};
/** A day's totals for Lights, with the same extra rule as Tyler's text (withExtra). Estimated footage counts in. Pure. */
export function llTotals(jobs: { load: Load | null | undefined; rooflineBought?: boolean }[], extraPct: number): LlTotals {
  const t: LlTotals = { jobs: jobs.length, notRead: 0, extraPct, estJobs: 0, toCheck: 0, colours: [], noFeet: 0, permanent: { jobs: 0, ft: 0, est: false, noFeet: 0, noTrack: 0 }, extras: [] };
  const by = new Map<string, { ft: number; est: boolean; sim?: boolean; jobs: number }>(), ex = new Map<string, { item: Item; n: number }>();
  for (const j of jobs) {
    const l = j.load;
    if (!l) { t.notRead++; t.toCheck++; continue; }
    if ((llCard(l, j.rooflineBought)?.check.length ?? 0) > 0) t.toCheck++;
    if (l.kind === "permanent") {
      t.permanent.jobs++;
      if (l.permanentFt) { t.permanent.ft += l.permanentFt; if (l.permanentEst) { t.permanent.est = true; t.estJobs++; } if (l.permanentSim) { t.permanent.sim = true; t.estJobs++; } } else t.permanent.noFeet++;
      if (!l.trackColour) t.permanent.noTrack++;
      continue;
    }
    if (l.rooflineFt && l.rooflineColour) {
      const x = by.get(l.rooflineColour) ?? { ft: 0, est: false, jobs: 0 };
      x.ft += l.rooflineFt; x.jobs++; if (l.rooflineEst) { x.est = true; t.estJobs++; } if (l.rooflineSim) { x.sim = true; t.estJobs++; }
      by.set(l.rooflineColour, x);
    } else if (j.rooflineBought !== false || l.rooflineFt || l.rooflineColour) t.noFeet++;
    for (const i of l.items) {
      const k = extraKey(i);
      const x = ex.get(k);
      ex.set(k, { item: x?.item ?? i, n: (x?.n ?? 0) + (i.count ?? 1) });
    }
  }
  const order = (c: string) => ({ WW: 0, CC: 1, MC: 2 } as Record<string, number>)[c] ?? 3;
  t.colours = [...by.entries()].sort((a, b) => order(a[0]) - order(b[0])).map(([code, x]) => ({ code, words: colourWords(code), ft: x.ft, withExtra: withExtra(x.ft, extraPct), est: x.est, ...(x.sim ? { sim: true } : {}), jobs: x.jobs }));
  t.extras = [...ex.values()].map((x) => extraLabel(x.item, x.n));
  return t;
}

// ---------- The pages ----------
type DzPageJob = { jobId: string; job: number; client: string; title: string; kind: MatKind; dates: string[]; planned: string | null; list: Checklist | null; street: string; card: string | null;
  status: string; photos: number; used: string[]; sources: string; unsure: string | null; block: string | null; written: unknown; wouldWrite: string | null; handsOff: { why: string } | null;
  asked: { at: string; text?: string } | null; wouldAsk: string | null; askBlocked: { why: string } | null; noAsk: string | null; errors: { what: string }[]; form: boolean };
type LlPageJob = { jobId: string; job: number; client: string; title: string; dates: string[]; kind: string; load: Load | null; rooflineBought?: boolean; street: string; status: string; photos: number;
  line: string | null; written: { line: string } | null; handsOff: { why: string } | null; asked: { at: string; text?: string } | null; wouldAsk: string | null; askBlocked: { why: string } | null; errors: { what: string }[]; sources: string };

const crewText = (v: Placed) => (v.crew.length ? v.crew.join(", ") : v.from === "list" ? "" : "No crew on it yet");
/** The common head of a job on the board. Pure. */
const head = (j: { jobId: string; job: number; client: string; title: string; street: string; visitNo: number; visitOf: number }, v: Placed) => ({ jobId: j.jobId, job: j.job, client: j.client || "Client", title: j.title, street: j.street, date: v.date, time: timeText(v), startMin: v.startMin, crew: crewText(v), from: v.from, visitNo: j.visitNo, visitOf: j.visitOf });
/** The KPI strip: a job on several days counts once (on its first day for "this week"). Pure. */
function kpisOf<J extends { jobId: string; date: string; c: { check: string[] } | null }>(all: J[], week: string, isEst: (j: J) => boolean) {
  const once = [...new Map(all.map((j) => [j.jobId, j] as const)).values()];
  const first = new Map<string, string>();
  for (const j of all) if (!first.has(j.jobId) || j.date < first.get(j.jobId)!) first.set(j.jobId, j.date);
  return { week: [...first.values()].filter((d) => d < week).length, toCheck: once.filter((j) => !j.c || j.c.check.length > 0).length, estimates: once.filter(isEst).length };
}
/** The note on a not booked row when the job list had a date but Jobber has no visit for it in the read. */
export const OUTSIDE_NOTE = `Booked outside the next ${AHEAD_DAYS} days, or unscheduled`;

/** The Dunzo board from the materials page's jobs and the visits read. Pure. */
export function dzBoard(jobs: DzPageJob[], visits: VisitSet | null, today: string) {
  const live = jobs.filter((j) => !isTestJob(j.client, j.title));
  const { upcoming, unbooked, past } = splitJobs(live, visits, today);
  const week = addDays(today, 7);
  const days = groupDays(upcoming, today).map((d) => ({
    date: d.date, label: d.label, rel: d.rel, totals: dzTotals(d.jobs.map((j) => j.list)),
    jobs: d.jobs.map((j) => ({ ...head(j, j.visit), kind: j.list?.kind ?? j.kind, card: j.card, c: dzCard(j.list), status: j.status, photos: j.photos, used: j.used, form: j.form,
      block: j.block, handsOff: j.handsOff?.why ?? null, asked: j.asked ? j.asked.text ?? "asked" : null, wouldAsk: j.wouldAsk, askBlocked: j.askBlocked?.why ?? null, noAsk: j.noAsk,
      problem: j.errors.length ? j.errors[j.errors.length - 1].what : null })),
  }));
  const all = days.flatMap((d) => d.jobs);
  return {
    today, days, pastCount: past.length,
    unbooked: unbooked.map((j) => ({ job: j.job, client: j.client || "Client", kind: j.list?.kind ?? j.kind, card: j.card, planned: j.planned, check: dzCard(j.list)?.check.length ?? null, ...(j.outside ? { note: OUTSIDE_NOTE } : {}) })),
    kpis: kpisOf(all, week, (j) => !!j.c?.est),
  };
}

/** The Lights board from the load page's jobs and the visits read. Takedowns are never on the load list. Pure. */
export function llBoard(jobs: LlPageJob[], visits: VisitSet | null, today: string, extraPct: number) {
  const live = jobs.filter((j) => !isTestJob(j.client, j.title));
  const { upcoming, unbooked, past } = splitJobs(live, visits, today);
  const week = addDays(today, 7);
  const days = groupDays(upcoming, today).map((d) => ({
    date: d.date, label: d.label, rel: d.rel, totals: llTotals(d.jobs, extraPct),
    jobs: d.jobs.map((j) => ({ ...head(j, j.visit), kind: j.load?.kind ?? j.kind, c: llCard(j.load, j.rooflineBought), status: j.status, photos: j.photos, sources: j.sources,
      line: j.line, written: !!j.written && j.written.line === j.line, handsOff: j.handsOff?.why ?? null, asked: j.asked ? j.asked.text ?? "asked" : null, wouldAsk: j.wouldAsk, askBlocked: j.askBlocked?.why ?? null,
      problem: j.errors.length ? j.errors[j.errors.length - 1].what : null })),
  }));
  const all = days.flatMap((d) => d.jobs);
  return {
    today, days, pastCount: past.length, extraPct,
    unbooked: unbooked.map((j) => ({ job: j.job, client: j.client || "Client", kind: j.load?.kind ?? j.kind, check: llCard(j.load, j.rooflineBought)?.check.length ?? null, ...(j.outside ? { note: OUTSIDE_NOTE } : {}) })),
    kpis: kpisOf(all, week, (j) => !!(j.c?.est || j.c?.sim || j.c?.suggested)),
  };
}

/** The materials page with its board: what matPage gives, less its long job list, plus the board and the visit read. */
export async function matBoardPage(env: Env, now = Date.now(), fresh = false) {
  const M = await import("./materials");
  const [page, v] = await Promise.all([M.matPage(env, now), boardVisits(env, "dunzo", now, fresh)]);
  const { jobs, ...rest } = page;
  return { ...rest, board: dzBoard(jobs as unknown as DzPageJob[], v.set, todayOf(now)), visits: { at: v.at, stale: v.stale, error: v.error, read: !!v.set } };
}
/** The Lights load page with its board. */
export async function llBoardPage(env: Env, now = Date.now(), fresh = false) {
  const L = await import("./lightsload");
  const [page, v] = await Promise.all([L.llPage(env, now), boardVisits(env, "lights", now, fresh)]);
  const { jobs, ...rest } = page;
  return { ...rest, board: llBoard(jobs as unknown as LlPageJob[], v.set, todayOf(now), page.extra), visits: { at: v.at, stale: v.stale, error: v.error, read: !!v.set } };
}
