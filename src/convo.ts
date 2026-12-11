import { botTurn, type BotFacts } from "./bot";
import { consultBlock, consultFallback, wantsConsult, whenPacific } from "./consult";
import { sb } from "./db";
import { addNote, addTags, credsFor, getContact, getPipelines, listOpportunities, moveOpportunity, opportunityStageId, sendSms, setDnd, setEmail, upsertByPhone } from "./ghl";
import { isLightsReferral, propagateOptOut, referToLights } from "./lights";
import { setStage } from "./stages";
import { deadlineFor } from "./deadline";
import { customerCallNotes, pauseReason, quoCalls, quoKey } from "./quo";
import { photoThanks, planPhotoMove } from "./photo";
import { blockingNote, formatProfile, ghlNotes, ghlOpportunities, jobberHistory, OUR_NOTE_PREFIX } from "./profile";
import { createGutterQuote, linkMessage, toldOldPrice } from "./quote";
import { botAllowed, inSendWindow, isStopMessage, normalizePhone } from "./safety";
import type { Account, Env } from "./types";

export interface InboundPayload { contactId?: string; locationId?: string; body?: string; direction?: string; firstName?: string; phone?: string; attachments?: unknown; /** Dry runs only: act as if this promo text had just been sent from the Lights number. */ testLightsPromo?: string; /** The 5 minute safety net: the message is already stored, answer it again. */ retry?: boolean }
type Row = { direction: "inbound" | "outbound"; body: string };

/**
 * Turns stored messages into what the bot sees: the offer we sent is the "opening",
 * everything after the customer's first reply is the conversation. It always ends on a customer message.
 */
export function buildHistory(rows: Row[]): { opening?: string; history: { role: "user" | "assistant"; content: string }[] } {
  const first = rows.findIndex((r) => r.direction === "inbound");
  if (first === -1) return { history: [] };
  const before = rows.slice(0, first).filter((r) => r.direction === "outbound");
  const opening = before.length ? before[before.length - 1].body : undefined;
  const history: { role: "user" | "assistant"; content: string }[] = [];
  for (const r of rows.slice(first)) {
    const role = r.direction === "inbound" ? ("user" as const) : ("assistant" as const);
    const last = history[history.length - 1];
    if (last && last.role === role) last.content += `\n${r.body}`;
    else history.push({ role, content: r.body });
  }
  if (history[history.length - 1].role !== "user") return { opening, history: [] }; // nothing new to answer
  return { opening, history };
}

const lc = (tags?: string[]) => (tags ?? []).map((t) => t.toLowerCase());

export const MEDIA_TEXT = "[sent a photo or attachment]";

/**
 * The customer's message as text. A picture-only message arrives with an empty body, so it becomes MEDIA_TEXT.
 * Returns null for the literal word null, which is what GHL's Test workflow button sends (no real message).
 */
export function inboundText(body?: string, attachments?: unknown): string | null {
  const b = (body ?? "").trim();
  if (b && b.toLowerCase() !== "null") return b;
  const hasAttach = Array.isArray(attachments) ? attachments.length > 0 : typeof attachments === "string" && !["", "null", "[]", "undefined"].includes(attachments.trim().toLowerCase());
  if (hasAttach) return MEDIA_TEXT;
  return b === "" ? MEDIA_TEXT : null;
}

/** Alerts the team by text (if ALERT_PHONE is set). Never throws: an alert failure must not break the customer's reply. */
export async function alertTeam(env: Env, text: string): Promise<void> {
  const phone = normalizePhone(env.ALERT_PHONE);
  if (!phone) return;
  try {
    const creds = credsFor(env, "dunzo");
    const { contact } = await upsertByPhone(creds, phone);
    await sendSms(creds, contact.id, text.slice(0, 320));
  } catch { /* logged by the caller's note; alerts are best effort */ }
}

