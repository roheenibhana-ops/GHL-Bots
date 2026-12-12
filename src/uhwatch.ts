// Live complaint watch (owner, 2026-12-12: "when a new complaint is spotted like James ... Kristina gets the email to notify
// her and it gets assigned to her. You need to know a new complaint happened.")
//
// The full scan on the Unhappy customers page only finds what was there when someone pressed Read now. This watches every
// new customer message as it arrives and puts a new complaint on the page the same hour:
//  - GoHighLevel texts to either company: the inbound message webhook (`/webhooks/capture`, and the old `/webhooks/ghl`)
//    queues the message after a cheap check in code (TROUBLE, not a STOP, not a bare ok or thanks). The webhook stays fast.
//  - Quo texts: the flow watcher already writes each one down (flow_runs, flow `quo_in`). Read from there, never from Quo.
//  - Quo calls and voicemails: the call marker already writes each one down with Quo's summary and the voicemail
//    (call_grades). Read from there too. No new poll of Quo or GoHighLevel.
// On minutes ending 2 the cron reads one or two queued messages: the customer's recent conversation (convFor, the same read
// as the page's Check messages now) and the same reader, rules and grades as the full scan. A complaint is saved as a finding
// (kind `uhfound`, which a new full scan does not clear), joined to the customer already on the list, reopened if they were
// resolved, given to UNHAPPY_ASSIGN (Kristina) when nobody has them, and Kristina is emailed (UNHAPPY_EMAILS), once.
// Internal only: nothing here texts, calls or emails a customer, and nothing is changed in GoHighLevel, Quo or Jobber.
import type { Account, Env } from "./types";
import { sb } from "./db";
import { isStopMessage, normalizePhone } from "./safety";
import { pacDay } from "./quo";
import {
  ASSIGNEES, TROUBLE, byCustomer, changeMark, convFor, isResolved, loadAll, marksMap, nameFor, pushLog, readBatch, refreshCost, saveLatest, summarize, convLatest,
  type ConvMsg, type Finding, type Grade, type Mark,
} from "./complaints";

const E = (env: Env) => env as unknown as Record<string, string | undefined>;
const digits = (p?: string | null) => String(p ?? "").replace(/\D/g, "").slice(-10);
const NAME: Record<Account, string> = { dunzo: "Dunzo Gutters", lights: "Santa's Lights" };
export const UW_KIND = "uhwatch";
export const UW_FOUND = "uhfound";
export const UW_STATE = "uwstate";
/** The New badge on a customer found by the watch shows this long. */
export const NEW_HOURS = 48;

export type UwSource = "ghl" | "texts" | "calls";
/** One queued customer message (library kind `uhwatch`). */
export interface UwItem {
  key: string; source: UwSource; account: Account | "unknown"; contactId?: string; phone?: string; name?: string;
  text: string; at: string; status: "queued" | "reading" | "done" | "skipped"; result?: string; doneAt?: string;
  /** Claimed by a run (status `reading`): when, and how many runs have tried it. */
  claimedAt?: string; tries?: number;
}
export interface UwState { cursor?: { quo?: string; calls?: string }; lastFoundAt?: string; lastFoundName?: string; emailed?: string[]; checked?: number; found?: number; users?: Record<string, string> }
/** A queued message older than this is left to the next full scan (not read, not harvested). */
export const STALE_MS = 3 * 86_400_000;
/** A message claimed by a run that stopped before finishing it (the call limit) is tried once more after this long. */
export const STUCK_MS = 30 * 60_000;

// ---------- Settings ----------
/** UNHAPPY_WATCH: on (default) or off. Off: nothing is queued, read or emailed. */
export const watchOn = (env: Env): boolean => (E(env).UNHAPPY_WATCH ?? "on") !== "off";
export const ASSIGN_DEFAULT = "Kristina";
/** UNHAPPY_ASSIGN: who a new complaint goes to when nobody has the customer (one of ASSIGNEES, else Kristina). Pure. */
export function assignDefault(env: Env): string {
  const v = String(E(env).UNHAPPY_ASSIGN ?? "").trim().toLowerCase();
  return (ASSIGNEES as readonly string[]).find((a) => a.toLowerCase() === v) ?? ASSIGN_DEFAULT;
}
const EMAIL_OK = /^[^@\s,]+@[^@\s,]+\.[^@\s,]+$/;
export const EMAILS_DEFAULT = "Kristina@thepartridgestandard.com";
/** UNHAPPY_EMAILS, else QUOTE_DRAFT_EMAILS (Kristina's address), else Kristina. Staff addresses only. Pure. */
export function uwRecipients(env: Env): string[] {
  for (const v of [E(env).UNHAPPY_EMAILS, E(env).QUOTE_DRAFT_EMAILS, EMAILS_DEFAULT]) {
    const l = String(v ?? "").split(",").map((x) => x.trim()).filter((x) => EMAIL_OK.test(x));
    if (l.length) return [...new Set(l)];
  }
  return [EMAILS_DEFAULT];
}

