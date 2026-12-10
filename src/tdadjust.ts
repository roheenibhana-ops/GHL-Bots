// Santa's Lights takedowns: the schedule kept true every evening (Clark, 2026-12-10).
//
// Every day from 4:40pm Pacific (done before Jobber's 5pm reminders go out) the app reads which takedown jobs the crew closed in Jobber and which are still open, and
// recuts the rest of the schedule from the next working day in the same area order: what was left over today goes first
// tomorrow (the crew is still in that area), extra work done today moves everything up, and a rain or sick day moves
// everything back. The order of the areas is never changed, so the crew never goes back to an area it has finished.
// It also looks for Christmas installs that are not on the takedown list yet (a new install, a job scheduled late) and
// puts them into their area. The crew closes the jobs themselves; the app never completes or closes anything here.
// Moving a visit sends nothing to anyone: Jobber's own reminder (the day before) is the only thing a customer gets.
import type { Env } from "./types";
import { sb } from "./db";
import { gql } from "./jobber";
import { takedownFrom, bookTakedowns, assignTakedowns, moveTakedowns } from "./takedown";

// ---------- The day, as the planner times it (scripts/takedown/plan.py, ONSITE mode) ----------
export const SHOP: [number, number] = [38.59792, -121.26121]; // 11440 Sunrise Gold Cir, Rancho Cordova
const FIRST = 7 * 60, LUNCHAT = 11 * 60 + 30, LUNCH = 30;
export const ENDMIN = 16 * 60; // the last removal done by 4pm
export interface Stop {
  jobs: number[]; jobId?: string; clientId: string; propertyId: string; client: string; street: string; city: string; zip: string;
  lat: number; lng: number; start?: string; startMin: number; lunchBefore?: boolean; min: number; drive?: number; why?: string;
  tier?: number; by?: string | null; hoa?: string | null; quirks?: string[]; area?: string; days?: string[]; avoid?: string[]; notBefore?: string | null;
  added?: string;
}
export interface Day { date: string; crew?: number; work?: number; drive?: number; out?: number; back?: number; home?: string; homeMin?: number; backAt?: string; area?: string; stops: Stop[] }
export interface Plan { days: Day[]; notes?: string[]; summary?: string; shop?: unknown; unplaced?: unknown; adjusted?: { at: string; what: string }[] }

