import { reportOrigin, workerOrigin } from "./links";
import { runAgent, type Turn } from "./agents";
import { ccGet, ccProject, ccToken, photoUrl, type CcPhoto } from "./companycam";
import { alertTeam } from "./convo";
import { sb } from "./db";
import { credsFor, getContact, sendSms, upsertByPhone } from "./ghl";
import { nextStep } from "./opsreport";
import { readCards, type ReportCard, personName } from "./reportcard";
import { inSendWindow, isSmsDnd, normalizePhone } from "./safety";
import type { Env } from "./types";

/**
 * The parts of the report card module that run without anyone pressing a button:
 * reading a card soon after the crew photographs it, and one reminder a day when cards are waiting on a person.
 * The one thing that reaches a customer by itself is the checkup link, by text and email: once Jobber says their job is
 * closed, or straight away when the visit was only to quote (owner's instruction, 2026-12-02). It goes before the quote.
 */
interface Watch { since: number; pending: Record<string, { last: number; photos: string[] }>; reminded?: string; queue?: string[]; /** Jobber client id to when their job was closed. */ closed?: Record<string, number>; /** Card id to the customer its checkup is waiting to go to. */ awaiting?: Record<string, { client: string; at: number; wait?: boolean }>; /** Card id to when its quote was made: photos waiting to go on the quote's lines. */ linePhotos?: Record<string, number>; /** Card id to how many times its job photos have been sorted before quoting. */ photoTries?: Record<string, number>; /** Stand in cards from before the one hour rule that the owner said to send. */ notesOk?: string[]; /** Stand in card id to when its job was last looked up. */ notesTried?: Record<string, number>; /** Card id to the Dunzo client it was matched to through Santa's Lights. */ picks?: Record<string, { clientId: string; propertyId: string; fromLights?: boolean }>; /** Cards already looked up in Santa's Lights. */ brought?: string[]; /** Paper cards whose crew notes were looked at again before quoting. */ notesLate?: string[] }
type Photo = CcPhoto & { project_id?: string | number; created_at?: string | number };
const when = (v: string | number | undefined) => (typeof v === "number" ? (v < 1e12 ? v * 1000 : v) : Date.parse(String(v ?? "")) || 0);
const QUIET = 60_000; // a short pause after the last upload, so both sides of the card are in before it is read

async function getWatch(env: Env): Promise<{ id: number | null; w: Watch }> {
  const rows = await sb<{ id: number; body: Watch }[]>(env, "GET", "library?kind=eq.cardwatch&select=id,body&order=id.desc&limit=1");
  // The first look starts from now: old photos are not read by themselves.
  return rows[0] ? { id: rows[0].id, w: { since: rows[0].body.since, pending: rows[0].body.pending ?? {}, reminded: rows[0].body.reminded, queue: rows[0].body.queue ?? [], closed: rows[0].body.closed ?? {}, awaiting: rows[0].body.awaiting ?? {}, linePhotos: rows[0].body.linePhotos ?? {}, photoTries: rows[0].body.photoTries ?? {}, notesOk: rows[0].body.notesOk ?? [], notesTried: rows[0].body.notesTried ?? {}, picks: rows[0].body.picks ?? {}, brought: rows[0].body.brought ?? [], notesLate: rows[0].body.notesLate ?? [] } } : { id: null, w: { since: Date.now(), pending: {} } };
}
async function putWatch(env: Env, id: number | null, w: Watch): Promise<void> {
  if (id) await sb(env, "PATCH", `library?id=eq.${id}`, { body: w }, "return=minimal");
  else await sb(env, "POST", "library", { company: "all", kind: "cardwatch", body: w }, "return=minimal");
}

/** Which jobs got new photos, and which of those have gone quiet long enough to read. Pure. */
export function watchStep(w: Watch, photos: { id: string; project: string; at: number; url: string }[], now: number): { w: Watch; ready: string | null } {
  const pending = { ...w.pending };
  let since = w.since;
  for (const p of photos) {
    if (p.at <= w.since || !p.project) continue;
    const cur = pending[p.project] ?? { last: 0, photos: [] };
    pending[p.project] = { last: Math.max(cur.last, p.at), photos: [...new Set([...cur.photos, p.url])].slice(-12) };
    since = Math.max(since, p.at);
  }
  const ready = Object.entries(pending).filter(([, v]) => now - v.last >= QUIET).sort((a, b) => a[1].last - b[1].last)[0]?.[0] ?? null;
  return { w: { ...w, since, pending }, ready };
}

/** A quick, cheap look: is any of these new photos a paper report card? */
async function anyCard(env: Env, urls: string[]): Promise<boolean> {
  const content: Exclude<Turn["content"], string> = [];
  urls.forEach((u, i) => { content.push({ type: "text", text: `Photo ${i + 1}:` }); content.push({ type: "image", source: { type: "url", url: u } }); });
  content.push({ type: "text", text: "Answer now." });
  const raw = await runAgent(env, { name: "library", system: "These are photos a gutter crew just took on a job. Is any one of them a photo of a printed paper form filled in by hand (a Gutter Health Report Card, with grades or a What Dunzo Recommends list)? Answer with one word: YES or NO.", maxTokens: 10, model: env.BOT_MODEL }, [{ role: "user", content }]);
  return /^\W*yes/i.test(raw);
}

export interface NoCard { project: string; name: string; address: string; at: number; photos: number; emailed?: number; offSchedule?: boolean; scheduled?: boolean; /** The Jobber job the visit was for, looked up once ("" when none matched). */ job?: string; /** True when that job was a paid inspection: the customer paid for a visit and is owed a report. */ inspection?: boolean }

/** Whether a CompanyCam project is one of the visits on a day's Jobber schedule: same street, or the same surname. Pure. */
export function matchesVisit(name: string, street: string, visits: { client: string; street: string }[], key: (s: string) => string): boolean {
  const words = (x: string) => x.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3);
  const last = words(name).slice(-1)[0] ?? "";
  const want = street.trim() ? key(street) : "";
  return visits.some((v) => (!!want && key(v.street) === want) || (!!last && words(v.client).includes(last)));
}
/** The Dunzo visits on today's Jobber schedule (Pacific day): who and where. */
export async function daySchedule(env: Env, now = Date.now()): Promise<{ client: string; street: string; at: number | null }[]> {
  const { gql } = await import("./jobber");
  const day = new Date(now).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const from = new Date(Date.parse(day + "T00:00:00Z") + 6 * 3600_000).toISOString(), to = new Date(Date.parse(day + "T00:00:00Z") + 33 * 3600_000).toISOString();
  const d = await gql<{ visits: { nodes: { startAt?: string | null; client: { name: string }; property: { address: { street1: string | null } | null } | null }[] } }>(env, "dunzo",
    `query($a: ISO8601DateTime!, $b: ISO8601DateTime!) { visits(first: 80, filter: { startAt: { after: $a, before: $b } }) { nodes { startAt client { name } property { address { street1 } } } } }`, { a: from, b: to });
  return d.visits.nodes.map((v) => ({ client: v.client.name, street: v.property?.address?.street1 ?? "", at: v.startAt ? Date.parse(v.startAt) || null : null })).sort((x, y) => (x.at ?? Infinity) - (y.at ?? Infinity));
}
export type DayVisit = { client: string; street: string; at: number | null; removed?: true };
/**
 * The day's schedule as first seen, joined with the schedule as it is now. A visit that was on the schedule earlier in the day
 * and has since been taken off Jobber stays on the list, marked removed, so someone can ask why (owner, 2026-12-04). Pure.
 */
export function mergeSchedule(stored: DayVisit[], live: DayVisit[]): DayVisit[] {
  const same = (a: DayVisit, b: DayVisit) => a.client.trim().toLowerCase() === b.client.trim().toLowerCase() && a.street.trim().toLowerCase() === b.street.trim().toLowerCase();
  const out: DayVisit[] = live.map((v) => ({ client: v.client, street: v.street, at: v.at }));
  for (const s of stored) if (!live.some((v) => same(v, s))) out.push({ client: s.client, street: s.street, at: s.at, removed: true });
  return out.sort((x, y) => (x.at ?? Infinity) - (y.at ?? Infinity));
}
/** Today's schedule with the visits taken off Jobber during the day still on it, marked removed. Remembers what it saw. */
export async function daySeen(env: Env, now = Date.now()): Promise<DayVisit[]> {
  const day = new Date(now).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const live = await daySchedule(env, now);
  const rows = await sb<{ id: number; body: { day?: string; visits?: DayVisit[]; removed?: Record<string, DayVisit[]> } }[]>(env, "GET", "library?kind=eq.dayschedule&select=id,body&order=id.desc&limit=1");
  const stored = rows[0]?.body.day === day ? rows[0].body.visits ?? [] : [];
  const merged = mergeSchedule(stored, live);
  // Each day's removed visits are kept, so a past day's list still leaves them out (owner, 2026-12-06).
  const removed = { ...(rows[0]?.body.removed ?? {}) };
  const gone = merged.filter((v) => v.removed);
  if (gone.length) removed[day] = gone; else delete removed[day];
  const cutoff = new Date(now - 60 * 86400_000).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  for (const d of Object.keys(removed)) if (d < cutoff) delete removed[d];
  if (JSON.stringify(merged) !== JSON.stringify(stored) || JSON.stringify(removed) !== JSON.stringify(rows[0]?.body.removed ?? {})) {
    const body = { day, visits: merged, removed };
    if (rows[0]) await sb(env, "PATCH", `library?id=eq.${rows[0].id}`, { body }, "return=minimal");
    else await sb(env, "POST", "library", { company: "all", kind: "dayschedule", body }, "return=minimal");
  }
  return merged;
}
/** The visits taken off the Jobber schedule, by Pacific day. */
export async function removedByDay(env: Env): Promise<Record<string, DayVisit[]>> {
  const rows = await sb<{ body: { removed?: Record<string, DayVisit[]> } }[]>(env, "GET", "library?kind=eq.dayschedule&select=body&order=id.desc&limit=1");
  return rows[0]?.body.removed ?? {};
}
/**
 * Today's scheduled visits that nothing has come in for yet: no card and no photos. Shown on the day's list from the morning,
 * so a job the crew has not photographed stands out (owner, 2026-12-04). Pure.
 */
