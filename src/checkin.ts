// Weekly check in texts ("Kip", Customer care; owner via Roheeni, 2026-12-11).
//
// Owner: "when you tell the customer we're 2 weeks booked out, I need you to keep in touch once a week with that customer
// just to keep them happy, to say, look, we will get to you ... we don't want to sell the job and then they don't hear
// from us for 3 weeks because they keep getting pushed out."
//
// Who: Dunzo customers with an approved job whose next visit is more than 7 days away or not booked yet, and anyone whose
// app booked visit the scheduler (src/dzsched.ts) pushed 3 or more days later. Santa's Lights install customers the same
// way only when CHECKIN_LIGHTS is on (the owner has not decided yet). Never: jobs done or archived, jobs the crew has
// already started, test jobs, anyone opted out (STOP in either company, do not contact notes, unsafe()), promo customers
// (Gus has them), the team's own numbers, anyone who texted with us or was texted by anyone in the last 5 days, anyone
// with a text of ours still waiting to go, or our own question still open.
// How often: at most once every 7 days per customer; the first one 7 days after approval, or straight after a push of
// 3 or more days. Only in the sending window, never on a day off (BLACKOUT_DATES), one customer a run (call limit).
// What: a short text written fresh in the house voice, naming the real job in plain words: they are on the list, we will
// get to them, the crew will text or Jobber will remind them the day before, and they can reply with questions. Never a
// date, a day or a price. Checked in code before it is queued, and again by sendAgentTexts before it goes.
// Mode (CHECKIN): preview (shows who would get one and the text on Schedule plan, Check ins; sends nothing), approve
// (texts wait on Approvals), live (they send by themselves), off.
import type { Account, Env } from "./types";
import { sb } from "./db";
import { gql } from "./jobber";
import { credsFor, getContact, ghlRaw, type GhlContactFull } from "./ghl";
import { inSendWindow, isSmsDnd, normalizePhone } from "./safety";
import { plainPunctuation, promisesDate } from "./bot";
import { HOUSE_VOICE } from "./playbook";
import { voiceBlock } from "./voice";
import { isTestJob } from "./lightsload";

const TZ = "America/Los_Angeles";
const DAY = 86_400_000, HOUR = 3_600_000;
const E = (env: Env) => env as unknown as Record<string, string | undefined>;
const enc = encodeURIComponent;

export type CiMode = "preview" | "approve" | "live" | "off";
export const ciMode = (env: Env): CiMode => { const m = (E(env).CHECKIN ?? "preview").trim(); return m === "approve" || m === "live" || m === "off" ? m : "preview"; };
export const ciLights = (env: Env) => (E(env).CHECKIN_LIGHTS ?? "off").trim() === "on";
/** Minutes ending 6: a quiet slot (the Quote draft skips it, Tinsel and Rivet read on 5, 7 and 9). */
export const ciSlot = (minute: number) => minute % 10 === 6;
export const SIGN: Record<Account, string> = { dunzo: "The Dunzo Gutters team", lights: "The Santa's Lights team" };
const NAME: Record<Account, string> = { dunzo: "Dunzo Gutters", lights: "Santa's Lights" };
/** Checked in at most once in this many days. */
export const EVERY_DAYS = 7;
/** A push of this many days or more gets a check in straight away. */
export const PUSH_DAYS = 3;
/** Anyone who texted with us, or was texted by anyone, in this many days is left alone. */
export const QUIET_DAYS = 5;

export type Cand = { account: Account; jobId: string; jobNumber: string; clientId: string; client: string; first: string; phone: string | null; smsStopped: boolean;
  title: string; items: string[]; approvedAt: string; next: string | null; pushed?: { at: string; from: string; days: number; plan?: boolean } };
export type Sent = { at: string; mode: CiMode; jobNumber: string; text: string; status: string };
export type Entry = { at: string; account: Account; jobNumber: string; client: string; status: "would send" | "queued" | "skipped" | "failed"; text?: string; why: string; mode: CiMode };
export type CiState = { scan?: { at: string; cands: Cand[]; errors?: string[] }; sent: Record<string, Sent>; previewSent: Record<string, Sent>; skips: Record<string, { at: string; why: string }>; log: Entry[] };

export const custKey = (c: Pick<Cand, "account" | "clientId" | "phone" | "jobId">) => `${c.account}:${c.clientId || c.phone || c.jobId}`;