export function km(a: [number, number], b: [number, number]): number {
  const r = Math.PI / 180, dlat = (b[0] - a[0]) * r, dlng = (b[1] - a[1]) * r;
  const h = Math.sin(dlat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dlng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
export const drive = (k: number) => Math.round(k * 1.3 / 40 * 60);
const pos = (s: Stop): [number, number] => [s.lat, s.lng];
const clock = (m: number) => { const h = Math.floor(m / 60), mm = m % 60; return `${((h - 1) % 12) + 1}:${String(mm).padStart(2, "0")}${h < 12 ? "am" : "pm"}`; };

/** Orders a day's homes nearest next from the shop and times them: first removal at 7am, lunch after 11:30, returns when the last one ends. Pure. */
export function retime(stops: Stop[]): { stops: Stop[]; end: number; work: number; drive: number } {
  const rest = [...stops]; const order: Stop[] = [];
  let prev = SHOP;
  while (rest.length) {
    let bi = 0;
    for (let i = 1; i < rest.length; i++) if (km(prev, pos(rest[i])) < km(prev, pos(rest[bi]))) bi = i;
    const n = rest.splice(bi, 1)[0]; order.push(n); prev = pos(n);
  }
  let t = FIRST - (order.length ? drive(km(SHOP, pos(order[0]))) : 0), dr = 0, ate = false; prev = SHOP;
  const out = order.map((s, i) => {
    const d = drive(km(prev, pos(s))); t += d; dr += d;
    let lunch = false;
    if (!ate && t >= LUNCHAT && i > 0) { t += LUNCH; ate = true; lunch = true; }
    const x = { ...s, drive: d, lunchBefore: lunch, startMin: t, start: clock(t) };
    t += s.min; prev = pos(s);
    return x;
  });
  return { stops: out, end: t, work: order.reduce((a, s) => a + s.min, 0), drive: dr + (order.length ? drive(km(prev, SHOP)) : 0) };
}

const DAYN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dow = (date: string) => DAYN[new Date(`${date}T12:00:00Z`).getUTCDay()];
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Whether a home can be done on this day: not a Sunday or a day off, a day it suits, not before its area opens. Pure. */
export function okDay(s: Stop, date: string, off: Set<string>): boolean {
  const n = dow(date);
  if (n === "Sun" || off.has(date)) return false;
  if (s.notBefore && date < s.notBefore) return false;
  if (s.days?.length && !s.days.includes(n)) return false;
  return !(s.avoid ?? []).includes(n);
}
/** The working days from a date on: Monday to Saturday, not a day off. Pure. */
export function workdays(from: string, off: Set<string>, n = 60): string[] {
  const out: string[] = [];
  for (let d = from; out.length < n; d = addDays(d, 1)) if (dow(d) !== "Sun" && !off.has(d)) out.push(d);
  return out;
}

/**
 * Cuts the homes, in their visiting order, into days from the first working day on: each day takes the next homes while the
 * last one is done by 4pm. When the next home does not fit, a smaller one from the same area fills the day. A home that cannot
 * be done on a day waits for the next day that suits it. Pure.
 */
export function cutDays(seq: Stop[], from: string, off: Set<string>): Day[] {
  const q = [...seq]; const wait: Stop[] = []; const days: Day[] = [];
  for (const date of workdays(from, off, 90)) {
    if (!q.length && !wait.length) break;
    let day: Stop[] = [];
    for (const w of [...wait]) {
      if (!okDay(w, date, off)) continue;
      if (!day.length || retime([...day, w]).end <= ENDMIN) { day.push(w); wait.splice(wait.indexOf(w), 1); }
    }
    // A home that can only be done on some days goes on a suitable day while the crew is in its area, not a week later.
    if (q.length) {
      const here = q[0].area ?? q[0].city;
      for (let k = 0; k < Math.min(q.length, 60); k++) {
        const x = q[k];
        if ((x.area ?? x.city) !== here) break;
        if (!x.days?.length || !okDay(x, date, off)) continue;
        if (!day.length || retime([...day, x]).end <= ENDMIN) { day.push(x); q.splice(k, 1); k--; }
      }
    }
    while (q.length) {
      const s = q[0];
      if (!okDay(s, date, off)) { wait.push(q.shift()!); continue; }
      if (day.length && retime([...day, s]).end > ENDMIN) {
        const areas = new Set([s.area ?? s.city]);
        let fill = -1;
        for (let k = 1; k < Math.min(q.length, 40); k++) {
          if (!areas.has(q[k].area ?? q[k].city)) break;
          if (okDay(q[k], date, off) && retime([...day, q[k]]).end <= ENDMIN) { fill = k; break; }
        }
        if (fill < 0) break;
        day.push(q.splice(fill, 1)[0]); continue;
      }
      day.push(q.shift()!);
    }
    if (day.length) {
      const t = retime(day); day = t.stops;
      const cities = Object.entries(day.reduce((m, s) => ({ ...m, [s.city]: (m[s.city] ?? 0) + 1 }), {} as Record<string, number>)).sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0]);
      days.push({ date, crew: 1, work: t.work, drive: t.drive, home: clock(t.end), homeMin: t.end, area: cities.join(", "), stops: day });
    }
  }
  return days;
}

/** The homes still to do, in the order the plan visits them (by day, then by time), with today's and earlier ones first. Pure. */
export function remaining(plan: Plan, done: Set<string>, gone: Set<string>, today: string): { left: Stop[]; ahead: Stop[] } {
  const keep = (s: Stop) => !done.has(s.propertyId) && !gone.has(s.propertyId);
  const days = [...plan.days].sort((a, b) => a.date.localeCompare(b.date));
  const order = (d: Day) => [...d.stops].sort((a, b) => a.startMin - b.startMin);
  return { left: days.filter((d) => d.date <= today).flatMap(order).filter(keep), ahead: days.filter((d) => d.date > today).flatMap(order).filter(keep) };
}

/**
 * The evening recut. Left over homes go first, then the rest in plan order, from the next working day. When nothing was left
 * over, nothing ahead was done early or dropped, and no home was added, the plan stands as it is (no needless moves). Pure.
 */