export function stillWaiting<V extends { client: string; street: string }>(visits: V[], seen: { name: string; street: string }[], key: (s: string) => string): V[] {
  const out: V[] = [];
  for (const v of visits) {
    if (out.some((o) => o.client === v.client && o.street === v.street)) continue; // two visits to one home are one job
    if (!seen.some((s) => matchesVisit(s.name, s.street, [v], key))) out.push(v);
  }
  return out;
}
/** When the visit for this job starts on today's schedule, or null when no visit matches. Pure. */
export function visitTime(name: string, street: string, visits: { client: string; street: string; at: number | null }[], key: (s: string) => string): number | null {
  return visits.find((v) => matchesVisit(name, street, [v], key))?.at ?? null;
}
/** Whether a Jobber job was a paid inspection: a visit the customer paid for to have their gutters looked at (owner, 2026-12-12). Pure. */
export function isPaidInspection(job: { title?: string | null; total?: number | null; lineItems?: { name: string; totalPrice?: number | null }[] } | null | undefined): boolean {
  if (!job) return false;
  const line = (job.lineItems ?? []).some((l) => /inspect/i.test(l.name) && (l.totalPrice ?? 0) > 0);
  return line || (/inspect/i.test(job.title ?? "") && (job.total ?? 0) > 0);
}
type SchedJob = { title: string | null; total: number | null; lineItems: { nodes: { name: string; totalPrice: number | null }[] } };
/**
 * The visit on that Pacific day's Jobber schedule that matches the project (same street, or the same surname), with its job.
 * on is false when no visit matches. Null when Jobber could not be read.
 */
export async function scheduleMatch(env: Env, name: string, street: string, now = Date.now()): Promise<{ on: boolean; job?: string; inspection?: boolean } | null> {
  try {
    const { gql } = await import("./jobber");
    const { addressKey } = await import("./quote");
    const day = new Date(now).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
    // The Pacific day, with room either side so the clock change never cuts a visit off.
    const from = new Date(Date.parse(day + "T00:00:00Z") + 6 * 3600_000).toISOString(), to = new Date(Date.parse(day + "T00:00:00Z") + 33 * 3600_000).toISOString();
    const d = await gql<{ visits: { nodes: { client: { name: string }; property: { address: { street1: string | null } | null } | null; job: SchedJob | null }[] } }>(env, "dunzo",
      `query($a: ISO8601DateTime!, $b: ISO8601DateTime!) { visits(first: 80, filter: { startAt: { after: $a, before: $b } }) { nodes { client { name } property { address { street1 } } job { title total lineItems(first: 10) { nodes { name totalPrice } } } } } }`, { a: from, b: to });
    const key = (x: string) => addressKey(x, "").split("|")[0];
    const hit = d.visits.nodes.find((v) => matchesVisit(name, street, [{ client: v.client.name, street: v.property?.address?.street1 ?? "" }], key));
    if (!hit) return { on: false };
    const job = hit.job ? { title: hit.job.title, total: hit.job.total, lineItems: hit.job.lineItems.nodes } : null;
    return { on: true, job: (hit.job?.title ?? "").trim(), inspection: isPaidInspection(job) };
  } catch { return null; }
}
/** True when the project matches a visit on today's Jobber schedule, false when it does not, null when Jobber could not be read. */
export async function onSchedule(env: Env, name: string, street: string, now = Date.now()): Promise<boolean | null> {
  return (await scheduleMatch(env, name, street, now))?.on ?? null;
}
/** A job whose new photos had no report card among them. Kept so the day's list shows the job with "No report card". */
export async function noteNoCard(env: Env, project: string, photos: number, at: number): Promise<void> {
  const p = await ccProject(env, project).catch(() => null);
  const a = p?.address;
  const rows = await sb<{ id: number; body: { jobs?: Record<string, NoCard> } }[]>(env, "GET", "library?kind=eq.nocard&select=id,body&order=id.desc&limit=1");
  const jobs = { ...(rows[0]?.body.jobs ?? {}) };
  const before = jobs[project]?.at && at - jobs[project].at < 12 * 3600_000 ? jobs[project] : undefined;
  const name = personName(p?.name ?? "") || "Job " + project;
  // Checked against the day's Jobber schedule the moment it is first seen. Only a scheduled job is ever listed or chased:
  // leads and estimate visits get photos in CompanyCam too (owner, 2026-12-04).
  const known: Partial<NoCard> = before?.scheduled || before?.offSchedule ? { scheduled: before.scheduled, offSchedule: before.offSchedule, ...(before.job !== undefined ? { job: before.job } : {}), ...(before.inspection ? { inspection: true } : {}) } : await scheduleMatch(env, name, a?.street_address_1 ?? "", at).then((m) => (m === null ? {} : m.on ? { scheduled: true, job: m.job ?? "", ...(m.inspection ? { inspection: true } : {}) } : { offSchedule: true }));
  jobs[project] = { project, name, address: [a?.street_address_1, a?.city].filter(Boolean).join(", "), at, photos: (before?.photos ?? 0) + photos, ...(before?.emailed ? { emailed: before.emailed } : {}), ...known };
  const keep = Object.fromEntries(Object.entries(jobs).filter(([, j]) => Date.now() - j.at < 60 * 86400_000));
  if (rows[0]) await sb(env, "PATCH", `library?id=eq.${rows[0].id}`, { body: { jobs: keep } }, "return=minimal");
  else await sb(env, "POST", "library", { company: "all", kind: "nocard", body: { jobs: keep } }, "return=minimal");
}
/** Jobs with photos but no report card, leaving out any job whose card has since been read. Pure part: see stillNoCard. */
export async function listNoCards(env: Env, cards: { project_id?: string | number | null; created_at?: string }[]): Promise<NoCard[]> {
  const rows = await sb<{ body: { jobs?: Record<string, NoCard> } }[]>(env, "GET", "library?kind=eq.nocard&select=body&order=id.desc&limit=1");
  // Projects that are not on the day's Jobber schedule (leads, estimate visits) are not jobs and are not listed.
  return stillNoCard(Object.values(rows[0]?.body.jobs ?? {}), cards).filter((j) => j.scheduled === true);
}
/** How long after the crew's last photo a job with no card waits before its quote is made from the photos and notes (owner, 2026-12-04: 30 minutes, was an hour). */
const NO_CARD_WAIT = 30 * 60_000;
/** Which job is due now: no card half an hour after its last photo, not done yet, and not older than a day. Pure. */
export function noCardDue(jobs: NoCard[], now: number): NoCard | null {
  return jobs.filter((j) => !j.emailed && j.scheduled === true && now - j.at >= NO_CARD_WAIT && now - j.at < 86400_000).sort((a, b) => a.at - b.at)[0] ?? null;
}
/** Emails the team about one job that has photos but still no report card after half an hour. One job a run, each job once. */
export async function noCardEmail(env: Env, now = Date.now()): Promise<Record<string, unknown> | null> {
  const rows = await sb<{ id: number; body: { jobs?: Record<string, NoCard> } }[]>(env, "GET", "library?kind=eq.nocard&select=id,body&order=id.desc&limit=1");
  const jobs = rows[0]?.body.jobs ?? {};
  // First, any new project is checked against today's Jobber schedule, so a lead or an estimate visit drops off the day's
  // list within minutes and is never chased for a card. One a run. When Jobber cannot be read, it is tried again next run.
  const fresh = Object.values(jobs).find((j) => !j.offSchedule && !j.scheduled && !j.emailed && now - j.at < 86400_000);
  if (fresh && rows[0]) {
    const m = await scheduleMatch(env, fresh.name, fresh.address.split(",")[0] ?? "", now);
    if (m !== null) {
      await sb(env, "PATCH", `library?id=eq.${rows[0].id}`, { body: { jobs: { ...jobs, [fresh.project]: { ...fresh, ...(m.on ? { scheduled: true, job: m.job ?? "", ...(m.inspection ? { inspection: true } : {}) } : { offSchedule: true }) } } } }, "return=minimal");
      return { job: fresh.name, onSchedule: m.on, ...(m.inspection ? { inspection: true } : {}) };
    }
  }
  // Jobs on the list from before the job was looked up get it once, on the day their photos came in (last 7 days).
  const need = Object.values(jobs).filter((j) => j.scheduled && j.job === undefined && now - j.at < 7 * 86400_000);
  // Only jobs still with no card: one that got its card needs no lookup.
  const old = need.length ? stillNoCard(need, await sb<{ project_id: string; created_at: string }[]>(env, "GET", "report_cards?select=project_id,created_at&order=created_at.desc&limit=100"))[0] : undefined;
  if (old && rows[0]) {
    const m = await scheduleMatch(env, old.name, old.address.split(",")[0] ?? "", old.at);
    if (m !== null) {
      await sb(env, "PATCH", `library?id=eq.${rows[0].id}`, { body: { jobs: { ...jobs, [old.project]: { ...old, job: m.job ?? "", ...(m.inspection ? { inspection: true } : {}) } } } }, "return=minimal");
      return { job: old.name, lookedUp: m.job ?? "", ...(m.inspection ? { inspection: true } : {}) };
    }
  }
  if (!noCardDue(Object.values(jobs), now)) return null;
  const cards = await sb<{ project_id: string; created_at: string }[]>(env, "GET", "report_cards?select=project_id,created_at&order=created_at.desc&limit=100");
  const j = noCardDue(stillNoCard(Object.values(jobs), cards), now);
  if (!j) return null;
  await sb(env, "PATCH", `library?id=eq.${rows[0].id}`, { body: { jobs: { ...jobs, [j.project]: { ...j, emailed: now } } } }, "return=minimal"); // marked first, so it is never sent twice
  const when = new Date(j.at).toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" });
  const first = `The crew uploaded ${j.photos} photo${j.photos === 1 ? "" : "s"} for ${j.name}${j.address ? ` (${j.address})` : ""}, the last at ${when}, but none of them is the paper report card.`;
  const fix = "If the crew photographs the card, front then back, into the same CompanyCam job, the app picks it up by itself.";
  // With no card, the app makes a stand in from the crew's photos and notes, and holds it for a person (owner, 2026-12-04).
  const N = await import("./cardnotes");
  // A job that already had its report card and quote gets no second one and no email: the crew is back doing the work (owner, 2026-12-07).
  if (await N.jobHadCard(env, j.project, (j.address ?? "").split(",")[0]).catch(() => false)) return { job: j.name, skipped: "already had its report card and quote" };
  // This runs NO_CARD_WAIT (30 minutes) after the last photo, longer than LATE_NOTES_WAIT, so a spoken story or a CompanyCam
  // walkthrough finished after the photos is already there when the stand in card reads them (owner, 2026-12-12).
  const draft = await N.draftFromNotes(env, j.project).catch(() => null);
  if (!draft) {
    const paid = j.inspection ? [`This was a paid inspection${j.job ? ` (${j.job})` : ""}: the customer paid for the visit and is owed a report. Please follow up.`] : [];
    const sent = await emailTeam(env, `No report card for ${j.name}${j.inspection ? " (paid inspection)" : ""}`, [first, ...paid, "There was too little in the photos to make one from. The customer gets no report and no draft quote is made.", fix]);
    return { job: j.name, email: sent };
  }
  // Straight on to its draft quote. The email about the quote says it came from photo notes, so one email, not two.
  await queueCard(env, draft.id);
  return { job: j.name, draft: draft.id, queued: true };
}

