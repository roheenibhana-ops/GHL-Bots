/**
 * The route planner (owner and Clark, 2026-12-10): the jobs waiting to be scheduled in Jobber, put into days so the crew
 * works jobs that are close together on the same day, sized from the quote and from how long the same kind of job has
 * taken before. TEST MODE: it only proposes. Nothing is booked in Jobber and no customer is told anything.
 */
import { gql } from "./jobber";
import type { Account, Env } from "./types";

export type RJob = { id: string; jobNumber: string; client: string; street: string; city: string; lat: number | null; lng: number | null; total: number; items: string[]; createdAt: string };
export type RVisit = { start: string; end: string | null; minutes: number | null; allDay: boolean; lat: number | null; lng: number | null; total: number; items: string[]; crew: string[]; client?: string; city?: string; jobNumber?: string; id?: string; jobId?: string; crewIds?: string[]; done?: boolean };
export type Stop = { jobNumber: string; client: string; city: string; street: string; minutes: number; driveMin: number; start: string; startMin?: number; why: string; fixed?: boolean; total: number; lat?: number | null; lng?: number | null };
/** out and back are the drives from and to the shop; leave and home are the clock times at the shop (days with nothing booked already). */
export type Day = { date: string; crew: number; stops: Stop[]; workMin: number; driveMin: number; spreadKm: number; out?: number; back?: number; leave?: string; home?: string };
export type Plan = { account: Account; days: Day[]; unplaced: { jobNumber: string; client: string; why: string }[]; rules: string[]; shop: { lat: number; lng: number; address: string } };

const TZ = "America/Los_Angeles";
const SPEED_KMH = 45; // Sacramento suburbs and freeway, door to door
const ROAD = 1.3; // roads are longer than a straight line
const MAX_KM = 20; // a stop further than this from the rest of the day goes on another day
const MAX_SPREAD_KM = 30; // and no stop further than this from the job that started the day
/** Where the crews start and finish (from dunzogutters.com). */
export const SHOP = { lat: 38.59792, lng: -121.26121, address: "11440 Sunrise Gold Cir #20, Rancho Cordova" };
const MARKETING = /fair deal|financing|every christmas|guarantee|warranty|why choose|^note|^disclaimer/i;

type LL = { lat: number | null; lng: number | null };
export const km = (a: { lat: number | null; lng: number | null }, b: { lat: number | null; lng: number | null }): number => {
  if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return 0;
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
export const driveMin = (k: number) => Math.round((k * ROAD) / SPEED_KMH * 60);
const median = (xs: number[]) => { const s = xs.filter((x) => isFinite(x)).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN; };
const up15 = (m: number) => Math.ceil(m / 15) * 15;
/** The work a line item stands for, without sizes and extras: "Gutter Cleaning - One time - Single Story Home" -> "gutter cleaning". */
export const itemKey = (items: string[]): string => {
  const main = items.find((x) => x.trim() && !MARKETING.test(x)) ?? "";
  return main.toLowerCase().replace(/one[- ]time|single story|two story|home|\(.*?\)|[:=].*$/g, " ").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 2).join(" ");
};
const pDate = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));
const pMin = (iso: string) => { const p = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "numeric", hour12: false }).formatToParts(new Date(iso)); return (Number(p.find((x) => x.type === "hour")?.value) % 24) * 60 + Number(p.find((x) => x.type === "minute")?.value); };
const clock = (m: number) => { const h = Math.floor(m / 60), mm = m % 60; return `${((h + 11) % 12) + 1}:${String(mm).padStart(2, "0")}${h < 12 ? "am" : "pm"}`; };