export function recut(plan: Plan, done: Set<string>, gone: Set<string>, today: string, off: Set<string>, added: Stop[] = []): { days: Day[]; changed: boolean; left: Stop[]; early: number; late: { client: string; by: string; date: string }[] } {
  const { left, ahead } = remaining(plan, done, gone, today);
  const aheadAll = plan.days.filter((d) => d.date > today).flatMap((d) => d.stops);
  const early = aheadAll.filter((s) => done.has(s.propertyId)).length;
  const dropped = aheadAll.filter((s) => gone.has(s.propertyId)).length;
  const offAhead = plan.days.some((d) => d.date > today && off.has(d.date));
  const from = workdays(addDays(today, 1), off, 1)[0];
  const startsLate = plan.days.some((d) => d.date > today && d.date < from);
  let days: Day[];
  let changed = true;
  if (!left.length && !early && !dropped && !added.length && !offAhead && !startsLate) {
    days = plan.days.filter((d) => d.date > today); changed = false;
  } else {
    let seq = byArea([...left, ...ahead]);
    for (const a of added) if (!seq.some((x) => x.propertyId === a.propertyId)) seq = insertStop(seq, a);
    days = cutDays(seq, from, off);
  }
  const late = days.flatMap((d) => d.stops.filter((s) => s.by && d.date > s.by).map((s) => ({ client: s.client, by: s.by!, date: d.date })));
  return { days, changed, left, early, late };
}

/** Keeps each area's homes together, areas in the order they first come up, so a recut never splits an area across days. Pure. */
export function byArea(seq: Stop[]): Stop[] {
  const at = new Map<string, number>();
  seq.forEach((s) => { const a = s.area ?? s.city; if (!at.has(a)) at.set(a, at.size); });
  return seq.map((s, i) => ({ s, i })).sort((x, y) => at.get(x.s.area ?? x.s.city)! - at.get(y.s.area ?? y.s.city)! || x.i - y.i).map((x) => x.s);
}
/** Puts a new home into the visiting order: after the last home of its area still to do, or else after the nearest home still to do. Pure. */
export function insertStop(seq: Stop[], s: Stop): Stop[] {
  if (!seq.length) return [s];
  const area = s.area ?? s.city;
  let at = -1;
  seq.forEach((x, i) => { if ((x.area ?? x.city) === area) at = i; });
  if (at < 0) { let best = Infinity; seq.forEach((x, i) => { const k = km(pos(x), pos(s)); if (k < best) { best = k; at = i; } }); }
  return [...seq.slice(0, at + 1), s, ...seq.slice(at + 1)];
}

// ---------- Reading Jobber ----------
export interface JobState { jobStatus: string; completedAt?: string | null; visits: { nodes: { completedAt: string | null }[] } }
/** done: the crew closed it (job archived, or every visit completed). gone: the job or its visit was removed in Jobber. Pure. */
export function stateOf(j: JobState | null | undefined): "done" | "open" | "gone" {
  if (!j) return "gone";
  if (j.jobStatus === "archived" || j.completedAt) return "done";
  const v = j.visits.nodes;
  if (!v.length) return "gone";
  return v.every((x) => x.completedAt) ? "done" : "open";
}

// What counts as Christmas lights to take down on a job: a seasonal line (tdlist.py), not permanent lighting, not the
// customer's old lights being recouped, not a $0 text line. A permanent job with real seasonal lines still counts.
const SEAS = /\b(seasonal|christmas light|roof ?line|full display|wreaths?|garlands?|grinch|rudolph|griswold|light package|tree lights?|tree wraps?|bush(es)?|shrubs?|stakes?|railings?|garage frame)\b|\b(good|better|best)\s*(package|option|display)?\s*$/i;
const NOT = /^\s*(purchase|permanent|3-?\s*year|lease|minleon(?!.*seasonal)|bistro|every minleon|every christmas package|flexible financing|financing|early bird|influencer|discount|referral|the santa.s lights christmas package( includes)?:?\s*$)|recoup|existing|permanently installed|everlast/i;
export function seasonalLines(names: string[]): string[] { return names.filter((n) => SEAS.test(n) && !NOT.test(n)); }
export function isInstallJob(title: string | null, names: string[]): boolean {
  if (/remov|take[\s-]?down/i.test(title ?? "")) return false;
  return seasonalLines(names).length > 0 || /free christmas/i.test(title ?? "");
}
/** The install belongs to this season: a visit on the calendar or done in the five months before the first takedown day. Pure. */
export function installThisSeason(visits: { startAt: string | null; completedAt: string | null }[], from: string): "yes" | "no" | "wait" {
  if (!visits.length) return "wait";
  const lo = addDays(from, -150);
  const at = (v: { startAt: string | null; completedAt: string | null }) => (v.completedAt ?? v.startAt ?? "").slice(0, 10);
  if (visits.some((v) => at(v) && at(v) >= lo && at(v) < from)) return "yes";
  return visits.some((v) => at(v)) ? "no" : "wait";
}
/** Minutes for a takedown from the install visit, as the planner guesses it (about a third of the install time). Pure. */
export function guessMin(installMin: number | null): number {
  if (!installMin) return 30;
  return installMin < 60 ? 20 : installMin < 120 ? 30 : installMin < 180 ? 45 : installMin < 300 ? 60 : 120;
}
const street = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");