/** A job stays on the list until a card for the same job is read on that day or later. Pure. */
export function stillNoCard(jobs: NoCard[], cards: { project_id?: string | number | null; created_at?: string }[]): NoCard[] {
  return jobs.filter((j) => !cards.some((c) => String(c.project_id ?? "") === j.project && Date.parse(c.created_at ?? "") > j.at - 18 * 3600_000)).sort((a, b) => b.at - a.at);
}

/** Looks for jobs with new photos and reads any report card in them. One job a run. Changes nothing in CompanyCam. */
export async function autoReadCards(env: Env): Promise<Record<string, unknown>> {
  if (!ccToken(env)) return { skipped: "CompanyCam is not connected" };
  if ((env as unknown as Record<string, string | undefined>).CARD_AUTOREAD === "off") return { skipped: "off" };
  const { id, w } = await getWatch(env);
  const r = (await ccGet<{ data?: Photo[] } | Photo[]>(env, "/photos", { limit: 50 })) as { data?: Photo[] } | Photo[];
  const list = (Array.isArray(r) ? r : r.data ?? []).map((p) => ({ id: p.id, project: String(p.project_id ?? ""), at: when(p.created_at ?? p.captured_at), url: photoUrl(p, "view") ?? "" })).filter((p) => p.url);
  const step = watchStep(w, list, Date.now());
  const out: Record<string, unknown> = { waiting: Object.keys(step.w.pending).length };
  if (step.ready) {
    const job = step.w.pending[step.ready];
    delete step.w.pending[step.ready];
    await putWatch(env, id, step.w); // saved first, so a slow read is never started twice
    if (await anyCard(env, job.photos).catch(() => false)) {
      const read = await readCards(env, step.ready);
      out.read = { job: read.cards[0]?.project_name ?? step.ready, cards: read.cards.length };
      // Every new card goes on to be quoted by itself, on the next run.
      // The real card replaces a stand in made from photo notes, unless a quote was already made from that one.
      const standIn = step.ready + "-notes";
      const real = read.cards.some((c) => c.id !== standIn);
      if (real) await sb(env, "DELETE", `report_cards?id=eq.${encodeURIComponent(standIn)}&quote=is.null`, undefined, "return=minimal").catch(() => undefined);
      // A quote already made from the photo notes is replaced when the real card is quoted: see replaceNotesQuote.
      const fresh = read.cards.filter((c) => c.status === "draft" && !(c as { quote?: unknown }).quote && c.id !== standIn).map((c) => c.id);
      if (fresh.length) { const again = await getWatch(env); await putWatch(env, again.id, { ...again.w, queue: [...new Set([...(again.w.queue ?? []), ...fresh])].slice(-30) }); }
    } else {
      out.read = "no report card in the new photos";
      await noteNoCard(env, step.ready, job.photos.length, job.last).catch(() => undefined);
    }
    return out;
  }
  await putWatch(env, id, step.w);
  return out;
}

/** What is waiting, in a few words: "2 to check, 1 to price". Pure. */
export function waitingLine(steps: (string | null)[]): string {
  const WORD: Record<string, string> = { Checked: "to check", Photos: "need photos picked", Priced: "to price", "Link approved": "need the customer link approved", "Draft quote": "need the draft quote made" };
  const by = new Map<string, number>();
  for (const s of steps) if (s) by.set(s, (by.get(s) ?? 0) + 1);
  return [...by.entries()].map(([s, n]) => `${n} ${WORD[s] ?? s}`).join(", ");
}

/** One reminder a day, in the morning, when report cards have been waiting on a person for a day or more. */
export async function cardReminder(env: Env, today: string): Promise<string> {
  const { id, w } = await getWatch(env);
  if (w.reminded === today) return "already reminded today";
  const cards = await sb<ReportCard[]>(env, "GET", "report_cards?select=*&order=created_at.desc&limit=200");
  const stuck = cards.filter((c) => Date.now() - Date.parse(c.updated_at ?? c.created_at) > 20 * 3_600_000).map((c) => nextStep(c).step).filter(Boolean);
  await putWatch(env, id, { ...w, reminded: today });
  if (!stuck.length) return "nothing waiting";
  await alertTeam(env, `From The Nest app: ${stuck.length} report card${stuck.length === 1 ? " is" : "s are"} waiting on someone: ${waitingLine(stuck)}. Open Job reports in the app.`);
  return `reminded: ${stuck.length} waiting`;
}

/** Whether a checkup may go to a customer right now: 8am to 8pm in Sacramento, or any hour while CARD_SEND_HOURS is "any" (testing before go live). */
const checkupHours = (env: Env) => (env as unknown as Record<string, string | undefined>).CARD_SEND_HOURS === "any" || inSendWindow(new Date(), "America/Los_Angeles", Number(env.BOT_END_HOUR), Number(env.BOT_START_HOUR));

/** The text that carries the checkup link. House style: no dashes or hyphens, signed by the team. Pure. */
export function checkupText(firstName: string | null | undefined, link: string): string {
  const hi = firstName?.trim() ? `Hi ${firstName.trim()}, here` : "Hi, here";
  return `${hi} is your Dunzo Health Report Card, with photos of what we found: ${link} The Dunzo Gutters team`;
}

/**
 * Texts the approved checkup link to the customer on the CompanyCam job. Run by the button, or by itself when the job is closed.
 * Refuses if the link is not approved, they opted out, it is outside 8am to 8pm, or it was already sent.
 */