// ---------- Who is due (pure) ----------
export type Due = { due: true; reason: "waiting" | "pushed" } | { due: false; why: string };
/** Is this customer due a check in now? `last` is the last check in they got (or would have got, in preview). Pure. */
export function dueWhy(c: Pick<Cand, "approvedAt" | "next" | "pushed">, last: Pick<Sent, "at"> | undefined, now: number): Due {
  if (last && now - Date.parse(last.at) < EVERY_DAYS * DAY) return { due: false, why: `checked in ${Math.floor((now - Date.parse(last.at)) / DAY)} days ago; at most once every ${EVERY_DAYS} days` };
  const next = c.next ? Date.parse(c.next) : null;
  // Jobber reminds them the day before: a visit this close needs no check in.
  if (next !== null && next - now < 2 * DAY) return { due: false, why: "the visit is in the next two days, so Jobber's reminder covers it" };
  const pushed = !!c.pushed && c.pushed.days >= PUSH_DAYS && (!last || Date.parse(c.pushed.at) > Date.parse(last.at));
  if (pushed) return { due: true, reason: "pushed" };
  if (next !== null && next - now <= EVERY_DAYS * DAY) return { due: false, why: "the visit is within a week" };
  if (now - Date.parse(c.approvedAt) < EVERY_DAYS * DAY) return { due: false, why: `approved less than ${EVERY_DAYS} days ago` };
  return { due: true, reason: "waiting" };
}

/** The customers to work this run: due, not skipped in the last day, pushed ones first, then waiting longest. Pure. */
export function pickDue(cands: Cand[], s: Pick<CiState, "sent" | "previewSent" | "skips">, mode: CiMode, now: number, n = 1): (Cand & { reason: "waiting" | "pushed" })[] {
  const sent = mode === "preview" ? s.previewSent : s.sent;
  const seen = new Set<string>();
  const out: (Cand & { reason: "waiting" | "pushed" })[] = [];
  for (const c of cands) {
    const k = custKey(c);
    if (seen.has(k)) continue; // one customer with two jobs gets one text
    const d = dueWhy(c, sent[k], now);
    if (!d.due) continue;
    const sk = s.skips[k];
    if (sk && now - Date.parse(sk.at) < 24 * HOUR) continue;
    seen.add(k);
    out.push({ ...c, reason: d.reason });
  }
  return out.sort((a, b) => Number(b.reason === "pushed") - Number(a.reason === "pushed") || a.approvedAt.localeCompare(b.approvedAt)).slice(0, n);
}

/** The job in plain words, for the writer. Pure. */
export function jobWords(a: Account, title: string, items: string[]): string {
  const t = `${title} ${items.join(" ")}`.toLowerCase();
  if (a === "lights") return /permanent|track|minleon/.test(t) ? "their permanent lights" : "their Christmas lights install";
  if (/install|new gutter|replace|seamless/.test(t)) return "their new gutters";
  if (/guard|screen|mesh/.test(t)) return "their gutter guards";
  if (/repair|fix|reseal|leak|sag/.test(t)) return "the gutter repair";
  if (/downspout/.test(t) && !/clean/.test(t)) return "the downspout work";
  if (/roof|moss/.test(t)) return "the roof clean";
  if (/window/.test(t)) return "the window clean";
  if (/clean/.test(t)) return "the gutter clean";
  return "their job";
}