/** What the history says: a working day's length, when it starts, crews per day, which weekdays are worked, and minutes per dollar. Pure. */
export function learn(hist: RVisit[]) {
  const timed = hist.filter((v) => !v.allDay && v.minutes && v.minutes >= 15 && v.minutes <= 600);
  const byDay = new Map<string, RVisit[]>();
  for (const v of timed) { const d = pDate(v.start); byDay.set(d, [...(byDay.get(d) ?? []), v]); }
  const lens: number[] = [], starts: number[] = [], crews: number[] = [];
  const weekdays = new Map<number, number>();
  for (const [d, vs] of byDay) {
    starts.push(Math.min(...vs.map((v) => pMin(v.start))));
    const sets = new Set(vs.map((v) => v.crew.slice().sort().join("+") || "?"));
    crews.push(sets.size);
    for (const s of sets) { const mine = vs.filter((v) => (v.crew.slice().sort().join("+") || "?") === s); lens.push(Math.max(...mine.map((v) => pMin(v.start) + (v.minutes ?? 0))) - Math.min(...mine.map((v) => pMin(v.start)))); }
    const wd = new Date(d + "T12:00:00Z").getUTCDay();
    weekdays.set(wd, (weekdays.get(wd) ?? 0) + 1);
  }
  const days = byDay.size || 1;
  const worked = [0, 1, 2, 3, 4, 5, 6].filter((w) => (weekdays.get(w) ?? 0) / days >= 0.08);
  const rate = median(timed.filter((v) => v.total > 0 && v.minutes! <= 540).map((v) => v.total / v.minutes!));
  return {
    dayMin: Math.min(600, Math.max(360, isFinite(median(lens)) ? Math.max(median(lens), 420) : 480)),
    startMin: isFinite(median(starts)) ? median(starts) : 7 * 60,
    crews: Math.max(1, Math.round(isFinite(median(crews)) ? median(crews) : 1)),
    weekdays: worked.length ? worked : [1, 2, 3, 4, 5],
    rate: isFinite(rate) && rate > 0 ? rate : 4,
    sample: timed.length,
  };
}

/** How long a job should take, from the same kind of job before, or else from its price. Pure. */
export function estimate(job: RJob, hist: RVisit[], rate: number, dayMin: number): { minutes: number; why: string } {
  const key = itemKey(job.items);
  const same = hist.filter((v) => !v.allDay && v.minutes && v.minutes <= 600 && key && itemKey(v.items) === key && v.total > 0 && job.total > 0 && v.total >= job.total / 2 && v.total <= job.total * 2);
  if (same.length >= 2) return { minutes: Math.max(30, up15(median(same.map((v) => v.minutes!)))), why: `${same.length} past ${key} jobs at a similar price took about ${up15(median(same.map((v) => v.minutes!)))} min` };
  const multi = hist.filter((v) => v.allDay && v.end && key && itemKey(v.items) === key && v.total > 0 && job.total > 0 && v.total >= job.total / 2 && v.total <= job.total * 2);
  if (multi.length) { const d = Math.max(1, Math.round(median(multi.map((v) => (Date.parse(v.end!) - Date.parse(v.start)) / 86_400_000)))); return { minutes: d * dayMin, why: `a similar ${key} job took ${d} day${d > 1 ? "s" : ""}` }; }
  if (!(job.total > 0)) return { minutes: 60, why: "no price on the job, so an hour is allowed" };
  const m = Math.max(30, up15(job.total / rate));
  return { minutes: m, why: `sized from the price ($${Math.round(job.total)} at the usual $${rate.toFixed(1)} a minute)` };
}