// ---------- The cheap first check, in code ----------
const BARE = /^\s*(ok(ay)?|k|kk|thanks?( you)?( so much)?|thank you|thx|ty|great|perfect|sounds good|cool|yes|yep|no|nope|👍)[.!\s]*$/i;
const REACTION = /^(liked|loved|laughed at|emphasized|disliked|questioned) [“"]/i;
/**
 * Is this customer message worth a closer read? Not empty, not a STOP, not a bare ok or thanks or a tapback, not the
 * picture-only placeholder, and it sounds like trouble (TROUBLE, the same wide sieve as the full scan). Pure.
 */
export function uwGate(text: string | null | undefined): boolean {
  const t = String(text ?? "").trim();
  if (!t || t === "[sent a photo or attachment]" || t.toLowerCase() === "null") return false;
  if (isStopMessage(t) || BARE.test(t) || REACTION.test(t)) return false;
  return TROUBLE.test(t);
}
/**
 * Whether a GoHighLevel webhook is a customer's text (SMS, MMS, WhatsApp, chat), not an email, a call or an activity. A
 * team member's email reply or forward of the watch's own email must never come back as a complaint. Unknown type: a
 * text (the inbound message webhook for SMS does not always say). Pure.
 */
export function textLike(p: { messageType?: unknown; type?: unknown; message?: { type?: unknown; messageType?: unknown } }): boolean {
  for (const v of [p.messageType, p.message?.messageType, p.message?.type, p.type]) {
    if (v === undefined || v === null || v === "") continue;
    // GoHighLevel's numbered types: 1 a call, 3 an email.
    if (typeof v === "number") { if (v === 1 || v === 3) return false; continue; }
    if (/EMAIL|CALL|VOICEMAIL|IVR|ACTIVITY/i.test(String(v))) return false;
  }
  return true;
}
/** A short stable hash, for keys. Pure. */
export function hashOf(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
/** The key a message is queued (and emailed) under: one per message. Pure. */
export const uwKey = (source: UwSource, account: string, who: string, idOrText: string, day: string): string =>
  `${source}:${account}:${who}:${source === "ghl" ? hashOf(idOrText.trim().toLowerCase()) + ":" + day : idOrText}`;

/**
 * Which queued messages to read now: the oldest first, at most `n`. A second message with the same key (the webhook
 * delivered twice) is a duplicate; a message more than 3 days old is stale (the next full scan has it). A message a run
 * claimed (`reading`) but never finished (that run hit the call limit) is tried once more after STUCK_MS; after a second
 * such stop it is set aside (`stuck`). Pure.
 */
export function pickQueue<T extends { id: number; body: UwItem }>(rows: T[], now: number, n: number): { picks: T[]; dups: T[]; stale: T[]; stuck: T[] } {
  const seen = new Set<string>();
  const picks: T[] = [], dups: T[] = [], stale: T[] = [], stuck: T[] = [];
  for (const r of [...rows].sort((a, b) => a.body.at.localeCompare(b.body.at) || a.id - b.id)) {
    const st = r.body.status;
    if (st === "reading") {
      if (now - (Date.parse(r.body.claimedAt ?? "") || now) < STUCK_MS) { seen.add(r.body.key); continue; }
      if ((r.body.tries ?? 1) >= 2) { stuck.push(r); continue; }
    } else if (st !== "queued") continue;
    if (seen.has(r.body.key)) { dups.push(r); continue; }
    seen.add(r.body.key);
    if (now - (Date.parse(r.body.at) || now) > STALE_MS) { stale.push(r); continue; }
    if (picks.length < n) picks.push(r);
  }
  return { picks, dups, stale, stuck };
}

// ---------- Joining the list ----------
type Cust = ReturnType<typeof byCustomer>[number];
/**
 * The customer line a new complaint joins: the one with this phone, else the one with this GoHighLevel contact among its
 * issues, else a new line keyed the way the full scan keys it (phone, else contact). Pure.
 */
export function matchCk(customers: { ck: string; phone?: string; ghlId?: string; issues?: { phone?: string; ghlId?: string }[] }[], who: { phone?: string; ghlId?: string }): { ck: string; exists: boolean } {
  const d = digits(who.phone);
  if (d) {
    const c = customers.find((x) => x.ck === "p" + d || digits(x.phone) === d || (x.issues ?? []).some((i) => digits(i.phone) === d));
    if (c) return { ck: c.ck, exists: true };
  }
  if (who.ghlId) {
    const c = customers.find((x) => x.ck === "g" + who.ghlId || x.ghlId === who.ghlId || (x.issues ?? []).some((i) => i.ghlId === who.ghlId));
    if (c) return { ck: c.ck, exists: true };
  }
  return { ck: d ? "p" + d : who.ghlId ? "g" + who.ghlId : "n" + hashOf(String(who.phone ?? "")), exists: false };
}

export type UwKind = "new" | "reopened" | "again";
/** Whether a complaint the watch found is saved as a finding: always for a new or reopened one, and for a customer who wrote again only when none of their issues is from that day. Pure. */
export const saveFinding = (kind: UwKind, issues: { when?: string | null }[], day: string): boolean => kind !== "again" || !issues.some((i) => (i.when ?? "") === day);
const SOURCE_LABEL: Record<UwSource, string> = { ghl: "a GoHighLevel text", texts: "a Quo text", calls: "a Quo call" };
/** "Dec 12" for a YYYY-MM-DD day. Pure. */
export function dayLabel(day: string): string {
  const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const [, mo, d] = day.split("-").map(Number);
  return mo && d ? `${M[mo - 1]} ${d}` : day;
}
/**
 * What a complaint found by the watch does to the customer's marks. A customer still open who wrote again stays as they
 * are ("again": no new finding, the New message flag and an email). A resolved customer is opened again with "Reopened: new
 * complaint on <date>". A new or reopened one gets "Found automatically from <source> on <date>". Whoever has the customer
 * keeps them; nobody: they go to `assignTo`. Pure.
 */
export function planFound(prev: Mark | undefined, o: { exists: boolean; open: boolean; source: UwSource; day: string; assignTo: string; now: string }): { kind: UwKind; mark: Mark } {
  const m: Mark = { ...(prev ?? {}) };
  // A resolved mark counts whether or not the customer's line is on the list right now: marks outlive the line (a rescan
  // that did not find them again, or one running now, which clears the scan's findings), and a new complaint must not stay
  // hidden under an old "resolved".
  const marked = typeof prev?.resolved === "boolean" ? prev.resolved : prev?.fixed === true;
  const resolved = marked || (o.exists && isResolved(prev, o.open));
  const kind: UwKind = resolved ? "reopened" : !o.exists ? "new" : "again";
  const who = "App";
  if (kind === "reopened") {
    m.resolved = false; m.fixed = false; delete m.resolvedAt; delete m.resolvedBy;
    m.log = pushLog(m.log, { at: o.now, who, text: `Reopened: new complaint on ${dayLabel(o.day)}`, auto: true });
  }
  if (kind !== "again") m.log = pushLog(m.log, { at: o.now, who, text: `Found automatically from ${SOURCE_LABEL[o.source]} on ${dayLabel(o.day)}`, auto: true });
  else m.log = pushLog(m.log, { at: o.now, who, text: `Wrote again upset (${SOURCE_LABEL[o.source]}, ${dayLabel(o.day)})`, auto: true });
  if (!m.assignee) {
    const to = (ASSIGNEES as readonly string[]).find((a) => a.toLowerCase() === o.assignTo.toLowerCase()) ?? ASSIGN_DEFAULT;
    m.assignee = to; m.assignedAt = o.now;
    m.log = pushLog(m.log, { at: o.now, who, text: `Assigned to ${to}`, auto: true });
  }
  m.at = o.now;
  return { kind, mark: m };
}

/**
 * The key one email goes under: a new or reopened complaint once per message, a customer writing again once a day (Pacific).
 * Already in `emailed`: no email. Pure.
 */
export const emailKey = (kind: UwKind, ck: string, msgKey: string, day: string): string => (kind === "again" ? `again:${ck}:${day}` : `new:${msgKey}`);
/**
 * Every key one email covers. A new or reopened complaint also covers "wrote again" for that customer that day, so a
 * complaint sent as two or three texts is one email, not two. Pure.
 */
export const emailKeys = (kind: UwKind, ck: string, msgKey: string, day: string): string[] =>
  kind === "again" ? [emailKey(kind, ck, msgKey, day)] : [emailKey(kind, ck, msgKey, day), emailKey("again", ck, msgKey, day)];
export const emailDue = (emailed: string[] | undefined, key: string): boolean => !(emailed ?? []).includes(key);

/** The team email: who, what happened, their words, what was already said back, ideas, and the page. Never to a customer. Pure. */
export function uwEmail(x: { kind: UwKind; name?: string; company: Account | "unknown"; phone?: string; grade: Grade; what: string; how?: string; quote?: string; text: string; source: UwSource; day: string; assignee?: string; fix: string[]; reply?: string; origin: string }): { subject: string; lines: string[] } {
  const co = x.company === "unknown" ? "company not clear" : NAME[x.company];
  const name = x.name?.trim() || (x.phone ? fmtPhone(x.phone) : "A customer");
  const subject = `${x.kind === "again" ? "Unhappy customer wrote again" : "New unhappy customer"}: ${name} (${co})`;
  const words = (x.quote || x.text).replace(/\s+/g, " ").trim();
  const lines = [
    `${x.kind === "again" ? "A customer already on the Unhappy customers list wrote again, still upset." : x.kind === "reopened" ? "A customer who was marked resolved has a new complaint, so they are open again." : "The app spotted a new complaint."}`,
    `Who: ${name}, ${co}${x.phone ? `, ${fmtPhone(x.phone)}` : ""}`,
    `Grade ${x.grade}: ${x.what}`,
    ...(x.how ? [`Where it stands: ${x.how}`] : []),
    `Their words: "${words.length > 240 ? words.slice(0, 239) + "…" : words}"`,
    `Came in by ${SOURCE_LABEL[x.source]} on ${dayLabel(x.day)}.`,
    x.reply ?? "Nobody has replied to them yet.",
    `Assigned to ${x.assignee || "nobody yet"}.`,
    ...(x.fix.length ? ["Ideas to make it right:", ...x.fix.map((f) => `- ${f}`)] : []),
    `Open the Unhappy customers page: ${x.origin}/dashboard#unhappy`,
    "For the team only. Nothing here was sent to the customer.",
  ];
  return { subject, lines };
}
function fmtPhone(p: string): string { const d = digits(p); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)} ${d.slice(6)}` : p; }

/** What was already said back to them after their message: the first reply in the conversation, or ours still waiting. Pure. */
export function replyLine(msgs: ConvMsg[], afterIso: string, waiting?: { body: string; status: string } | null): string | undefined {
  const r = msgs.filter((m) => m.dir === "out" && m.at > afterIso && m.text.trim()).sort((a, b) => a.at.localeCompare(b.at))[0];
  if (r) return `${r.who === "Automated" ? "A bot already replied" : `${r.who} already replied`} (${r.via}): "${summarize(r, 200).text}"`;
  if (waiting) return `A bot reply is ${waiting.status === "pending_approval" ? "waiting on Approvals" : waiting.status === "queued_hours" ? "waiting for sending hours" : "about to go"}: "${waiting.body.replace(/\s+/g, " ").slice(0, 200)}"`;
  return undefined;
}

/** The conversation as the reader sees it: oldest first, the last 20, the new message marked NEW. Pure. */
export function watchBlock(msgs: ConvMsg[], trigger: { text: string; at: string; via?: ConvMsg["via"] }, company: Account | "unknown"): string {
  const list = [...msgs].filter((m) => m.text.trim()).sort((a, b) => a.at.localeCompare(b.at));
  const norm = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();
  let idx = list.findIndex((m) => m.dir === "in" && norm(m.text) === norm(trigger.text));
  if (idx < 0) { list.push({ at: trigger.at, dir: "in", who: "Customer", via: trigger.via ?? "GoHighLevel", text: trigger.text }); list.sort((a, b) => a.at.localeCompare(b.at)); idx = list.findIndex((m) => m.text === trigger.text && m.dir === "in"); }
  const start = Math.max(0, list.length - 20);
  const lines = list.slice(start).map((m, i) => `${i + start === idx ? "NEW " : ""}${(pacDay(m.at) || m.at.slice(0, 10))} ${m.dir === "in" ? "CUSTOMER" : m.who === "Automated" ? "AUTOMATED" : `TEAM (${m.who})`} [${m.via}]: ${m.text.replace(/\s+/g, " ").slice(0, 400)}`);
  if (idx < start) lines.unshift(`NEW ${pacDay(trigger.at)} CUSTOMER [${trigger.via ?? "GoHighLevel"}]: ${trigger.text.replace(/\s+/g, " ").slice(0, 400)}`);
  return `[C1 | ${company === "dunzo" ? "DUNZO GUTTERS" : company === "lights" ? "SANTA'S LIGHTS" : "COMPANY UNKNOWN"}]\n${lines.join("\n")}`;
}
export const WATCH_LABEL = "ONE CUSTOMER, CHECKED AS THEIR MESSAGE CAME IN. The line starting NEW just arrived. Report this customer (ref C1) only if the NEW message, read with what came before, shows they are complaining or unhappy NOW about the companies' own work, service, crew, scheduling, billing or communication. An old complaint that was already put right, or a new customer describing their own gutter or lighting problem to get a quote, is not one. Use the date of the NEW line for when. If not, reply {\"found\":[]}.";

// ---------- Queueing ----------
async function queueItems(env: Env, items: UwItem[]): Promise<number> {
  if (!items.length) return 0;
  const keys = [...new Set(items.map((i) => i.key))];
  const have = await sb<{ body: { key: string } }[]>(env, "GET", `library?kind=eq.${UW_KIND}&body->>key=in.(${keys.map((k) => `"${encodeURIComponent(k)}"`).join(",")})&select=body&limit=${keys.length + 5}`);
  const got = new Set(have.map((h) => h.body.key));
  const add = items.filter((i, n) => !got.has(i.key) && items.findIndex((j) => j.key === i.key) === n);
  if (add.length) await sb(env, "POST", "library", add.map((i) => ({ company: i.account === "unknown" ? "all" : i.account, kind: UW_KIND, body: i })), "return=minimal");
  return add.length;
}

/**
 * From the GoHighLevel inbound message webhook, after GoHighLevel has its answer (ctx.waitUntil). Two database calls at
 * most, and only for a message that passes the check in code. Returns whether it was queued.
 */
export async function uwFromWebhook(env: Env, p: { contactId?: string; contact_id?: string; locationId?: string; location?: { id?: string }; body?: string; message?: { body?: string; type?: unknown; messageType?: unknown }; messageType?: unknown; type?: unknown; direction?: string; phone?: string; firstName?: string; full_name?: string; messageId?: string }, now = Date.now()): Promise<boolean> {
  if (!watchOn(env) || !textLike(p)) return false;
  const body = String(p.body ?? p.message?.body ?? "");
  const contactId = String(p.contactId ?? p.contact_id ?? "");
  if (p.direction === "outbound" || !contactId || !uwGate(body)) return false;
  const loc = String(p.locationId ?? p.location?.id ?? "");
  const account: Account = loc === env.GHL_LOCATION_DUNZO ? "dunzo" : "lights";
  const at = new Date(now).toISOString();
  const item: UwItem = { key: uwKey("ghl", account, contactId, p.messageId || body, pacDay(at)), source: "ghl", account, contactId, phone: normalizePhone(p.phone) ?? undefined, name: (p.full_name || p.firstName || "").trim() || undefined, text: body.slice(0, 1500), at, status: "queued" };
  return (await queueItems(env, [item])) > 0;
}

/** Quo texts the flow watcher wrote down (flow_runs, quo_in) and calls the call marker wrote down (call_grades). Pure. */
export function harvestItems(texts: { account: string; created_at: string; plan?: { data?: { id?: string; text?: string; other?: string; createdAt?: string } } }[], calls: { id: string; at: string; phone: string | null; line: string | null; about: string | null; direction?: string; body?: Record<string, unknown> }[], team: string[], lineOf: (c: { about: string | null; line: string | null }) => Account | "unknown"): UwItem[] {
  const out: UwItem[] = [];
  const isTeam = (p?: string | null) => !!p && team.some((t) => digits(t) === digits(p));
  for (const t of texts) {
    const d = t.plan?.data ?? {};
    if (!d.id || !uwGate(d.text) || isTeam(d.other)) continue;
    const a = t.account === "dunzo" || t.account === "lights" ? t.account : "unknown";
    out.push({ key: uwKey("texts", a, digits(d.other), d.id, ""), source: "texts", account: a, phone: normalizePhone(d.other) ?? d.other, text: String(d.text).slice(0, 1500), at: d.createdAt || t.created_at, status: "queued" });
  }
  for (const c of calls) {
    const b = c.body ?? {};
    const said = [b.voicemail ? `Voicemail: ${b.voicemail}` : "", b.quoSummary, b.summary].filter((x) => typeof x === "string" && x.trim()).join(" ");
    // Only calls the customer made (voicemails and missed calls among them): the team calling out to say sorry is not a complaint.
    if (c.direction !== "incoming" || !c.phone || isTeam(c.phone) || !uwGate(said)) continue;
    const a = lineOf(c);
    out.push({ key: uwKey("calls", a, digits(c.phone), c.id, ""), source: "calls", account: a, phone: normalizePhone(c.phone) ?? c.phone, text: said.slice(0, 1500), at: c.at, status: "queued" });
  }
  return out;
}

async function stateRow(env: Env): Promise<{ id: number | null; s: UwState }> {
  const [r] = await sb<{ id: number; body: UwState }[]>(env, "GET", `library?kind=eq.${UW_STATE}&select=id,body&order=id.desc&limit=1`);
  return r ? { id: r.id, s: r.body ?? {} } : { id: null, s: {} };
}
async function saveState(env: Env, id: number | null, s: UwState): Promise<number | null> {
  if (id) { await sb(env, "PATCH", `library?id=eq.${id}`, { body: s }, "return=minimal"); return id; }
  return (await sb<{ id: number }[]>(env, "POST", "library", { company: "all", kind: UW_STATE, body: s }, "return=representation"))[0]?.id ?? null;
}

/** For the page: on or off, and when the last complaint was found. One database read. */
export async function watchStatus(env: Env): Promise<{ on: boolean; lastFoundAt: string | null; lastFoundName: string | null }> {
  const { s } = await stateRow(env).catch(() => ({ s: {} as UwState }));
  return { on: watchOn(env), lastFoundAt: s.lastFoundAt ?? null, lastFoundName: s.lastFoundName ?? null };
}

// ---------- The cron step ----------
/** Minutes ending 2 (UTC): clear of the page's conversation reads (4), Rivet (9), Tinsel (5, 7), Kip (6) and the calendars (8). */
export const uwSlot = (minute: number) => minute % 10 === 2;
export const UW_MAX = 2;
/** Outside calls for the messages read in one run (refreshCost, the reader, the writes, the email), on top of about 5 to 7 database calls before them. */
export const UW_BUDGET = 20;
/** Where the harvest starts: the saved cursor, never more than 3 days back (older messages are the full scan's). Pure. */
export function clampCursor(cursor: string | undefined, now: number, firstLook: string): string {
  const floor = new Date(now - STALE_MS).toISOString();
  const c = cursor ?? firstLook;
  return (Date.parse(c) || 0) < Date.parse(floor) ? floor : c;
}

/**
 * Cron, minutes ending 2: picks up new Quo texts and calls written down since the last look, then reads up to UW_MAX queued
 * messages within UW_BUDGET. Returns true when it read anyone or wrote to the queue (the rest of the minute chain then
 * waits a minute, so the steps after it never start short of calls).
 */
export async function uwTick(env: Env, now = Date.now(), o: { force?: boolean } = {}): Promise<boolean | Record<string, unknown>> {
  if (!watchOn(env)) return o.force ? { off: true } : false;
  const minute = new Date(now).getUTCMinutes();
  if (!o.force && !uwSlot(minute)) return false;
  const st = await stateRow(env);
  const s = st.s;
  const out: Record<string, unknown> = {};
  let wrote = false;
  // 1. New Quo texts and calls, from what the app already wrote down. The first look starts 30 minutes back, and never more
  //    than 3 days back (the watch switched on again after a long time off would otherwise fill the queue with old messages).
  const first = new Date(now - 30 * 60_000).toISOString();
  const cur = { quo: clampCursor(s.cursor?.quo, now, first), calls: clampCursor(s.cursor?.calls, now, first) };
  try {
    const texts = await sb<{ account: string; created_at: string; plan?: { data?: { id?: string; text?: string; other?: string; createdAt?: string } } }[]>(env, "GET", `flow_runs?flow=eq.quo_in&created_at=gt.${encodeURIComponent(cur.quo)}&select=account,created_at,plan&order=created_at.asc&limit=60`);
    const calls = await sb<{ id: string; at: string; phone: string | null; line: string | null; about: string | null; direction: string; body?: Record<string, unknown>; created_at: string }[]>(env, "GET", `call_grades?created_at=gt.${encodeURIComponent(cur.calls)}&select=id,at,phone,line,about,direction,body,created_at&order=created_at.asc&limit=60`);
    const { teamPhones } = await import("./checkin");
    const { companyOf: callCompany } = await import("./callgrade");
    const items = harvestItems(texts, calls, teamPhones(env), (c) => callCompany(c));
    out.queued = await queueItems(env, items);
    if (out.queued) wrote = true;
    const next = { quo: texts.at(-1)?.created_at ?? cur.quo, calls: calls.at(-1)?.created_at ?? cur.calls };
    if (next.quo !== s.cursor?.quo || next.calls !== s.cursor?.calls) { s.cursor = next; st.id = await saveState(env, st.id, s); }
  } catch (e) { out.harvestError = (e as Error).message.slice(0, 160); }
  // 2. Messages left more than 3 days are the full scan's: cleared in one call, once an hour (they are never read, below).
  const staleBefore = new Date(now - STALE_MS).toISOString();
  if (o.force || minute < 10) {
    await sb(env, "DELETE", `library?kind=eq.${UW_KIND}&body->>status=in.(queued,reading)&body->>at=lt.${encodeURIComponent(staleBefore)}`, undefined, "return=minimal").catch(() => undefined);
  }
  // 3. The queue: only messages from the last 3 days, so old ones can never hold new complaints back.
  const rows = await sb<{ id: number; body: UwItem }[]>(env, "GET", `library?kind=eq.${UW_KIND}&body->>status=in.(queued,reading)&body->>at=gt.${encodeURIComponent(staleBefore)}&select=id,body&order=id.asc&limit=30`);
  const { picks, dups, stale, stuck } = pickQueue(rows, now, UW_MAX);
  // At most 4 a run, so a backlog never eats the call limit.
  const skips = [...dups.map((r) => [r, "skipped", "duplicate"] as const), ...stale.map((r) => [r, "skipped", "more than 3 days old"] as const), ...stuck.map((r) => [r, "done", "failed: the run stopped twice while reading it"] as const)];
  for (const [r, status, why] of skips.slice(0, 4)) { await finish(env, r.id, r.body, status, why).catch(() => undefined); wrote = true; }
  if (!picks.length) return o.force ? { ...out, read: 0 } : wrote;
  let ctx: Ctx | null = null;
  let used = 0;
  const done: string[] = [];
  for (const r of picks) {
    const cost = refreshCost({ company: r.body.account, phone: r.body.phone }) + 7 + 2 * uwRecipients(env).length;
    if (done.length && used + cost > UW_BUDGET) break;
    // Claimed first, so a second run (the button pressed while the cron runs) never reads, or emails about, the same message.
    const body = await claim(env, r.id, r.body, now);
    if (!body) continue;
    used += cost;
    ctx = ctx ?? (await loadCtx(env, s));
    const res = await readOne(env, r.id, body, ctx, s, now).catch(async (e) => { const why = `failed: ${(e as Error).message.slice(0, 160)}`; await finish(env, r.id, body, "done", why).catch(() => undefined); return why; });
    done.push(res);
    if (/^complaint/.test(res)) break; // one email a run
  }
  if (!done.length) return o.force ? { ...out, read: 0 } : wrote;
  // Read again before writing, so a webhook's or another run's change to the state is not lost.
  const fresh = await stateRow(env);
  await saveState(env, fresh.id ?? st.id, { ...fresh.s, cursor: s.cursor ?? fresh.s.cursor, checked: (fresh.s.checked ?? 0) + done.length, found: (fresh.s.found ?? 0) + done.filter((d) => /^complaint/.test(d)).length, lastFoundAt: s.lastFoundAt ?? fresh.s.lastFoundAt, lastFoundName: s.lastFoundName ?? fresh.s.lastFoundName, users: s.users ?? fresh.s.users, emailed: [...new Set([...(fresh.s.emailed ?? []), ...(s.emailed ?? [])])].slice(-300) });
  return o.force ? { ...out, read: done } : true;
}

/** Takes a queued (or stuck) message for this run: a conditional update that only one run can win. Null: another run has it. */
async function claim(env: Env, id: number, b: UwItem, now: number): Promise<UwItem | null> {
  const body: UwItem = { ...b, status: "reading", claimedAt: new Date(now).toISOString(), tries: (b.tries ?? 0) + 1 };
  const cond = b.status === "reading" ? `&body->>status=eq.reading&body->>claimedAt=eq.${encodeURIComponent(b.claimedAt ?? "")}` : "&body->>status=eq.queued";
  const got = await sb<{ id: number }[]>(env, "PATCH", `library?id=eq.${id}${cond}`, { body }, "return=representation").catch(() => []);
  return got.length ? body : null;
}

/**
 * Takes the email for these keys before it is sent ("claimed before it is sent", as Sam's and Tyler's texts are): the keys
 * are saved in the state first, so a run that stops after the email went, or a second run, never sends it again. False:
 * already taken.
 */
async function claimEmail(env: Env, s: UwState, keys: string[]): Promise<boolean> {
  const fresh = await stateRow(env);
  if (!emailDue(fresh.s.emailed, keys[0]) || !emailDue(s.emailed, keys[0])) return false;
  const emailed = [...new Set([...(fresh.s.emailed ?? []), ...(s.emailed ?? []), ...keys])].slice(-300);
  await saveState(env, fresh.id, { ...fresh.s, emailed });
  s.emailed = emailed;
  return true;
}

async function finish(env: Env, id: number, b: UwItem, status: UwItem["status"], result: string): Promise<void> {
  await sb(env, "PATCH", `library?id=eq.${id}`, { body: { ...b, status, result: result.slice(0, 300), doneAt: new Date().toISOString() } }, "return=minimal");
}

type Ctx = { customers: Cust[]; marks: Record<string, Mark>; users: Record<string, string> };
/**
 * The list, the marks and the team's Quo names. The names come from the scan's state, which a rescan clears while it runs,
 * so a copy is kept in the watch's state; with neither, Quo's user list is read once (one call).
 */
async function loadCtx(env: Env, s: UwState): Promise<Ctx> {
  const { st, customers } = await loadAll(env);
  let users = st?.users && Object.keys(st.users).length ? st.users : s.users ?? {};
  if (!Object.keys(users).length) {
    const { quoUsers } = await import("./quo");
    users = Object.fromEntries((await quoUsers(env).catch(() => [])).map((u) => [u.id, [u.firstName, u.lastName].filter(Boolean).join(" ") || "Team"]));
  }
  if (Object.keys(users).length && JSON.stringify(users) !== JSON.stringify(s.users ?? {})) s.users = users;
  return { customers, marks: await marksMap(env), users };
}

const VIA: Record<UwSource, ConvMsg["via"]> = { ghl: "GoHighLevel", texts: "Quo text", calls: "Quo call" };
/** Reads one queued message. Returns what happened, starting "complaint" when one was found. */
async function readOne(env: Env, id: number, it: UwItem, ctx: Ctx, s: UwState, now: number): Promise<string> {
  const { teamPhones } = await import("./checkin");
  let phone = it.phone, name = it.name, ghlId = it.contactId;
  let company = it.account;
  // Who: the GoHighLevel contact for a GoHighLevel text; opt outs and the team's own numbers are left alone.
  if (it.source === "ghl" && it.contactId && company !== "unknown") {
    const { credsFor, getContact } = await import("./ghl");
    const ct = await getContact(credsFor(env, company), it.contactId).catch(() => null);
    if (ct) {
      phone = normalizePhone(ct.phone) ?? phone;
      name = [ct.firstName, ct.lastName].filter(Boolean).join(" ").trim() || name;
      if ((ct.tags ?? []).map((t) => t.toLowerCase()).includes("bot-opted-out")) { await finish(env, id, it, "skipped", "opted out"); return "opted out"; }
      // The team's own contacts (the watch's email goes to them, and a reply to it must never come back as a complaint),
      // and contacts with no phone (not a customer texting in).
      const mail = String(ct.email ?? "").trim().toLowerCase();
      if (mail && uwRecipients(env).some((r) => r.toLowerCase() === mail)) { await finish(env, id, it, "skipped", "the team's own contact"); return "team"; }
      if (!normalizePhone(ct.phone)) { await finish(env, id, it, "skipped", "no phone on the contact"); return "no phone"; }
    }
  }
  if (phone && teamPhones(env).some((t) => digits(t) === digits(phone))) { await finish(env, id, it, "skipped", "the team's own number"); return "team"; }
  const optIds = [it.contactId, ...(phone ? (await sb<{ contact_id: string }[]>(env, "GET", `messages?phone_e164=eq.${encodeURIComponent(phone)}&select=contact_id&limit=50`).catch(() => [])).map((m) => m.contact_id) : [])].filter((x): x is string => !!x);
  if (optIds.length && (await sb<unknown[]>(env, "GET", `optouts?contact_id=in.(${[...new Set(optIds)].map(encodeURIComponent).join(",")})&select=contact_id&limit=1`).catch(() => [])).length) { await finish(env, id, it, "skipped", "opted out"); return "opted out"; }
  // The recent conversation, the same read as the page's Check messages now.
  const { msgs } = await convFor(env, { phone, ghlId, company, name }, ctx.users);
  // The gesture budget for this customer when their value is already known (read by uhTick, at most daily; no Jobber read
  // here), so the ideas in the email fit the job. Unknown: the reader uses the bands in its rules by grade.
  const known = matchCk(ctx.customers, { phone, ghlId });
  const budgetHint = known.exists ? await watchBudget(env, known.ck, company).catch(() => "") : "";
  const found = (await readBatch(env, budgetHint ? `${WATCH_LABEL}\n${budgetHint}` : WATCH_LABEL, watchBlock(msgs, { text: it.text, at: it.at, via: VIA[it.source] }, company)))[0];
  if (!found) { await finish(env, id, it, "done", "not a complaint"); return "not a complaint"; }
  // Something the reader says was already put right is not a new complaint: nothing reopened, nobody emailed.
  if (found.open !== true) { await finish(env, id, it, "done", `not open (grade ${found.grade}, already put right)`); return "not open"; }
  if (company === "unknown" && found.company !== "unknown") company = found.company;
  if (!name && phone) { const n = await nameFor(env, phone, company).catch(() => ({} as { name?: string; company?: Account })); name = n.name; if (company === "unknown" && n.company) company = n.company; }
  name = name || found.name;
  const day = pacDay(it.at) || it.at.slice(0, 10);
  const nowIso = new Date(now).toISOString();
  const { ck, exists } = matchCk(ctx.customers, { phone, ghlId });
  const cust = ctx.customers.find((c) => c.ck === ck);
  const opts = { exists, open: cust?.open ?? true, source: it.source, day, assignTo: assignDefault(env), now: nowIso };
  const plan = planFound(ctx.marks[ck], opts);
  const f: Finding = { ...found, key: phone || ghlId || ck, phone, ghlId, name, company, when: day, open: true, source: it.source, at: nowIso, ck, auto: true, msgKey: it.key };
  // A customer still open who complains about something on a later day (James, Dec 12: an old July complaint, then a new
  // one about his lights) gets the new complaint saved too, so the row shows it and sorts to the top. Same day: no repeat.
  const keep = saveFinding(plan.kind, cust?.issues ?? [], day);
  if (keep) await sb(env, "POST", "library", { company: company === "unknown" ? "all" : company, kind: UW_FOUND, body: f }, "return=minimal");
  // The marks are read again right before they are written (changeMark), so a person's change a moment ago is kept.
  const mark = await changeMark(env, ck, (m) => planFound(m, opts).mark);
  ctx.marks[ck] = mark;
  // The Latest column and the New message flag: from the conversation just read.
  const trig: ConvMsg = { at: it.at, dir: "in", who: name?.split(" ")[0] || "Customer", via: VIA[it.source], text: it.text };
  const cl = convLatest(msgs, plan.kind === "again" ? (cust ? (cust.when ?? "") : "") : day);
  await saveLatest(env, { ck, refreshedAt: nowIso, ...(cl.last ? { last: cl.last } : { last: summarize(trig) }), ...(plan.kind === "again" ? { newMsg: summarize(trig) } : {}), since: cl.since }).catch(() => undefined);
  if (keep) { ctx.customers = byCustomer([...ctx.customers.flatMap((c) => c.issues), f]); }
  // Email, once.
  // The keys are saved before the email is sent (claimEmail), so it can go only once.
  let emailed = "already emailed";
  if (await claimEmail(env, s, emailKeys(plan.kind, ck, it.key, pacDay(nowIso)))) {
    const waiting = it.contactId ? (await sb<{ body: string; status: string }[]>(env, "GET", `messages?contact_id=eq.${encodeURIComponent(it.contactId)}&direction=eq.outbound&created_at=gt.${encodeURIComponent(it.at)}&status=in.(pending_approval,approved,queued_hours,sending,sent)&select=body,status&order=created_at.asc&limit=1`).catch(() => []))[0] : null;
    const { workerOrigin } = await import("./links");
    const mail = uwEmail({ kind: plan.kind, name, company, phone, grade: found.grade, what: found.what, how: found.how, quote: found.quote, text: it.text, source: it.source, day, assignee: mark.assignee, fix: found.fix, reply: replyLine(msgs, it.at, waiting), origin: workerOrigin(env) });
    emailed = (await sendTeamEmail(env, mail)).join("; ").slice(0, 200);
  }
  s.lastFoundAt = nowIso; s.lastFoundName = name || fmtPhone(phone ?? "");
  await finish(env, id, it, "done", `complaint (${plan.kind}, grade ${found.grade}, ${ck}); email: ${emailed}`);
  return `complaint ${plan.kind} ${ck}`;
}

/** One line for the reader with this customer's gesture budget by grade, from the cached value (none cached: empty). */
async function watchBudget(env: Env, ck: string, company: Account | "unknown"): Promise<string> {
  const { valueOf, watchBudgetLine, gestureRules } = await import("./uhvalue");
  const v = await valueOf(env, ck);
  // The job only when it is with the company this message came to (the two companies share customers).
  return v ? watchBudgetLine(v, gestureRules(env), company) : "";
}

/** The only way out of this file: the team email through GoHighLevel to UNHAPPY_EMAILS (staff addresses). Never a customer. */
export async function sendTeamEmail(env: Env, mail: { subject: string; lines: string[] }): Promise<string[]> {
  const { emailTeam } = await import("./cardauto");
  return emailTeam(env, mail.subject, mail.lines, uwRecipients(env));
}

/** Whether a customer line shows the New badge: a finding from the watch in the last NEW_HOURS hours. Pure. */
export const autoNew = (x: { issues?: { auto?: boolean; at?: string }[] }, now: number): boolean =>
  (x.issues ?? []).some((i) => i.auto && now - (Date.parse(i.at ?? "") || 0) < NEW_HOURS * 3600_000);