async function sendReply(env: Env, account: Account, contactId: string, text: string, tz: string | undefined, phone: string | undefined, name: string | undefined, campaign = "bot", bypassWindow = false): Promise<"sent" | "queued"> {
  // Contacts tagged bot-test (our own test people) can be texted at any hour so a test conversation never stalls overnight. Real customers never bypass it.
  const inWindow = bypassWindow || inSendWindow(new Date(), tz, Number(env.BOT_END_HOUR), Number(env.BOT_START_HOUR));
  const base = { account, contact_id: contactId, direction: "outbound", body: text, campaign, timezone: tz ?? null, phone_e164: phone ?? null, contact_name: name ?? null };
  if (!inWindow) {
    await sb(env, "POST", "messages", { ...base, status: "queued_hours" }, "return=minimal");
    return "queued";
  }
  await sendSms(credsFor(env, account), contactId, text);
  await sb(env, "POST", "messages", { ...base, status: "sent", sent_at: new Date().toISOString() }, "return=minimal");
  return "sent";
}

/** Handles one inbound reply. dryRun reads and decides but sends, tags and creates nothing. */
export async function handleInbound(env: Env, p: InboundPayload, dryRun = false) {
  // Never text a team alert into the customer's own thread (this happens when the alert phone is also the person testing).
  const alert = (text: string): Promise<void> => (normalizePhone(p.phone) && normalizePhone(p.phone) === normalizePhone(env.ALERT_PHONE) ? Promise.resolve() : alertTeam(env, text));
  const log: Record<string, unknown> = {};
  if (env.BOT_MODE === "off") return { skipped: "bot is off" };
  const body = inboundText(p.body, p.attachments);
  if (!p.contactId || !body || p.direction === "outbound") return { skipped: "no customer message" };
  const account: Account = p.locationId === env.GHL_LOCATION_DUNZO ? "dunzo" : "lights";
  const creds = credsFor(env, account);

  // 1. Opt-outs come first, for everyone, in every mode.
  if (isStopMessage(body)) {
    if (!dryRun) {
      const who = await getContact(creds, p.contactId).catch(() => null);
      const name = [who?.firstName, who?.lastName].filter(Boolean).join(" ") || p.firstName || null;
      await sb(env, "POST", "messages", { account, contact_id: p.contactId, direction: "inbound", body, status: "received", campaign: "bot", contact_name: name }, "return=minimal").catch(() => undefined);
      await setDnd(creds, p.contactId);
      await addTags(creds, p.contactId, ["bot-opted-out"]);
      await sb(env, "POST", "optouts", { account, contact_id: p.contactId }, "resolution=ignore-duplicates,return=minimal");
      await propagateOptOut(env, account, normalizePhone(p.phone));
      await sb(env, "POST", "conversations?on_conflict=contact_id", { contact_id: p.contactId, account, status: "closed", ...(name ? { facts: { firstName: name } } : {}), updated_at: new Date().toISOString() }, "resolution=merge-duplicates,return=minimal");
    }
    return { optedOut: true };
  }
  // 1a. An address texted in later fills a blank address on the contact and in Jobber. Never holds up the reply.
  if (!dryRun) await (await import("./flowlive")).lateAddress(env, account, body, { contactId: p.contactId }).catch(() => undefined);
  // 1b. Photos: move New Lead to Photos Received and thank them, for both businesses. Falls through to the bot when there is nothing to move.
  if (body === MEDIA_TEXT && env.PHOTO_MODE !== "off") {
    const r = await handlePhoto(env, p, account, dryRun);
    if (!r.fallThrough) return r;
    log.photo = r.skipped;
  }
  // A reply to one of the agents brought across from GoHighLevel (photo request, quote follow up): the team is told.
  if (await (await import("./agentlive")).agentInbound(env, account, p.contactId, body, dryRun, { stored: p.retry }).catch(() => false)) return { ...log, agent: "reply to an agent text: the team was told" };
  // The bot speaks as Dunzo Gutters, so it only handles the Dunzo account for now.
  // The one exception: Santa's Lights clients who got the Dunzo promo from the Lights number. Gus answers them there.
  let viaLights = false;
  if (account !== "dunzo") {
    const promo = await sb<{ id: string }[]>(env, "GET", `messages?contact_id=eq.${encodeURIComponent(p.contactId)}&account=eq.lights&campaign=eq.${encodeURIComponent(env.BATCH_CAMPAIGN ?? "pilot-2")}&status=eq.sent&select=id&limit=1`);
    if (!promo.length && !(dryRun && p.testLightsPromo)) return { ...log, skipped: "lights account is not handled by the sales bot yet" };
    viaLights = true;
  }

  const contact = await getContact(creds, p.contactId);
  const tags = lc(contact.tags);
  if (!(dryRun && p.testLightsPromo) && !botAllowed(env.BOT_MODE, env.BOT_TAG, tags)) return { skipped: "the bot only acts on contacts tagged bot-test (or the campaign tag when live)" };
  const who = [contact.firstName, contact.lastName].filter(Boolean).join(" ") || "A customer";
  if (tags.includes("bot-paused") || tags.includes("bot-needs-human")) {
    if (!dryRun) {
      await sb(env, "POST", "messages", { account, contact_id: p.contactId, direction: "inbound", body, status: "received", campaign: "bot" }, "return=minimal");
      await alert(`${who} replied while the team has the conversation: ${body.slice(0, 120)}`);
    }
    return { skipped: "a human has this conversation (bot-paused or bot-needs-human)" };
  }

  // 2. Ignore a duplicate delivery of the same message.
  const since = new Date(Date.now() - 120_000).toISOString();
  const dup = await sb<{ id: string }[]>(env, "GET", `messages?contact_id=eq.${encodeURIComponent(p.contactId)}&direction=eq.inbound&body=eq.${encodeURIComponent(body)}&created_at=gte.${since}&select=id&limit=1`);
  if (dup.length && !p.retry) return { skipped: "duplicate delivery" };
  if (!dryRun && !p.retry) await sb(env, "POST", "messages", { account, contact_id: p.contactId, direction: "inbound", body, status: "received", campaign: "bot" }, "return=minimal");

  // 3. What we know so far.
  const [conv] = await sb<{ facts: BotFacts; status: string }[]>(env, "GET", `conversations?contact_id=eq.${encodeURIComponent(p.contactId)}&select=facts,status&limit=1`);
  if (conv?.status === "closed" || conv?.status === "handed_off") {
    const lastAlert = Number((conv.facts as { lastAlertAt?: number } | null)?.lastAlertAt ?? 0);
    // One alert per 15 minutes per customer, so a chatty customer doesn't flood the team.
    if (conv.status === "handed_off" && !dryRun && Date.now() - lastAlert > 900_000) {
      await alert(`${who} replied while the team has the conversation: ${body.slice(0, 120)}`);
      await sb(env, "PATCH", `conversations?contact_id=eq.${encodeURIComponent(p.contactId)}`, { facts: { ...(conv.facts ?? {}), lastAlertAt: Date.now() } }, "return=minimal").catch(() => undefined);
    }
    return { skipped: `conversation is ${conv.status}` };
  }
  const rows = await sb<Row[]>(env, "GET", `messages?contact_id=eq.${encodeURIComponent(p.contactId)}&status=in.(sent,received)&order=created_at.asc&select=direction,body&limit=40`);
  const opener: Row[] = dryRun && p.testLightsPromo && !rows.length ? [{ direction: "outbound", body: p.testLightsPromo }] : [];
  const built = buildHistory(opener.concat(rows, dryRun ? [{ direction: "inbound" as const, body }] : []));
  if (!built.history.length) return { skipped: "nothing new to answer" };
  const facts: BotFacts = {
    ...(conv?.facts ?? {}),
    firstName: contact.firstName || p.firstName,
    ...(viaLights ? { viaLights: true } : {}),
    opening: built.opening ?? conv?.facts?.opening,
    address: conv?.facts?.address ?? (contact.address1 && contact.postalCode ? { street1: contact.address1, city: contact.city ?? "", province: contact.state ?? "CA", postalCode: contact.postalCode } : undefined),
  };

  facts.deadline = deadlineFor(facts.opening, env.PROMO_DEADLINE) ?? undefined;
  // Anyone we already texted the old promo price keeps it (owner, 2026-12-06).
  if (toldOldPrice(rows.filter((r) => r.direction === "outbound").map((r) => r.body).concat([facts.opening ?? ""]))) facts.oldPrice = true;

  // An email address the customer typed is a fact we can read ourselves, without relying on the model to record it.
  if (!facts.email) {
    const mine = rows.filter((r) => r.direction === "inbound").map((r) => r.body ?? "").concat(dryRun ? [body] : []);
    for (const t of mine.reverse()) {
      const m = t.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
      if (m) { facts.email = m[0].toLowerCase(); break; }
    }
  }

  // 3b. What we know about this person (Jobber history and GHL notes). Built once, then reused for a day.
  if (!facts.profile || !facts.profileAt || Date.now() - facts.profileAt > 86_400_000) {
    const phone10 = normalizePhone(contact.phone ?? p.phone);
    const fullName = [contact.firstName, contact.lastName].filter(Boolean).join(" ");
    const [notes, opportunities, jb] = await Promise.all([ghlNotes(creds, p.contactId), ghlOpportunities(creds, p.contactId), phone10 ? jobberHistory(env, phone10, fullName) : Promise.resolve({ jobberMatched: false, quotes: [], jobs: [] })]);
    facts.profile = formatProfile({ tags, notes, opportunities, ...jb });
    // Recent phone calls from Quo, so the agent knows when a person has already spoken to them. Never blocks a reply.
    facts.calls = phone10 ? await customerCallNotes(env, phone10).catch(() => "") || undefined : undefined;
    facts.blocked = blockingNote([...notes, ...opportunities.flatMap((o) => o.notes)]) ?? undefined;
    facts.profileAt = Date.now();
  }
  // A note (from a person or another agent) says not to contact this customer automatically: stay silent and tell the team.
  if (facts.blocked) {
    if (!dryRun) await alert(`${who} replied but a note says not to contact them automatically ("${facts.blocked.slice(0, 80)}"). Not replying, please check.`);
    return { skipped: "a note says do not contact automatically", blockedBy: facts.blocked };
  }
  // A person has just been on the phone with this customer, or they left a voicemail: the team has it, so the bot steps back.
  const e164 = normalizePhone(contact.phone ?? p.phone);
  if (e164 && quoKey(env) && env.QUO_CALL_PAUSE !== "off") {
    const calls = await quoCalls(env, { participant: e164, sinceIso: new Date(Date.now() - 86_400_000).toISOString(), maxPages: 1 }).catch(() => []);
    const why = pauseReason(calls);
    if (why) {
      if (!dryRun) {
        await sb(env, "POST", "conversations?on_conflict=contact_id", { contact_id: p.contactId, account, status: "handed_off", facts: { ...facts, lastAlertAt: Date.now() }, updated_at: new Date().toISOString() }, "resolution=merge-duplicates,return=minimal");
        await alert(`${who} texted, and they ${why}. The bot has stepped back so it does not talk over you. Their message: ${body.slice(0, 120)}`);
      }
      return { skipped: "paused: the customer " + why };
    }
  }

  // 4. Ask the bot. When they want to talk with Clark, it gets his calendar: the link, and his open times to offer. Gus is
  // Dunzo, so it is the Dunzo consult. Times are only offered on the Dunzo number, where the contact can be booked, and only
  // while his reply goes straight out: at night the reply waits for 8am, so nothing is booked then and the link is sent.
  if (wantsConsult(body, built.history)) {
    const now = inSendWindow(new Date(), contact.timezone, Number(env.BOT_END_HOUR), Number(env.BOT_START_HOUR));
    const offer = account === "dunzo" && now ? await (await import("./booking")).consultOffer(env, "dunzo") : [];
    facts.consult = { block: consultBlock("dunzo", offer), offer };
  }
  const { output, facts: next } = await botTurn(env, facts, built.history);
  delete next.consult;
  if (facts.consult) Object.assign(log, { consultTimes: facts.consult.offer.map(whenPacific), book: output.data.book ?? null });
  Object.assign(log, { intent: output.intent, reply: output.reply, facts: { stories: next.stories, addressConfirmed: next.addressConfirmed, email: next.email }, profile: facts.profile });
  if (dryRun) return log;

  const status = output.intent === "handoff" ? "handed_off" : output.intent === "declined" ? "closed" : "active";
  await sb(env, "POST", "conversations?on_conflict=contact_id", { contact_id: p.contactId, account, facts: next, status, updated_at: new Date().toISOString() }, "resolution=merge-duplicates,return=minimal");

  let followUp = ""; // a second text (the quote link) sent right after the bot's reply
  const name = [contact.firstName, contact.lastName].filter(Boolean).join(" ") || "Customer";
  const summary = `${name}${next.stories ? `, ${next.stories} story` : ""}${next.address ? `, ${next.address.street1}` : ""}${next.email ? `, ${next.email}` : ""}`;
  if (output.intent === "handoff") {
    await addTags(creds, p.contactId, ["bot-needs-human"]);
    await addNote(creds, p.contactId, `${OUR_NOTE_PREFIX}Handed this over. Reason: ${output.data.reason ?? "unclear"}. Their last message: "${body.slice(0, 200)}"`);
    if (account === "dunzo" && isLightsReferral(output.data.reason)) {
      const ph = normalizePhone(contact.phone ?? p.phone);
      const ref = ph ? await referToLights(env, { phone: ph, firstName: contact.firstName, lastName: contact.lastName, email: next.email ?? contact.email, address: next.address ? [next.address.street1, next.address.city].filter(Boolean).join(", ") : undefined, lastMessage: body }) : { referred: false, reason: "no phone number" };
      await addNote(creds, p.contactId, `${OUR_NOTE_PREFIX}Lights referral: ${ref.reason}.`);
      await alert(ref.referred ? `Lights lead from Dunzo: ${name}. Added to Santa's Lights, please follow up from the Lights number.` : `Lights interest from ${name} but not added: ${ref.reason}.`);
    } else {
      await alert(`Bot needs a human: ${name}. "${body.slice(0, 120)}"`);
    }
  } else if (output.intent === "repair") {
    await addTags(creds, p.contactId, ["bot-needs-human", "needs-repair-quote"]);
    await addNote(creds, p.contactId, `${OUR_NOTE_PREFIX}Repair request. Asked for photos. Their message: "${body.slice(0, 200)}"`);
    await alert(`Repair enquiry: ${name}. Bot asked for photos. "${body.slice(0, 100)}"`);
  } else if (output.intent === "declined") {
    await addTags(creds, p.contactId, ["bot-declined"]);
    await setStage(env, account, p.contactId, "Lost", name);
  } else if (output.intent === "ready_for_quote") {
    if (next.email && !contact.email) await setEmail(creds, p.contactId, next.email).catch(() => undefined);
    await addTags(creds, p.contactId, ["bot-quote-ready"]);
    let link = "";
    if (env.QUOTE_MODE === "link" && next.stories && next.address && next.email) {
      try {
        const phone = normalizePhone(contact.phone ?? p.phone);
        if (!phone) throw new Error("no valid phone");
        const q = await createGutterQuote(env, { phone, firstName: contact.firstName ?? "", lastName: contact.lastName, email: next.email, address: next.address, stories: next.stories, oldPrice: !!next.oldPrice }, true, true);
        if ("quote" in q && q.quote?.clientHubUri) {
          next.quoteId = q.quote.id;
          next.quoteNumber = q.quote.quoteNumber;
          await sb(env, "PATCH", `conversations?contact_id=eq.${encodeURIComponent(p.contactId)}`, { facts: next }, "return=minimal").catch(() => undefined);
          followUp = linkMessage(next.email, next.stories, q.quote.clientHubUri, !!next.oldPrice);
          link = ` Quote #${q.quote.quoteNumber} created and the link was texted to the customer: ${q.quote.jobberWebUri}`;
          await addTags(creds, p.contactId, ["bot-quote-sent"]);
          await setStage(env, account, p.contactId, "Quote Sent", name);
        } else {
          link = ` NEEDS A HUMAN: Jobber could not create it automatically (${q.plan.problems.join("; ") || "unknown"}). Please create and send the quote by hand.`;
        }
      } catch (e) { link = ` NEEDS A HUMAN: Jobber quote failed (${(e as Error).message.slice(0, 120)}). Please create and send the quote by hand.`; }
    }
    if (env.QUOTE_MODE === "draft" && next.stories && next.address) {
      try {
        const phone = normalizePhone(contact.phone ?? p.phone);
        if (!phone) throw new Error("no valid phone");
        const q = await createGutterQuote(env, { phone, firstName: contact.firstName ?? "", lastName: contact.lastName, email: next.email, address: next.address, stories: next.stories, oldPrice: !!next.oldPrice }, true, false);
        if ("quote" in q && q.quote) link = ` Draft quote #${q.quote.quoteNumber}: ${q.quote.jobberWebUri}`;
        else link = ` (Jobber needs a human: ${q.plan.problems.join("; ") || "could not create"})`;
      } catch (e) { link = ` (Jobber quote failed: ${(e as Error).message.slice(0, 100)})`; }
    }
    await addNote(creds, p.contactId, `${OUR_NOTE_PREFIX}Quote ready: ${summary}.${link}`);
    if (/NEEDS A HUMAN|needs a human|failed/.test(link) || !link) await alert(`Quote ready to send: ${summary}.${link}`);
  }

  // A customer asking about a regular plan is a bigger sale: tell the team once, and keep the conversation going.
  if (output.intent !== "handoff" && /recurring plan/i.test(output.data.reason ?? "") && !tags.includes("wants-recurring-plan")) {
    await addTags(creds, p.contactId, ["wants-recurring-plan"]).catch(() => undefined);
    await addNote(creds, p.contactId, `${OUR_NOTE_PREFIX}Asked about a recurring plan. Their message: "${body.slice(0, 200)}". The bot carried on with the cleaning quote. Worth a follow up on a twice a year plan.`).catch(() => undefined);
    await alert(`Recurring plan interest: ${name}. "${body.slice(0, 120)}"`);
  }

  const phone = normalizePhone(contact.phone ?? p.phone) ?? undefined;
  const testPerson = tags.includes("bot-test");
  // One clear text when the quote link goes out, not a chatty reply plus the link repeating the same thing. If the quote could not be made, never promise it.
  let reply = output.reply;
  // A turn that booked a time with Clark keeps its confirmation; the quote link, if made, goes after it.
  if (output.intent === "ready_for_quote" && env.QUOTE_MODE === "link" && !output.data.book) {
    const first = contact.firstName ? `${contact.firstName}, ` : "";
    reply = followUp ? "" : `Thanks ${first}the team will text your quote over to you shortly.`;
  }
  // They picked one of Clark's open times: book it before the confirmation goes. If it cannot be booked, they get the link.
  if (output.data.book && account === "dunzo") {
    const r = await (await import("./booking")).bookConsult(env, "dunzo", p.contactId, output.data.book, name);
    log.consult = r;
    if (r.ok && !r.already) {
      await addNote(creds, p.contactId, `${OUR_NOTE_PREFIX}Booked a video consult with Clark by text for ${whenPacific(output.data.book)}.`).catch(() => undefined);
      await alert(`Consult booked with Clark: ${name}, ${whenPacific(output.data.book)} (booked by Gus).`);
    } else if (!r.ok) {
      reply = consultFallback("dunzo", contact.firstName, r.why);
      await alert(`${name} picked ${whenPacific(output.data.book)} for a consult with Clark but it was not booked (${r.why}). They were sent the booking link.`);
    }
  }
  if (reply) log.delivery = await sendReply(env, account, p.contactId, reply, contact.timezone, phone, name, "bot", testPerson);
  if (followUp) log.linkDelivery = await sendReply(env, account, p.contactId, followUp, contact.timezone, phone, name, "bot", testPerson);
  return log;
}