export async function sendCheckup(env: Env, id: string, origin: string, dryRun = false): Promise<{ to: string; text: string; sent: boolean }> {
  const [rc] = await sb<(ReportCard & { shared?: boolean; share_id?: string | null })[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(id)}&limit=1`);
  if (!rc) throw new Error("Card not found");
  if (rc.status !== "checked" || !rc.shared || !rc.share_id) throw new Error("Approve the customer link first.");
  const project = await ccProject(env, rc.project_id);
  let phone = normalizePhone(project.primary_contact?.phone_number ?? "");
  let first = (project.primary_contact?.first_name ?? project.primary_contact?.name ?? "").trim().split(/\s+/)[0] || null;
  if (!phone) {
    // No mobile on the CompanyCam job: use the Jobber client the quote would go to, found the same careful way.
    const { cardQuote } = await import("./cardquote");
    const { gql } = await import("./jobber");
    const plan = (await cardQuote(env, id, false, origin).catch(() => null))?.plan as { client?: { id: string } | null } | undefined;
    const jc = plan?.client?.id ? (await gql<{ client: { firstName: string; phones: { number: string; primary: boolean }[] } | null }>(env, "dunzo", `query($id: EncodedId!) { client(id: $id) { firstName phones { number primary } } }`, { id: plan.client.id }).catch(() => null))?.client : null;
    phone = normalizePhone(jc?.phones.find((x) => x.primary)?.number ?? jc?.phones[0]?.number ?? "");
    first = first ?? (jc?.firstName?.trim() || null);
  }
  if (!phone) throw new Error("No mobile number for this customer in CompanyCam or Jobber. Copy the link and send it yourself.");
  const text = checkupText(first, `${reportOrigin(env)}/c/${rc.share_id}`);
  const creds = credsFor(env, "dunzo");
  const contact = await getContact(creds, (await upsertByPhone(creds, phone)).contact.id);
  const tags = (contact.tags ?? []).map((t) => t.toLowerCase());
  if (isSmsDnd(contact) || tags.includes("bot-opted-out")) throw new Error("This customer has opted out of texts. Send the link another way.");
  if ((await sb<{ contact_id: string }[]>(env, "GET", `optouts?contact_id=eq.${encodeURIComponent(contact.id)}&select=contact_id&limit=1`)).length) throw new Error("This customer has opted out of texts. Send the link another way.");
  // STOP is carried across both companies. A Lights customer who opted out there before they existed in Dunzo is not texted.
  const { ghlRaw } = await import("./ghl");
  const lc = credsFor(env, "lights");
  const other = (await ghlRaw<{ contact?: { id: string; dnd?: boolean; dndSettings?: { SMS?: { status?: string } }; tags?: string[] } | null }>(lc, "GET", `/contacts/search/duplicate?locationId=${lc.locationId}&number=${encodeURIComponent(phone)}`).catch(() => null))?.contact;
  if (other && (isSmsDnd(other as Parameters<typeof isSmsDnd>[0]) || (other.tags ?? []).map((t) => t.toLowerCase()).includes("bot-opted-out") || (await sb<{ contact_id: string }[]>(env, "GET", `optouts?contact_id=eq.${encodeURIComponent(other.id)}&select=contact_id&limit=1`)).length)) throw new Error("This customer has opted out of texts with Santa's Lights. Send the link another way.");
  const before = await sb<{ sent_at: string | null }[]>(env, "GET", `messages?campaign=eq.checkup&contact_id=eq.${encodeURIComponent(contact.id)}&body=like.*${encodeURIComponent(rc.share_id)}*&select=sent_at&limit=1`);
  if (before.length) throw new Error("This report card was already texted to them" + (before[0].sent_at ? " on " + new Date(before[0].sent_at).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric" }) : "") + ".");
  if (dryRun) return { to: phone, text, sent: false };
  if (!checkupHours(env)) throw new Error("It is outside 8am to 8pm in Sacramento. Send it during the day.");
  await sendSms(creds, contact.id, text);
  await sb(env, "POST", "messages", { account: "dunzo", contact_id: contact.id, direction: "outbound", body: text, status: "sent", sent_at: new Date().toISOString(), campaign: "checkup", contact_name: project.primary_contact?.name ?? first, phone_e164: phone }, "return=minimal");
  return { to: phone, text, sent: true };
}

/** Where the app lives, for the links it puts in quotes and emails. */
const ORIGIN = workerOrigin;
const NOTIFY = (env: Env) => ((env as unknown as Record<string, string | undefined>).CARD_NOTIFY_EMAILS ?? "clark@dunzogutters.com,Kristina@thepartridgestandard.com").split(",").map((x) => x.trim()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The body of a team email: one paragraph a line, with web addresses made into links. Pure. */
export function teamEmailHtml(lines: string[]): string {
  const body = lines.filter(Boolean).map((l) => `<p style="margin:0 0 10px">${esc(l).replace(/(https?:\/\/\S+)/g, '<a href="$1">$1</a>')}</p>`).join("");
  return `<div style="font:15px/1.5 Arial,Helvetica,sans-serif;color:#111">${body}<p style="margin:16px 0 0;color:#666;font-size:13px">Sent by The Nest app.</p></div>`;
}

/** Emails the team through GoHighLevel. Internal only: these addresses are staff. Falls back to the alert text if every email fails. */
export async function emailTeam(env: Env, subject: string, lines: string[], to = NOTIFY(env)): Promise<string[]> {
  const { ghlRaw } = await import("./ghl");
  const creds = credsFor(env, "dunzo");
  const html = teamEmailHtml(lines);
  const out: string[] = [];
  for (const email of to) {
    try {
      const c = await ghlRaw<{ contact?: { id: string } }>(creds, "POST", "/contacts/upsert", { locationId: creds.locationId, email });
      if (!c.contact?.id) throw new Error("no contact");
      await ghlRaw(creds, "POST", "/conversations/messages", { type: "Email", contactId: c.contact.id, subject, html });
      out.push(`${email}: sent`);
    } catch (e) { out.push(`${email}: failed (${(e as Error).message.slice(0, 80)})`); }
  }
  if (out.every((x) => !x.endsWith("sent"))) await alertTeam(env, `From The Nest app: ${subject}. (The email could not be sent, so this is a text.)`).catch(() => undefined);
  return out;
}

/**
 * One new card, all the way to a draft quote in Jobber, with nobody pressing anything (owner's decision, 2026-12-02):
 * photos picked, priced from the price book, the customer checkup link made, the draft quote created, and the team emailed.
 * The draft in Jobber is where a person looks it over. Nothing here reaches the customer: a person sends the quote from Jobber.
 */
export async function autoQuote(env: Env, id: string, to?: string[], pick?: { clientId: string; propertyId: string }): Promise<Record<string, unknown>> {
  const RC = await import("./reportcard");
  const { priceCard } = await import("./pricebook");
  const CQ = await import("./cardquote");
  const [rc0] = await sb<(ReportCard & { quote?: { quoteNumber: string } | null })[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(id)}&limit=1`);
  if (!rc0) return { skipped: "card not found" };
  if (rc0.quote) return { skipped: `already quoted (#${rc0.quote.quoteNumber})` };
  const job = rc0.project_name ?? "a job";
  const cardDate = rc0.card.date ?? "no date";
  const see = `See the card: ${ORIGIN(env)}/dashboard (Job reports).`;
  await RC.saveCard(env, id, undefined, "checked");
  // The job photos are normally sorted on the run before this one (see autoQuoteNext). Only sorted here when that has not happened.
  const has = ((rc0 as { job_photos?: unknown[] }).job_photos ?? []).length > 0;
  const withPhotos = has ? null : await RC.pickJobPhotos(env, id).catch(() => null);
  const rc = withPhotos ?? rc0;
  const flags = rc.flags?.length ? ["Check before sending:", ...rc.flags.map((f) => "- " + f)] : [];
  const priced = priceCard(rc.card, RC.cleanFacts(rc.quote_facts ?? {}));
  // A missing number does not stop the quote: what can be priced is quoted, and the email says what was left off.
  const missing = priced.needs.length ? ["A number is missing, so these are left off the quote or shown at the minimum price. Fix them by hand before sending:", ...priced.needs.map((n) => "- " + n)] : [];
  // A card made from photo notes gets its quote, but its report does not go to the customer and its link is not put on the
  // quote (Clark, 2026-12-04). A person can send the report afterwards.
  const notes = rc.card.fromNotes === true;
  // The real card for a job that was already quoted from photo notes: the real card wins (owner, 2026-12-04).
  const was = notes ? null : await replaceNotesQuote(env, rc.project_id);
  // The stand in already went to the customer: the real card takes over the same link, and nothing is sent twice (Clark, 2026-12-07).
  const tookLink = notes ? false : await takeOverLink(env, rc.project_id, id).catch(() => false);
  if (was?.kept) {
    const head = was.edited ? `The paper report card for ${job} has come in, after its draft was edited` : `The paper report card for ${job} has come in, after its quote was sent`;
    const what = was.edited ? `Quote #${was.number} was made from the crew's photo notes and someone has already edited the draft in Jobber, so the app has left it exactly as it is and has not made a second quote.` : `Quote #${was.number} was made from the crew's photo notes and is no longer a draft in Jobber, so the app has not changed it and has not made a second quote.`;
    const sent = await emailTeam(env, head, [what, "Check that quote against the real card.", see], to);
    return { job, quoted: false, why: [was.edited ? "draft from photo notes already edited by a person" : "quote from photo notes already sent"], email: sent };
  }
  const handPick = pick;
  if (was?.pick && !pick) pick = was.pick;
  if (!notes) await CQ.shareCard(env, id, true);
  const r = await CQ.cardQuote(env, id, true, ORIGIN(env), { partial: true, pick, into: was?.into }).catch((e) => ({ plan: { ok: false, problems: [(e as Error).message], lines: [], total: 0, notIncluded: [], photos: 0, client: null } as unknown as import("./cardquote").CardQuotePlan, quote: undefined }));
  // The customer's checkup goes out before the quote, and whether or not a quote could be made. See sendCheckupNext.
  if (r.plan.client?.id && !notes && !tookLink) { const again = await getWatch(env); await putWatch(env, again.id, { ...again.w, awaiting: { ...(again.w.awaiting ?? {}), [id]: { client: r.plan.client.id, at: Date.now() } } }); }
  // Not in Dunzo's Jobber: a Santa's Lights customer whose card was filled in at their takedown is copied across, and the
  // card is quoted on the next run (owner, 2026-12-08). Tried once per card.
  if (!r.quote && !pick && r.plan.problems.some((x) => /^No Jobber client/.test(x))) {
    const T = await import("./takedown");
    const seen = await getWatch(env);
    if (new Date().toISOString().slice(0, 10) >= T.takedownFrom(env) && !(seen.w.brought ?? []).includes(id)) {
      const project = await ccProject(env, rc.project_id).catch(() => null);
      const b = project ? await T.bringFromLights(env, { phone: normalizePhone(project.primary_contact?.phone_number ?? ""), name: personName(project.primary_contact?.name ?? rc.project_name ?? ""), street: project.address?.street_address_1 ?? (rc.address ?? "").split(",")[0] ?? "" }).catch(() => null) : null;
      const again = await getWatch(env);
      const brought = [...(again.w.brought ?? []), id].slice(-60);
      if (b) {
        await putWatch(env, again.id, { ...again.w, brought, picks: { ...(again.w.picks ?? {}), [id]: { clientId: b.clientId, propertyId: b.propertyId, fromLights: true } }, queue: [...new Set([...(again.w.queue ?? []), id])].slice(-30) });
        return { job, broughtFromLights: b.name, madeInDunzo: b.made };
      }
      await putWatch(env, again.id, { ...again.w, brought });
    }
  }
  // Everything the card recommended is work the customer already bought (a card from the visit that put their guards on):
  // nothing to quote and nothing to fix, so no quote and no email. Their report still goes as usual.
  if (!r.quote && !was && r.plan.alreadyHad?.length && !r.plan.lines.length && r.plan.client) return { job, quoted: false, why: [`already bought: ${r.plan.alreadyHad.join(", ")}`] };
  if (!r.quote) {
    const sent = await emailTeam(env, `Report card for ${job} could not be made into a quote`, [`The crew's report card for ${job} (${cardDate}) was read and priced, but the draft quote could not be made in Jobber.`, "Why:", ...r.plan.problems.map((x) => "- " + x), ...(r.plan.needs ? (r.plan.needs.length ? ["A number is missing, so these are left off the quote or shown at the minimum price. Fix them by hand before sending:", ...r.plan.needs.map((n) => "- " + n)] : []) : missing), ...flags, see], to);
    return { job, quoted: false, why: r.plan.problems, email: sent };
  }
  // The stand in card made from photo notes has done its job: the real card now holds the quote.
  if (was) await sb(env, "DELETE", `report_cards?id=eq.${encodeURIComponent(rc.project_id + "-notes")}`, undefined, "return=minimal").catch(() => undefined);
  // Nobody opens the app, so anything that makes the price wrong has to be said here. Nothing is added for a clean quote.
  const fix = [
    ...r.plan.lines.filter((l) => l.unitPrice === 0).map((l) => `${l.name} is on the quote at $0 and needs a price`),
    ...(r.plan.needs ?? priced.needs),
    ...(r.plan.unmatched ?? []).map((x) => `${x} is on the quote at the price book price, with no Jobber item behind it: nothing on the Products and Services list matches`),
    ...r.plan.notIncluded.map((x) => `${x} is left off and needs a price from Clark`),
    ...crewNotes(rc.card),
  ];
  const N = notes ? await import("./cardnotes") : null;
  const fromNotes = N ? ["There was no paper report card for this job. The app made the quote from the crew's photos and notes, so check it with extra care:", ...N.notesLines(rc.card), "The customer gets this report by itself one hour after the job is closed in Jobber, unless the paper card is photographed first. To send it now, use this link: " + `${ORIGIN(env)}/k/${id}/${await N.approveKey(env, id)}`] : [];
  // What past jobs taught us (src/joblearn.ts), only when the values came from the photos and notes: a line or two for the
  // team where those reads ran off on earlier jobs. The Jobber note stays the link only (Clark, 2026-12-02); prices never change.
  const learned = notes ? await (async () => {
    const JL = await import("./joblearn");
    const ls = await JL.lessonsNow(env).catch(() => null);
    if (!ls) return [] as string[];
    const recs = (rc.card as { recommendations?: { feet?: number | null }[] }).recommendations ?? [];
    const home = (rc.card as { home?: { stories?: number | null } }).home;
    return JL.quoteHints(ls.lessons, ls.off, { gutterFt: recs.some((x) => x.feet) ? "photo or estimate" : undefined, stories: home?.stories ? "photo or estimate" : undefined, storiesN: home?.stories ?? null });
  })() : [];
  // What similar finished jobs really had (src/similar.ts), only when the card came from notes: team lines in this email.
  // Never on the quote, its note or a price.
  const similar = notes ? await (async () => {
    const SJ = await import("./similar");
    const hist = await SJ.histFor(env, "dunzo").catch(() => null);
    if (!hist) return [] as string[];
    const home = (rc.card as { home?: { stories?: number | null; homeSqft?: number | null } }).home;
    const recs = (rc.card as { recommendations?: { feet?: number | null }[] }).recommendations ?? [];
    const a = SJ.splitAddress(rc.address);
    const probe: import("./similar").Probe = { co: "dunzo", kind: recs.some((x) => x.feet) ? "install" : "clean", jobId: "", street: a.street, zip: a.zip, city: a.city, stories: home?.stories ?? null, sqft: home?.homeSqft ?? null, gutterFt: null, guardsOn: null };
    return SJ.simHints(hist, probe, ["downspouts"], new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date())).slice(0, 2);
  })() : [];
  // Just the name and the link (owner, 2026-12-03). The checks and prices are on the draft itself and on the dashboard.
  const sent = await emailTeam(env, `New draft quote #${r.quote.quoteNumber} in Jobber: ${job}`, [
    `${r.plan.client?.name ?? job}, quote #${r.quote.quoteNumber}: a draft quote is ready to check.`,
    `Open it in Jobber: ${r.quote.jobberWebUri}`,
    ...(fix.length ? ["Fix before sending:", ...fix.map((x) => "- " + x)] : []),
    ...(r.plan.alreadyHad?.length ? [`Left off because the customer already bought it: ${r.plan.alreadyHad.join(", ")}.`] : []),
    ...(r.plan.mayHave?.length ? [`Check: the customer may already have bought ${r.plan.mayHave.join(", ")}. Jobber does not say which options they picked.`] : []),
    ...(r.plan.boughtCheck ? [`Check: the app could not read what this customer already bought (${r.plan.boughtCheck}), so nothing was taken off. Make sure the quote does not offer work they have.`] : []),
    ...fromNotes,
    ...(learned.length ? ["What past jobs taught us:", ...learned.map((x) => "- " + x)] : []),
    ...(similar.length ? ["Similar finished jobs (a suggestion, check):", ...similar.map((x) => "- " + x)] : []),
    ...spokenLines(rc.card),
    ...(was?.into ? [`This is the same quote #${was.number} the app made earlier from the crew's photo notes. The paper card has now come in, so its lines, note and message were rewritten from the real card. Anything changed by hand on that draft has been replaced.`] : []),
    ...((pick as { fromLights?: boolean } | undefined)?.fromLights ? ["This customer was not in Dunzo's Jobber. The app found them in Santa's Lights and copied them across, so check the client and the address."] : []),
    ...(handPick && !(pick as { fromLights?: boolean } | undefined)?.fromLights && r.plan.property ? [`The client and property were picked by hand: the quote is on ${r.plan.client?.name ?? "the client"}'s property at ${r.plan.property.street}, and the crew's job says ${rc.address ?? "a different address"}. Check which address is right.`] : []),
  ], to);
  return { job, quoted: true, quote: r.quote.quoteNumber, total: r.plan.total, email: sent };
}