/** Puts the waiting jobs into the next working days around what is already booked. Pure. */
export function planRoutes(a: Account, jobs: RJob[], hist: RVisit[], booked: RVisit[], opts: { from: string; nDays?: number; blackout?: string[] }): Plan {
  const L = learn(hist);
  const unplaced: Plan["unplaced"] = [];
  const pool = jobs.filter((j) => { if (j.lat == null) { unplaced.push({ jobNumber: j.jobNumber, client: j.client, why: "Jobber has no map position for the address" }); return false; } return true; })
    .map((j) => ({ ...j, est: estimate(j, hist, L.rate, L.dayMin) }))
    .sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  // The working days ahead, on the weekdays the crew actually works, skipping days off.
  const dates: string[] = [];
  for (let d = new Date(opts.from + "T12:00:00Z"); dates.length < (opts.nDays ?? 30); d = new Date(d.getTime() + 86_400_000)) {
    const s = d.toISOString().slice(0, 10);
    if (L.weekdays.includes(d.getUTCDay()) && !(opts.blackout ?? []).includes(s)) dates.push(s);
  }
  const days: Day[] = [];
  const fullUntil = new Map<number, string>(); // crew -> last date a multi day job holds them
  for (const date of dates) {
    const fixed = booked.filter((v) => pDate(v.start) === date);
    for (let crew = 1; crew <= L.crews; crew++) {
      if ((fullUntil.get(crew) ?? "") >= date) continue;
      const mineFixed = crew === 1 ? fixed : [];
      const stops: (Stop & { lat: number | null; lng: number | null })[] = mineFixed.map((v) => ({ jobNumber: v.jobNumber ?? "", client: v.client ?? "Booked visit", city: v.city ?? "", street: "", minutes: v.allDay ? L.dayMin : v.minutes ?? 60, driveMin: 0, start: v.allDay ? "All day" : clock(pMin(v.start)), why: "already booked in Jobber", fixed: true, total: v.total, lat: v.lat, lng: v.lng }));
      let used = stops.reduce((s, x) => s + x.minutes, 0);
      if (used >= L.dayMin * 0.9 || !pool.length) { if (stops.length) days.push(finish(date, crew, stops, L.startMin)); continue; }
      if (!stops.length) {
        // The job waiting longest starts the day. A big one gets the day to itself.
        const seed = pool[0];
        const big = seed.est.minutes >= L.dayMin * 0.8 ? seed : null;
        pool.splice(pool.indexOf(seed), 1);
        const span = Math.max(1, Math.round(seed.est.minutes / L.dayMin));
        stops.push({ ...toStop(seed), minutes: Math.min(seed.est.minutes, L.dayMin), why: seed.est.why + (span > 1 ? `, booked for ${span} days in a row` : "") + (big ? ", a big job gets the crew's full day" : ", waiting the longest") });
        used = Math.min(seed.est.minutes, L.dayMin);
        if (span > 1) { const end = dates[Math.min(dates.length - 1, dates.indexOf(date) + span - 1)]; fullUntil.set(crew, end); }
        if (big) { days.push(finish(date, crew, stops, L.startMin)); continue; }
      }
      // Fill the day with the nearest jobs that still fit.
      for (;;) {
        let best: (typeof pool)[number] | null = null, bestKm = Infinity;
        for (const j of pool) {
          if (j.est.minutes >= L.dayMin * 0.8) continue;
          const k = Math.min(...stops.map((s) => km(s, j)));
          if (k < bestKm && k <= MAX_KM && km(stops[0], j) <= MAX_SPREAD_KM && used + j.est.minutes + driveMin(k) <= L.dayMin) { best = j; bestKm = k; }
        }
        if (!best) break;
        pool.splice(pool.indexOf(best), 1);
        stops.push({ ...toStop(best), why: `${best.est.why}; ${bestKm.toFixed(1)} km from the nearest job that day` });
        used += best.est.minutes + driveMin(bestKm);
      }
      days.push(finish(date, crew, stops, L.startMin));
    }
    if (!pool.length && dates.indexOf(date) >= 0 && booked.every((v) => pDate(v.start) <= date)) break;
  }
  for (const j of pool) unplaced.push({ jobNumber: j.jobNumber, client: j.client, why: "no room in the next working days" });
  const rules = [
    `Learned from ${L.sample} visits in Jobber over the last 90 days.`,
    `A crew day is about ${Math.round(L.dayMin / 60 * 10) / 10} hours, starting around ${clock(L.startMin)} Pacific.`,
    `${L.crews} crew${L.crews > 1 ? "s" : ""} a day, on ${L.weekdays.map((w) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][w]).join(", ")}.`,
    `Jobs within ${MAX_KM} km of each other go together, and a day stays within ${MAX_SPREAD_KM} km of its first job. Drive time is the straight line distance on roads at ${SPEED_KMH} km an hour, so it is a guide.`,
    "A job is sized from the same kind of job before at a similar price, or else from its price. The longest waiting job starts each day.",
    "Within a day the hardest job goes first, even when it is near the shop, and the quicker ones follow. The jobs of about the same size are driven as one path, and the last group is laid out backwards from the shop, so the day works toward the shop and the last job is the one closest to it.",
    "The drive from the shop to the first job and back from the last is shown, but the length of a day is learned from the work itself, so it is not added on top.",
    ...(opts.blackout?.length ? ["The days off are the ones in Settings (No sending on these dates), so the crew is taken as off over the holidays too."] : []),
  ];
  return { account: a, days, unplaced, rules, shop: SHOP };
}

