import { runAgent } from "./agents";
import { CONSULT, consultBlock, consultFallback, takeBooking, wantsConsult, whenPacific } from "./consult";
import { plainPunctuation, replyProblems } from "./bot";
import { alertTeam } from "./convo";
import { sb } from "./db";
import { upsertContact } from "./flowlive";
import { AGENT_TEXT, STAGES, STAGE_IDS, type JQuote, type Person } from "./flows";
import { stageIds } from "./flowwatch";
import { addNote, addTags, credsFor, getContact, ghlRaw, listOpportunities, moveOpportunity, opportunityStageId, sendSms, type GhlContactFull } from "./ghl";
import { gql } from "./jobber";
import { boughtLines, type QLine } from "./quotelearn";
import { upsertByPhone } from "./ghl";
import { photoThanks } from "./photo";
import { BUSINESS_KNOWLEDGE } from "./knowledge";
import { livePlaybook, salesInsights } from "./library";
import { HOUSE_VOICE } from "./playbook";
import { voiceBlock } from "./voice";
import { readSitesNext, siteBlock } from "./sitepages";
import { OUR_NOTE_PREFIX, blockingNote, ghlNotes } from "./profile";
import { inSendWindow, isSmsDnd, normalizePhone } from "./safety";
import type { Account, Env, GhlCreds } from "./types";

/**
 * The GoHighLevel Agent Studio agents, done by the app (see docs/ghl-agents/SUMMARY.md for what each one did there).
 * Each agent has its own switch (AGENTS_MODE): off, approve (every text waits on Approvals) or auto (texts send by themselves).
 * Every text goes through the same checks twice, when it is written and again right before it is sent: opted out, do not
 * disturb, sending hours, a promo customer (Gus has those), and whether anyone has already said the same thing.
 * That last check is what stops the app and a GoHighLevel agent that is still switched on from both texting someone.
 */
export const AGENT_KEYS = ["ag_approved", "ag_photos", "ag_followup", "ag_audit", "ag_rehash", "ag_upgrade", "ag_clean", "ag_rebook", "ag_details", "ag_requote", "ag_resend"];
/** The two that only write a report. They never text anyone, so they are simply on or off. */
export const REPORT_AGENTS = ["ag_audit", "ag_rehash"];
export type AgentMode = "off" | "approve" | "auto";
export const AGENT_CAMPAIGN = "agent";

/** AGENTS_MODE is a list like "ag_approved:approve,ag_photos:auto". Anything not listed is off. Pure. */
export function agentModes(v: string | undefined): Record<string, AgentMode> {
  const out: Record<string, AgentMode> = {};
  for (const part of (v ?? "").split(",")) {
    const [k, m] = part.split(":").map((x) => x.trim());
    if (AGENT_KEYS.includes(k) && (m === "approve" || m === "auto")) out[k] = m;
  }
  return out;
}
export const agentMode = (env: Env, key: string): AgentMode => agentModes((env as unknown as Record<string, string | undefined>).AGENTS_MODE)[key] ?? "off";

const NAME: Record<Account, string> = { dunzo: "Dunzo Gutters", lights: "Santa's Lights" };
export const FACTS: Record<Account, string> = {
  dunzo: "FACTS YOU MAY USE, and no others: quotes and inspections are free, the price is firm before any work begins, the team is licensed and insured, the work has a 30 day guarantee, and the team is booked out about 2 weeks and goes by route, texting the day before they come (the customer does not need to be home if the crew can reach the outside and any gates). Never give a date.",
  lights: "State no facts about price, timing, availability or guarantees. If they need one, say the team will come back to them. The one exception is Clark's open times for a walkthrough, when they are given under CLARK'S CALENDAR.",
};
const DAY = 86_400_000, HOUR = 3_600_000;
const enc = encodeURIComponent;
const lc = (t?: string[]) => (t ?? []).map((x) => x.toLowerCase().trim());
const NEVER = ["bot-opted-out", "bot-paused", "bot-needs-human"];
const skip = (why: string) => new Error("SKIP: " + why);
const wait = (why: string) => new Error("WAIT: " + why);
const pacific = (d = new Date()) => ({ date: new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(d), hour: Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: "America/Los_Angeles" }).format(d)) % 24 });
export const inWindow = (env: Env) => inSendWindow(new Date(), "America/Los_Angeles", Number(env.BOT_END_HOUR), Number(env.BOT_START_HOUR));
export const isPromo = (env: Env, tags: string[]) => tags.includes("winter promo") || (!!env.BOT_TAG && tags.includes(env.BOT_TAG.toLowerCase().trim()));
const fullName = (ct: GhlContactFull) => [ct.firstName, ct.lastName].filter(Boolean).join(" ") || "A customer";

// ---------- Reading the conversation ----------
export type TMsg = { id?: string; direction?: string; body?: string; dateAdded?: string; attachments?: unknown[]; messageType?: string; source?: string; userId?: string; status?: string; meta?: Record<string, unknown> };
/**
 * The contact's GoHighLevel conversation, oldest first: every text, email and call, from anyone.
 * The agents read the latest 40 (the default). The dashboard asks for more, a page at a time.
 */
export async function thread(c: GhlCreds, contactId: string, opts: { limit?: number; pages?: number } = {}): Promise<TMsg[]> {
  const limit = opts.limit ?? 40, pages = Math.max(1, opts.pages ?? 1);
  const s = await ghlRaw<{ conversations?: { id: string }[] }>(c, "GET", `/conversations/search?locationId=${c.locationId}&contactId=${contactId}&limit=1`);
  const id = s.conversations?.[0]?.id;
  if (!id) return [];
  const all: TMsg[] = [];
  let after = "";
  for (let i = 0; i < pages; i++) {
    const d = await ghlRaw<{ messages?: { messages?: TMsg[]; nextPage?: boolean; lastMessageId?: string } }>(c, "GET", `/conversations/${id}/messages?limit=${limit}${after ? `&lastMessageId=${encodeURIComponent(after)}` : ""}`);
    const got = d.messages?.messages ?? [];
    all.push(...got);
    const next = d.messages?.lastMessageId ?? got.at(-1)?.id;
    if (!d.messages?.nextPage || !next || next === after || got.length < limit) break;
    after = next;
  }
  return all.filter((m) => m.direction === "inbound" || m.direction === "outbound").sort((x, y) => String(x.dateAdded ?? "").localeCompare(String(y.dateAdded ?? "")));
}
export const at = (m: TMsg) => Date.parse(m.dateAdded ?? "") || 0;
export const lines = (th: TMsg[]) => th.filter((m) => (m.body ?? "").trim()).slice(-30).map((m) => `${m.direction === "inbound" ? "CUSTOMER" : "US"}: ${(m.body ?? "").replace(/https?:\/\/\S+/g, "[link]").slice(0, 260)}`);
const ABOUT_PHOTOS = /photo|picture|\bpics?\b/i;

/** Why this person must not be texted, or null when it is fine. */
export async function unsafe(env: Env, ct: GhlContactFull): Promise<string | null> {
  if (!normalizePhone(ct.phone)) return "they have no mobile number";
  if (isSmsDnd(ct)) return "they are on do not disturb";
  if (NEVER.some((t) => lc(ct.tags).includes(t))) return "they are marked do not text";
  const out = await sb<{ contact_id: string }[]>(env, "GET", `optouts?contact_id=eq.${enc(ct.id)}&select=contact_id&limit=1`);
  if (out.length) return "they opted out";
  // The notes are read before every text, fixed wording or written (owner, 2026-12-08). A note saying not to contact them wins.
  const loc = (ct as { locationId?: string }).locationId;
  const acc: Account | null = loc === env.GHL_LOCATION_DUNZO ? "dunzo" : loc === env.GHL_LOCATION_LIGHTS ? "lights" : null;
  const block = acc ? blockingNote(await ghlNotes(credsFor(env, acc), ct.id)) : null;
  return block ? `a note on them says not to contact them: "${block.slice(0, 90)}"` : null;
}

/** Has one of our own agent texts of this kind been written for them lately (waiting, or sent)? */
async function had(env: Env, contactId: string, kind: string, days: number): Promise<boolean> {
  const rows = await sb<{ id: string }[]>(env, "GET", `messages?contact_id=eq.${enc(contactId)}&campaign=eq.${AGENT_CAMPAIGN}&segment=like.${enc(kind)}*&status=in.(pending_approval,approved,sending,sent)&created_at=gte.${new Date(Date.now() - days * DAY).toISOString()}&select=id&limit=1`);
  return rows.length > 0;
}

/** Puts a text in the queue: waiting on Approvals, or approved to send, by the agent's switch. */
export async function queue(env: Env, a: Account, ct: GhlContactFull, segment: string, body: string, mode: AgentMode, force = false, id?: string): Promise<string> {
  const approve = force || mode !== "auto";
  await sb(env, "POST", "messages", { ...(id ? { id } : {}), account: a, contact_id: ct.id, direction: "outbound", body, status: approve ? "pending_approval" : "approved", campaign: AGENT_CAMPAIGN, segment, contact_name: fullName(ct), phone_e164: normalizePhone(ct.phone), timezone: ct.timezone ?? null }, "return=minimal");
  return approve ? "it is waiting on Approvals" : "it sends in the next few minutes";
}

/** One short text written fresh, as the team. Null when the writer chose to send nothing, or broke a rule. */
/** Every note the team and the system have left on this customer, oldest first, so the writer knows the whole history. Internal only. */
export async function notesFor(c: GhlCreds, contactId: string): Promise<string[]> {
  const d = await ghlRaw<{ notes?: { body?: string; dateAdded?: string }[] }>(c, "GET", `/contacts/${contactId}/notes`).catch(() => ({ notes: [] }));
  const all = (d.notes ?? []).filter((n) => (n.body ?? "").trim()).sort((x, y) => String(x.dateAdded ?? "").localeCompare(String(y.dateAdded ?? "")));
  return all.slice(-25).map((n) => `${(n.dateAdded ?? "").slice(0, 10)}: ${(n.body ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 500)}`);
}