/** Sends replies that were held for the morning, once the contact's local window opens. Called from the cron. */
export async function sendQueuedReplies(env: Env): Promise<number> {
  if (env.BOT_MODE === "off") return 0;
  const rows = await sb<{ id: string; account: Account; contact_id: string; body: string; timezone: string | null }[]>(
    env, "GET", "messages?status=eq.queued_hours&order=created_at.asc&limit=20&select=id,account,contact_id,body,timezone");
  let sent = 0;
  for (const m of rows) {
    if (!inSendWindow(new Date(), m.timezone ?? undefined, Number(env.BOT_END_HOUR), Number(env.BOT_START_HOUR))) continue;
    await sb(env, "PATCH", `messages?id=eq.${m.id}&status=eq.queued_hours`, { status: "sending" }, "return=minimal");
    try {
      await sendSms(credsFor(env, m.account), m.contact_id, m.body);
      await sb(env, "PATCH", `messages?id=eq.${m.id}`, { status: "sent", sent_at: new Date().toISOString() }, "return=minimal");
      sent++;
    } catch {
      await sb(env, "PATCH", `messages?id=eq.${m.id}`, { status: "failed" }, "return=minimal");
    }
  }
  return sent;
}

/**
 * A customer sent photos. If their open opportunity is in New Lead: move it to Photos Received (and check that the move
 * really happened), tag the contact `photos received`, and thank them once. Nothing is assumed: a failed or unverified
 * move alerts the team and sends no thank-you.
 */