function toStop(j: RJob & { est: { minutes: number; why: string } }): Stop & { lat: number | null; lng: number | null } {
  return { jobNumber: j.jobNumber, client: j.client, city: j.city, street: j.street, minutes: j.est.minutes, driveMin: 0, start: "", why: j.est.why, total: j.total, lat: j.lat, lng: j.lng };
}
/** How hard a job is, in steps: 3 for half a day or more, 2 for 1.5 hours, 1 for 45 minutes, else 0. */
export const effort = (m: number) => (m >= 180 ? 3 : m >= 90 ? 2 : m >= 45 ? 1 : 0);
/** Orders the day: hardest job first, then by size; among jobs of about the same size, furthest from the shop first,
 *  so the day works back toward the shop and ends close to it. Booked visits keep their own times. Pure. */
function finish(date: string, crew: number, stops: Stop[], startMin: number): Day {
  const fixed = stops.filter((s) => s.fixed);
  // Hardest first. Each size group is driven as a path from where the crew is; the last group is built backwards from
  // the shop, so the day finishes at the job nearest the shop and works toward it.
  const groups = new Map<number, Stop[]>();
  for (const s of stops.filter((x) => !x.fixed)) groups.set(effort(s.minutes), [...(groups.get(effort(s.minutes)) ?? []), s]);
  const keys = [...groups.keys()].sort((a, b) => b - a);
  const order: Stop[] = [];
  keys.forEach((g, gi) => {
    const rest = groups.get(g)!;
    if (gi === keys.length - 1) {
      const tail: Stop[] = []; let at: LL = SHOP;
      while (rest.length) { const a2 = at; rest.sort((x, y) => km(a2, x as LL) - km(a2, y as LL)); const n = rest.shift()!; tail.unshift(n); at = n as LL; }
      order.push(...tail);
    } else {
      let at: LL = order.length ? (order[order.length - 1] as LL) : SHOP;
      while (rest.length) { const a2 = at; rest.sort((x, y) => km(a2, x as LL) - km(a2, y as LL)); const n = rest.shift()!; order.push(n); at = n as LL; }
    }
  });
  let t = startMin, drive = 0, spread = 0;
  order.forEach((s, i) => {
    if (i) { const k = km(order[i - 1] as LL, s as LL); s.driveMin = driveMin(k); t += s.driveMin; drive += s.driveMin; spread = Math.max(spread, k); }
    s.start = clock(t); s.startMin = t; t += s.minutes;
  });
  const all = [...fixed, ...order];
  const day: Day = { date, crew, stops: all, workMin: all.reduce((s, x) => s + x.minutes, 0), driveMin: drive, spreadKm: Math.round(spread * 10) / 10 };
  if (!fixed.length && order.length) {
    const out = driveMin(km(SHOP, order[0] as LL)), back = driveMin(km(order[order.length - 1] as LL, SHOP));
    order[0].driveMin = out;
    Object.assign(day, { out, back, leave: clock(startMin - out), home: clock(t + back), driveMin: drive + out + back });
  }
  return day;
}

// ---------- Reading Jobber (read only) ----------
type GV = { id?: string; isComplete?: boolean; startAt: string | null; endAt: string | null; duration: number | null; allDay: boolean; assignedUsers: { nodes: { id?: string; name: { full: string } }[] }; client: { name: string } | null; property: { address: { city: string | null; coordinates: { latitude: number; longitude: number } | null } } | null; job: { id?: string; jobNumber: number; total: number } | null; lineItems: { nodes: { name: string }[] } };
const VISIT_BITS = "id isComplete startAt endAt duration allDay assignedUsers(first: 4) { nodes { id name { full } } } client { name } property { address { city coordinates { latitude longitude } } } job { id jobNumber total } lineItems(first: 3) { nodes { name } }";
const toVisit = (v: GV): RVisit => ({ start: v.startAt!, end: v.endAt, minutes: v.duration, allDay: v.allDay, lat: v.property?.address.coordinates?.latitude ?? null, lng: v.property?.address.coordinates?.longitude ?? null, total: v.job?.total ?? 0, items: v.lineItems.nodes.map((x) => x.name), crew: v.assignedUsers.nodes.map((x) => x.name.full.trim()), client: v.client?.name, city: v.property?.address.city ?? "", jobNumber: v.job ? String(v.job.jobNumber) : "", id: v.id, jobId: v.job?.id, crewIds: v.assignedUsers.nodes.map((x) => x.id ?? "").filter(Boolean), done: !!v.isComplete });