type NewJob = { id: string; jobNumber: number; title: string | null; createdAt: string; client: { id: string; name: string } | null;
  property: { id: string; address: { street1: string | null; city: string | null; postalCode: string | null; coordinates: { latitude: number; longitude: number } | null } } | null;
  lineItems: { nodes: { name: string }[] }; visits: { nodes: { startAt: string | null; endAt: string | null; completedAt: string | null }[] } };
const JOBF = `id jobNumber title createdAt client { id name } property { id address { street1 city postalCode coordinates { latitude longitude } } } lineItems(first: 30) { nodes { name } } visits(first: 5) { nodes { startAt endAt completedAt } }`;

/** A new install as a takedown stop, with its area taken from the nearest home already on the plan. Pure. */
export function newStop(j: NewJob, plan: Plan): Stop | null {
  const a = j.property?.address; const c = a?.coordinates;
  if (!j.client || !j.property || !a || !c) return null;
  const v = j.visits.nodes.find((x) => x.startAt && x.endAt);
  const inst = v ? Math.round((Date.parse(v.endAt!) - Date.parse(v.startAt!)) / 60000) : null;
  const all = plan.days.flatMap((d) => d.stops);
  const p: [number, number] = [c.latitude, c.longitude];
  const near = all.reduce<Stop | null>((b, s) => (!b || km(pos(s), p) < km(pos(b), p) ? s : b), null);
  const city = (a.city ?? "").trim().replace(/\b\w/g, (m) => m.toUpperCase());
  const sameArea = near && km(pos(near), p) < 3 ? near : null;
  return {
    jobs: [j.jobNumber], jobId: j.id, clientId: j.client.id, propertyId: j.property.id, client: j.client.name, street: a.street1 ?? "", city, zip: a.postalCode ?? "",
    lat: c.latitude, lng: c.longitude, startMin: FIRST, min: guessMin(inst && inst > 0 && inst <= 720 ? inst : null), why: inst ? `install took ${inst} min` : "no install time, so 30 min",
    tier: 2, by: null, hoa: null, quirks: [], area: sameArea?.area ?? city, days: [], avoid: [], notBefore: sameArea?.notBefore ?? null, added: new Date().toISOString().slice(0, 10),
  };
}

// ---------- The evening run ----------
type State = { day: string; step: "look" | "plan" | "book" | "assign" | "move" | "tell" | "done"; since: string; done: string[]; gone: string[]; pending: string[]; skip: number[];
  added?: Stop[]; note?: string; moved?: number; fails?: number; lastLeft?: number };
const pacific = (now: number) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute) };
};
const E = (env: Env) => env as unknown as Record<string, string | undefined>;
export const daysOff = (env: Env) => new Set((E(env).TAKEDOWN_DAYS_OFF ?? "").split(",").map((x) => x.trim()).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)));
/** Minutes after midnight Pacific when the evening run starts: 4:40pm, so tomorrow's visits are right before Jobber's 5pm reminder (Roheeni, 2026-12-10). */
export const adjustAt = (env: Env) => { const m = /^(\d{1,2}):(\d{2})$/.exec((E(env).TAKEDOWN_ADJUST_AT ?? "").trim()); const v = m ? Number(m[1]) * 60 + Number(m[2]) : 16 * 60 + 40; return v >= 12 * 60 && v <= 22 * 60 ? v : 16 * 60 + 40; };