/** Takes the next newly read card through to its draft quote. One a run. */
export async function autoQuoteNext(env: Env, raw?: Env): Promise<Record<string, unknown> | null> {
  if ((env as unknown as Record<string, string | undefined>).CARD_AUTOQUOTE === "off") return null;
  const { id, w } = await getWatch(env);
  const next = (w.queue ?? [])[0];
  // Photos waiting to go on a quote's lines come first once Jobber has had a moment to fetch them, even with more cards
  // queued: with several cards in a row the quotes sat without their photos until the whole queue was done (2026-12-03).
  const lp = Object.entries(w.linePhotos ?? {}).find(([, at]) => !next || Date.now() - at >= 45_000);
  if (lp) {
      const r = await (await import("./cardquote")).finishLinePhotos(env, lp[0]).catch((e) => ({ state: "done" as const, detail: "failed: " + (e as Error).message }));
      // Jobber fetches the files itself, which takes a moment. After ten minutes it is left as it is, photos on the note.
      if (r.state !== "waiting" || Date.now() - lp[1] > 10 * 60_000) { const rest = { ...(w.linePhotos ?? {}) }; delete rest[lp[0]]; await putWatch(env, id, { ...w, linePhotos: rest }); return { card: lp[0], linePhotos: r.detail }; }
  }
  // No card to quote and no photos ready: any checkup ready for its customer.
  if (!next) return sendCheckupNext(env, id, w);
  // Sorting the job photos gets a run to itself first. Done in the same run as the quote it could fail quietly,
  // and the quote went out with no photos on its lines (Morey Enoki, 2026-12-03). Two tries, then the quote is made anyway.
  const tries = w.photoTries?.[next] ?? 0;
  if (tries < 2) {
    const [c] = await sb<{ job_photos?: unknown[] | null; quote?: unknown }[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(next)}&select=job_photos,quote&limit=1`);
    if (c && !c.quote && !(c.job_photos ?? []).length) {
      await putWatch(env, id, { ...w, photoTries: { ...(w.photoTries ?? {}), [next]: tries + 1 } });
      const r = await (await import("./reportcard")).pickJobPhotos(env, next).then((x) => `${((x as { job_photos?: unknown[] } | null)?.job_photos ?? []).length} job photos sorted`, (e) => "photos not sorted: " + (e as Error).message.slice(0, 160));
      return { card: next, photos: r };
    }
  }
  // Sam uploads the photos first and speaks the whole story into a photo's description afterwards (owner, 2026-12-12), so
  // the notes are usually not there when the card is read a minute after the last photo. Before quoting, the card waits
  // until LATE_NOTES_WAIT after it was read, then the notes are read once more in a run of their own. Once per card.
  if (!(w.notesLate ?? []).includes(next)) {
    const RC = await import("./reportcard");
    const [c] = await sb<{ card: import("./reportcard").CardData; status: string; quote?: unknown; created_at?: string; project_id?: string }[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(next)}&select=card,status,quote,created_at,project_id&limit=1`);
    if (c && RC.lateNotesDue(c)) {
      const age = Date.now() - (Date.parse(c.created_at ?? "") || 0);
      // The crew's CompanyCam videos come before the paper card (owner via Clark, 2026-12-12): while the card waits for its
      // notes, this job's queued videos are heard here (one a minute, the minute is the card's anyway), and the notes wait up
      // to VIDEO_EXTRA_WAIT longer while one of them is still waiting to be heard. A failure never stops the card.
      const V = await import("./ccvideo");
      const pid = String(c.project_id ?? "");
      const waitMore = age >= RC.LATE_NOTES_WAIT && age < RC.LATE_NOTES_WAIT + V.VIDEO_EXTRA_WAIT && pid ? (await V.videosDue(env, pid).catch(() => 0)) > 0 : false;
      if (age < RC.LATE_NOTES_WAIT || waitMore) {
        const heard = pid ? await V.ccvTick(env, Date.now(), raw, true, { hearOnly: true, project: pid }).catch(() => false) : false;
        return { card: next, notes: "waiting for the crew's notes", ...(heard ? { video: heard } : {}) };
      }
      await putWatch(env, id, { ...w, notesLate: [...(w.notesLate ?? []), next].slice(-60) });
      const r = await RC.lateNotes(env, next).catch((e) => "notes not read: " + (e as Error).message.slice(0, 160));
      return { card: next, notes: r };
    }
  }
  const rest = { ...(w.photoTries ?? {}) }; delete rest[next];
  await putWatch(env, id, { ...w, photoTries: rest, queue: (w.queue ?? []).slice(1) }); // taken off first, so a card is never quoted twice
  const picked = (w.picks ?? {})[next];
  if (picked) { const left = { ...(w.picks ?? {}) }; delete left[next]; await putWatch(env, id, { ...w, photoTries: rest, queue: (w.queue ?? []).slice(1), picks: left }); }
  return autoQuote(env, next, undefined, picked);
}