export async function visitsBetween(env: Env, a: Account, from: string, to: string, pages: number): Promise<RVisit[]> {
  const out: RVisit[] = [];
  let after: string | null = null;
  for (let i = 0; i < pages; i++) {
    const d: { visits: { nodes: GV[]; pageInfo: { hasNextPage: boolean; endCursor: string } } } = await gql(env, a, `query($a: ISO8601DateTime!, $b: ISO8601DateTime!, $c: String) { visits(first: 60, after: $c, filter: { startAt: { after: $a, before: $b } }) { nodes { ${VISIT_BITS} } pageInfo { hasNextPage endCursor } } }`, { a: from, b: to, c: after });
    out.push(...d.visits.nodes.filter((v) => v.startAt).map(toVisit));
    if (!d.visits.pageInfo.hasNextPage) break;
    after = d.visits.pageInfo.endCursor;
  }
  return out;
}

/** Reads Jobber and proposes the plan. Reads only: about five calls to Jobber. */
export async function routePlan(env: Env, a: Account, now = new Date()): Promise<Plan & { at: string }> {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(now);
  const tomorrow = new Date(Date.parse(today + "T12:00:00Z") + 86_400_000).toISOString().slice(0, 10);
  const jd = await gql<{ jobs: { nodes: { id: string; jobNumber: number; total: number; createdAt: string; client: { name: string } | null; property: { address: { street1: string | null; city: string | null; coordinates: { latitude: number; longitude: number } | null } } | null; lineItems: { nodes: { name: string }[] } }[] } }>(env, a,
    `query { jobs(first: 60, filter: { status: unscheduled }) { nodes { id jobNumber total createdAt client { name } property { address { street1 city coordinates { latitude longitude } } } lineItems(first: 4) { nodes { name } } } } }`);
  const jobs: RJob[] = jd.jobs.nodes.map((j) => ({ id: j.id, jobNumber: String(j.jobNumber), client: j.client?.name ?? "", street: j.property?.address.street1 ?? "", city: j.property?.address.city ?? "", lat: j.property?.address.coordinates?.latitude ?? null, lng: j.property?.address.coordinates?.longitude ?? null, total: j.total ?? 0, items: j.lineItems.nodes.map((x) => x.name), createdAt: j.createdAt }));
  const hist = await visitsBetween(env, a, new Date(now.getTime() - 90 * 86_400_000).toISOString(), now.toISOString(), 4);
  const booked = await visitsBetween(env, a, new Date(Date.parse(tomorrow + "T08:00:00Z")).toISOString(), new Date(now.getTime() + 45 * 86_400_000).toISOString(), 2);
  const blackout = String((env as unknown as Record<string, string | undefined>).BLACKOUT_DATES ?? "").split(/[,\s]+/).filter(Boolean);
  return { ...planRoutes(a, jobs, hist, booked, { from: tomorrow, blackout }), at: now.toISOString() };
}

/** The plan, kept for 30 minutes so the page does not use up Jobber's rate limit. */
export async function routePlanCached(env: Env, a: Account, fresh = false): Promise<Plan & { at: string }> {
  const { sb } = await import("./db");
  const [row] = await sb<{ id: number; body: Plan & { at: string } }[]>(env, "GET", `library?kind=eq.routeplan&company=eq.${a}&select=id,body&order=id.desc&limit=1`);
  if (!fresh && row && Date.now() - Date.parse(row.body.at) < 30 * 60_000) return row.body;
  const plan = await routePlan(env, a);
  if (row) await sb(env, "PATCH", `library?id=eq.${row.id}`, { body: plan }, "return=minimal");
  else await sb(env, "POST", "library", { kind: "routeplan", company: a, body: plan }, "return=minimal");
  return plan;
}
