// Dunzo: the customer is told when Atlas (src/dzsched.ts) puts their job on a day, or moves it to another day
// (owner, 2026-12-11: "as soon as you schedule the job always text the customer like you did Gregory to let them know the
// job has been scheduled tentatively for that day, but if it rains or anything changes we will be in touch and will
// confirm the day before", and "if you have to move something you gotta let the customer know").
//
// How it works:
//  - Only in DZ_SCHEDULE live, and only after Jobber took the change: bookPlan marks the visit `tell` (the day to tell)
//    on the app's own visit record (library kind `dzbooked`). A new time on the same day marks nothing; moving back to
//    the day they were already told clears the mark. Several moves in one evening leave one mark, with the final day.
//  - After the evening run is done, one customer a run (odd minutes, sending hours, BLACKOUT_DATES by
//    DZ_BOOK_TEXT_BLACKOUT): the job is read again from Jobber, the customer found in GoHighLevel by phone, every block
//    checked (STOP in either company, do not disturb, do not contact notes, unsafe(), the team's own numbers, test jobs,
//    the visit still on that day and not complete), and the text, written by code from a template (never a model), is
//    checked and queued with segment `sched:booked` or `sched:moved`. The visit record keeps `told` (day, kind, message id),
//    so a visit is never texted twice for the same day, and `heard` (the last day a text about it was actually sent).
//  - Whether a text reached them is read back from the messages table (one read a run): sent sets `heard`; skipped, failed
//    or never written marks it `lost`, and the day is marked to tell once more (once per day), so a text that never went
//    still gets told. A text the owner skips on Approvals is `rejected` and is not tried again. "Moved" is only written
//    when a text about another day was actually sent; otherwise it is "booked".
//  - sendAgentTexts checks it again right before it goes (`sched:` segment): the same blocks, and that this text is
//    still the latest for the visit and the visit is still on that day in Jobber.
// Mode (DZ_BOOK_TEXT): off (default), approve (texts wait on Approvals) or live.
import type { Env } from "./types";
import type { GhlContactFull } from "./ghl";

const TZ = "America/Los_Angeles";
const E = (env: Env) => env as unknown as Record<string, string | undefined>;
const enc = encodeURIComponent;
export const SIGN = "The Dunzo Gutters team";

export type BtMode = "off" | "approve" | "live";
export const btMode = (env: Env): BtMode => { const m = (E(env).DZ_BOOK_TEXT ?? "off").trim(); return m === "approve" || m === "live" ? m : "off"; };
/** hold (default): no booking texts on a day in BLACKOUT_DATES, like the other texts. send: these go on those days too. */
export const btBlackout = (env: Env): "hold" | "send" => ((E(env).DZ_BOOK_TEXT_BLACKOUT ?? "hold").trim() === "send" ? "send" : "hold");

/** The pending text: the day to tell them, and when it was marked. */
export type Tell = { date: string; at: string };
/** The text written for a visit: the day, booked or moved, when, in which mode, and the message id. */
export type Told = { date: string; kind: "booked" | "moved"; at: string; mode: BtMode; msg: string; text: string;
  /** Read back from the messages table: sent, lost (skipped, failed or never written) or rejected (skipped by the owner on Approvals). */
  state?: "sent" | "lost" | "rejected" };
/** The last day a text about this visit was actually sent to the customer. */
export type Heard = { date: string; at: string };
export type BtEntry = { at: string; jobNumber: string; client: string; date?: string; kind?: string; status: "queued" | "skipped"; why: string; text?: string };

// ---------- Pure helpers ----------
const pDate = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));
export const ordinal = (n: number) => { const t = n % 100, u = n % 10; return `${n}${t >= 11 && t <= 13 ? "th" : u === 1 ? "st" : u === 2 ? "nd" : u === 3 ? "rd" : "th"}`; };
/** "Monday the 14th" for a Pacific date (YYYY-MM-DD). Pure. */
export function dayWords(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  const wd = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d.getUTCDay()];
  return `${wd} the ${ordinal(d.getUTCDate())}`;
}
/** "Monday the 14th" for a visit's start, by its Pacific date. Pure. */
export const visitDayWords = (startAt: string) => dayWords(pDate(startAt));