async function loadPlan(env: Env) {
  const [row] = await sb<{ id: number; body: Plan }[]>(env, "GET", "library?kind=eq.tdplan&company=eq.lights&select=id,body&order=id.desc&limit=1");
  return row ?? null;
}
async function loadState(env: Env) {
  const [row] = await sb<{ id: number; body: State }[]>(env, "GET", "library?kind=eq.tdadjust&company=eq.lights&select=id,body&order=id.desc&limit=1");
  return row ?? null;
}
async function saveState(env: Env, id: number | null, body: State) {
  if (id) await sb(env, "PATCH", `library?id=eq.${id}`, { body }, "return=minimal");
  else await sb(env, "POST", "library", { kind: "tdadjust", company: "lights", body }, "return=minimal");
}

/** Reads the state of every booked takedown job still to do, 20 to a call. */
async function readStates(env: Env, ids: { pid: string; job: string }[]): Promise<Map<string, "done" | "open" | "gone">> {
  const out = new Map<string, "done" | "open" | "gone">();
  for (let i = 0; i < ids.length; i += 20) {
    const chunk = ids.slice(i, i + 20);
    const q = `query { ${chunk.map((x, k) => `j${k}: job(id: "${x.job.replace(/"/g, "")}") { jobStatus completedAt visits(first: 5) { nodes { completedAt } } }`).join(" ")} }`;
    const r = await gql<Record<string, JobState | null>>(env, "lights", q, {});
    chunk.forEach((x, k) => out.set(x.pid, stateOf(r[`j${k}`])));
  }
  return out;
}

/**
 * One step of the evening run, on the minute cron. Returns true when it did something (the cron then stops for that minute).
 * Steps: look (read the jobs, find new installs) > plan (recut and save) > book (Removal jobs for new homes) > assign (the
 * crew on them) > move (visits to their new day and time) > done (a text to the team).
 */