// ---------- The checkup goes to the customer before the quote (Clark, 2026-12-02) ----------
// A cleaning job that found other work: the checkup goes out as soon as that job is closed in Jobber.
// A visit only to quote, with no job: the checkup goes out straight away. Either way the quote follows, sent by a person.
const CLOSED_FOR = 36 * 3600_000; // how long a closed job, or a card waiting on its job, is remembered

/** Jobber says a Dunzo job was closed. Remembered, so that customer's checkup goes out. */
export async function noteJobClosed(env: Env, clientId: string, now = Date.now()): Promise<void> {
  const { id, w } = await getWatch(env);
  const closed = Object.fromEntries(Object.entries({ ...(w.closed ?? {}), [clientId]: now }).filter(([, at]) => now - at < CLOSED_FOR));
  await putWatch(env, id, { ...w, closed });
}

/** The email that carries the checkup link. House style: no dashes or hyphens, signed by the team. Pure. */
export function checkupEmailHtml(firstName: string | null | undefined, link: string): string {
  const hi = firstName?.trim() ? `Hi ${esc(firstName.trim())},` : "Hi,";
  const p = (x: string) => `<p style="margin:0 0 14px">${x}</p>`;
  return `<div style="font:16px/1.5 Arial,Helvetica,sans-serif;color:#111">${p(hi)}${p("Thanks for having us out. Here is your Dunzo Health Report Card, with photos of what we found.")}${p(`<a href="${link}" style="display:inline-block;background:#0b5cad;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none">See your Dunzo Health Report Card</a>`)}${p(`Or open this link: <a href="${link}">${link}</a>`)}${p("The Dunzo Gutters team")}</div>`;
}

export interface ClientJob { jobStatus: string; startAt: string | null; completedAt: string | null }
/**
 * Whether a customer's checkup goes now or waits for their job to be closed. Pure.
 * "send": a job of theirs was closed in the last day and a half, or they have no job on around now (a visit only to quote).
 * "wait": they have a job on today, or within two days either side, that is not closed yet.
 */
export function jobState(jobs: ClientJob[], now: number): "send" | "wait" {
  if (jobs.some((j) => j.completedAt && now - Date.parse(j.completedAt) < CLOSED_FOR && now >= Date.parse(j.completedAt))) return "send";
  const near = (j: ClientJob) => j.jobStatus === "today" || j.jobStatus === "late" || (!!j.startAt && Math.abs(Date.parse(j.startAt) - now) < 2 * 86400_000);
  return jobs.some((j) => !j.completedAt && j.jobStatus !== "archived" && near(j)) ? "wait" : "send";
}

/**
 * Whether a customer has opted out of email. Replying STOP to a text switches off texts only: GoHighLevel then shows
 * do not disturb on, with SMS listed and Email not, and email is still fine (owner, 2026-12-04). Email is blocked when
 * its own channel is off, or when do not disturb is on for everything with no channels listed. Pure.
 */
export function emailBlocked(c: { dnd?: boolean; dndSettings?: Record<string, { status?: string } | undefined> | null }): boolean {
  const on = (x?: { status?: string }) => /^(active|permanent)$/i.test((x?.status ?? "").trim());
  const set = c.dndSettings ?? {};
  if (on(set.Email)) return true;
  return !!c.dnd && !Object.values(set).some(on);
}

const SOON = 30 * 60_000;
/** Under the "soon" rule: the card that has waited longest, once it has waited half an hour. Pure. */
export function dueSoon(awaiting: Record<string, { at: number }>, now: number): string | null {
  const due = Object.entries(awaiting).filter(([, a]) => now - a.at >= SOON).sort((x, y) => x[1].at - y[1].at);
  return due[0]?.[0] ?? null;
}

/** Sends one checkup to its customer, by text and by email. The team only hears about it when the customer got nothing. */
async function sendToCustomer(env: Env, cardId: string, clientId: string, textDone?: string): Promise<Record<string, unknown>> {
  const [rc] = await sb<(ReportCard & { share_id?: string | null })[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(cardId)}&limit=1`);
  if (!rc?.share_id) return { skipped: "the card or its link is gone" };
  const link = `${reportOrigin(env)}/c/${rc.share_id}`;
  const how: string[] = [];
  let inJobber = "";
  // textDone: the text already went by hand, so only the email is still owed and the text is never sent twice.
  if (textDone) how.push(textDone); else how.push(await sendCheckup(env, cardId, ORIGIN(env)).then((t) => `text: sent to ${t.to}`, (e) => `text: not sent (${(e as Error).message})`));
  try {
    const { gql } = await import("./jobber");
    const { ghlRaw } = await import("./ghl");
    const jc = (await gql<{ client: { firstName: string; jobberWebUri?: string; emails: { address: string; primary: boolean }[]; phones: { number: string; primary: boolean }[] } | null }>(env, "dunzo", `query($id: EncodedId!) { client(id: $id) { firstName jobberWebUri emails { address primary } phones { number primary } } }`, { id: clientId })).client;
    inJobber = jc?.jobberWebUri ?? "";
    const email = (jc?.emails.find((x) => x.primary)?.address ?? jc?.emails[0]?.address ?? "").trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("no email address for this client in Jobber");
    const phone = normalizePhone(jc?.phones.find((x) => x.primary)?.number ?? jc?.phones[0]?.number ?? "");
    const creds = credsFor(env, "dunzo");
    const up = await ghlRaw<{ contact?: { id: string; dnd?: boolean; dndSettings?: Record<string, { status?: string } | undefined> } }>(creds, "POST", "/contacts/upsert", { locationId: creds.locationId, email, ...(phone ? { phone } : {}) });
    if (!up.contact?.id) throw new Error("could not find the contact in GoHighLevel");
    if (emailBlocked(up.contact)) throw new Error("this customer has opted out of email");
    await ghlRaw(creds, "POST", "/conversations/messages", { type: "Email", contactId: up.contact.id, subject: "Your Dunzo Health Report Card", html: checkupEmailHtml(jc?.firstName, link) });
    how.push(`email: sent to ${email}`);
  } catch (e) { how.push(`email: not sent (${(e as Error).message.slice(0, 120)})`); }
  // Written on the card, so anyone can see whether the customer got it and how.
  await sb(env, "PATCH", `report_cards?id=eq.${encodeURIComponent(cardId)}`, { sent: { at: new Date().toISOString(), how } }, "return=minimal").catch(() => undefined);
  const job = rc.project_name ?? "a job";
  if (how.every((x) => /not sent/.test(x))) await emailTeam(env, `The report card for ${job} could not be sent to the customer`, ["The Dunzo Health Report Card could not be texted or emailed to the customer.", ...how.map((x) => "- " + x), "Jobber can still reach them. Email it to them from Jobber, with this link:", link, ...(inJobber ? [`Open them in Jobber: ${inJobber}`] : [])]).catch(() => undefined);
  return { job, sent: how };
}

const clientJobs = async (env: Env, clientId: string): Promise<ClientJob[]> => {
  const { gql } = await import("./jobber");
  return (await gql<{ client: { jobs: { nodes: ClientJob[] } } | null }>(env, "dunzo", `query($id: EncodedId!) { client(id: $id) { jobs(first: 25) { nodes { jobStatus startAt completedAt } } } }`, { id: clientId })).client?.jobs.nodes ?? [];
};

/**
 * Takes one waiting checkup a step forward. Runs by itself every minute, 8am to 8pm in Sacramento. One step a run:
 * a card whose customer's job was just closed is sent; a new card is looked up in Jobber and either sent (no job, or the
 * job is already closed) or left to wait for the close; a card that waited a day and a half is handed to the team.
 * A card is taken off the list before it is sent, so a checkup never goes to a customer twice.
 */
export async function sendCheckupNext(env: Env, wid: number | null, w: Watch): Promise<Record<string, unknown> | null> {
  if ((env as unknown as Record<string, string | undefined>).CARD_AUTOSEND === "off") return null;
  const now = Date.now();
  const list = Object.entries(w.awaiting ?? {});
  if (!list.length) return null;
  if (!checkupHours(env)) return null;
  const drop = (card: string) => putWatch(env, wid, { ...w, awaiting: Object.fromEntries(list.filter(([c]) => c !== card)) });
  const closedNow = list.find(([, a]) => now - ((w.closed ?? {})[a.client] ?? 0) < CLOSED_FOR);
  if (closedNow) { await drop(closedNow[0]); return { why: "the job was closed", ...(await sendToCustomer(env, closedNow[0], closedNow[1].client)) }; }
  // CARD_SEND_RULE "soon": no wait for the job to be closed. The report goes half an hour after the card was read, so the
  // crew has left, and well inside the hour. Off unless the owner switches it on.
  if ((env as unknown as Record<string, string | undefined>).CARD_SEND_RULE === "soon") {
    const due = dueSoon(Object.fromEntries(list), now);
    if (!due) return null;
    await drop(due);
    return { why: "half an hour after the card was read", ...(await sendToCustomer(env, due, (w.awaiting ?? {})[due].client)) };
  }
  const fresh = list.find(([, a]) => !a.wait);
  if (fresh) {
    const state = jobState(await clientJobs(env, fresh[1].client), now);
    if (state === "wait") { await putWatch(env, wid, { ...w, awaiting: { ...(w.awaiting ?? {}), [fresh[0]]: { ...fresh[1], wait: true } } }); return { card: fresh[0], waiting: "for the job to be closed in Jobber" }; }
    await drop(fresh[0]);
    return { why: "no open job for this customer", ...(await sendToCustomer(env, fresh[0], fresh[1].client)) };
  }
  const stale = list.find(([, a]) => now - a.at > CLOSED_FOR);
  if (stale) {
    await drop(stale[0]);
    const [rc] = await sb<(ReportCard & { share_id?: string | null })[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(stale[0])}&limit=1`);
    await emailTeam(env, `The report card for ${rc?.project_name ?? "a job"} has not been sent to the customer`, ["The app was waiting for the job to be closed in Jobber before sending the customer their Dunzo Health Report Card. A day and a half has passed and the job is still open.", rc?.share_id ? `Send them the link yourself, or press Text it to the customer on the card: ${reportOrigin(env)}/c/${rc.share_id}` : ""]).catch(() => undefined);
    return { card: stale[0], gaveUp: true };
  }
  return null;
}