async function writeText(env: Env, a: Account, situation: string, history: string[], notes: string[] = [], why?: { skip?: boolean; book?: string }, consult?: { block: string; offer: string[] }): Promise<string | null> {
  const pb = await livePlaybook(env, a).catch(() => null);
  // What they are talking about, matched against every page on the website, so the answer is as good as the team's.
  const site = await siteBlock(env, a, [situation.replace(/^SITUATION:/, ""), ...history.slice(-6)].join(" ")).catch(() => ({ text: "", links: [] as string[] }));
  // The part that is the same on every call comes first and is cached; what changes per customer goes after it.
  const stable = [
    `You write ONE short text message for ${NAME[a]}, a Sacramento ${a === "dunzo" ? "gutter and exterior cleaning" : "Christmas and permanent lighting"} company, to one customer.`,
    HOUSE_VOICE,
    // What the library has learned from the company's own calls and texts, once the owner has switched it on.
    voiceBlock(pb?.voice ?? (a === "dunzo" ? env.VOICE_PROFILE : undefined)),
    salesInsights(pb),
    "WHAT THE BUSINESS DOES (from both companies' websites). Background so you understand what they are asking about. The fixed rules below still decide what you may say:\n" + BUSINESS_KNOWLEDGE,
    "YOUR JOB is to help this customer get to yes, the way our best salesperson would (owner, 2026-12-09). Clear up whatever is holding them back: answer the real question behind what they said, compare options honestly when they are weighing them up, show proof (a real job, a guide on our website), make the next step feel easy, and when they are ready, tell them how to go ahead. Warm and helpful, never pushy, and never make anything up: only mention what they, the notes or the website actually said, and never add a detail or worry of your own.",
    "FIXED RULES: one text, one to three short sentences, under 300 characters not counting a link. Answer what they actually asked, properly, the way someone on the team who knows the work would. Write as the team (we), never as a named person, and never say who is typing. No em dashes and no hyphens. Never state a price, a discount, a deadline or a date for the work: if they ask when, say honestly how booking works and that the team will confirm their day. At most one link, copied exactly from FROM OUR WEBSITE or PAGES YOU MAY LINK, and only when it genuinely helps; put it at the end on its own. Never mention automation, stages, notes or anything internal. Never repeat a line that is already in the conversation. If the right move is to send nothing (they asked for time, they said no, or a person is clearly already handling it), reply with exactly SKIP. Output only the text.",
    FACTS[a],
  ].filter(Boolean).join("\n");
  const system = [
    stable,
    site.text,
    // Clark's calendar, when they want to talk with Clark (owner, 2026-12-10). Its link and its offered times are allowed.
    consult?.block ?? "",
  ].filter(Boolean).join("\n");
  const raw = await runAgent(env, { name: "dash", system, cachePrefix: stable, maxTokens: 500, model: env.BOT_MODEL }, [{ role: "user", content: `${situation}\n\n${notes.length ? "THE TEAM'S NOTES ON THIS CUSTOMER, oldest first (calls, quote details, what was said and agreed before). Read all of it before you write, so you know the whole history and never ask for something they already told us. These are internal: never quote them, never mention that notes exist, and never state a price from them.\n" + notes.join("\n") + "\n\n" : ""}${history.length ? "THE CONVERSATION SO FAR:\n" + history.join("\n") : "There has been no conversation yet."}\n\nWrite the text.` }]);
  if (/^\W*skip\W*$/i.test(raw)) { if (why) why.skip = true; return null; }
  const picked = consult ? takeBooking(raw.trim(), consult.offer) : { text: raw.trim(), check: raw.trim(), slot: null as string | null, problem: undefined as string | undefined };
  const text = plainPunctuation(picked.text.replace(/^["'\s]+|["'\s]+$/g, ""));
  const len = text.replace(/https?:\/\/\S+/g, "").trim().length;
  // The checks read the writer's own words: Clark's times are put in by the code, so a date it typed itself is still caught.
  const ok = !picked.problem && !replyProblems(plainPunctuation(picked.check), consult ? [...site.links, CONSULT[a].link] : site.links).length && len <= 360 && !!text;
  if (ok && picked.slot && why) why.book = picked.slot;
  return ok ? text : null;
}

// ---------- Photos ----------
/** Is the address somewhere the team works? Rules only, no guessing: a clear miss goes to a person to confirm. Pure. */
export function addressCheck(ct: { address1?: string; state?: string; postalCode?: string }): "ok" | "missing" | "outside" {
  const state = (ct.state ?? "").trim().toLowerCase();
  if (state && state !== "ca" && state !== "california") return "outside";
  const zip = (ct.postalCode ?? "").trim();
  if (/^\d{5}/.test(zip)) return /^(942|956|957|958|959)/.test(zip) ? "ok" : "outside";
  return (ct.address1 ?? "").trim() ? "ok" : "missing";
}

/** Days after the first photo request on which a reminder is due: next morning, daily for 2 days, every second day for the rest of week 1, twice in week 2, once in week 3. Then it stops. */
export const REMINDER_DAYS = [1, 2, 4, 6, 9, 12, 17];
/** Is reminder number `done + 1` due, `days` calendar days after the first request? Pure. */
export function reminderDue(done: number, days: number): "due" | "wait" | "finished" {
  if (done >= REMINDER_DAYS.length) return "finished";
  return days >= REMINDER_DAYS[done] ? "due" : "wait";
}

export function photoRequestText(a: Account, first: string | undefined, askAddress: boolean): string {
  const base = AGENT_TEXT[a].photoRequest + (a === "dunzo" ? " Photos of each side of the house help, plus close ups of any problem areas." : "");
  const hi = first?.trim() ? `Hi ${first.trim()}, t${base.slice(1)}` : base;
  return `${hi}${askAddress ? " Could you also send the full address of the property?" : ""} The ${NAME[a]} team`;
}

const PHOTO_LINK = /share\.quo|quo share|https?:\/\/\S+\.(jpe?g|png|heic|webp|gif)\b/i;
/** Have they already sent photos? Looks at the notes (Quo share links, picture links) and at pictures texted in. */
async function photoEvidence(c: GhlCreds, contactId: string): Promise<{ found: boolean; bySms: boolean; th: TMsg[] }> {
  const th = await thread(c, contactId);
  const bySms = th.some((m) => m.direction === "inbound" && (m.attachments ?? []).length > 0);
  if (bySms) return { found: true, bySms, th };
  const notes = await ghlNotes(c, contactId);
  const found = notes.some((n) => PHOTO_LINK.test(n.body) && !n.body.startsWith(OUR_NOTE_PREFIX) && !/^text sent from quo/i.test(n.body.trim()));
  return { found, bySms: false, th };
}

/** What the person wrote to us: texts, chat and email, without the contact card a website chat collects or system lines. Pure. */
export function theirWords(th: TMsg[]): string[] {
  return th.filter((m) => m.direction === "inbound" && !/ACTIVITY|INFO|CALL/i.test(m.messageType ?? ""))
    .map((m) => (m.body ?? "").trim()).filter((b) => b && !/^contact information:/i.test(b));
}
/** The model's answer, read strictly: lead true or false, and why. Null when it cannot be read. Pure. */
export function parseAsked(raw: string): { lead: boolean; why: string } | null {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { const o = JSON.parse(m[0]) as { lead?: unknown; why?: unknown }; return typeof o.lead === "boolean" ? { lead: o.lead, why: String(o.why ?? "").slice(0, 200) } : null; } catch { return null; }
}
/**
 * Did this person actually ask us for work at their place? A website chat about something else is not a lead: Pamela asked the
 * Santa's Lights chatbot about driving round the Fabulous 40s to see the lights, the chatbot made her a lead, and she was
 * asked for photos of her house twice (owner, 2026-12-12). With nothing written by them (a form, a call) it counts as a lead,
 * as before. Null when the model could not be read: the caller tries again later and sends nothing meanwhile.
 */
export async function askedForWork(env: Env, a: Account, th: TMsg[]): Promise<{ lead: boolean; why: string } | null> {
  const words = theirWords(th).slice(-20);
  if (!words.length) return { lead: true, why: "nothing written by them, so the lead stands" };
  const system = `You check leads for ${NAME[a]}, a Sacramento ${a === "dunzo" ? "gutter and exterior cleaning" : "Christmas and permanent lighting"} company. You are given what one person wrote to us (texts, website chat, email). Answer whether they want ${NAME[a]} to quote or do work at a property: lights put up or taken down, permanent lighting, gutters, cleaning, repairs and the like, even if they only asked a price or said they were interested. Someone who only asked about something else (where to see Christmas lights, directions, a job, selling to us, a wrong number, small talk) is NOT a lead. When unsure, they are a lead. Reply with JSON only: {"lead": true or false, "why": "a few plain words"}`;
  const raw = await runAgent(env, { name: "dash", system, maxTokens: 600, model: env.BOT_MODEL }, [{ role: "user", content: "WHAT THEY WROTE, oldest first:\n" + words.map((w) => "- " + w.slice(0, 500)).join("\n") }]).catch(() => "");
  return parseAsked(raw);
}

/** Photos are in: move the lead to Photos Received, check the move happened, tag it, and thank them once if they texted the photos in. */
async function markPhotos(env: Env, a: Account, c: GhlCreds, ct: GhlContactFull, oppId: string, thanks: AgentMode | null): Promise<string> {
  const to = (await stageIds(env, a))["photos received"];
  if (!to) throw new Error("This pipeline has no Photos Received stage");
  await moveOpportunity(c, oppId, to);
  if ((await opportunityStageId(c, oppId)) !== to) {
    await alertTeam(env, `Photos are in from ${fullName(ct)} but the move to Photos Received could not be confirmed. Please check.`);
    throw new Error("The move to Photos Received could not be confirmed");
  }
  await addTags(c, ct.id, ["photos received"]);
  let said = "no thank you needed";
  if (thanks && !(await unsafe(env, ct)) && !(await had(env, ct.id, "photos:thanks", 30))) said = "thank you written, " + (await queue(env, a, ct, "photos:thanks", photoThanks(a, ct.firstName), thanks));
  await addNote(c, ct.id, `${OUR_NOTE_PREFIX}Photos received. Moved to Photos Received.`).catch(() => undefined);
  return `Photos found: moved to Photos Received and tagged photos received, ${said}`;
}

/** The lead's open opportunity in the company's main pipeline, with whether it is still in New Lead. */
async function leadOpp(env: Env, a: Account, c: GhlCreds, contactId: string, oppId?: string) {
  const opps = await listOpportunities(c, contactId);
  const opp = opps.find((x) => x.id === oppId) ?? opps.find((x) => x.pipelineId === STAGES[a].pipeline && x.status === "open");
  const newLead = (await stageIds(env, a))["new lead"];
  return { opp, inNewLead: !!opp && opp.pipelineStageId === newLead };
}

/** A photo texted to the Quo number: find the lead and mark the photos in. The team answers on Quo, so no thank you is sent. */
export async function photosFromQuo(env: Env, a: Account, phone: string | undefined): Promise<string> {
  if (agentMode(env, "ag_photos") === "off" || !normalizePhone(phone ?? "")) return "";
  const c = credsFor(env, a);
  const d = await ghlRaw<{ contact?: { id: string } }>(c, "GET", `/contacts/search/duplicate?locationId=${c.locationId}&number=${enc(normalizePhone(phone ?? "") as string)}`).catch(() => null);
  if (!d?.contact?.id) return "";
  const ct = await getContact(c, d.contact.id);
  if (isPromo(env, lc(ct.tags))) return "";
  const { opp, inNewLead } = await leadOpp(env, a, c, ct.id);
  if (!opp || !inNewLead) return "";
  return markPhotos(env, a, c, ct, opp.id, null);
}

// ---------- One event from the flow queue ----------
type Run = { id: number; flow: string; account: Account; subject: string; plan: { data?: Record<string, unknown>; catchUp?: boolean; at?: string } };

/** Does one queued agent event. Returns a short plain note of what was done. "SKIP:" and "WAIT:" errors mean what they do in the flows. */
export async function runAgentFlow(env: Env, r: Run): Promise<string> {
  const a = r.account, c = credsFor(env, a), mode = agentMode(env, r.flow);
  if (mode === "off") throw skip("this agent is switched off");
  if (r.plan.catchUp) throw skip("old event: no text is sent late");
  const d = (r.plan.data ?? {}) as Record<string, unknown>;
  const person = (d.person ?? {}) as Person;

  if (r.flow === "ag_approved") {
    if (Date.now() - Date.parse(r.plan.at ?? "") > 36 * HOUR) throw skip("the quote was approved more than a day ago");
    if (!inWindow(env)) throw wait("outside 8am to 8pm, it goes in the morning");
    const ct = await getContact(c, await upsertContact(c, person, {}).catch(() => { throw skip("no phone or email to find them by"); }));
    if (isPromo(env, lc(ct.tags))) throw skip("promo customer: Gus thanks them");
    const why = await unsafe(env, ct);
    if (why) throw skip(why);
    if (await had(env, ct.id, "approved", 30)) throw skip("already thanked");
    const promoThanks = await sb<{ id: string }[]>(env, "GET", `messages?contact_id=eq.${enc(ct.id)}&campaign=eq.thanks&select=id&limit=1`);
    if (promoThanks.length) throw skip("already thanked by the promo");
    const th = await thread(c, ct.id);
    if (th.some((m) => m.direction === "outbound" && /approving your/i.test(m.body ?? "") && Date.now() - at(m) < 7 * DAY)) throw skip("a thank you has already gone out, from GoHighLevel or the team");
    const body = AGENT_TEXT[a].approved(ct.firstName?.trim() ?? "") + (a === "dunzo" ? " The Dunzo Gutters team" : "");
    return "Thank you written, " + (await queue(env, a, ct, "approved", body, mode));
  }

  if (r.flow === "ag_rebook") {
    const B = await import("./booking");
    const e = d as unknown as import("./booking").BookingData;
    if (!e.contactId || (e.how !== "cancelled" && e.how !== "noshow")) throw skip("not a cancelled or missed booking");
    if (Date.now() - Date.parse(r.plan.at ?? "") > 48 * HOUR) throw skip("it fell through more than two days ago");
    if (!inWindow(env)) throw wait("outside 8am to 8pm, it goes in the morning");
    const ct = await getContact(c, e.contactId);
    const why = await unsafe(env, ct);
    if (why) throw skip(why);
    if (await had(env, ct.id, "rebook", 14)) throw skip("already asked to rebook");
    const events = await B.bookingEvents(env, a, Date.now() - DAY, Date.now() + 120 * DAY);
    if (B.hasAnother(events, e.contactId, e.id)) throw skip("they already have another visit booked");
    const th = await thread(c, ct.id);
    if (th.some((m) => m.direction === "outbound" && Date.now() - at(m) < 2 * DAY && /rebook|reschedul|new time|another time/i.test(m.body ?? ""))) throw skip("someone has already asked them to rebook");
    return "Rebook text written, " + (await queue(env, a, ct, "rebook:" + e.how, B.rebookText(a, ct.firstName, e.how), mode));
  }

  if (r.flow === "ag_requote") {
    const T = await import("./takedown");
    const o = d as { clientId?: string; season?: number };
    if (!o.clientId || !o.season) throw skip("no client on the takedown");
    if (Date.now() - Date.parse(r.plan.at ?? "") > 7 * DAY) throw skip("the takedown was closed more than a week ago");
    if (!inWindow(env)) throw wait("outside 8am to 8pm, it goes in the morning");
    const plan = await T.requotePlan(env, o.clientId, o.season);
    if (!("lines" in plan)) throw skip(plan.problem);
    const money = "$" + plan.total.toLocaleString("en-US", { maximumFractionDigits: 2 });
    // On approve nothing leaves without a person: the draft waits in Jobber, and is sent from there.
    if (mode !== "auto") {
      const q = await T.makeRequote(env, o.clientId, plan.propertyId, plan.job, plan.lines, o.season, false);
      return `Draft repeat quote #${q.quoteNumber} made (${money}, $${T.REQUOTE_DEPOSIT} deposit). It waits in Jobber for a person to send`;
    }
    const ct = await getContact(c, await upsertContact(c, person, {}).catch(() => { throw skip("no phone or email to find them by"); })) as GhlContactFull & { email?: string };
    const noText = await unsafe(env, ct);
    const mailOk = !!ct.email && !ct.dnd && !["active", "permanent"].includes(String((ct.dndSettings as Record<string, { status?: string }> | undefined)?.Email?.status ?? "").toLowerCase());
    if (noText && !mailOk) throw skip(`${noText}, and they cannot be emailed`);
    if (await had(env, ct.id, "requote", 200)) throw skip("their repeat quote has already gone");
    const q = await T.makeRequote(env, o.clientId, plan.propertyId, plan.job, plan.lines, o.season, true);
    if (!q.clientHubUri) {
      await alertTeam(env, `From The Nest app: repeat quote #${q.quoteNumber} for ${r.subject} was made, but Jobber gave no customer link, so nothing was sent to them. Send it from Jobber.`).catch(() => undefined);
      return `Repeat quote #${q.quoteNumber} made (${money}), but Jobber gave no customer link. The team was told to send it from Jobber`;
    }
    const first = ct.firstName?.trim() || person.firstName || "";
    const did: string[] = [];
    if (!noText) did.push("text: " + (await queue(env, a, ct, "requote", T.requoteText(first, o.season, q.clientHubUri), mode))); else did.push(`no text (${noText})`);
    if (mailOk) { await ghlRaw(c, "POST", "/conversations/messages", { type: "Email", contactId: ct.id, subject: `Your Christmas lights for ${o.season + 1}`, html: T.requoteEmailHtml(first, o.season, q.clientHubUri) }); did.push("email sent"); } else did.push("no email");
    return `Repeat quote #${q.quoteNumber} made and sent (${money}, $${T.REQUOTE_DEPOSIT} deposit): ${did.join(", ")}`;
  }

  if (r.flow === "ag_details") {
    const I = await import("./intake");
    const o = d as { id?: string; contactId?: string; createdAt?: string };
    if (!o.id || !o.contactId) throw skip("no lead or contact to work on");
    const age = Date.now() - Date.parse(o.createdAt ?? "");
    if (!(age < 24 * HOUR)) throw skip("the lead came in more than a day ago");
    if (age < 2 * 60_000) throw wait("two minutes after the lead comes in, so its details are in place");
    const { stageIds } = await import("./flowwatch");
    const trigger = (await stageIds(env, a))["internal lead capture - trigger"];
    const opp = (await ghlRaw<{ opportunity?: { status?: string; pipelineStageId?: string } }>(c, "GET", `/opportunities/${o.id}`)).opportunity;
    if (!opp || opp.status !== "open") throw skip("the lead is no longer open");
    if (trigger && opp.pipelineStageId === trigger) throw wait("the lead form is still being worked through");
    const raw = (await ghlRaw<{ contact?: GhlContactFull & { email?: string; customFields?: { id: string; value?: unknown }[] } }>(c, "GET", `/contacts/${o.contactId}`)).contact;
    if (!raw) throw skip("the contact is gone");
    const why = await unsafe(env, raw);
    if (why) throw skip(why);
    if (isPromo(env, lc(raw.tags))) throw skip("promo customer: Gus has the conversation");
    if (await had(env, raw.id, "details", 30)) throw skip("their details have already been sent");
    const fields = await ghlRaw<{ customFields?: { id: string; fieldKey?: string }[] }>(c, "GET", `/locations/${c.locationId}/customFields`);
    const fid = (fields.customFields ?? []).find((x) => x.fieldKey === "contact." + I.SUMMARY_FIELD[a])?.id;
    const summary = String((raw.customFields ?? []).find((x) => x.id === fid)?.value ?? "").trim();
    if (!summary) throw skip("there are no quote details on the contact to send");
    const th = await thread(c, raw.id);
    if (th.some((m) => m.direction === "outbound" && Date.now() - at(m) < 2 * DAY && /details for the quote you requested|here is what we have/i.test(m.body ?? ""))) throw skip("their quote details have already gone out, from GoHighLevel or the team");
    if (!inWindow(env)) throw wait("outside 8am to 8pm, it goes in the morning");
    // A summary that breaks a rule for customer texts (a price that is not approved, a strange link) is left out, not sent.
    let body = plainPunctuation(I.detailsText(a, raw.firstName, summary));
    const clean = !replyProblems(body).length;
    if (!clean) body = I.detailsText(a, raw.firstName, "");
    const res = await queue(env, a, raw, "details", body, mode);
    // The email goes with it only when the agent sends by itself: on approve, nothing leaves without a person.
    let mail = "";
    if (mode === "auto" && raw.email && !raw.dnd && !["active", "permanent"].includes(String((raw.dndSettings as Record<string, { status?: string }> | undefined)?.Email?.status ?? "").toLowerCase())) {
      await ghlRaw(c, "POST", "/conversations/messages", { type: "Email", contactId: raw.id, subject: `Your ${I.COMPANY[a]} quote request`, html: I.detailsEmailHtml(a, raw.firstName, clean ? summary : "") });
      mail = ", and the same by email";
    }
    return `Quote details written${clean ? "" : " (the summary was left out: it broke a rule for customer texts)"}, ${res}${mail}`;
  }

  if (r.flow === "ag_followup") {
    const q = d as unknown as JQuote;
    const sent = Date.parse(q.sentAt ?? r.plan.at ?? "");
    if (Date.now() - sent < 10 * 60_000) throw wait("10 minutes after the quote goes out");
    if (Date.now() - sent > 24 * HOUR) throw skip("the quote went out more than a day ago");
    if (!inWindow(env)) throw wait("outside 8am to 8pm");
    const ct = await getContact(c, await upsertContact(c, person, {}).catch(() => { throw skip("no phone or email to find them by"); }));
    if (isPromo(env, lc(ct.tags))) throw skip("promo customer: Gus and Dash follow these up");
    const why = await unsafe(env, ct);
    if (why) throw skip(why);
    if ((await had(env, ct.id, "followup:confirm", 7)) || (await had(env, ct.id, "followup:nudge", 7))) throw skip("already checked in with them this week");
    // A repeat quote already went with its own text. No second text now, but it is kept for the usual follow ups (owner, 2026-12-08).
    if (await had(env, ct.id, "requote", 3)) return "Quote check not needed: the repeat quote went with its own text. The usual follow ups run from here";
    const phone = normalizePhone(ct.phone) as string;
    const quo = await sb<{ id: number }[]>(env, "GET", `flow_runs?flow=in.(quo_out,quo_in)&subject=eq.${enc(phone)}&created_at=gte.${new Date(sent).toISOString()}&select=id&limit=1`);
    if (quo.length) throw skip("the team is already texting them from Quo");
    const th = await thread(c, ct.id);
    if (th.some((m) => at(m) > sent)) throw skip("someone has already been in touch since the quote went out");
    const items = (q.items ?? []).map((i) => i.name).filter(Boolean).slice(0, 4).join(", ");
    const text = await writeText(env, a, `SITUATION: we sent ${ct.firstName || "this customer"} a quote a few minutes ago${items ? " for: " + items : ""}. Check in once to make sure the quote came through, and make it easy to ask a question. Do not mention the price.`, lines(th), await notesFor(c, ct.id));
    if (!text) throw skip("the writer chose to send nothing");
    return "Quote check written, " + (await queue(env, a, ct, "followup:confirm", text, mode));
  }

  if (r.flow === "ag_photos") {
    const o = d as { id?: string; contactId?: string };
    if (!o.contactId) throw skip("no contact on the lead");
    const ct = await getContact(c, o.contactId).catch(() => { throw skip("the contact is no longer in GoHighLevel (removed as spam, or deleted)"); });
    const tags = lc(ct.tags);
    if (isPromo(env, tags)) throw skip("promo customer: Gus has them");
    if (tags.some((t) => t.replace(/-/g, " ") === "ai visualizer")) throw skip("they used the AI visualizer, so no photos are needed");
    const { opp, inNewLead } = await leadOpp(env, a, c, ct.id, o.id);
    if (!opp) throw skip("no open lead found");
    if (!inNewLead) throw skip("the lead has already moved on from New Lead");
    if (tags.includes("photos received")) return markPhotos(env, a, c, ct, opp.id, null);
    // Quote draft (QUOTE_BOT approve or live) has every Dunzo lead: it asks for what it needs itself, so this agent
    // still marks photos and moves the stage, but sends no photo request and no thank you of its own.
    const Q = await import("./quotebot");
    const qbHas = Q.qbTakesLead(Q.qbMode(env), a, tags, false);
    const ev = await photoEvidence(c, ct.id);
    if (ev.found) return markPhotos(env, a, c, ct, opp.id, ev.bySms && !qbHas ? mode : null);
    if (qbHas) return "Quote draft has this lead, so no photo request from this agent";
    const why = await unsafe(env, ct);
    if (why) throw skip(why);
    if (ev.th.some((m) => m.direction === "outbound" && ABOUT_PHOTOS.test(m.body ?? "") && Date.now() - at(m) < 20 * HOUR)) throw skip("they were asked for photos in the last 20 hours, by GoHighLevel or the team");
    if (await had(env, ct.id, "photos", 21)) throw skip("already asked for photos");
    const asked = await askedForWork(env, a, ev.th);
    if (!asked) throw wait("could not check what they wrote");
    if (!asked.lead) throw skip("they did not ask us for work (" + asked.why + "), so no photo request");
    const where = addressCheck(ct);
    if (where === "outside") return "Address looks outside the area (" + [ct.city, ct.state, ct.postalCode].filter(Boolean).join(" ") + "). The polite no is written and " + (await queue(env, a, ct, "photos:ghost", AGENT_TEXT[a].outOfArea, mode, true)) + ". Nothing is tagged or moved unless you approve it.";
    if (!inWindow(env)) throw wait("outside 8am to 8pm");
    return "Photo request written, " + (await queue(env, a, ct, "photos:request", photoRequestText(a, ct.firstName, where === "missing"), mode));
  }
  throw skip("this agent has no live version yet");
}

// ---------- Sending what has been approved ----------
const ANSWER_WAIT = 5 * 60_000, QB_REPLY_WAIT = 3 * 60_000;
type Out = { id: string; account: Account; contact_id: string; body: string; segment: string | null; created_at: string };

/** Has anything been texted to them since the customer message an answer written at `made` replies to? Pure. */
export function answeredSince(th: TMsg[], made: number): boolean {
  const ins = th.filter((x) => x.direction === "inbound" && at(x) <= made + 1000).map(at);
  const since = ins.length ? Math.max(...ins) : made;
  return th.some((x) => x.direction === "outbound" && at(x) > since && !/ACTIVITY/i.test(x.messageType ?? "") && (x.body ?? "").trim() !== "");
}

/** Which approved texts go this run: answers only once they have waited, and at most one booking text (`sched:`). Pure. */
export function pickAgentRows<T extends { segment: string | null; created_at: string }>(all: T[], max: number, now: number): T[] {
  let sched = 0;
  return all.filter((m) => (m.segment !== "followup:answer" || now - Date.parse(m.created_at) >= ANSWER_WAIT) && (m.segment !== "qb:reply" || now - Date.parse(m.created_at) >= QB_REPLY_WAIT))
    .filter((m) => !(m.segment ?? "").startsWith("sched:") || sched++ === 0).slice(0, max);
}

/** Sends approved agent texts, a few a run, checking each one again first. */
export async function sendAgentTexts(env: Env, max = 3, answersOnly = false): Promise<{ sent: number; skipped: number }> {
  const res = { sent: 0, skipped: 0 };
  if (!inWindow(env)) return res;
  // Booking texts (src/dzbooktext.ts) wait on a day off unless DZ_BOOK_TEXT_BLACKOUT is send: left out of the read itself,
  // so a pile of them held on a day off never blocks the other texts.
  const schedHold = !answersOnly && (await import("./dzbooktext")).holdToday(env);
  const all = await sb<Out[]>(env, "GET", `messages?campaign=eq.${AGENT_CAMPAIGN}&status=eq.approved${answersOnly ? "&segment=in.(followup:answer,qb:reply,qb:ask,qb:video,qb:done)" : ""}${schedHold ? "&or=(segment.is.null,segment.not.like.sched*)" : ""}&order=created_at.asc&limit=${max + 8}&select=id,account,contact_id,body,segment,created_at`);
  // An answer to a customer waits 5 minutes, so a person can take it first (owner, 2026-12-09). Quote draft writes its
  // answer a minute or two after the message came in, so its answer waits 3 minutes more.
  // At most one booking text a run: its own check reads the visit record, Jobber and STOP in both companies (about 14
  // calls with the send), so the rest of the cron keeps room inside the 50 call limit. The others wait for the next run.
  const rows = pickAgentRows(all, max, Date.now());
  for (const m of rows) {
    const claimed = await sb<{ id: string }[]>(env, "PATCH", `messages?id=eq.${m.id}&status=eq.approved`, { status: "sending" }, "return=representation");
    if (!claimed.length) continue;
    const seg = m.segment ?? "";
    try {
      const c = credsFor(env, m.account);
      const ct = await getContact(c, m.contact_id);
      const th = await thread(c, m.contact_id);
      const made = Date.parse(m.created_at);
      const recentOut = (re: RegExp | null, ms: number) => th.some((x) => x.direction === "outbound" && Date.now() - at(x) < ms && (!re || re.test(x.body ?? "")));
      // A booking text goes to a promo customer too: it is about their booked job (the user, 2026-12-11: "if you have to
      // move something u gotta let customer know").
      let stop = (await unsafe(env, ct)) ?? (!seg.startsWith("sched:") && isPromo(env, lc(ct.tags)) ? "promo customer" : null);
      if (!stop && Date.now() - made > 48 * HOUR) stop = "written more than two days ago";
      if (!stop && seg !== "photos:thanks" && seg !== "followup:answer" && !seg.startsWith("sched:") && th.some((x) => x.direction === "inbound" && at(x) > made)) stop = "they replied after it was written";
      if (!stop && seg === "approved" && recentOut(/approving your/i, 7 * DAY)) stop = "a thank you already went out";
      if (!stop && (seg === "photos:request" || seg === "photos:remind") && recentOut(ABOUT_PHOTOS, 20 * HOUR)) stop = "they were asked for photos in the last 20 hours";
      // The lead moved on while the ask waited (Ian Johnson, 2026-12-11: Clark quoted him and he approved in three minutes,
      // and the photo request still went eight minutes later). Read again right before sending.
      if (!stop && (seg === "photos:request" || seg === "photos:remind")) {
        const tg = lc(ct.tags);
        if (tg.some((t) => /^(quote sent|quote approved|photos received|won)$/.test(t))) stop = "the lead moved on: tagged " + tg.filter((t) => /^(quote sent|quote approved|photos received|won)$/.test(t)).join(", ");
        else if (!(await leadOpp(env, m.account, c, m.contact_id)).inNewLead) stop = "the lead has moved on from New Lead";
      }
      if (!stop && seg === "photos:thanks" && recentOut(/photo|picture|pics/i, 20 * HOUR) && th.some((x) => x.direction === "outbound" && /thank/i.test(x.body ?? "") && Date.now() - at(x) < 20 * HOUR)) stop = "they were already thanked";
      if (!stop && seg.startsWith("followup:") && seg !== "followup:answer" && recentOut(null, 16 * HOUR)) stop = "someone texted them in the last 16 hours";
      // A weekly check in (src/checkin.ts) never goes to someone who texted with anyone in the 5 days before it goes.
      if (!stop && seg.startsWith("checkin:") && th.some((x) => (x.body ?? "").trim() && !/ACTIVITY/i.test(x.messageType ?? "") && Date.now() - at(x) < 5 * DAY)) stop = "someone texted with them in the last 5 days";
      // A booking text (src/dzbooktext.ts): checked again in full, and only while it is still the latest for the visit
      // and the visit is still on that day in Jobber and not complete. A reply from them does not stop it: the day still stands.
      if (!stop && seg.startsWith("sched:")) stop = await (await import("./dzbooktext")).sendCheck(env, m, ct);
      const answer = seg === "followup:answer" || seg.startsWith("qb:");
      // Anything sent to them since the message being answered counts, even a reply that landed a second before this one
      // was written (GoHighLevel's own AI answered in 8 seconds, Jericho and Gabriel, 2026-12-10).
      if (!stop && answer && answeredSince(th, made)) stop = "someone already answered them";
      if (!stop && answer && (await sb<{ id: number }[]>(env, "GET", `flow_runs?flow=eq.quo_out&subject=eq.${enc(normalizePhone(ct.phone) ?? "")}&created_at=gte.${new Date(made).toISOString()}&select=id&limit=1`)).length) stop = "the team answered them from Quo";
      if (stop) { await sb(env, "PATCH", `messages?id=eq.${m.id}`, { status: "skipped" }, "return=minimal"); res.skipped++; continue; }
      let text = m.body;
      // An answer that books a consult with Clark: book the time first. If it cannot be booked, they get the link instead.
      if (seg === "followup:answer" || seg.startsWith("qb:")) {
        const [pick] = await sb<{ id: number; body: { slot: string } }[]>(env, "GET", `library?kind=eq.consultpick&body->>msg=eq.${m.id}&select=id,body&limit=1`);
        if (pick) {
          const r = await (await import("./booking")).bookConsult(env, m.account, m.contact_id, pick.body.slot, fullName(ct));
          await sb(env, "PATCH", `library?id=eq.${pick.id}`, { body: { ...pick.body, msg: m.id, result: r } }, "return=minimal").catch(() => undefined);
          if (r.ok && !r.already) {
            await addNote(c, m.contact_id, `${OUR_NOTE_PREFIX}Booked ${CONSULT[m.account].what} by text for ${whenPacific(pick.body.slot)}.`).catch(() => undefined);
            await alertTeam(env, `Consult booked with Clark: ${fullName(ct)} (${NAME[m.account]}), ${whenPacific(pick.body.slot)}.`).catch(() => undefined);
          } else if (!r.ok) {
            text = consultFallback(m.account, ct.firstName, r.why);
            await alertTeam(env, `${fullName(ct)} (${NAME[m.account]}) picked ${whenPacific(pick.body.slot)} with Clark but it was not booked (${r.why}). They were sent the booking link.`).catch(() => undefined);
          }
        }
      }
      await sendSms(c, m.contact_id, text);
      await sb(env, "PATCH", `messages?id=eq.${m.id}`, { status: "sent", sent_at: new Date().toISOString(), ...(text !== m.body ? { body: text } : {}) }, "return=minimal");
      res.sent++;
      // The polite no was approved by a person: now mark the lead the way the GoHighLevel agent did.
      if (seg === "photos:ghost") {
        await addTags(c, m.contact_id, ["ghost"]).catch(() => undefined);
        const opp = (await listOpportunities(c, m.contact_id)).find((x) => x.pipelineId === STAGES[m.account].pipeline && x.status === "open");
        if (opp) await moveOpportunity(c, opp.id, STAGE_IDS[m.account].lost).catch(() => undefined);
        await addNote(c, m.contact_id, `${OUR_NOTE_PREFIX}Address is outside the area. Told them, tagged ghost and moved to Lost.`).catch(() => undefined);
      }
    } catch { await sb(env, "PATCH", `messages?id=eq.${m.id}`, { status: "failed" }, "return=minimal"); }
  }
  return res;
}

// ---------- What the agents remember between runs ----------
interface State { checked: Record<string, string>; stopped: Record<string, boolean>; rehash: Record<string, { month: string; done: string[]; finished?: boolean }>; resend?: Record<string, number> }
async function getState(env: Env): Promise<{ id: number | null; s: State }> {
  const rows = await sb<{ id: number; body: Partial<State> }[]>(env, "GET", "library?kind=eq.agentstate&select=id,body&order=id.desc&limit=1");
  const b = rows[0]?.body ?? {};
  return { id: rows[0]?.id ?? null, s: { checked: b.checked ?? {}, stopped: b.stopped ?? {}, rehash: b.rehash ?? {}, resend: b.resend ?? {} } };
}
async function saveState(env: Env, id: number | null, s: State, today: string): Promise<void> {
  for (const k of Object.keys(s.checked)) if (s.checked[k] !== today) delete s.checked[k];
  if (id) await sb(env, "PATCH", `library?id=eq.${id}`, { body: s }, "return=minimal");
  else await sb(env, "POST", "library", { company: "all", kind: "agentstate", body: s }, "return=minimal");
}
type Mine = { contact_id: string; segment: string | null; status: string; sent_at: string | null; created_at: string };
const WAITING = ["pending_approval", "approved", "sending"];
const daysBetween = (fromIso: string, today: string) => Math.round((Date.parse(today + "T12:00:00Z") - Date.parse(pacific(new Date(fromIso)).date + "T12:00:00Z")) / DAY);

/** The 9am photo reminders: for each lead still waiting on photos, write the next reminder when it is due. */
export async function photoReminders(env: Env, max = 4): Promise<Record<string, number>> {
  const mode = agentMode(env, "ag_photos"), res = { looked: 0, written: 0, photosFound: 0, stopped: 0 };
  if (mode === "off") return res;
  const today = pacific().date;
  const { id, s } = await getState(env);
  const runs = await sb<{ id: number; account: Account; data: { id?: string; contactId?: string } | null }[]>(env, "GET", `flow_runs?flow=eq.ag_photos&mode=in.(done,skipped)&or=(verdict_note.like.Photo%20request*,verdict_note.like.they%20were%20asked%20for%20photos*)&created_at=gte.${new Date(Date.now() - 24 * DAY).toISOString()}&select=id,account,data:plan->data&order=created_at.desc&limit=200`);
  for (const r of runs) {
    const cid = r.data?.contactId, key = "p" + r.id;
    if (!cid || s.checked[key] === today || s.stopped[key]) continue;
    if (res.looked >= max) break;
    res.looked++; s.checked[key] = today;
    const stopIt = () => { s.stopped[key] = true; res.stopped++; };
    try {
      const mine = await sb<Mine[]>(env, "GET", `messages?contact_id=eq.${enc(cid)}&campaign=eq.${AGENT_CAMPAIGN}&segment=like.photos*&select=contact_id,segment,status,sent_at,created_at&order=created_at.asc`);
      if (mine.some((m) => WAITING.includes(m.status))) continue;
      // The first ask may be ours, or GoHighLevel's or the team's (then the app stepped back): the reminders count from whichever came first.
      let first: { sent_at: string } | undefined = mine.find((m) => m.segment === "photos:request" && m.status === "sent" && m.sent_at) as { sent_at: string } | undefined;
      if (!first) {
        const ask = (await thread(credsFor(env, r.account), cid)).find((m) => m.direction === "outbound" && ABOUT_PHOTOS.test(m.body ?? ""));
        if (!ask) continue;
        first = { sent_at: new Date(at(ask)).toISOString() };
      }
      const done = mine.filter((m) => m.segment === "photos:remind" && m.status === "sent").length;
      const due = reminderDue(done, daysBetween(first.sent_at as string, today));
      if (due === "wait") continue;
      const a = r.account, c = credsFor(env, a);
      // A lead Quote draft is gathering for gets no photo reminder on top (QUOTE_BOT approve or live); once it has
      // made the draft the reminders stop. A lead the team took over is reminded as usual.
      const Q = await import("./quotebot");
      const qbGate = a === "dunzo" && Q.qbActs(Q.qbMode(env)) ? Q.qbBlocksReminder(Q.qbMode(env), a, (await Q.leadFor(env, cid))?.body.status) : null;
      if (qbGate === "stop") { stopIt(); continue; }
      if (qbGate === "skip") continue;
      const ct = await getContact(c, cid);
      if (due === "finished") { await alertTeam(env, `${fullName(ct)} has had every photo reminder over three weeks and sent nothing. They are still in New Lead, over to you.`); stopIt(); continue; }
      const tags = lc(ct.tags);
      if (isPromo(env, tags) || (await unsafe(env, ct))) { stopIt(); continue; }
      const { opp, inNewLead } = await leadOpp(env, a, c, cid, r.data?.id);
      if (!opp || !inNewLead) { stopIt(); continue; }
      const ev = await photoEvidence(c, cid);
      if (ev.found || tags.includes("photos received")) { await markPhotos(env, a, c, ct, opp.id, ev.bySms ? mode : null); res.photosFound++; stopIt(); continue; }
      const lastOurs = Math.max(Date.parse(first.sent_at), ...mine.filter((m) => m.sent_at).map((m) => Date.parse(m.sent_at as string)));
      const reply = ev.th.find((m) => m.direction === "inbound" && at(m) > lastOurs && (m.body ?? "").trim().length > 12);
      // They wrote back without photos. The team was told when it came in. Give it a day, then carry on the way a person would, picking up from what they said.
      if (reply && Date.now() - at(reply) < 20 * HOUR) continue;
      if (ev.th.some((m) => m.direction === "outbound" && Date.now() - at(m) < 20 * HOUR)) continue;
      // Someone who never asked us for work gets no more reminders (Pamela, 2026-12-12).
      const asked = await askedForWork(env, a, ev.th);
      if (!asked) continue;
      if (!asked.lead) { stopIt(); continue; }
      const text = await writeText(env, a, `SITUATION: ${ct.firstName || "This customer"} asked us for a quote and we asked for a few photos of the house so we can price it. They have not sent any yet. This is reminder number ${done + 1}, ${daysBetween(first.sent_at as string, today)} days after we first asked. A light, friendly nudge for the photos. No pressure.${reply ? " They have written back since we asked, without photos: read what they said and pick up from it like a person would. If they gave a reason to wait or asked for time that has not passed, or they are no longer interested, reply with exactly SKIP." : ""}`, lines(ev.th), await notesFor(c, cid));
      if (!text) continue;
      await queue(env, a, ct, "photos:remind", text, mode);
      res.written++;
    } catch { /* this lead is looked at again tomorrow */ }
  }
  await saveState(env, id, s, today);
  return res;
}

/**
 * When the next follow up on an open quote is due (owner, 2026-12-08). New work: a check in every day for the first 7 days after
 * the quote, then every 3 days to day 14, then weekly to day 30. A repeat quote for next season: two only, at 3 and then 7 days. Pure.
 */
export function nudgeDue(repeat: boolean, quoteSent: number, lastOurs: number, done: number, now: number): "send" | "wait" | "stop" {
  if (repeat) return done >= 2 ? "stop" : now - lastOurs < (done === 0 ? 3 : 7) * DAY ? "wait" : "send";
  const age = (now - quoteSent) / DAY;
  if (age > 30) return "stop";
  if (age <= 7.5) return now - lastOurs >= 16 * HOUR && pacific(new Date(now)).date !== pacific(new Date(lastOurs)).date ? "send" : "wait";
  return now - lastOurs < (age <= 14.5 ? 3 : 7) * DAY - 4 * HOUR ? "wait" : "send";
}

/** Follow ups on open quotes, while the quote is still waiting: daily at first for new work, slower for a repeat quote. See nudgeDue. */
export async function quoteNudges(env: Env, max = 3): Promise<Record<string, number>> {
  const mode = agentMode(env, "ag_followup"), res = { looked: 0, written: 0, stopped: 0 };
  if (mode === "off") return res;
  const today = pacific().date;
  const { id, s } = await getState(env);
  const runs = await sb<{ id: number; account: Account; data: JQuote | null }[]>(env, "GET", `flow_runs?flow=eq.ag_followup&mode=eq.done&verdict_note=like.Quote%20check*&created_at=gte.${new Date(Date.now() - 32 * DAY).toISOString()}&created_at=lte.${new Date(Date.now() - 12 * HOUR).toISOString()}&select=id,account,data:plan->data&order=created_at.asc&limit=200`);
  for (const r of runs) {
    const key = "q" + r.id, phone = normalizePhone(r.data?.person?.phone ?? "");
    if (!r.data || !phone || s.checked[key] === today || s.stopped[key]) continue;
    if (res.looked >= max) break;
    const stopIt = () => { s.stopped[key] = true; res.stopped++; };
    try {
      const a = r.account, c = credsFor(env, a);
      const mine = await sb<Mine[]>(env, "GET", `messages?phone_e164=eq.${enc(phone)}&account=eq.${a}&campaign=eq.${AGENT_CAMPAIGN}&or=(segment.like.followup*,segment.eq.requote)&select=contact_id,segment,status,sent_at,created_at&order=created_at.asc`);
      const first = mine.find((m) => (m.segment === "followup:confirm" || m.segment === "requote") && m.status === "sent" && m.sent_at);
      if (!first || mine.some((m) => WAITING.includes(m.status))) continue;
      const done = mine.filter((m) => m.segment === "followup:nudge" && m.status === "sent").length;
      const last = Math.max(...mine.filter((m) => m.sent_at).map((m) => Date.parse(m.sent_at as string)));
      const repeat = first.segment === "requote", quoteSent = Date.parse(r.data.sentAt ?? (first.sent_at as string));
      const due = nudgeDue(repeat, quoteSent, last, done, Date.now());
      if (due === "stop") { stopIt(); continue; }
      if (due === "wait") continue;
      res.looked++; s.checked[key] = today;
      const st = await gql<{ quote: { quoteStatus: string } | null }>(env, a, `query($id: EncodedId!) { quote(id: $id) { quoteStatus } }`, { id: r.data.id });
      if (st.quote?.quoteStatus !== "awaiting_response") { stopIt(); continue; }
      const ct = await getContact(c, first.contact_id);
      if (isPromo(env, lc(ct.tags)) || (await unsafe(env, ct))) { stopIt(); continue; }
      // The team is on the phone or texting them from Quo: stay out of the way, and look again tomorrow.
      const quo = await sb<{ id: number }[]>(env, "GET", `flow_runs?flow=in.(quo_out,quo_in)&subject=eq.${enc(phone)}&created_at=gte.${new Date(Math.max(last, Date.now() - 2 * DAY)).toISOString()}&select=id&limit=1`);
      if (quo.length) continue;
      const th = await thread(c, ct.id);
      // Anyone in touch in the last day (us, or them waiting on an answer): not today.
      if (th.some((m) => Date.now() - at(m) < (m.direction === "outbound" ? 16 : 20) * HOUR)) continue;
      const talked = th.some((m) => m.direction === "inbound" && at(m) > Date.parse(first.sent_at as string));
      const items = (r.data.items ?? []).map((i) => i.name).filter(Boolean).slice(0, 4).join(", ");
      const days = Math.max(1, Math.round((Date.now() - quoteSent) / DAY));
      const text = await writeText(env, a, `SITUATION: we sent ${ct.firstName || "this customer"} a quote ${days} day${days === 1 ? "" : "s"} ago${items ? " for: " + items : ""}. ${repeat ? "It is the same display again for next Christmas, sent after we took their lights down, and a $100 deposit holds their place on the install list. " : ""}It is still open. This is follow up number ${done + 1}${repeat ? " of 2" : ". We check in every day for the first week and then ease off, the way a good salesperson would"}. ${talked ? "They have replied since the quote went out: read the conversation and pick up from what they said, like a person who remembers it. " : "They have been quiet. "}Say something different from every text of ours already in the conversation: a new angle each time (a useful fact about the work, what is included, how easy the next step is, an open question about what is holding them back, an easy way to say not now). Do not mention the price and do not resend anything. If they asked for time that has not passed, said no, or went with someone else, reply with exactly SKIP.`, lines(th), await notesFor(c, ct.id));
      if (!text) { if (repeat) stopIt(); continue; }
      await queue(env, a, ct, "followup:nudge", text, mode);
      res.written++;
    } catch { /* looked at again tomorrow */ }
  }
  await saveState(env, id, s, today);
  return res;
}

// ---------- Aftercare: upgrades left on a quote, and the six month clean reminder (owner, 2026-12-08). Dunzo only. ----------
export const UPGRADE_DAYS = 60, CLEAN_DAYS = 182;
/** The upgrades a customer was offered and did not take on an approved quote. Null when Jobber's total does not say which. Pure. */
export function leftUpgrades(lines: QLine[], subtotal: number): string[] | null {
  const bought = boughtLines(lines, subtotal);
  if (!bought) return null;
  const took = new Set(bought);
  return lines.filter((l) => l.optional !== false && (l.totalPrice ?? l.quantity * l.unitPrice) > 0 && !took.has(l.name)).map((l) => l.name);
}
/** The clean a job was for, in plain words, or null when the job was not a clean. Pure. */
export function cleanOf(names: string[]): string | null {
  const hit = names.find((n) => /clean|wash/i.test(n) && !/filter|repair|guard|install/i.test(n));
  return hit ? hit.split(/\s+-\s+/)[0].trim() : null;
}
type CJob = { jobNumber?: number | string; jobType?: string | null; createdAt?: string | null; completedAt?: string | null };
/** True when nothing has happened since that clean: no later job done or booked, and not on a repeating plan. Pure. */
export function quietSince(job: CJob, all: CJob[]): boolean {
  if (/recurring/i.test(job.jobType ?? "")) return false;
  const done = Date.parse(job.completedAt ?? "");
  return !all.some((j) => String(j.jobNumber) !== String(job.jobNumber) && (/recurring/i.test(j.jobType ?? "") || Date.parse(j.completedAt ?? "") > done || (!j.completedAt && Date.parse(j.createdAt ?? "") > done)));
}
type JClient = { id: string; firstName?: string | null; phones: { number: string; primary: boolean }[]; quotes: { nodes: { quoteNumber?: string; quoteStatus: string; createdAt: string }[] }; jobs: { nodes: CJob[] } };
const CLIENT_BITS = `id firstName phones { number primary } quotes(first: 15) { nodes { quoteNumber quoteStatus createdAt } } jobs(first: 20) { nodes { jobNumber jobType createdAt completedAt } }`;
const OPEN_QUOTE = ["draft", "awaiting_response", "changes_requested"];
type AfterOut = { looked: number; written: number; stopped: number; why: string[]; drafts?: { who: string; text: string }[] };

/** The last checks and the text itself, shared by both aftercare agents. Returns what happened in a few words. */
async function aftercareText(env: Env, jc: JClient, kind: string, situation: string, mode: AgentMode, dry: boolean, out: AfterOut, now = Date.now()): Promise<"stop" | "wait" | "written"> {
  const c = credsFor(env, "dunzo");
  const phone = normalizePhone(jc.phones.find((x) => x.primary)?.number ?? jc.phones[0]?.number ?? "");
  if (!phone) { out.why.push("no mobile number in Jobber"); return "stop"; }
  if (jc.quotes.nodes.some((q) => OPEN_QUOTE.includes(q.quoteStatus))) { out.why.push("they have an open quote"); return "stop"; }
  const ct = await getContact(c, (await upsertByPhone(c, phone)).contact.id);
  const bad = isPromo(env, lc(ct.tags)) ? "they are a promo customer" : await unsafe(env, ct);
  if (bad) { out.why.push(bad); return "stop"; }
  if (await had(env, ct.id, kind, 150)) { out.why.push("already followed up"); return "stop"; }
  const th = await thread(c, ct.id);
  // Someone is talking to them this week: leave it, and look again tomorrow.
  if (th.some((m) => now - at(m) < 7 * DAY)) { out.why.push("in a conversation this week"); return "wait"; }
  const text = await writeText(env, "dunzo", situation, lines(th), await notesFor(c, ct.id));
  if (!text) { out.why.push("the writer chose to send nothing"); return "stop"; }
  if (dry) { (out.drafts ??= []).push({ who: ct.firstName || "customer", text }); return "written"; }
  await queue(env, "dunzo", ct, kind + ":nudge", text, mode);
  return "written";
}

/** One follow up, 60 days after a report card quote was approved, about the upgrades the customer left. Never a second one. */
export async function upgradeFollowups(env: Env, max = 2, dry = false, now = Date.now(), only?: string): Promise<AfterOut> {
  const mode = agentMode(env, "ag_upgrade"), out: AfterOut = { looked: 0, written: 0, stopped: 0, why: [] };
  if (mode === "off" && !dry) return out;
  const today = pacific().date;
  const { id, s } = await getState(env);
  type RC = { id: string; project_name: string | null; quote: { id: string; at: string } | null; card: { fromNotes?: boolean; recommendations?: { area?: string; why?: string | null }[] } | null };
  const cards = await sb<RC[]>(env, "GET", `report_cards?quote=not.is.null&created_at=lte.${new Date(now - UPGRADE_DAYS * DAY).toISOString()}&created_at=gte.${new Date(now - (UPGRADE_DAYS + 30) * DAY).toISOString()}&select=id,project_name,quote,card&order=created_at.asc&limit=200`);
  for (const rc of cards) {
    const key = "u" + rc.id;
    if (!rc.quote?.id || s.checked[key] === today || s.stopped[key]) continue;
    if (dry && only && !(rc.project_name ?? "").toLowerCase().includes(only.toLowerCase())) continue; // a dry run can ask for one customer
    if (out.looked >= max) break;
    out.looked++; if (!dry) s.checked[key] = today;
    const stopIt = () => { if (!dry) s.stopped[key] = true; out.stopped++; };
    try {
      const q = (await gql<{ quote: { quoteNumber: string; quoteStatus: string; amounts: { subtotal: number }; lastTransitioned: { approvedAt: string | null; convertedAt: string | null } | null; lineItems: { nodes: QLine[] }; client: JClient } | null }>(env, "dunzo",
        `query($id: EncodedId!) { quote(id: $id) { quoteNumber quoteStatus amounts { subtotal } lastTransitioned { approvedAt convertedAt } lineItems(first: 40) { nodes { name quantity unitPrice totalPrice optional recommended } } client { ${CLIENT_BITS} } } }`, { id: rc.quote.id })).quote;
      if (!q || !["approved", "converted"].includes(q.quoteStatus)) { out.why.push(`${rc.project_name}: the quote was not approved`); stopIt(); continue; }
      const approved = Date.parse(q.lastTransitioned?.approvedAt ?? q.lastTransitioned?.convertedAt ?? rc.quote.at);
      if (now - approved < UPGRADE_DAYS * DAY) continue;
      const left = leftUpgrades(q.lineItems.nodes, q.amounts.subtotal);
      if (!left?.length) { out.why.push(`${rc.project_name}: ${left ? "they took every upgrade" : "Jobber does not say which lines they took"}`); stopIt(); continue; }
      // Anything quoted or booked since then means a person already has it.
      if (q.client.quotes.nodes.some((x) => x.quoteNumber !== q.quoteNumber && Date.parse(x.createdAt) > approved) || q.client.jobs.nodes.some((j) => Date.parse(j.createdAt ?? "") > approved + 14 * DAY)) { out.why.push(`${rc.project_name}: a newer quote or job`); stopIt(); continue; }
      const took = q.lineItems.nodes.map((l) => l.name).filter((n) => !left.includes(n) && boughtLines(q.lineItems.nodes, q.amounts.subtotal)?.includes(n));
      const found = (rc.card?.recommendations ?? []).filter((r) => r.why && r.why.length > 3).map((r) => `${r.area}: ${r.why}`).slice(0, 5).join("; ");
      const situation = `SITUATION: ${q.client.firstName || "This customer"} had us out about ${Math.round((now - approved) / DAY)} days ago and got their Dunzo Health Report Card. They went ahead with: ${took.join(", ") || "part of the quote"}. They left these for later: ${left.join(", ")}.${found ? ` What the crew wrote on the card: ${found}.` : ""} This is the one and only check in about what they left. Name the thing they left and what the crew saw on their house, ask if they want us to sort it, and make it easy to say not now. Do not mention a price.`;
      const r = await aftercareText(env, q.client, "upgrade", situation, mode, dry, out, now);
      if (r === "written") { out.written++; stopIt(); out.stopped--; } else if (r === "stop") stopIt();
    } catch (e) { out.why.push(`${rc.project_name}: ${(e as Error).message.slice(0, 80)}`); }
  }
  if (!dry) await saveState(env, id, s, today);
  return out;
}

/** One reminder, six months after a clean, to anyone who has had nothing done or booked since. */
export async function cleanReminders(env: Env, max = 2, dry = false, now = Date.now()): Promise<AfterOut> {
  const mode = agentMode(env, "ag_clean"), out: AfterOut = { looked: 0, written: 0, stopped: 0, why: [] };
  if (mode === "off" && !dry) return out;
  const today = pacific().date;
  const { id, s } = await getState(env);
  type J = CJob & { lineItems: { nodes: { name: string }[] }; client: JClient };
  const d = await gql<{ jobs: { nodes: J[] } }>(env, "dunzo", `query($f: JobFilterAttributes) { jobs(first: 40, filter: $f) { nodes { jobNumber jobType createdAt completedAt lineItems(first: 15) { nodes { name } } client { ${CLIENT_BITS} } } } }`,
    { f: { completedAt: { after: new Date(now - (CLEAN_DAYS + 10) * DAY).toISOString(), before: new Date(now - CLEAN_DAYS * DAY).toISOString() } } });
  for (const j of d.jobs.nodes) {
    const key = "c" + j.jobNumber;
    if (s.checked[key] === today || s.stopped[key]) continue;
    if (out.looked >= max) break;
    out.looked++; if (!dry) s.checked[key] = today;
    const stopIt = () => { if (!dry) s.stopped[key] = true; out.stopped++; };
    try {
      const clean = cleanOf(j.lineItems.nodes.map((l) => l.name));
      if (!clean) { out.why.push(`job ${j.jobNumber}: not a clean (${j.lineItems.nodes.map((l) => l.name).join(", ").slice(0, 120) || "no lines"})`); stopIt(); continue; }
      if (!quietSince(j, j.client.jobs.nodes)) { out.why.push(`job ${j.jobNumber}: something done or booked since, or on a plan`); stopIt(); continue; }
      const situation = `SITUATION: we did ${clean.toLowerCase()} for ${j.client.firstName || "this customer"} about six months ago and nothing has been booked since. This is the one six month reminder. Say it has been about six months since we did it, that it is about due again, and ask if they would like us to come back out. Easy to say not now. Do not mention a price or a date.`;
      const r = await aftercareText(env, j.client, "clean", situation, mode, dry, out, now);
      if (r === "written") { out.written++; stopIt(); out.stopped--; } else if (r === "stop") stopIt();
    } catch (e) { out.why.push(`job ${j.jobNumber}: ${(e as Error).message.slice(0, 80)}`); }
  }
  if (!dry) await saveState(env, id, s, today);
  return out;
}

/**
 * A customer replied to one of the agents' texts. The team is told straight away. After a quote, an answer is also written:
 * on auto it goes 10 minutes later unless a person answers first. Returns true when this was one of the agents' conversations.
 */
export async function agentInbound(env: Env, a: Account, contactId: string, body: string, dryRun: boolean, opt: { force?: boolean; stored?: boolean; noQb?: boolean } = {}): Promise<boolean> {
  if (AGENT_KEYS.every((k) => agentMode(env, k) === "off")) return false;
  const ours = await sb<{ segment: string | null }[]>(env, "GET", `messages?contact_id=eq.${enc(contactId)}&campaign=eq.${AGENT_CAMPAIGN}&status=eq.sent&sent_at=gte.${new Date(Date.now() - 30 * DAY).toISOString()}&order=sent_at.desc&limit=1&select=segment`);
  const c = credsFor(env, a);
  const ct = await getContact(c, contactId);
  // Every customer who writes in gets an answer if no one on the team has replied within 5 minutes, no exceptions
  // (owner, 2026-12-09): leads, open quotes, booked and past customers alike. Promo customers stay with Gus.
  if (!opt.force && !ours.length && isPromo(env, lc(ct.tags))) return false;
  const team = [env.ALERT_PHONE, ...String((env as unknown as Record<string, string | undefined>).LEAD_ALERT_PHONES ?? "").split(",")].map((x) => normalizePhone(x ?? "")).filter(Boolean);
  if (team.includes(normalizePhone(ct.phone))) return false;
  if (dryRun) return true;
  const ids = STAGE_IDS[a];
  const opp = (await listOpportunities(c, contactId).catch(() => [])).find((x) => x.pipelineId === ids.pipeline && x.status === "open");
  if (!opt.stored) {
    const dup = await sb<{ id: string }[]>(env, "GET", `messages?contact_id=eq.${enc(contactId)}&direction=eq.inbound&body=eq.${enc(body)}&created_at=gte.${new Date(Date.now() - 120_000).toISOString()}&select=id&limit=1`);
    if (dup.length) return true;
    await sb(env, "POST", "messages", { account: a, contact_id: contactId, direction: "inbound", body, status: "received", campaign: AGENT_CAMPAIGN }, "return=minimal");
  }
  // Anything still waiting was written before they spoke, so it no longer fits. A waiting answer that was going to book a
  // time with Clark is dropped with it, so the team is told (the new answer may book it again).
  const waitingAnswers = await sb<{ id: string }[]>(env, "GET", `messages?contact_id=eq.${enc(contactId)}&campaign=eq.${AGENT_CAMPAIGN}&segment=eq.followup:answer&status=in.(pending_approval,approved)&select=id`).catch(() => []);
  if (waitingAnswers.length) {
    const picks = await sb<{ body: { slot: string } }[]>(env, "GET", `library?kind=eq.consultpick&body->>msg=in.(${waitingAnswers.map((x) => x.id).join(",")})&select=body&limit=1`).catch(() => []);
    if (picks.length) await alertTeam(env, `${fullName(ct)} (${NAME[a]}) picked ${whenPacific(picks[0].body.slot)} with Clark, then wrote again before it was booked: "${body.slice(0, 100)}". Not booked yet, please check.`).catch(() => undefined);
  }
  // A booking text (sched:) is not about what they said and stays: their day still stands.
  await sb(env, "PATCH", `messages?contact_id=eq.${enc(contactId)}&campaign=eq.${AGENT_CAMPAIGN}&status=in.(pending_approval,approved)&or=(segment.is.null,segment.not.like.sched*)`, { status: "skipped" }, "return=minimal").catch(() => undefined);
  // A Dunzo lead Quote draft is gathering for: it answers on its next run (approve or live), so no usual answer here.
  // In preview it only notes the message, writes down what it would have said, and the usual answer still goes.
  // noQb: Quote draft passed this message back because its step sent nothing, so the usual answer is written.
  if (a === "dunzo" && !opt.noQb && (await (await import("./quotebot")).qbInbound(env, a, contactId, body).catch(() => false))) {
    await alertTeam(env, `${fullName(ct)} (${NAME[a]}) wrote: "${body.slice(0, 140)}". Quote draft answers in a few minutes unless one of you does first.`).catch(() => undefined);
    return true;
  }
  const seg = ours[0]?.segment ?? "";
  const st = opp?.pipelineStageId ?? "";
  const quoted = /^(followup|requote)/.test(seg) || st === ids.quoteSent;
  const booked = [ids.quoteApproved, ids.jobScheduled, ids.jobUnscheduled].includes(st) || lc(ct.tags).some((t) => / won$/.test(t));
  const where = quoted ? "has an open quote from us"
    : booked ? "is one of our customers (their work is booked or already done with us)"
    : opp ? "asked us for a quote and we are still putting it together (we price from photos of the house, so if we have none yet, that is what we need from them)"
    : "has been in touch with us before";
  const mode = agentMode(env, "ag_followup") !== "off" ? agentMode(env, "ag_followup") : agentMode(env, "ag_photos");
  const why = await unsafe(env, ct);
  let drafted = false;
  const reaction = /^(liked|loved|laughed at|emphasized|disliked) \u201c|^(liked|loved|laughed at|emphasized|disliked) "/i.test(body.trim());
  if (!why && !reaction && mode !== "off") {
    const what = body === "[sent a photo or attachment]" ? "They sent a photo with no words." : "";
    const th = await thread(c, contactId);
    // They want to talk with Clark, a consult or a walkthrough: the writer gets his calendar (link and open times).
    const recent = th.slice(-4).map((m) => ({ role: m.direction === "inbound" ? "user" as const : "assistant" as const, content: m.body ?? "" }));
    let consult: { block: string; offer: string[] } | undefined;
    if (wantsConsult(body, recent)) {
      const offer = await (await import("./booking")).consultOffer(env, a);
      consult = { block: consultBlock(a, offer), offer };
    }
    const w: { skip?: boolean; book?: string } = {};
    const text = await writeText(env, a, `SITUATION: ${ct.firstName || "This customer"} ${where} and just wrote to us (their message is the last line of the conversation). ${what} Nobody on the team has answered yet, so you answer now, the way the best person on our team would: read everything, deal with what they actually said or asked, properly and specifically, and move things forward. If it is a concern or a problem with work we did, take it seriously, show you understand exactly what they described, and tell them what happens next (the team will look at it and come back to them). If they ask for something you cannot give in a text (an exact price that is not on the approved list, a firm date, a change to the quote, a refund), say so honestly, give what you can, and tell them the team will confirm it with them today. Only if their message is just a thanks or ok and needs nothing back, reply with exactly SKIP.`, lines(th).concat(`CUSTOMER: ${body.slice(0, 600)}`).slice(-30), await notesFor(c, contactId), w, consult).catch(() => null);
    const plainOk = /^\s*(ok(ay)?|k|thanks?( you)?|thank you|ty|great|perfect|sounds good|cool|👍)[.!\s]*$/i.test(body);
    // A message that needs an answer always gets one: if the writer could not write a safe reply, a short holding reply goes instead.
    const send = text ?? (plainOk ? null : `Thanks ${ct.firstName?.trim() || "for your message"}, we have got this and someone from the team will come back to you shortly. The ${NAME[a]} team`);
    if (send) {
      // The time they picked is booked when this answer actually goes (after the 5 minute wait, or once approved), never
      // before. The pick is saved first: if that fails, they get the link instead of a text that says it is booked.
      let body = send;
      const id = crypto.randomUUID();
      if (text && w.book) {
        const saved = await sb(env, "POST", "library", { company: a, kind: "consultpick", body: { msg: id, contactId, slot: w.book } }, "return=minimal").then(() => true).catch(() => false);
        if (!saved) body = consultFallback(a, ct.firstName);
      }
      await queue(env, a, ct, "followup:answer", body, mode, false, id);
      drafted = true;
    }
  }
  await alertTeam(env, `${fullName(ct)} (${NAME[a]}) wrote: "${body.slice(0, 140)}".${why ? ` No reply from the app: ${why}.` : drafted ? (mode === "auto" ? " The app answers in 5 minutes unless one of you does first." : " A reply is drafted on Approvals.") : " Over to you."}`);
  return true;
}

/** Does this message need nothing back (a bare ok or thanks, a tapback, an opt out)? Pure. */
export function needsNoAnswer(body: string): boolean {
  const t = body.trim();
  return !t || /^\s*(ok(ay)?|k|thanks?( you)?( so much)?|thank you|thx|ty|great|perfect|sounds good|cool|👍)[.!\s]*$/i.test(t)
    || /^(liked|loved|laughed at|emphasized|disliked) [\u201c"]/i.test(t) || /^\s*(stop|unsubscribe|cancel|end|quit|stopall)\s*$/i.test(t);
}

/**
 * The 5 minute safety net (owner, 2026-12-09: one of the bots always acknowledges a message within 5 minutes if no one on
 * the team has). Finds customer messages from the last 45 minutes that are 4 minutes old or more with nothing sent back,
 * neither by the app nor by a person in GoHighLevel. Gus gets one more go when he was mid conversation (he was cut off);
 * otherwise, or if that also came to nothing, the agents answer as they do for any customer. One customer per call.
 */
export async function answerMissed(env: Env): Promise<string | null> {
  const from = new Date(Date.now() - 45 * 60_000).toISOString(), to = new Date(Date.now() - 4 * 60_000).toISOString();
  const rows = await sb<{ id: string; account: Account; contact_id: string; body: string; campaign: string; created_at: string }[]>(env, "GET",
    `messages?direction=eq.inbound&status=eq.received&campaign=in.(bot,agent,bot-retry)&created_at=gte.${from}&created_at=lte.${to}&order=created_at.desc&limit=30&select=id,account,contact_id,body,campaign,created_at`);
  const seen = new Set<string>();
  for (const m of rows) {
    if (seen.has(m.contact_id)) continue;
    seen.add(m.contact_id);
    const mark = (campaign: string) => sb(env, "PATCH", `messages?id=eq.${m.id}`, { campaign }, "return=minimal");
    const after = await sb<{ id: string }[]>(env, "GET", `messages?contact_id=eq.${enc(m.contact_id)}&direction=eq.outbound&status=neq.skipped&created_at=gt.${enc(m.created_at)}&select=id&limit=1`);
    if (after.length || needsNoAnswer(m.body)) { await mark(m.campaign.replace(/-retry$/, "") + "-ok"); continue; }
    const c = credsFor(env, m.account);
    const th = await thread(c, m.contact_id);
    if (th.some((x) => x.direction === "outbound" && at(x) > Date.parse(m.created_at))) { await mark(m.campaign.replace(/-retry$/, "") + "-ok"); continue; }
    if (m.campaign === "bot") {
      const [conv] = await sb<{ status: string }[]>(env, "GET", `conversations?contact_id=eq.${enc(m.contact_id)}&select=status&limit=1`);
      if (conv?.status === "active") {
        await mark("bot-retry");
        const { handleInbound } = await import("./convo");
        const r = await handleInbound(env, { contactId: m.contact_id, locationId: c.locationId, body: m.body, direction: "inbound", retry: true });
        return `Gus had another go for ${m.contact_id}: ${JSON.stringify(r).slice(0, 160)}`;
      }
    }
    await mark(m.campaign.replace(/-retry$/, "") + "-caught");
    const done = await agentInbound(env, m.account, m.contact_id, m.body, false, { force: true, stored: true });
    return `Answered ${m.contact_id} after 5 minutes with no reply (${done ? "reply written" : "agents are off"})`;
  }
  return null;
}

// ---------- Reports ----------
type OppRow = { id: string; name?: string; pipelineStageId?: string; status?: string; lastStageChangeAt?: string; updatedAt?: string; createdAt?: string; contact?: { id?: string; name?: string } };
const reportRows = (env: Env, type: string, a: Account, limit = 6) => sb<{ id: number; body: { type: string; date: string; text: string; leads?: string[] }; created_at: string }[]>(env, "GET", `library?kind=eq.agentreport&company=eq.${a}&body->>type=eq.${type}&select=id,body,created_at&order=id.desc&limit=${limit}`);
export const agentReports = async (env: Env, a: Account) => ({ audit: await reportRows(env, "audit", a, 3), rehash: await reportRows(env, "rehash", a, 12) });

/** The daily lead report: what moved today, what is stuck, and what the app did. Reads only. */
export async function dailyAudit(env: Env, a: Account, force = false): Promise<string> {
  const today = pacific().date;
  if (!force && (await reportRows(env, "audit", a, 1))[0]?.body.date === today) return "already written today";
  const c = credsFor(env, a);
  const names = Object.fromEntries(Object.entries(await stageIds(env, a)).map(([n, i]) => [i, n]));
  const opps: OppRow[] = [];
  for (let page = 1; page <= 3; page++) {
    const d = await ghlRaw<{ opportunities?: OppRow[] }>(c, "GET", `/opportunities/search?location_id=${c.locationId}&pipeline_id=${STAGES[a].pipeline}&status=open&limit=100&page=${page}`);
    opps.push(...(d.opportunities ?? []));
    if ((d.opportunities ?? []).length < 100) break;
  }
  const live = opps.map((o) => ({ name: o.contact?.name || o.name || "Unknown", stage: names[o.pipelineStageId ?? ""] ?? "unknown", changed: Date.parse(o.lastStageChangeAt ?? o.updatedAt ?? o.createdAt ?? "") || 0 })).filter((o) => !/^job (un)?scheduled/.test(o.stage));
  const counts: Record<string, number> = {};
  for (const o of live) counts[o.stage] = (counts[o.stage] ?? 0) + 1;
  const now = Date.now(), age = (o: { changed: number }) => Math.floor((now - o.changed) / DAY);
  const moved = live.filter((o) => now - o.changed < DAY).map((o) => `${o.name}: now in ${o.stage}`).slice(0, 40);
  const limit: Record<string, number> = { "new lead": 2, "photos received": 2, "appointment set": 3, "quote sent": 5, "post quote contact made": 5, "quote approved": 3 };
  const stuck = live.filter((o) => limit[o.stage] !== undefined && age(o) >= limit[o.stage]).sort((x, y) => x.changed - y.changed).slice(0, 25).map((o) => `${o.name}: ${age(o)} days in ${o.stage}`);
  const since = new Date(now - DAY).toISOString();
  const runs = await sb<{ flow: string; mode: string; subject: string; verdict_note: string | null }[]>(env, "GET", `flow_runs?account=eq.${a}&created_at=gte.${since}&mode=in.(done,failed,skipped)&select=flow,mode,subject,verdict_note&limit=600`);
  const did: Record<string, number> = {};
  for (const r of runs) did[`${r.flow} ${r.mode}`] = (did[`${r.flow} ${r.mode}`] ?? 0) + 1;
  const failed = runs.filter((r) => r.mode === "failed").slice(0, 8).map((r) => `${r.flow} for ${r.subject}: ${r.verdict_note ?? ""}`);
  const texts = await sb<{ segment: string | null; status: string; contact_name: string | null }[]>(env, "GET", `messages?account=eq.${a}&campaign=eq.${AGENT_CAMPAIGN}&direction=eq.outbound&created_at=gte.${since}&select=segment,status,contact_name&limit=200`);
  const waiting = await (await import("./booking")).walkthroughsWaiting(env, a).catch(() => []);
  const visits = waiting.slice(0, 20).map((w) => `${w.name}: ${w.why}${w.visit ? " (visit was " + w.visit + ")" : ""}, ${w.days} days waiting`);
  const data = [`VISITS WITH NOTHING AHEAD OF THEM (in Appointment Set; say these need a quote or a new time):\n${visits.join("\n") || "none"}`, `OPEN LEADS BY STAGE: ${JSON.stringify(counts)}`, `MOVED IN THE LAST 24 HOURS (${moved.length}):\n${moved.join("\n") || "none"}`, `SITTING TOO LONG (oldest first):\n${stuck.join("\n") || "none"}`, `WHAT THE APP DID (flow and result, count): ${JSON.stringify(did)}`, `FAILED:\n${failed.join("\n") || "none"}`, `AGENT TEXTS TODAY: ${texts.map((t) => `${t.contact_name ?? "?"} ${t.segment} ${t.status}`).join("; ") || "none"}`].join("\n\n");
  const system = `You write the DAILY LEAD BOTTOM LINE for the owner of ${NAME[a]}. Plain words, short lines, no jargon, no em dashes. Use only the data given and never invent a lead, a number or a reason. No phone numbers. Sections, in this order, each with a plain heading on its own line: Bottom line (2 to 4 lines), Moved today, Needs a person (who, how long, and the one next step), What the app did, Problems (only if there are any). pending_approval means a text is waiting for approval. Plain text only: no asterisks, no markdown.`;
  const text = (await runAgent(env, { name: "director", system, maxTokens: 1400 }, [{ role: "user", content: data }])).replace(/\*\*/g, "");
  await sb(env, "POST", "library", { company: a, kind: "agentreport", body: { type: "audit", date: today, text } }, "return=minimal");
  return "written";
}

/** The monthly look at old leads sitting in Rehash: a plan and a suggested message for each, for a person to send. A few leads a run. Reads only. */
export async function rehashReview(env: Env, a: Account, batch = 5): Promise<string> {
  const month = pacific().date.slice(0, 7);
  const { id, s } = await getState(env);
  const mine = s.rehash[a]?.month === month ? s.rehash[a] : { month, done: [] as string[] };
  if (mine.finished) return "finished for this month";
  const c = credsFor(env, a);
  const stage = (await stageIds(env, a))["rehash"];
  if (!stage) return "this pipeline has no Rehash stage";
  const d = await ghlRaw<{ opportunities?: OppRow[] }>(c, "GET", `/opportunities/search?location_id=${c.locationId}&pipeline_id=${STAGES[a].pipeline}&pipeline_stage_id=${stage}&status=open&limit=100`);
  const todo = (d.opportunities ?? []).filter((o) => o.contact?.id && !mine.done.includes(o.id)).slice(0, batch);
  if (!todo.length) { s.rehash[a] = { ...mine, finished: true }; await saveState(env, id, s, pacific().date); return "finished for this month"; }
  const blocks: string[] = [];
  for (const o of todo) {
    const cid = o.contact?.id as string;
    const notes = (await ghlNotes(c, cid)).slice(0, 5).map((n) => `NOTE ${(n.dateAdded ?? "").slice(0, 10)}: ${n.body.replace(/\s+/g, " ").slice(0, 320)}`);
    const th = await thread(c, cid).catch(() => []);
    blocks.push(`LEAD: ${o.contact?.name || o.name}\nIn Rehash since ${(o.lastStageChangeAt ?? "").slice(0, 10) || "unknown"}\n${notes.join("\n") || "No notes."}\n${lines(th).join("\n") || "No texts on record."}`);
    mine.done.push(o.id);
  }
  const system = `You review old leads for ${NAME[a]} that were parked to try again later. For each lead write, in plain words: the name on its own line, then Where they are at (one or two lines from the notes and texts), What is in the way, Best next move, Priority (High, Medium or Low), and Suggested message: one short text a person on the team could send, written as the team, no em dashes and no hyphens, no price, no dates, no pressure. If the lead said no or asked not to be contacted, say Leave them be and write no message. Use only what is given. Never invent history. Plain text only: no asterisks, no markdown. Leave a blank line between leads. ${FACTS[a]}`;
  const text = (await runAgent(env, { name: "director", system, maxTokens: 2200 }, [{ role: "user", content: blocks.join("\n\n-----\n\n") }])).replace(/\*\*/g, "");
  await sb(env, "POST", "library", { company: a, kind: "agentreport", body: { type: "rehash", date: pacific().date, text, leads: todo.map((o) => o.contact?.name || o.name || "") } }, "return=minimal");
  s.rehash[a] = mine;
  await saveState(env, id, s, pacific().date);
  return `reviewed ${todo.length} lead${todo.length === 1 ? "" : "s"}`;
}

/** The agents' own cron run, every 10 minutes, apart from the flows so they never share a call budget. One job per run. */
// ---------- August resend of the January quotes (owner, 2026-12-10). Santa's Lights only. ----------
/**
 * Every August Clark resends the January repeat quotes to the customers who have not taken them. The app does it for him:
 * the quote again on August 2, then a check in every three weeks until Thanksgiving. Only repeat customers (a priced
 * Christmas job last season) with a Christmas quote made this year that is still waiting. Each customer stops for good as
 * soon as the quote is no longer waiting, they book another way, say no, or opt out.
 */
export const RESEND_DATES = ["08-02", "08-23", "09-13", "10-04", "10-25", "11-15"];
/** Thanksgiving: the fourth Thursday of November, as YYYY-MM-DD. Pure. */
export function thanksgiving(year: number): string {
  const first = new Date(Date.UTC(year, 10, 1)).getUTCDay();
  return `${year}-11-${String(1 + ((4 - first + 7) % 7) + 21).padStart(2, "0")}`;
}
/** The newest touch (0 to 5) that has come round by today, or null before August 2 and from Thanksgiving on. Pure. */
export function currentTouch(today: string): number | null {
  const y = Number(today.slice(0, 4));
  if (today >= thanksgiving(y)) return null;
  let i = -1;
  RESEND_DATES.forEach((d, k) => { if (`${y}-${d}` <= today) i = k; });
  return i < 0 ? null : i;
}
/** Which touch is due today, or null. Only the newest one; a missed one is never sent late. handled: touches already dealt with. Pure. */
export function resendTouch(today: string, handled: number[]): number | null {
  const i = currentTouch(today);
  return i == null || handled.includes(i) ? null : i;
}
const XMAS = /christmas|seasonal|holiday/i;
const isXmas = (title: string | null | undefined, names: string[] = []) => XMAS.test(`${title ?? ""} ${names.join(" ")}`) && !/removal|take ?down/i.test(title ?? "");
type RQ = { id: string; quoteNumber: string; title: string | null; quoteStatus: string; createdAt: string; clientHubUri: string | null; lineItems?: { nodes: { name: string }[] } };
/** A waiting Christmas quote made this year before August: worth a closer look. Pure. */
export function resendCandidate(q: RQ, year: number): boolean {
  return q.quoteStatus === "awaiting_response" && isXmas(q.title, (q.lineItems?.nodes ?? []).map((l) => l.name)) && q.createdAt >= `${year}-01-01` && q.createdAt < `${year}-08-01`;
}
type RJob = { title: string | null; createdAt: string; total: number; lineItems: { nodes: { name: string }[] } };
type RCQuote = { quoteNumber: string; title: string | null; quoteStatus: string; createdAt: string };
/** Is this a repeat customer who has not booked this Christmas another way? Says why not. Pure. */
export function resendCheck(q: RQ, jobs: RJob[], quotes: RCQuote[], year: number): string | null {
  const xmasJob = (j: RJob) => isXmas(j.title, j.lineItems.nodes.map((l) => l.name));
  if (!jobs.some((j) => xmasJob(j) && j.total > 0 && j.createdAt >= `${year - 1}-01-01` && j.createdAt < `${year}-01-15`)) return "not a repeat customer (no priced Christmas job last season)";
  if (quotes.some((x) => x.quoteNumber !== q.quoteNumber && x.createdAt >= `${year}-01-01` && ["approved", "converted"].includes(x.quoteStatus))) return "they took another quote this year";
  if (jobs.some((j) => xmasJob(j) && j.createdAt >= `${year}-01-15`)) return "they have a Christmas job booked this year";
  return null;
}
type ResendOut = { looked: number; written: number; stopped: number; waiting: number; why: string[]; drafts?: { who: string; touch: number; text: string }[] };

/** The resend and its follow ups. dry: says who is due and writes the texts, but saves, creates and sends nothing. */
export async function augustResend(env: Env, max = 1, dry = false, today = pacific().date): Promise<ResendOut> {
  const mode = agentMode(env, "ag_resend"), out: ResendOut = { looked: 0, written: 0, stopped: 0, waiting: 0, why: [] };
  if (mode === "off" && !dry) return out;
  const year = Number(today.slice(0, 4));
  const touch = currentTouch(today);
  if (touch == null) { out.why.push("outside August 2 to the day before Thanksgiving"); return out; }
  const { isBlackout } = await import("./batch");
  if (isBlackout(env.BLACKOUT_DATES, today)) { out.why.push("today is a day off"); return out; }
  if (!dry && !inWindow(env)) { out.why.push("outside sending hours"); return out; }
  const { id, s } = await getState(env);
  const done = (s.resend ??= {});
  const c = credsFor(env, "lights");
  // handled: this touch is dealt with for this quote. stop: never again this season.
  const handled = (key: string) => { if (!dry) done[key] = touch; };
  const stop = (key: string, why: string) => { out.why.push(why); out.stopped++; if (!dry) { s.stopped[key] = true; done[key] = 99; } };
  let after: string | null = null;
  try {
    for (let page = 0; page < 4 && out.looked < max; page++) {
      const d: { quotes: { nodes: RQ[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } = await gql(env, "lights",
        `query($after: String) { quotes(first: 100, after: $after, filter: { status: awaiting_response }) { nodes { id quoteNumber title quoteStatus createdAt clientHubUri lineItems(first: 8) { nodes { name } } } pageInfo { hasNextPage endCursor } } }`, { after });
      for (const q of d.quotes.nodes) {
        const key = "rs" + q.id;
        // Free skips first, so customers already dealt with never use up a run.
        if (s.stopped[key] || (done[key] ?? -1) >= touch || s.checked[key] === today || !resendCandidate(q, year)) continue;
        if (out.looked >= max) break;
        out.looked++; if (!dry) s.checked[key] = today;
        let who = `#${q.quoteNumber}`;
        try {
          const cd = await gql<{ quote: { client: { firstName: string | null; lastName: string | null; phones: { number: string; primary: boolean }[]; jobs: { nodes: RJob[] }; quotes: { nodes: RCQuote[] } } } | null }>(env, "lights",
            `query($id: EncodedId!) { quote(id: $id) { client { firstName lastName phones { number primary } jobs(first: 20, sort: [{ key: CREATED_AT, direction: DESCENDING }]) { nodes { title createdAt total lineItems(first: 10) { nodes { name } } } } quotes(first: 30) { nodes { quoteNumber title quoteStatus createdAt } } } } }`, { id: q.id });
          const cl = cd.quote?.client;
          if (!cl) { stop(key, `${who}: the client is gone from Jobber`); continue; }
          who = `#${q.quoteNumber} ${[cl.firstName, cl.lastName].filter(Boolean).join(" ")}`.trim();
          const no = resendCheck(q, cl.jobs.nodes, cl.quotes.nodes, year);
          if (no) { stop(key, `${who}: ${no}`); continue; }
          const phone = normalizePhone(cl.phones.find((x) => x.primary)?.number ?? cl.phones[0]?.number ?? "");
          if (!phone) { stop(key, `${who}: no mobile number in Jobber`); continue; }
          if (!q.clientHubUri) { stop(key, `${who}: Jobber has no customer link for the quote`); continue; }
          // A dry run only looks people up; it never makes a contact.
          const cid = dry
            ? (await ghlRaw<{ contact?: { id: string } | null }>(c, "GET", `/contacts/search/duplicate?locationId=${c.locationId}&number=${enc(phone)}`).catch(() => ({ contact: null }))).contact?.id
            : (await upsertByPhone(c, phone)).contact.id;
          if (!cid) { out.why.push(`${who}: not in GoHighLevel yet (a real run would add them)`); continue; }
          const ct = await getContact(c, cid);
          const tags = lc(ct.tags);
          // Paused or waiting on a person is for now, not for the season: look again tomorrow.
          if (!tags.includes("bot-opted-out") && (tags.includes("bot-paused") || tags.includes("bot-needs-human"))) { out.waiting++; out.why.push(`${who}: paused or with a person, tried again tomorrow`); continue; }
          if (isPromo(env, tags)) { stop(key, `${who}: promo customer, Gus has them`); continue; }
          const bad = await unsafe(env, ct);
          if (bad) { stop(key, `${who}: ${bad}`); continue; }
          // Any of our own texts to them that are still waiting, or the normal quote follow ups lately: stay out of the way.
          const mine = await sb<Mine[]>(env, "GET", `messages?contact_id=eq.${enc(ct.id)}&campaign=eq.${AGENT_CAMPAIGN}&created_at=gte.${new Date(Date.now() - 30 * DAY).toISOString()}&select=contact_id,segment,status,sent_at,created_at`);
          if (mine.some((m) => WAITING.includes(m.status))) { out.waiting++; out.why.push(`${who}: a text of ours is still waiting`); continue; }
          if (mine.some((m) => /^(followup|requote)/.test(m.segment ?? "") && Date.now() - Date.parse(m.created_at) < 21 * DAY)) { out.waiting++; out.why.push(`${who}: the normal quote follow ups are on them`); continue; }
          const sentHere = (await sb<{ id: string }[]>(env, "GET", `messages?contact_id=eq.${enc(ct.id)}&campaign=eq.${AGENT_CAMPAIGN}&segment=eq.resend:${touch + 1}&created_at=gte.${year}-07-01&select=id&limit=1`)).length;
          if (sentHere) { handled(key); continue; }
          const th = await thread(c, ct.id);
          // Someone is talking to them this week: leave it, and look again tomorrow.
          if (th.some((m) => Date.now() - at(m) < 7 * DAY)) { out.waiting++; out.why.push(`${who}: in a conversation this week`); continue; }
          const first = ct.firstName || cl.firstName || "This customer";
          const situation = touch === 0
            ? `SITUATION: ${first} had their Christmas lights done by us last season. In January we sent them a quote for the same display this Christmas, with a $100 deposit to hold their place on the install list. They have not taken it yet. Today we are sending that quote to them again, the way we do every August. Write the short text that goes with it: friendly, the same display as last year ready to go again, the deposit holds their place. Read the conversation and the notes first: if they replied since January, pick up from what they said. Always ask whether they would like any changes to their display (owner, 2026-12-10). The quote link is added after your text, so do not write a link. Do not state a price or a date for the install. If they said no, asked us to stop, moved, or went with someone else, reply with exactly SKIP.`
            : `SITUATION: ${first} had their Christmas lights done by us last season. In January we sent them a quote for the same display this Christmas, with a $100 deposit to hold their place, and in August we sent it again. They have not taken it yet. This is check in ${touch + 1} of 6, the last one goes before Thanksgiving. Read the conversation: if they replied, pick up from what they said. Otherwise a short, friendly nudge with a fresh angle each time (the same display going back up, no fuss for them, the deposit holding their place, an easy way to say not this year). Always ask whether they would like any changes to their display (owner, 2026-12-10). The quote link is added after your text, so do not write a link. Do not state a price or a date for the install. If they said no, asked us to stop, moved, or went with someone else, reply with exactly SKIP.`;
          const why: { skip?: boolean } = {};
          const w = await writeText(env, "lights", situation, lines(th), await notesFor(c, ct.id), why);
          if (!w) {
            if (why.skip) stop(key, `${who}: they said no or asked for time (the writer chose to send nothing)`);
            else { out.waiting++; out.why.push(`${who}: the draft broke a rule, written again tomorrow`); }
            continue;
          }
          const text = `${w} ${q.clientHubUri}`;
          out.written++;
          if (dry) { (out.drafts ??= []).push({ who, touch: touch + 1, text }); continue; }
          await queue(env, "lights", ct, `resend:${touch + 1}`, text, mode);
          handled(key);
        } catch (e) { out.why.push(`${who}: ${(e as Error).message.slice(0, 80)}`); }
      }
      if (!d.quotes.pageInfo.hasNextPage) break;
      after = d.quotes.pageInfo.endCursor;
    }
  } catch (e) { out.why.push("Jobber: " + (e as Error).message.slice(0, 120)); }
  if (!dry) await saveState(env, id, s, today);
  return out;
}

export async function agentCron(env: Env): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  out.sent = await sendAgentTexts(env).catch((e) => (e as Error).message);
  const { hour, date } = pacific();
  const day = Number(date.slice(8));
  const safe = async (k: string, fn: () => Promise<unknown>) => { out[k] = await fn().catch((e) => (e as Error).message); };
  // Sunday evening in New Zealand (the owner's time): the coming week's newsletters are written, so they are ready for his Monday.
  // That is Saturday night in Sacramento, so the week they are for is the one starting the Monday after. One company a run.
  const nz = new Intl.DateTimeFormat("en-US", { weekday: "short", hour: "numeric", hour12: false, timeZone: "Pacific/Auckland" }).formatToParts(new Date());
  const nzSundayEvening = nz.find((x) => x.type === "weekday")?.value === "Sun" && Number(nz.find((x) => x.type === "hour")?.value) % 24 === 18;
  if (nzSundayEvening) await safe("newsletter", async () => { const N = await import("./newsletter"); const week = N.weekOf(new Date(Date.now() + 3 * 86_400_000)); if (N.skipWeek((env as unknown as Record<string, string | undefined>).NEWSLETTER_SKIP, week)) return "no newsletter that week"; const d = await N.draftNewsletter(env, "dunzo", { week }); return d.status === "written" ? d : N.draftNewsletter(env, "lights", { week }); });
  else if (hour === 9) await safe("photoReminders", () => photoReminders(env));
  // Overnight, both websites are read again a few pages a run, so the agents always know what is on them.
  else if (hour >= 1 && hour <= 4) await safe("sites", () => readSitesNext(env));
  else if (hour === 10 || hour === 11 || hour === 14) await safe("quoteNudges", () => quoteNudges(env));
  else if (hour === 13) await safe("upgradeFollowups", () => upgradeFollowups(env));
  else if (hour === 15 || hour === 16) await safe("cleanReminders", () => cleanReminders(env));
  else if (hour >= 17 && hour <= 19) await safe("augustResend", () => augustResend(env));
  else if (hour === 20 && agentMode(env, "ag_audit") !== "off") await safe("audit", () => dailyAudit(env, "dunzo"));
  else if (hour === 21 && agentMode(env, "ag_audit") !== "off") await safe("audit", () => dailyAudit(env, "lights"));
  else if (day <= 5 && (hour === 11 || hour === 12) && agentMode(env, "ag_rehash") !== "off") await safe("rehash", () => rehashReview(env, hour === 11 ? "dunzo" : "lights"));
  else {
    // At 8am, one reminder about report cards that are waiting on a person. (Reading new cards has its own run, every minute.)
    if (hour === 8) await safe("cardReminder", async () => (await import("./cardauto")).cardReminder(env, date));
  }
  return out;
}