export async function adjustTick(env: Env, now = Date.now()): Promise<boolean> {
  try { return await adjustStep(env, now); } catch (e) {
    // A failed step is tried again next minute, up to five times, then the evening is given up and the team is told.
    const st = await loadState(env).catch(() => null);
    if (!st) return false;
    const today = pacific(now).date;
    // An error on the evening's first step is counted against tonight, not added to last night's record.
    const base: State = st.body.day === today ? st.body : { ...st.body, day: today, step: "look", added: [], note: undefined, moved: 0, fails: 0 };
    const fails = (base.fails ?? 0) + 1;
    const msg = (e as Error).message.slice(0, 120);
    await saveState(env, st.id, fails >= 5 ? { ...base, step: "done", fails } : { ...base, fails }).catch(() => undefined);
    if (fails >= 5) { const { alertTeam } = await import("./convo"); await alertTeam(env, `Takedowns: tonight's schedule check stopped (${msg}). Nothing was changed after that point.`).catch(() => undefined); }
    return true;
  }
}
async function adjustStep(env: Env, now: number): Promise<boolean> {
  if ((E(env).TAKEDOWN_ADJUST ?? "on") === "off") return false;
  const { date: today, hour, minute } = pacific(now);
  if (hour * 60 + minute < adjustAt(env) || hour >= 23) return false;
  const from = takedownFrom(env);
  // From a month before the first takedown day (new installs are still going in) until the plan is finished.
  if (today < addDays(from, -30)) return false;
  const st = await loadState(env);
  const s0: State = st?.body ?? { day: "", step: "done", since: new Date(now).toISOString(), done: [], gone: [], pending: [], skip: [] };
  if (s0.day === today && s0.step === "done") return false;
  const planRow = await loadPlan(env);
  if (!planRow) return false;
  const plan = planRow.body;
  if (!plan.days.length || today > plan.days[plan.days.length - 1].date) return false;
  let s: State = s0.day === today ? s0 : { ...s0, day: today, step: "look", added: [], note: undefined, moved: 0, fails: 0, lastLeft: undefined };

  if (s.step === "look") {
    const [bk] = await sb<{ body: Record<string, { id: string; number: number; date: string }> }[]>(env, "GET", "library?kind=eq.tdbooked&company=eq.lights&select=body&order=id.desc&limit=1");
    const booked = bk?.body ?? {};
    const inPlan = new Set(plan.days.flatMap((d) => d.stops.map((x) => x.propertyId)));
    const done = new Set(s.done), gone = new Set(s.gone);
    // Once takedowns have started: what the crew closed, and what was taken out of Jobber.
    if (today >= from) {
      const ids = [...inPlan].filter((p) => booked[p] && booked[p].date >= from && !done.has(p) && !gone.has(p)).map((p) => ({ pid: p, job: booked[p].id }));
      const states = await readStates(env, ids);
      for (const [p, v] of states) { if (v === "done") done.add(p); if (v === "gone") gone.add(p); }
    }
    // New installs: jobs made since the last look, and earlier ones that had no visit yet.
    const added: Stop[] = [];
    const known = new Set([...inPlan, ...Object.keys(booked).filter((p) => booked[p].date >= from)]);
    const knownStreets = new Set(plan.days.flatMap((d) => d.stops.map((x) => street(x.street))));
    const jobs: NewJob[] = [];
    let after: string | null = null, more: boolean;
    for (let page = 0; page < 4; page++) {
      const r: { jobs: { nodes: NewJob[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } = await gql(env, "lights",
        `query($a: ISO8601DateTime!, $c: String) { jobs(first: 30, after: $c, sort: [{ key: CREATED_AT, direction: ASCENDING }], filter: { createdAt: { after: $a } }) { nodes { ${JOBF} } pageInfo { hasNextPage endCursor } } }`, { a: s.since, c: after });
      jobs.push(...r.jobs.nodes);
      more = r.jobs.pageInfo.hasNextPage;
      if (!more) break;
      after = r.jobs.pageInfo.endCursor;
    }
    if (s.pending.length) {
      const q = `query { ${s.pending.slice(0, 15).map((id, k) => `p${k}: job(id: "${id.replace(/"/g, "")}") { ${JOBF} }`).join(" ")} }`;
      const pr = await gql<Record<string, NewJob | null>>(env, "lights", q, {});
      jobs.push(...Object.values(pr).filter((x): x is NewJob => !!x));
    }
    // A pending job that Jobber no longer has is dropped.
    const pending = new Set(s.pending.slice(15));
    for (const j of jobs) {
      pending.delete(j.id);
      if (s.skip.includes(j.jobNumber) || !isInstallJob(j.title, j.lineItems.nodes.map((l) => l.name))) continue;
      const pid = j.property?.id ?? "";
      if (!pid || known.has(pid) || knownStreets.has(street(j.property?.address.street1 ?? ""))) continue;
      // Only once the install is on the calendar or done: an approved job with no visit may still be cancelled.
      const season = installThisSeason(j.visits.nodes, from);
      if (season === "wait") { pending.add(j.id); continue; }
      if (season === "no") continue;
      const ns = newStop(j, plan);
      if (ns) { added.push(ns); known.add(pid); knownStreets.add(street(ns.street)); }
    }
    // Oldest first, so the mark moves on to the newest job read and the next evening carries on from there.
    const latest = jobs.filter((j) => !s.pending.includes(j.id)).map((j) => j.createdAt).sort().pop();
    s = { ...s, step: "plan", done: [...done], gone: [...gone], pending: [...pending].slice(0, 60), added, since: latest && latest > s.since ? latest : s.since };
    await saveState(env, st?.id ?? null, s);
    return true;
  }

  if (s.step === "plan") {
    const off = daysOff(env);
    const r = recut(plan, new Set(s.done), new Set(s.gone), today < from ? addDays(from, -1) : today, off, s.added ?? []);
    if (!r.changed) {
      // Nothing to recut, but the bookings and Jobber are still checked against the plan (a short evening before may have stopped early).
      s = { ...s, step: "book", note: today >= from ? `Takedowns: today went to plan. Tomorrow ${r.days[0]?.stops.length ?? 0} homes, ${r.days[0]?.area ?? ""}.` : undefined };
    } else {
      const doneSet = new Set(s.done);
      const past = plan.days.filter((d) => d.date <= today).map((d) => ({ ...d, stops: d.stops.filter((x) => doneSet.has(x.propertyId)) }));
      // Homes done ahead of their day are kept on today's record.
      const early = plan.days.filter((d) => d.date > today).flatMap((d) => d.stops.filter((x) => doneSet.has(x.propertyId)));
      if (early.length) { const t = past.find((d) => d.date === today); if (t) t.stops = [...t.stops, ...early]; else past.push({ date: today, crew: 1, stops: early }); }
      const what = [r.left.length ? `${r.left.length} left over from today go first tomorrow` : "", r.early ? `${r.early} done early, the rest moved up` : "",
        (s.added ?? []).length ? `new install added: ${(s.added ?? []).map((x) => x.client).join(", ")}` : ""].filter(Boolean).join("; ") || "days off changed";
      const body: Plan = { ...plan, days: [...past.filter((d) => d.stops.length).sort((a, b) => a.date.localeCompare(b.date)), ...r.days], adjusted: [...(plan.adjusted ?? []).slice(-40), { at: new Date(now).toISOString(), what }] };
      // The new plan is written first and the old one removed only after, so a failure never leaves no plan.
      const [made] = await sb<{ id: number }[]>(env, "POST", "library?select=id", { kind: "tdplan", company: "lights", body }, "return=representation");
      if (!made?.id) throw new Error("the new plan was not saved");
      await sb(env, "DELETE", `library?kind=eq.tdplan&company=eq.lights&id=lt.${made.id}`, undefined, "return=minimal");
      const last = r.days[r.days.length - 1]?.date;
      const late = r.late.length ? ` Past their date: ${r.late.slice(0, 4).map((x) => `${x.client} (${x.by.slice(5)})`).join(", ")}.` : "";
      s = { ...s, step: "book", note: `Takedowns adjusted: ${what}. Tomorrow ${r.days[0]?.stops.length ?? 0} homes, ${r.days[0]?.area ?? ""}. Last day now ${last}.${late}` };
    }
    await saveState(env, st?.id ?? null, s);
    return true;
  }

  if (s.step === "book") {
    // Every home on the plan has its Removal job: new installs, and any booking that failed on an earlier evening.
    const b = await bookTakedowns(env, 8, false);
    if (b.left === 0 || b.errors.length) s = { ...s, step: "assign", note: (s.note ?? "") + (b.made.length ? ` Booked ${b.made.length}.` : "") + (b.errors.length ? ` Booking problem: ${b.errors[0]}` : "") };
    await saveState(env, st?.id ?? null, s);
    return true;
  }
  if (s.step === "assign") {
    const [bk] = await sb<{ body: Record<string, { crew?: string }> }[]>(env, "GET", "library?kind=eq.tdbooked&company=eq.lights&select=body&order=id.desc&limit=1");
    const counts = Object.values(bk?.body ?? {}).reduce((m, x) => (x.crew ? { ...m, [x.crew]: (m[x.crew] ?? 0) + 1 } : m), {} as Record<string, number>);
    const crew = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (crew) { const a = await assignTakedowns(env, crew.split(","), 8, false); if (a.left > 0 && !a.errors.length) { await saveState(env, st?.id ?? null, s); return true; } }
    s = { ...s, step: "move" };
    await saveState(env, st?.id ?? null, s);
    return true;
  }
  if (s.step === "move") {
    // Only homes from tomorrow on: a home on today or before is done or left over, and the plan has already put left overs ahead.
    const m = await moveTakedowns(env, 8, false, false, 0, today);
    s = { ...s, moved: (s.moved ?? 0) + m.moved.length };
    // Finished when nothing is off, or when a tick made no headway (the same homes still off, each with a problem).
    const stuck = m.errors.length > 0 && s.lastLeft !== undefined && m.left >= s.lastLeft;
    if (m.left === 0 || stuck) s = { ...s, step: "tell", note: `${s.note ?? ""}${s.moved ? ` ${s.moved} visits moved in Jobber.` : ""}${m.errors.length ? ` Not moved: ${m.errors.slice(0, 2).join("; ")}` : ""}` };
    else s = { ...s, lastLeft: m.left };
    await saveState(env, st?.id ?? null, s);
    return true;
  }
  if (s.step === "tell") {
    // The team text goes on a minute of its own, so a busy minute cannot lose it.
    s = { ...s, step: "done" };
    await saveState(env, st?.id ?? null, s);
    if (s.note?.trim()) { const { alertTeam } = await import("./convo"); await alertTeam(env, s.note.trim()).catch(() => undefined); }
    return true;
  }
  return false;
}