/**
 * What the crew wrote by hand next to a recommendation, when it is words and not just a count. The quote is built from
 * the ticked boxes, so a note like "Missing 1 tile" is not on it: the team is told, so a person can add the line. Pure.
 */
/**
 * For Kristina only, never the customer: what the card took from the crew lead's spoken notes on the job photos, and the
 * notes themselves so she can check them (owner, 2026-12-12). Nothing when no spoken notes were used. Pure.
 */
export function spokenLines(card: unknown): string[] {
  const c = (card ?? {}) as { fromCrewNotes?: string[]; crewNotes?: { by?: string | null; text?: string } | null; fromNotes?: boolean; walks?: { title?: string; url?: string | null; by?: string | null; shared?: boolean }[]; videos?: { by?: string | null; secs?: number | null; at?: string }[] };
  return [...spokenBase(c), ...walkLines(c.walks), ...videoLines(c.videos)];
}
function spokenBase(c: { fromCrewNotes?: string[]; crewNotes?: { by?: string | null; text?: string } | null; fromNotes?: boolean }): string[] {
  const text = (c.crewNotes?.text ?? "").trim();
  const from = c.fromCrewNotes ?? [];
  // A stand in card is already described above; its notes are shown only when one is a long spoken story, not short captions.
  if (!from.length && !(c.fromNotes && text.length > 300)) return [];
  const who = c.crewNotes?.by?.trim() || "the crew";
  const said = text ? [`What ${who} said in CompanyCam (speech to text, so some words may be wrong): "${text.length > 1500 ? text.slice(0, 1497) + "..." : text}"`] : [];
  if (!from.length) return ["The crew's notes on the job photos, for checking:", ...said];
  return [`Filled in or added from ${who}'s spoken notes on the job photos, not the paper card. Check these:`, ...from.map((x) => "- " + x), ...said];
}
/**
 * For Kristina only: the CompanyCam walkthroughs the app looked at for the card (owner, 2026-12-12), each with its name and
 * share link. Only the itemised summary can be read, never the recording's transcript. One that is not shared could not be
 * read at all. Nothing when there were none. Pure.
 */
export function walkLines(walks: { title?: string; url?: string | null; by?: string | null; shared?: boolean }[] | undefined): string[] {
  const ws = (walks ?? []).slice(0, 3);
  if (!ws.length) return [];
  const name = (w: (typeof ws)[number]) => `${w.title ? `"${w.title}"` : "(no title)"}${w.by ? ` by ${w.by}` : ""}`;
  return ["CompanyCam walkthroughs read with the crew's notes (only CompanyCam's itemised summary can be read, not the recording):", ...ws.map((w) => (w.shared && w.url ? `- ${name(w)}: ${w.url}` : `- ${name(w)}: walkthrough not shared, so the app could not read it. Open it in CompanyCam.`))];
}

/**
 * For Kristina only: the crew's CompanyCam videos heard with speech to text for the card (owner, 2026-12-12), who spoke and
 * how long. What was said is in the notes above. Nothing when there were none. Pure.
 */
export function videoLines(videos: { by?: string | null; secs?: number | null; at?: string }[] | undefined): string[] {
  const vs = (videos ?? []).slice(0, 6);
  if (!vs.length) return [];
  const len = (s: number | null | undefined) => (!s ? "" : s >= 90 ? `, ${Math.round(s / 60)} min` : `, ${s} s`);
  const day = (at: string | undefined) => { const t = Date.parse(at ?? ""); return t ? `, ${new Date(t).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric" })}` : ""; };
  return ["CompanyCam videos heard with the crew's notes (speech to text, so some words may be wrong; open them in CompanyCam to check):", ...vs.map((v) => `- Video${v.by ? ` by ${v.by}` : ""}${len(v.secs)}${day(v.at)}`)];
}

export function crewNotes(card: unknown): string[] {
  const recs = (card as { recommendations?: { why?: string | null; area?: string | null }[] } | null)?.recommendations ?? [];
  return recs.filter((r) => /[a-z]{3,}/i.test(r.why ?? "")).map((r) => `The crew wrote "${String(r.why).trim()}"${r.area ? ` under ${r.area}` : ""}. It is not on the quote: add a line if it needs one`);
}

/**
 * When the real card comes in for a job already quoted from photo notes. While that quote is still a draft in Jobber, the
 * real card's quote is written into it (same quote number). Once a person has sent it, it is left alone (kept).
 */
/**
 * Whether a person has changed a draft the app made: a line added, taken off, renamed, or a quantity or price changed.
 * With no record of what the app wrote, it counts as changed, so the app keeps out of it (owner, 2026-12-12). Pure.
 */
export function draftEdited(made: { name: string; quantity: number; unitPrice: number }[] | undefined, now: { name: string; quantity: number; unitPrice: number }[]): boolean {
  if (!made) return true;
  const key = (l: { name: string; quantity: number; unitPrice: number }) => `${l.name.trim().toLowerCase()}|${Number(l.quantity)}|${Math.round(Number(l.unitPrice) * 100)}`;
  const a = made.map(key).sort(), b = now.map(key).sort();
  return a.length !== b.length || a.some((x, i) => x !== b[i]);
}