/** The job in a short plain phrase: letters and spaces only, no numbers or prices. Pure. */
export function workPhrase(title: string | null | undefined, items: string[] = []): string {
  const t = `${title ?? ""} ${items.join(" ")}`.toLowerCase();
  const clean = /clean/.test(t);
  if (/new gutter|seamless|gutters? (install|replac)|(install|replac)\w* (of )?(the |new )?gutter/.test(t)) return "new gutter install";
  if (/guard|screen|mesh/.test(t) && !clean) return "gutter guard install";
  if (/repair|fix|reseal|leak|sag/.test(t)) return "gutter repair";
  if (/downspout/.test(t) && !clean) return "downspout work";
  if (clean && /gutter|downspout|guard/.test(t)) return "gutter clean";
  if (/roof|moss/.test(t)) return "roof wash";
  if (/solar|panel/.test(t)) return "solar panel clean";
  if (/window/.test(t)) return "window clean";
  if (/pressure|power wash|soft wash/.test(t)) return "pressure wash";
  if (clean) return "gutter clean";
  return "job";
}

/** The first name as it goes in a text: one word, letters and apostrophes only (a hyphen becomes a space), else "there". Pure. */
export function firstName(raw: string | null | undefined): string {
  const w = (raw ?? "").trim().replace(/[‐-―−-]+/g, " ").split(/\s+/).filter(Boolean);
  const keep = w.filter((x) => /^[A-Za-z][A-Za-z']*$/.test(x)).slice(0, 2).join(" ");
  if (!keep || keep.length > 24 || /^(test|testing|unknown|customer|client|na|n)$/i.test(keep)) return "there";
  return keep.split(" ").map((x) => x[0].toUpperCase() + x.slice(1)).join(" ");
}

/** The text, from the template. Pure. */
export function bookText(kind: "booked" | "moved", first: string, work: string, date: string): string {
  const day = dayWords(date);
  return kind === "booked"
    ? `Hi ${first}, good news, your ${work} is pencilled in for ${day}. If it rains or anything changes we will be in touch, and we will confirm the day before. ${SIGN}`
    : `Hi ${first}, a quick heads up, we have had to move your ${work} to ${day}. Sorry for the change. If it rains or anything else changes we will be in touch, and we will confirm the day before. ${SIGN}`;
}

/** Everything wrong with a booking text. Empty means it may go. The one number allowed is the day ("the 14th"). Pure. */
export function checkBookText(text: string): string[] {
  const p: string[] = [];
  const body = (text ?? "").trim();
  if (!body) return ["it is empty"];
  if (/[‐-―−-]/.test(body)) p.push("it has a dash or hyphen");
  const days = body.match(/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) the ([1-9]|[12]\d|3[01])(st|nd|rd|th)\b/g) ?? [];
  if (days.length !== 1) p.push("it does not name exactly one day, as a weekday and the date");
  if (/\d/.test(body.replace(/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) the ([1-9]|[12]\d|3[01])(st|nd|rd|th)\b/, ""))) p.push("it has a number other than the day, which could read as a time or a price");
  if (/\$|\bprice|\bcost|\bdollar|\bquote total|\bdiscount|\bdeposit|\binvoice/i.test(body)) p.push("it talks about price");
  if (/https?:|www\.|\.com\b/i.test(body)) p.push("it has a link");
  if (/\b(bot|automated|automatic|ai|robot|system)\b/i.test(body)) p.push("it mentions automation");
  if (/\bI\b|\bI'm\b|\bI've\b|\bI'll\b|\bmy\b/.test(body)) p.push("it is written as one person, not the team");
  if (/\b(a\.?m|p\.?m|o'?clock|morning|afternoon|evening|noon)\b/i.test(body)) p.push("it names a time of day");
  if (!body.endsWith(SIGN)) p.push(`it is not signed ${SIGN}`);
  if (body.length > 320) p.push("it is too long");
  return p;
}

type OursEntry = { date: string; tell?: Tell; told?: Told; heard?: Heard; retried?: string };
/** The day the customer knows, or will know once the text waiting goes: the last text written unless it was lost or rejected, else the last one sent. Pure. */
export function knownDay(o: OursEntry | undefined): string | undefined {
  if (!o) return undefined;
  if (o.told && o.told.state !== "lost" && o.told.state !== "rejected") return o.told.date;
  return o.heard?.date;
}
/**
 * What is left to tell a customer after the app put their visit on `date` in Jobber. Pure.
 * A new time on the same day changes nothing (the mark it had stays). Back to the day they were told: nothing to tell.
 * Any other day: tell them this day (one mark per visit, so the last move of the evening wins).
 */
export function nextTell(o: OursEntry | undefined, date: string, at: string): Tell | undefined {
  if (o && o.date === date) return o.tell;
  if (knownDay(o) === date) return undefined;
  return { date, at };
}

/** The text fields of a visit record, kept as they are when Atlas rewrites the record. Pure. */
export function textFields(o: OursEntry | undefined): Partial<OursEntry> {
  if (!o) return {};
  return { ...(o.told ? { told: o.told } : {}), ...(o.heard ? { heard: o.heard } : {}), ...(o.retried ? { retried: o.retried } : {}) };
}

/** The message ids still to be read back (texts written, not yet known to be sent or lost). Pure. */
export const unsettled = (ours: Record<string, OursEntry>): string[] => Object.values(ours).map((o) => o.told).filter((t): t is Told => !!t?.msg && !t.state).map((t) => t.msg).slice(0, 40);

/**
 * What became of the texts written: `asked` are the message ids read, `found` their status (missing means never written).
 * Sent: `heard` is that day. Skipped or failed (or never written, after 15 minutes): lost, and when the visit is still
 * ahead on a day the customer does not know, that day is marked to tell once more (once per day, `retried`). Mutates
 * `ours`; true when anything changed. Pure apart from that.
 */
export function settleTold(ours: Record<string, OursEntry>, asked: string[], found: Record<string, string>, now: number, today: string): boolean {
  let changed = false;
  const nowIso = new Date(now).toISOString();
  for (const o of Object.values(ours)) {
    const t = o.told;
    if (!t || t.state || !asked.includes(t.msg)) continue;
    const st = found[t.msg];
    if (st === "sent") { t.state = "sent"; o.heard = { date: t.date, at: nowIso }; changed = true; continue; }
    const lost = st === "skipped" || st === "failed" || (st === undefined && now - Date.parse(t.at) > 15 * 60_000);
    if (!lost) continue;
    t.state = "lost";
    changed = true;
    if (!o.tell && o.date > today && o.retried !== o.date && knownDay(o) !== o.date) { o.tell = { date: o.date, at: nowIso }; o.retried = o.date; }
  }
  return changed;
}

/** Which pending marks may be worked now, oldest first: those for a day after today. Pure. */
export function dueTells(ours: Record<string, OursEntry & { jobNumber: string; client: string; visitId: string }>, today: string): { jobId: string; tell: Tell }[] {
  return Object.entries(ours).filter(([, o]) => o.tell && o.tell.date > today).map(([jobId, o]) => ({ jobId, tell: o.tell! })).sort((a, b) => a.tell.at.localeCompare(b.tell.at));
}

type JV = { id: string; startAt: string | null; isComplete: boolean };
/** Why a text about this visit for `date` must not go (moved again, done, gone, the day has come), or null. Pure. */
export function visitWhy(v: JV | null | undefined, date: string, today: string): string | null {
  if (!v) return "the visit is gone from Jobber";
  if (v.isComplete) return "the visit is already complete";
  if (!v.startAt) return "the visit is no longer on the calendar";
  if (pDate(v.startAt) !== date) return `the visit is no longer on ${date} in Jobber (it is on ${pDate(v.startAt)}), so this text is stale`;
  if (date <= today) return "the day has come, so Jobber's own reminder covers it";
  return null;
}

/** Is today a day off that holds these texts? */
export function holdToday(env: Env, now = Date.now()): boolean {
  if (btBlackout(env) === "send") return false;
  const today = pDate(new Date(now).toISOString());
  return (E(env).BLACKOUT_DATES ?? "").split(",").map((x) => x.trim()).includes(today);
}

// ---------- Reading Jobber ----------
type GJ = { id: string; jobNumber: number; title: string | null; client: { name: string; firstName: string | null; phones: { number: string; primary: boolean; smsStopped?: boolean }[] } | null;
  lineItems: { nodes: { name: string }[] }; visits: { nodes: JV[] } };
const JOBQ = "query($id: EncodedId!) { job(id: $id) { id jobNumber title client { name firstName phones { number primary smsStopped } } lineItems(first: 4) { nodes { name } } visits(first: 10) { nodes { id startAt isComplete } } } }";
async function readJob(env: Env, jobId: string): Promise<GJ | null> {
  const { gql } = await import("./jobber");
  try { return (await gql<{ job: GJ | null }>(env, "dunzo", JOBQ, { id: jobId })).job; }
  catch (e) { if (/not found|could not be found|doesn.t exist|does not exist/i.test((e as Error).message)) return null; throw e; }
}

// ---------- State (the log for the Schedule plan page) ----------
async function loadLog(env: Env): Promise<{ id: number | null; log: BtEntry[] }> {
  const { sb } = await import("./db");
  const [row] = await sb<{ id: number; body: { log?: BtEntry[] } }[]>(env, "GET", "library?kind=eq.dzbooktext&company=eq.dunzo&select=id,body&order=id.desc&limit=1");
  return { id: row?.id ?? null, log: row?.body?.log ?? [] };
}
async function addLog(env: Env, e: BtEntry): Promise<void> {
  const { sb } = await import("./db");
  const { id, log } = await loadLog(env);
  const body = { log: [e, ...log].slice(0, 80) };
  if (id) await sb(env, "PATCH", `library?id=eq.${id}`, { body }, "return=minimal");
  else await sb(env, "POST", "library", { kind: "dzbooktext", company: "dunzo", body }, "return=minimal");
}
/** The latest booking texts, for the Schedule plan page. */
export async function btLog(env: Env): Promise<{ mode: BtMode; blackout: string; log: BtEntry[] }> {
  return { mode: btMode(env), blackout: btBlackout(env), log: (await loadLog(env).catch(() => ({ log: [] as BtEntry[] }))).log.slice(0, 40) };
}

/** Quick blocks on the phone alone, before anything is read. The reason, or null. */
async function phoneWhy(env: Env, phone: string | null, smsStopped: boolean): Promise<string | null> {
  if (!phone) return "no mobile number in Jobber";
  if (smsStopped) return "texts are stopped for this phone in Jobber";
  if ((await import("./checkin")).teamPhones(env).includes(phone)) return "one of the team's own numbers";
  return null;
}
/** STOP in either company, and (unless sendAgentTexts already checks it) unsafe(): DND, do not text tags, opt outs, do not contact notes. */
async function customerWhy(env: Env, phone: string, ct: GhlContactFull, withUnsafe: boolean): Promise<string | null> {
  const { normalizePhone } = await import("./safety");
  const C = await import("./checkin");
  const cp = normalizePhone(ct.phone);
  if (cp && C.teamPhones(env).includes(cp)) return "one of the team's own numbers";
  const stop = (await C.stoppedAnywhere(env, phone, "dunzo")) ?? (cp && cp !== phone ? await C.stoppedAnywhere(env, cp, "dunzo") : null);
  if (stop) return stop;
  if (withUnsafe) { const u = await (await import("./agentlive")).unsafe(env, ct); if (u) return u; }
  return null;
}

// ---------- The run ----------
/**
 * One step: the oldest visit waiting to be told, worked through to a queued text or a skip. True when it did something.
 * Odd minutes in sending hours, once the evening run is done (so the last move of the evening is the one told).
 */
export async function btTick(env: Env, now = Date.now(), o: { force?: boolean } = {}): Promise<boolean> {
  const mode = btMode(env);
  if (mode === "off") return false;
  const D = await import("./dzsched");
  if (D.schedMode(env) !== "live") return false;
  if (!o.force && new Date(now).getUTCMinutes() % 2 !== 1) return false;
  const { inSendWindow } = await import("./safety");
  if (!inSendWindow(new Date(now), TZ, Number(env.BOT_END_HOUR), Number(env.BOT_START_HOUR))) return false;
  if (holdToday(env, now)) return false;
  const p = D.pacific(now);
  const run = await D.loadRun(env).catch(() => null);
  // From DZ_SCHED_AT until tonight's run is done, Atlas is moving visits and writing the visit record: nothing here.
  if (p.min >= D.schedAt(env) && !(run && run.day === p.date && run.step === "done")) return false;
  const { id, body: ours } = await D.loadOurs(env);
  const { sb } = await import("./db");
  // What became of the texts already written (one read): sent, or lost and marked to tell once more.
  const asked = unsettled(ours);
  if (asked.length) {
    const rows = await sb<{ id: string; status: string }[]>(env, "GET", `messages?id=in.(${asked.map(enc).join(",")})&select=id,status`);
    if (settleTold(ours, asked, Object.fromEntries(rows.map((r) => [r.id, r.status])), now, p.date)) await D.saveOurs(env, id, ours);
  }
  const [first] = dueTells(ours, p.date);
  // Marks for today or earlier are dropped: the day has come, and Jobber's reminder covered it.
  const old = Object.entries(ours).filter(([, x]) => x.tell && x.tell.date <= p.date);
  if (!first) {
    if (!old.length) return false;
    for (const [k] of old) delete ours[k].tell;
    await D.saveOurs(env, id, ours);
    return true;
  }
  const entry = ours[first.jobId];
  const nowIso = new Date(now).toISOString();
  const base = { at: nowIso, jobNumber: entry.jobNumber, client: entry.client, date: first.tell.date };
  // Saved again from a fresh read, changing only this visit, and only while its mark is the one worked here.
  const settle = async (told?: Told): Promise<boolean> => {
    const fresh = await D.loadOurs(env);
    const f = fresh.body[first.jobId];
    if (!f || f.tell?.at !== first.tell.at || f.tell?.date !== first.tell.date) return false;
    delete f.tell;
    if (told) f.told = told;
    await D.saveOurs(env, fresh.id, fresh.body);
    return true;
  };
  const skip = async (why: string) => { await settle(); await addLog(env, { ...base, status: "skipped", why }); return true; };
  let claimed: Told | undefined;
  try {
    const j = await readJob(env, first.jobId);
    if (!j) return await skip("the job is gone from Jobber");
    const { isTestJob } = await import("./lightsload");
    if (isTestJob(j.title, j.client?.name)) return await skip("a test job");
    const vw = visitWhy(j.visits.nodes.find((v) => v.id === entry.visitId), first.tell.date, p.date);
    if (vw) return await skip(vw);
    const { normalizePhone } = await import("./safety");
    const ph = j.client?.phones.find((x) => x.primary) ?? j.client?.phones[0];
    const phone = normalizePhone(ph?.number ?? "") ?? null;
    const pre = await phoneWhy(env, phone, !!ph?.smsStopped);
    if (pre) return await skip(pre);
    const { credsFor, getContact, ghlRaw } = await import("./ghl");
    const cr = credsFor(env, "dunzo");
    const dup = await ghlRaw<{ contact?: { id?: string } | null }>(cr, "GET", `/contacts/search/duplicate?locationId=${cr.locationId}&number=${enc(phone!)}`);
    if (!dup.contact?.id) return await skip("not found in GoHighLevel");
    const ct = await getContact(cr, dup.contact.id);
    const u = await customerWhy(env, phone!, ct, true);
    if (u) return await skip(u);
    // Promo customers are told too: this is about their booked job, not the promo conversation (the user, 2026-12-11:
    // "if you have to move something u gotta let customer know").
    const A = await import("./agentlive");
    // An earlier text about this visit still waiting to go is withdrawn: it names the old day, and they never got it.
    const toldBefore = entry.told;
    let withdrawn = false;
    if (toldBefore?.msg && !toldBefore.state) {
      const pulled = await sb<{ id: string }[]>(env, "PATCH", `messages?id=eq.${enc(toldBefore.msg)}&status=in.(pending_approval,approved)`, { status: "skipped" }, "return=representation");
      withdrawn = pulled.length > 0;
    }
    // The day they actually know: the last text unless it was withdrawn, lost or rejected (one going out right now counts), else the last one sent.
    const heardDay = toldBefore && !withdrawn && toldBefore.state !== "lost" && toldBefore.state !== "rejected" ? toldBefore.date : entry.heard?.date;
    if (heardDay === first.tell.date) return await skip("they already know this day");
    // "Moved" only when they really heard of another day; a first text that never reached them is still "booked".
    const kind: Told["kind"] = heardDay ? "moved" : "booked";
    const text = bookText(kind, firstName(j.client?.firstName), workPhrase(j.title, j.lineItems.nodes.map((x) => x.name)), first.tell.date);
    const problems = checkBookText(text);
    if (problems.length) return await skip(`the text did not pass the checks: ${problems.join("; ")}`);
    const msg = crypto.randomUUID();
    // Claimed on the visit record first, so a run cut short never texts the same day twice.
    const told: Told = { date: first.tell.date, kind, at: nowIso, mode, msg, text };
    if (!(await settle(told))) return true;
    claimed = told;
    const res = await A.queue(env, "dunzo", ct, `sched:${kind}`, text, mode === "live" ? "auto" : "approve", false, msg);
    claimed = undefined;
    await addLog(env, { ...base, kind, status: "queued", why: res, text });
    return true;
  } catch (e) {
    // Claimed but the text was not written: the claim is undone so the next run tries again (and if even that fails,
    // the read back above finds no such message after 15 minutes and marks the day to tell once more).
    if (claimed) {
      const c = claimed;
      await (async () => {
        const fresh = await D.loadOurs(env);
        const f = fresh.body[first.jobId];
        if (!f || f.told?.msg !== c.msg) return;
        if (entry.told) f.told = entry.told; else delete f.told;
        if (!f.tell) f.tell = first.tell;
        await D.saveOurs(env, fresh.id, fresh.body);
      })().catch(() => undefined);
    }
    // Left marked for the next run (Jobber busy, GoHighLevel down), and written down.
    await addLog(env, { ...base, status: "skipped", why: `problem, tried again next run: ${(e as Error).message.slice(0, 140)}` }).catch(() => undefined);
    return true;
  }
}

/** The check in sendAgentTexts right before a `sched:` text goes. The reason to stop, or null. */
export async function sendCheck(env: Env, m: { id: string; body: string }, ct: GhlContactFull, now = Date.now()): Promise<string | null> {
  const problems = checkBookText(m.body);
  if (problems.length) return `the text did not pass the checks: ${problems.join("; ")}`;
  const D = await import("./dzsched");
  const { body: ours } = await D.loadOurs(env);
  const hit = Object.entries(ours).find(([, o]) => o.told?.msg === m.id);
  if (!hit) return "the visit is no longer the app's, or a newer text replaced this one";
  const [jobId, o] = hit;
  if (o.tell) return "the visit was moved again since this was written";
  const j = await readJob(env, jobId);
  if (!j) return "the job is gone from Jobber";
  const { isTestJob } = await import("./lightsload");
  if (isTestJob(j.title, j.client?.name)) return "a test job";
  const vw = visitWhy(j.visits.nodes.find((v) => v.id === o.visitId), o.told!.date, D.pacific(now).date);
  if (vw) return vw;
  const { normalizePhone } = await import("./safety");
  const ph = j.client?.phones.find((x) => x.primary) ?? j.client?.phones[0];
  const phone = normalizePhone(ct.phone) ?? normalizePhone(ph?.number ?? "") ?? null;
  const pw = await phoneWhy(env, phone, !!ph?.smsStopped);
  if (pw) return pw;
  // sendAgentTexts has just run unsafe() on this contact itself.
  return customerWhy(env, phone!, ct, false);
}

/** The owner skipped a booking text on Approvals: it is not tried again, and the customer does not count as told. */
export async function markRejected(env: Env, msgId: string): Promise<void> {
  const D = await import("./dzsched");
  const { id, body } = await D.loadOurs(env);
  const o = Object.values(body).find((x) => x.told?.msg === msgId);
  if (!o?.told || o.told.state) return;
  o.told.state = "rejected";
  await D.saveOurs(env, id, body);
}