export async function handlePhoto(env: Env, p: InboundPayload, account: Account, dryRun: boolean): Promise<Record<string, unknown> & { fallThrough?: boolean }> {
  const creds = credsFor(env, account);
  const contactId = p.contactId as string;
  const contact = await getContact(creds, contactId);
  const { agentMode } = await import("./agentlive");
  const mine = botAllowed(env.PHOTO_MODE, env.BOT_TAG, lc(contact.tags));
  if (!mine && agentMode(env, "ag_photos") === "off") return { fallThrough: true, skipped: "the photo handler only acts on contacts tagged bot-test (or the campaign tag when live)" };

  const [opps, pipelines] = await Promise.all([listOpportunities(creds, contactId), getPipelines(creds)]);
  const plan = planPhotoMove(opps, pipelines, (env.BOT_PIPELINES ?? "").split(",").map((x) => x.trim()).filter(Boolean));
  if (plan.action === "skip") return { fallThrough: true, skipped: plan.reason };
  if (dryRun) return { photo: plan, wouldSend: photoThanks(account, contact.firstName) };
  // A Dunzo lead the quote builder is gathering for (approve or live): it answers the photos itself with its next question,
  // so no thank you goes from here. The stage still moves. In preview it only notes them.
  const qbHas = account === "dunzo" ? await (await import("./quotebot")).qbInbound(env, account, contactId, MEDIA_TEXT).catch(() => false) : false;

  const since = new Date(Date.now() - 20 * 3_600_000).toISOString();
  const already = await sb<{ id: string }[]>(env, "GET", `messages?contact_id=eq.${encodeURIComponent(contactId)}&campaign=eq.photo&created_at=gte.${since}&select=id&limit=1`);
  if (already.length) return { skipped: "already thanked for photos in the last 20 hours" };

  const who = [contact.firstName, contact.lastName].filter(Boolean).join(" ") || "A customer";
  try {
    await moveOpportunity(creds, plan.oppId, plan.toStageId);
    const now = await opportunityStageId(creds, plan.oppId);
    if (now !== plan.toStageId) throw new Error("the stage move could not be verified");
    await addTags(creds, contactId, ["photos received"]);
  } catch (e) {
    await alertTeam(env, `Photos arrived from ${who} but I could not move them to Photos Received (${(e as Error).message.slice(0, 80)}). Please check.`);
    return { error: "stage move failed or unverified, no thank-you sent" };
  }
  const phone = normalizePhone(contact.phone ?? p.phone) ?? undefined;
  if (qbHas) {
    await addNote(creds, contactId, `${OUR_NOTE_PREFIX}Customer sent photos by text. Moved from ${plan.fromStage} to ${plan.toStageName}. The quote builder answers them.`).catch(() => undefined);
    return { moved: { from: plan.fromStage, to: plan.toStageName }, delivery: "the quote builder answers" };
  }
  // Every other lead is the photo agent's: its thank you follows that agent's switch (approve first, or send).
  const delivery = mine
    ? await sendReply(env, account, contactId, photoThanks(account, contact.firstName), contact.timezone, phone, who, "photo", lc(contact.tags).includes("bot-test"))
    : (await sb(env, "POST", "messages", { account, contact_id: contactId, direction: "outbound", body: photoThanks(account, contact.firstName), status: agentMode(env, "ag_photos") === "auto" ? "approved" : "pending_approval", campaign: "agent", segment: "photos:thanks", contact_name: who, phone_e164: phone ?? null, timezone: contact.timezone ?? null }, "return=minimal"), "queued");
  await addNote(creds, contactId, `${OUR_NOTE_PREFIX}Customer sent photos by text. Moved from ${plan.fromStage} to ${plan.toStageName} and thanked them.`).catch(() => undefined);
  return { moved: { from: plan.fromStage, to: plan.toStageName }, delivery };
}