export async function replaceNotesQuote(env: Env, projectId: string): Promise<{ number: string; kept?: boolean; edited?: boolean; into?: { id: string; quoteNumber: string; jobberWebUri: string }; pick?: { clientId: string; propertyId: string } } | null> {
  const [old] = await sb<{ quote: { id: string; quoteNumber: string; jobberWebUri: string; draft?: { name: string; quantity: number; unitPrice: number }[] } | null }[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(projectId + "-notes")}&select=quote&limit=1`);
  if (!old?.quote) return null;
  const { gql } = await import("./jobber");
  const q = (await gql<{ quote: { quoteStatus: string; client: { id: string } | null; property: { id: string } | null; lineItems: { nodes: { name: string; quantity: number; unitPrice: number }[] } } | null }>(env, "dunzo", `query($id: EncodedId!) { quote(id: $id) { quoteStatus client { id } property { id } lineItems(first: 60) { nodes { name quantity unitPrice } } } }`, { id: old.quote.id })).quote;
  const pick = q?.client && q.property ? { clientId: q.client.id, propertyId: q.property.id } : undefined;
  if (!q || q.quoteStatus === "archived") return { number: old.quote.quoteNumber, pick }; // gone or archived: a new quote is made
  if (q.quoteStatus !== "draft") return { number: old.quote.quoteNumber, kept: true };
  // Kristina has started on the draft: the app does not get involved. The team is told what the paper card says instead.
  if (draftEdited(old.quote.draft, q.lineItems.nodes)) return { number: old.quote.quoteNumber, kept: true, edited: true };
  return { number: old.quote.quoteNumber, pick, into: { id: old.quote.id, quoteNumber: old.quote.quoteNumber, jobberWebUri: old.quote.jobberWebUri } };
}

// ---------- No paper card an hour after the job is closed: the report made from photos goes out (Clark, 2026-12-07) ----------
const NOTES_WAIT = 3600_000; // how long after the job is closed
const NOTES_UNTIL = 72 * 3600_000; // a job closed longer ago than this is left to a person
/** Cards made before the rule only go when the owner names them (see allowNotes). */
const NOTES_RULE_FROM = Date.parse("2026-12-08T08:00:00Z");

/** Whether a customer's job was closed at least an hour ago, and not so long ago that the report would be stale. Pure. */
export function notesDue(jobs: ClientJob[], now: number): boolean {
  return jobs.some((j) => { const t = j.completedAt ? Date.parse(j.completedAt) : NaN; return now - t >= NOTES_WAIT && now - t < NOTES_UNTIL; });
}
/** Which stand in card to look at next: under the rule or named by the owner, and not looked at in the last quarter hour. Pure. */
export function nextNotes(cards: { id: string; created_at: string }[], ok: string[], tried: Record<string, number>, now: number): string | null {
  return cards.filter((c) => Date.parse(c.created_at) >= NOTES_RULE_FROM || ok.includes(c.id)).filter((c) => now - (tried[c.id] ?? 0) >= 15 * 60_000).sort((a, b) => (tried[a.id] ?? 0) - (tried[b.id] ?? 0))[0]?.id ?? null;
}

/** The owner says a stand in card from before the rule should go out under it. */
export async function allowNotes(env: Env, cardId: string): Promise<string[]> {
  const { id, w } = await getWatch(env);
  const notesOk = [...new Set([...(w.notesOk ?? []), cardId])].slice(-40);
  await putWatch(env, id, { ...w, notesOk });
  return notesOk;
}

/**
 * One stand in card a run. It goes to the customer, by text and email, when their job was closed an hour or more ago and
 * the paper card still has not come in. Not sent when the quote made from it is already approved, or outside 8am to 8pm.
 * dryRun says what would happen and sends nothing.
 */
export async function sendNotesNext(env: Env, dryRun = false, only?: string): Promise<Record<string, unknown> | null> {
  const E = env as unknown as Record<string, string | undefined>;
  if (!dryRun && (E.CARD_AUTOSEND === "off" || E.CARD_NOTES_SEND === "off" || !checkupHours(env))) return null;
  const now = Date.now();
  const { id: wid, w } = await getWatch(env);
  type Row = { id: string; project_id: string; project_name: string | null; created_at: string; quote: { id: string; clientId?: string; quoteNumber: string } | null };
  const rows = await sb<Row[]>(env, "GET", `report_cards?id=like.*-notes&sent=is.null&shared=eq.false&status=eq.checked&created_at=gte.${new Date(now - 5 * 86400_000).toISOString()}&select=id,project_id,project_name,created_at,quote&order=created_at.asc&limit=40`);
  const pick = only ?? nextNotes(rows, w.notesOk ?? [], w.notesTried ?? {}, now);
  const rc = rows.find((r) => r.id === pick);
  if (!rc) return only ? { card: only, skipped: "not waiting: already sent or shared" } : null;
  const job = rc.project_name ?? "a job";
  const tried = Object.fromEntries(Object.entries({ ...(w.notesTried ?? {}), [rc.id]: now }).filter(([, at]) => now - at < 6 * 86400_000));
  if (!dryRun) await putWatch(env, wid, { ...w, notesTried: tried }); // written first, so one card never takes every run
  // A card with nothing to quote (all good, or no number to price by) has no quote, and still goes: its customer is found
  // from the card the way the quote would find them (Paul Reynoso and Patrick Daniel, 2026-12-11, never sent before this).
  const clientId = rc.quote?.clientId ?? (await (await import("./cardquote")).cardQuote(env, rc.id, false, ORIGIN(env), { partial: true }).catch(() => null))?.plan.client?.id;
  if (!clientId) return { job, skipped: rc.quote ? "no Jobber client on its quote" : "no quote, and the Jobber client cannot be found for this card" };
  const real = await sb<{ id: string; created_at: string }[]>(env, "GET", `report_cards?project_id=eq.${encodeURIComponent(rc.project_id)}&id=neq.${encodeURIComponent(rc.id)}&select=id,created_at&order=created_at.desc&limit=1`);
  // A paper card from this visit is handled the usual way. One from an earlier visit means they already had their report.
  if (real.length) return { job, skipped: Date.parse(real[0].created_at) > Date.parse(rc.created_at) - 18 * 3600_000 ? "the paper card has come in" : "this job already had its report card on an earlier visit" };
  const { gql } = await import("./jobber");
  const jobsQ = "client(id: $c) { jobs(first: 25) { nodes { jobStatus startAt completedAt } } }";
  const d = rc.quote
    ? await gql<{ quote: { quoteStatus: string } | null; client: { jobs: { nodes: ClientJob[] } } | null }>(env, "dunzo", `query($q: EncodedId!, $c: EncodedId!) { quote(id: $q) { quoteStatus } ${jobsQ} }`, { q: rc.quote.id, c: clientId })
    : { quote: null, ...(await gql<{ client: { jobs: { nodes: ClientJob[] } } | null }>(env, "dunzo", `query($c: EncodedId!) { ${jobsQ} }`, { c: clientId })) };
  const status = (d.quote?.quoteStatus ?? "").toLowerCase();
  if (/approved|converted/.test(status)) {
    // The customer has already said yes to the quote, so the report is no use to them now. Written down so it is not looked at again.
    if (!dryRun) await sb(env, "PATCH", `report_cards?id=eq.${encodeURIComponent(rc.id)}`, { sent: { at: new Date().toISOString(), how: ["not sent: the quote was already approved"] } }, "return=minimal");
    return { job, skipped: "the quote was already approved" };
  }
  if (!notesDue(d.client?.jobs.nodes ?? [], now)) return { job, waiting: "for the job to be closed in Jobber for an hour" };
  if (dryRun) return { job, would: "send", quote: rc.quote?.quoteNumber ?? "none (nothing to quote)", quoteStatus: status };
  await (await import("./cardquote")).shareCard(env, rc.id, true);
  return { why: "no paper card an hour after the job was closed", ...(await sendToCustomer(env, rc.id, clientId)) };
}

/**
 * The paper card came in after the report made from photos had gone to the customer. The link they were sent now opens
 * the real card. Nothing more is sent. True when the link was taken over.
 */
export async function takeOverLink(env: Env, projectId: string, realId: string): Promise<boolean> {
  const standIn = projectId + "-notes";
  if (realId === standIn) return false;
  const [old] = await sb<{ shared: boolean; share_id: string | null; sent: { at: string; how: string[] } | null }[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(standIn)}&select=shared,share_id,sent&limit=1`);
  if (!old?.shared || !old.share_id) return false;
  // The link can only sit on one card, so it comes off the stand in first.
  await sb(env, "PATCH", `report_cards?id=eq.${encodeURIComponent(standIn)}`, { shared: false, share_id: null }, "return=minimal");
  await sb(env, "PATCH", `report_cards?id=eq.${encodeURIComponent(realId)}`, { shared: true, share_id: old.share_id, sent: old.sent ? { ...old.sent, how: [...old.sent.how, "updated: the paper card came in later, on the same link"] } : null }, "return=minimal");
  return true;
}

/** Puts a card in line to go to its customer, under the usual rules and hours. */
export async function awaitCard(env: Env, cardId: string, clientId: string): Promise<void> {
  const { id, w } = await getWatch(env);
  await putWatch(env, id, { ...w, awaiting: { ...(w.awaiting ?? {}), [cardId]: { client: clientId, at: Date.now() } } });
}

/** Puts a card in line to be quoted. Used when a person approves a card that was being held. */
export async function queueCard(env: Env, cardId: string): Promise<void> {
  const { id, w } = await getWatch(env);
  await putWatch(env, id, { ...w, queue: [...new Set([...(w.queue ?? []), cardId])].slice(-30) });
}

/** Sends one held report card to its customer now, by text and email, when the owner asks for that one. Taken off the list first, so it never goes twice. */
export async function sendHeld(env: Env, cardId: string, clientId?: string, textDone?: string): Promise<Record<string, unknown>> {
  const { id, w } = await getWatch(env);
  const held = (w.awaiting ?? {})[cardId] ?? (clientId ? { client: clientId } : undefined);
  if (!held) throw new Error("That card is not waiting to be sent.");
  await putWatch(env, id, { ...w, awaiting: Object.fromEntries(Object.entries(w.awaiting ?? {}).filter(([c]) => c !== cardId)) });
  return { why: "sent by hand", ...(await sendToCustomer(env, cardId, held.client, textDone)) };
}

/** What is waiting to go to customers, and what would happen to one card right now. Sends nothing. */
export async function closedLook(env: Env, card?: string): Promise<Record<string, unknown>> {
  const { w } = await getWatch(env);
  const out: Record<string, unknown> = { awaiting: w.awaiting ?? {}, closed: w.closed ?? {} };
  if (!card) return out;
  const { cardQuote } = await import("./cardquote");
  const client = (await cardQuote(env, card, false, ORIGIN(env), { partial: true }).catch(() => null))?.plan.client;
  if (!client) return { ...out, card, problem: "the Jobber client cannot be found for this card" };
  const jobs = await clientJobs(env, client.id);
  return { ...out, card, client: client.name, jobs, would: now_state(jobs, w, client.id), text: await sendCheckup(env, card, ORIGIN(env), true).catch((e) => ({ notSent: (e as Error).message })) };
}
const now_state = (jobs: ClientJob[], w: Watch, client: string) => (Date.now() - ((w.closed ?? {})[client] ?? 0) < CLOSED_FOR ? "send: the job was closed" : jobState(jobs, Date.now()) === "send" ? "send: no open job, or a job closed recently" : "wait for the job to be closed");

/** A quote was just made with photos for its lines: they are put on the lines on a later minute, once Jobber has the files. */
export async function queueLinePhotos(env: Env, cardId: string): Promise<void> {
  const { id, w } = await getWatch(env);
  await putWatch(env, id, { ...w, linePhotos: { ...(w.linePhotos ?? {}), [cardId]: Date.now() } });
}