const DATEY = /\b(today|tonight|tomorrow|yesterday|this (week|weekend|month)|next (week|weekend|month|few days)|(mon|tues|wednes|thurs|fri|satur|sun)day|weekend|january|february|march|april|june|july|august|september|october|november|december|jan|feb|apr|jul|aug|oct|nov)\b|\b(in|by|early|late|mid|end of|start of|until|from) (may|mar|jun|sept?|dec)\b|\b(may|mar|jun|sept?|dec)(\s|\.)+(first|second|third|\w+th)\b/i;
/** Everything wrong with a check in text. Empty means it may be queued. Pure. */
export function checkText(text: string, a: Account): string[] {
  const p: string[] = [];
  const body = text.trim();
  if (!body) return ["it is empty"];
  if (/[‐-―−-]/.test(body)) p.push("it has a dash or hyphen");
  if (/\d/.test(body)) p.push("it has a number, which could read as a date, a time or a price");
  if (DATEY.test(body)) p.push("it names a day, a month or a time");
  if (/\$|\bprice|\bcost|\bdollar|\bquote total|\bdiscount/i.test(body)) p.push("it talks about price");
  if (promisesDate(body)) p.push("it promises or implies a date for the work");
  if (/https?:|www\./i.test(body)) p.push("it has a link");
  if (/\b(bot|automated|automatic|ai|robot|system)\b/i.test(body)) p.push("it mentions automation");
  if (/\bI\b|\bI'm\b|\bI've\b|\bI'll\b/.test(body)) p.push("it is written as one person, not the team");
  if (!body.endsWith(SIGN[a])) p.push(`it is not signed ${SIGN[a]}`);
  if (body.length > 360) p.push("it is too long");
  return p;
}

/** The writer's words, tidied and signed as the team (a sign off the writer added itself is replaced). Pure. */
export function signed(raw: string, a: Account): string {
  let t = plainPunctuation(raw.replace(/^["'\s]+|["'\s]+$/g, ""));
  t = t.replace(/[\s,]*(?:(?:cheers|thanks|thank you|regards|warmly|best)[\s,!.]*)?(?:from )?(?:the )?(?:dunzo(?: gutters)?|santa'?s lights)(?: team| crew)?[.!]?\s*$/i, "").replace(/,\s*$/, "").trim();
  return `${t}\n${SIGN[a]}`;
}

// ---------- Reading Jobber ----------
type GJ = { id: string; jobNumber: number; title: string | null; jobStatus: string; createdAt: string; quote: { transitionedAt: string | null } | null;
  client: { id: string; firstName: string | null; name: string; phones: { number: string; primary: boolean; smsStopped?: boolean }[] } | null;
  lineItems: { nodes: { name: string }[] }; visits: { nodes: { id: string; startAt: string | null; isComplete: boolean }[] } };
const JOBF = "id jobNumber title jobStatus createdAt quote { transitionedAt } client { id firstName name phones { number primary smsStopped } } lineItems(first: 4) { nodes { name } } visits(first: 6) { nodes { id startAt isComplete } }";

/** A Jobber job as a candidate, or null when it is not one (done, started, a test, a takedown, too old). Pure. */
export function toCand(a: Account, j: GJ, now: number): Cand | null {
  if (j.jobStatus === "archived" || j.jobStatus === "requires_invoicing") return null;
  if (isTestJob(j.title, j.client?.name)) return null;
  if (a === "lights" && /takedown|removal/i.test(j.title ?? "")) return null;
  if (j.visits.nodes.some((v) => v.isComplete)) return null; // the crew has been: not waiting any more
  const approvedAt = j.quote?.transitionedAt ?? j.createdAt;
  if (now - Date.parse(approvedAt) > 90 * DAY) return null;
  const open = j.visits.nodes.filter((v) => !v.isComplete);
  const times = open.map((v) => v.startAt).filter((x): x is string => !!x).sort();
  const ph = j.client?.phones.find((p) => p.primary) ?? j.client?.phones[0];
  return { account: a, jobId: j.id, jobNumber: String(j.jobNumber), clientId: j.client?.id ?? "", client: j.client?.name ?? "", first: j.client?.firstName ?? "", phone: normalizePhone(ph?.number ?? "") ?? null, smsStopped: !!ph?.smsStopped,
    title: j.title ?? "", items: j.lineItems.nodes.map((x) => x.name), approvedAt, next: times[0] ?? null };
}

/** Reads the waiting jobs of each company switched on (one Jobber call each) and the scheduler's pushes. */
export async function scan(env: Env, now = Date.now()): Promise<{ cands: Cand[]; errors: string[] }> {
  const accounts: Account[] = ciLights(env) ? ["dunzo", "lights"] : ["dunzo"];
  const cands: Cand[] = [], errors: string[] = [];
  for (const a of accounts) {
    try {
      const d = await gql<{ u: { nodes: GJ[] }; c: { nodes: GJ[] } }>(env, a, `query { u: jobs(first: 100, filter: { status: unscheduled }) { nodes { ${JOBF} } } c: jobs(first: 100, filter: { status: upcoming }) { nodes { ${JOBF} } } }`);
      const seen = new Set<string>();
      for (const j of [...d.u.nodes, ...d.c.nodes]) { if (seen.has(j.id)) continue; seen.add(j.id); const c = toCand(a, j, now); if (c) cands.push(c); }
    } catch (e) { errors.push(`${NAME[a]}: ${(e as Error).message.slice(0, 160)}`); }
  }
  // The scheduler's pushes: real ones from the visits it booked, and in plan mode the ones its plan would make (preview only).
  try {
    const [booked] = await sb<{ body: Record<string, { pushed?: { at: string; from: string; days: number } }> }[]>(env, "GET", "library?kind=eq.dzbooked&company=eq.dunzo&select=body&order=id.desc&limit=1");
    for (const c of cands) { const p = c.account === "dunzo" ? booked?.body?.[c.jobId]?.pushed : undefined; if (p) c.pushed = p; }
    if (ciMode(env) === "preview") {
      const [plan] = await sb<{ body: { at: string; pushed?: { jobId: string; from: string; days: number }[]; rolled?: { jobId: string; from: string; days: number }[] } }[]>(env, "GET", "library?kind=eq.dzplan&company=eq.dunzo&select=body&order=id.desc&limit=1");
      for (const x of [...(plan?.body.pushed ?? []), ...(plan?.body.rolled ?? [])]) {
        const c = cands.find((y) => y.account === "dunzo" && y.jobId === x.jobId);
        if (c && !c.pushed && x.days >= PUSH_DAYS) c.pushed = { at: plan!.body.at, from: x.from, days: x.days, plan: true };
      }
    }
  } catch (e) { errors.push(`Scheduler pushes: ${(e as Error).message.slice(0, 120)}`); }
  return { cands, errors };
}

/** The job read again from Jobber (one call), as a candidate with the scheduler's push kept, or null when it is no longer one. */
async function freshCand(env: Env, c: Cand, now: number): Promise<Cand | null> {
  const d = await gql<{ job: GJ | null }>(env, c.account, `query($id: EncodedId!) { job(id: $id) { ${JOBF} } }`, { id: c.jobId });
  return d.job ? withPush(toCand(c.account, d.job, now), c) : null;
}
const withPush = (f: Cand | null, c: Cand): Cand | null => (f ? { ...f, ...(c.pushed ? { pushed: c.pushed } : {}) } : null);

// ---------- State ----------
async function loadState(env: Env): Promise<{ id: number | null; s: CiState }> {
  const [row] = await sb<{ id: number; body: Partial<CiState> }[]>(env, "GET", "library?kind=eq.cistate&company=eq.all&select=id,body&order=id.desc&limit=1");
  const b = row?.body ?? {};
  return { id: row?.id ?? null, s: { scan: b.scan, sent: b.sent ?? {}, previewSent: b.previewSent ?? {}, skips: b.skips ?? {}, log: b.log ?? [] } };
}
async function saveState(env: Env, id: number | null, s: CiState): Promise<number | null> {
  // Old skips are dropped so the record does not grow for ever.
  for (const [k, v] of Object.entries(s.skips)) if (Date.now() - Date.parse(v.at) > 3 * DAY) delete s.skips[k];
  s.log = s.log.slice(0, 120);
  if (id) { await sb(env, "PATCH", `library?id=eq.${id}`, { body: s }, "return=minimal"); return id; }
  return (await sb<{ id: number }[]>(env, "POST", "library", { kind: "cistate", company: "all", body: s }, "return=representation"))[0]?.id ?? null;
}

// ---------- Checks that need a call ----------
export const teamPhones = (env: Env): string[] => [env.ALERT_PHONE, ...String(E(env).LEAD_ALERT_PHONES ?? "").split(","), E(env).CREW_PHONE_DUNZO, E(env).CREW_PHONE_LIGHTS, E(env).QUOTE_BOT_PING].map((x) => normalizePhone(x ?? "")).filter((x): x is string => !!x);

/** Has anyone on this phone opted out, in either company? The reason, or null. */
export async function stoppedAnywhere(env: Env, phone: string, a: Account): Promise<string | null> {
  const known = await sb<{ contact_id: string }[]>(env, "GET", `messages?phone_e164=eq.${enc(phone)}&select=contact_id&limit=200`);
  const ids = new Set(known.map((k) => k.contact_id).filter(Boolean));
  // The other company's contact by phone too: a STOP sent there may have no row of ours with this phone (inbound rows carry none).
  const other: Account = a === "dunzo" ? "lights" : "dunzo";
  const oc = credsFor(env, other);
  const o = (await ghlRaw<{ contact?: { id: string; dnd?: boolean; dndSettings?: { SMS?: { status?: string } }; tags?: string[] } | null }>(oc, "GET", `/contacts/search/duplicate?locationId=${oc.locationId}&number=${enc(phone)}`))?.contact;
  if (o) {
    if (isSmsDnd(o as Parameters<typeof isSmsDnd>[0]) || (o.tags ?? []).map((t) => t.toLowerCase().trim()).includes("bot-opted-out")) return `they opted out of texts with ${NAME[other]}`;
    ids.add(o.id);
  }
  if (!ids.size) return null;
  const out = await sb<{ contact_id: string }[]>(env, "GET", `optouts?contact_id=in.(${[...ids].map(enc).join(",")})&select=contact_id&limit=1`);
  return out.length ? "they opted out (on this phone, in one of the companies)" : null;
}

type TM = { direction?: string; body?: string; dateAdded?: string; messageType?: string };
/** Why the conversation says to leave them be: recent texts either way, or our own question still waiting. Pure. */
export function threadWhy(th: TM[], now: number): string | null {
  const real = th.filter((m) => (m.body ?? "").trim() && !/ACTIVITY/i.test(m.messageType ?? ""));
  const t = (m: TM) => Date.parse(m.dateAdded ?? "") || 0;
  if (real.some((m) => now - t(m) < QUIET_DAYS * DAY)) return `someone texted with them in the last ${QUIET_DAYS} days`;
  const last = real.sort((x, y) => t(x) - t(y)).at(-1);
  if (last && last.direction === "outbound" && /\?/.test(last.body ?? "") && now - t(last) < 14 * DAY) return "a question we asked is still waiting for their answer";
  return null;
}

/** Why this customer must not get a check in now, or null. Reads GoHighLevel and the messages table. */
async function blockedWhy(env: Env, c: Cand, now: number): Promise<{ why: string | null; ct?: GhlContactFull }> {
  if (!c.phone) return { why: "no mobile number in Jobber" };
  if (c.smsStopped) return { why: "texts are stopped for this phone in Jobber" };
  if (teamPhones(env).includes(c.phone)) return { why: "one of the team's own numbers" };
  // STOP first, carried across both companies.
  const stop = await stoppedAnywhere(env, c.phone, c.account);
  if (stop) return { why: stop };
  const cr = credsFor(env, c.account);
  const dup = await ghlRaw<{ contact?: { id?: string } | null }>(cr, "GET", `/contacts/search/duplicate?locationId=${cr.locationId}&number=${enc(c.phone)}`);
  const cid = dup.contact?.id;
  if (!cid) return { why: "not found in GoHighLevel" };
  const ct = await getContact(cr, cid);
  const A = await import("./agentlive");
  const u = await A.unsafe(env, ct);
  if (u) return { why: u };
  if (A.isPromo(env, (ct.tags ?? []).map((t) => t.toLowerCase().trim()))) return { why: "promo customer: Gus has the conversation" };
  // The same phone in either company: a check in in the last 7 days, or any text of ours to this phone still waiting to go.
  const byPhone = await sb<{ id: string }[]>(env, "GET", `messages?phone_e164=eq.${enc(c.phone)}&or=${enc(`(status.in.(pending_approval,approved,sending),and(segment.like."checkin:*",created_at.gte."${new Date(now - EVERY_DAYS * DAY).toISOString()}"))`)}&select=id&limit=1`);
  if (byPhone.length) return { why: "this phone had a check in in the last week, or has a text waiting to go, in one of the companies" };
  // Any text of ours still waiting (another bot's question, an answer, a reminder), or any text either way in the last 5 days.
  const waiting = await sb<{ id: string }[]>(env, "GET", `messages?contact_id=eq.${enc(cid)}&status=in.(pending_approval,approved,sending)&select=id&limit=1`);
  if (waiting.length) return { why: "another text to them is waiting to go" };
  const recent = await sb<{ id: string }[]>(env, "GET", `messages?contact_id=eq.${enc(cid)}&status=in.(sent,received)&created_at=gte.${new Date(now - QUIET_DAYS * DAY).toISOString()}&select=id&limit=1`);
  if (recent.length) return { why: `someone texted with them in the last ${QUIET_DAYS} days` };
  const th = await A.thread(cr, cid, { limit: 20 });
  const tw = threadWhy(th, now);
  if (tw) return { why: tw };
  return { why: null, ct };
}

// ---------- Writing ----------
/** The part of the prompt that is the same on every call for a company, cached. Long enough to cache (at least 2400 characters). */
export function stablePrompt(a: Account, voice?: string): string {
  return [
    `You write ONE short text message for ${NAME[a]}, a Sacramento ${a === "dunzo" ? "gutter and exterior cleaning" : "Christmas and permanent lighting"} company, to one customer who has already said yes to a job and is waiting for the crew.`,
    HOUSE_VOICE,
    voiceBlock(voice),
    "WHY THIS TEXT GOES: the owner wants every customer who is waiting for their job to hear from us about once a week, so nobody sells a job and then goes quiet on them for weeks. It is a friendly check in from the team, not a sales message and not a reminder of anything they owe. They are on the list and we will get to them. The crew will text them, or Jobber will remind them, the day before we come. If they have any questions, they can just reply to this text.",
    "WHAT TO SAY, in your own words each time: name what is real about their job in plain words (the gutter clean, the repair, the new gutters, the lights), say they are on the list and we have not forgotten them, that they will hear from us the day before we come, and that they can reply with any questions. When the situation says their visit had to move later, own it simply and kindly without excuses or detail, and without saying when. If a note in the situation is about the job itself, you may mention it in plain words, but never anything internal.",
    "FIXED RULES, which win over everything above: one text, two or three short sentences, under 260 characters. Write as the team (we, us), never as one person and never with a name for who is writing. No em dashes, no hyphens, no dashes of any kind. No numbers or digits at all. Never give or hint at a date, a day of the week, a month, a time, or how many days or weeks it will be: not today, tomorrow, this week, next week or soon with a timeframe. Never mention a price, a cost, a deposit or a discount. No links. Never mention automation, a system, notes, stages, a schedule or anything internal. Never promise anything the team has not said. Do not ask them a question that needs an answer; the invitation to reply with questions is enough. Do not sign the text: the sign off is added for you. Output only the text.",
    "If anything in the situation means this customer should not get a check in now (they are upset, they cancelled, a person is clearly handling them), reply with exactly SKIP.",
  ].filter(Boolean).join("\n\n");
}

async function writeCheckin(env: Env, c: Cand & { reason: "waiting" | "pushed" }): Promise<{ text: string | null; problems: string[]; skip?: boolean }> {
  const { runAgent } = await import("./agents");
  const { livePlaybook } = await import("./library");
  const pb = await livePlaybook(env, c.account).catch(() => null);
  const stable = stablePrompt(c.account, pb?.voice ?? (c.account === "dunzo" ? env.VOICE_PROFILE : undefined));
  const situation = [
    `CUSTOMER: ${c.first || "(no first name; do not use a name)"}`,
    `THEIR JOB: ${jobWords(c.account, c.title, c.items)} (Jobber title: ${c.title.replace(/\d/g, "") || "none"}; what they bought: ${c.items.map((x) => x.replace(/\d/g, "")).join(", ") || "not listed"})`,
    c.reason === "pushed" ? "THEIR VISIT had to move later than first planned, because earlier jobs took longer than expected. Acknowledge it kindly. Do not say when." : "THEIR VISIT is not for a while yet. They are on the list.",
  ].join("\n");
  const raw = await runAgent(env, { name: "dash", system: stable, cachePrefix: stable, maxTokens: 300, model: env.BOT_MODEL }, [{ role: "user", content: `${situation}\n\nWrite the text.` }]);
  if (/^\W*skip\W*$/i.test(raw)) return { text: null, problems: [], skip: true };
  const text = signed(raw, c.account);
  const problems = checkText(text, c.account);
  return { text: problems.length ? null : text, problems };
}

// ---------- The run ----------
/** One step: the job list when it is older than 2 hours, else one customer worked. True when it did something. */
export async function ciTick(env: Env, now = Date.now(), o: { force?: boolean } = {}): Promise<boolean> {
  const mode = ciMode(env);
  if (mode === "off") return false;
  if (!o.force && !ciSlot(new Date(now).getUTCMinutes())) return false;
  // Sending hours only, in every mode, so preview shows what really would happen.
  if (!o.force && !inSendWindow(new Date(now), TZ, Number(env.BOT_END_HOUR), Number(env.BOT_START_HOUR))) return false;
  const { id, s } = await loadState(env);
  if (o.force || !s.scan || now - Date.parse(s.scan.at) > 2 * HOUR) {
    const r = await scan(env, now);
    s.scan = { at: new Date(now).toISOString(), cands: r.cands, errors: r.errors };
    await saveState(env, id, s);
    return true;
  }
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(now));
  if (mode !== "preview" && (await import("./batch")).isBlackout(env.BLACKOUT_DATES, today)) return false;
  const [c] = pickDue(s.scan.cands, s, mode, now, 1);
  if (!c) return false;
  const k = custKey(c);
  const nowIso = new Date(now).toISOString();
  const log = (e: Omit<Entry, "at" | "account" | "jobNumber" | "client" | "mode">) => s.log.unshift({ at: nowIso, account: c.account, jobNumber: c.jobNumber, client: c.client, mode, ...e });
  let ref = id;
  try {
    // The job list can be up to 2 hours old: read this job again, so a visit booked or done since is seen before anything is written.
    const f = await freshCand(env, c, now);
    const fd = f ? dueWhy(f, (mode === "preview" ? s.previewSent : s.sent)[k], now) : null;
    if (!f || !fd?.due) {
      const why = !f ? "the job changed since the list was read (done, started or gone)" : `no longer due: ${(fd as { why: string }).why}`;
      if (s.scan) s.scan.cands = s.scan.cands.filter((x) => !(x.account === c.account && x.jobId === c.jobId)).concat(f ? [f] : []);
      s.skips[k] = { at: nowIso, why }; log({ status: "skipped", why }); await saveState(env, ref, s); return true;
    }
    Object.assign(c, f, { reason: fd.reason });
    const b = await blockedWhy(env, c, now);
    if (b.why) { s.skips[k] = { at: nowIso, why: b.why }; log({ status: "skipped", why: b.why }); await saveState(env, ref, s); return true; }
    const w = await writeCheckin(env, c);
    if (!w.text) {
      const why = w.skip ? "the writer chose to send nothing" : `the text did not pass the checks: ${w.problems.join("; ")}`;
      s.skips[k] = { at: nowIso, why }; log({ status: "skipped", why });
      await saveState(env, ref, s);
      return true;
    }
    const why = c.reason === "pushed" ? `visit pushed ${c.pushed?.days} days later${c.pushed?.plan ? " (in the plan)" : ""}` : c.next ? "visit more than a week away" : "no visit booked yet";
    if (mode === "preview") {
      s.previewSent[k] = { at: nowIso, mode, jobNumber: c.jobNumber, text: w.text, status: "would send" };
      log({ status: "would send", text: w.text, why });
      await saveState(env, ref, s);
      return true;
    }
    // Claimed first, so a run cut short never texts the same customer twice.
    s.sent[k] = { at: nowIso, mode, jobNumber: c.jobNumber, text: w.text, status: "queued" };
    ref = await saveState(env, ref, s);
    const { queue } = await import("./agentlive");
    const res = await queue(env, c.account, b.ct!, `checkin:${c.jobNumber}`, w.text, mode === "live" ? "auto" : "approve");
    log({ status: "queued", text: w.text, why: `${why}; ${res}` });
    await saveState(env, ref, s);
    return true;
  } catch (e) {
    s.skips[k] = { at: nowIso, why: `problem: ${(e as Error).message.slice(0, 120)}` };
    log({ status: "failed", why: (e as Error).message.slice(0, 160) });
    await saveState(env, ref, s).catch(() => undefined);
    return true;
  }
}

// ---------- The dashboard ----------
export async function ciPage(env: Env, now = Date.now()) {
  const mode = ciMode(env);
  const { s } = await loadState(env);
  const sent = mode === "preview" ? s.previewSent : s.sent;
  const rows = (s.scan?.cands ?? []).map((c) => {
    const k = custKey(c);
    const d = dueWhy(c, sent[k], now);
    return { account: c.account, job: c.jobNumber, client: c.client, title: c.title, approvedAt: c.approvedAt, next: c.next, pushed: c.pushed ?? null,
      status: d.due ? (s.skips[k] && now - Date.parse(s.skips[k].at) < 24 * HOUR ? `due, but skipped: ${s.skips[k].why}` : `due (${d.reason === "pushed" ? "pushed later" : "waiting"})`) : d.why,
      due: d.due, last: sent[k] ?? null };
  }).sort((a, b) => Number(b.due) - Number(a.due) || a.approvedAt.localeCompare(b.approvedAt));
  return { mode, lights: ciLights(env), scanAt: s.scan?.at ?? null, errors: s.scan?.errors ?? [], rows, log: s.log.slice(0, 40) };
}
