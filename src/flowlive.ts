import { sb } from "./db";
import { LIVE_FLOWS, STAGE_IDS, quoteNote, quoteValue, type QItem, type JClientEvent, type JJob, type JQuote, type Person } from "./flows";
import { addNote, addTags, createOpportunity, credsFor, ghlRaw, listOpportunities, moveOpportunity, removeTags } from "./ghl";
import { findClientsByPhones, gql } from "./jobber";
import { normalizePhone } from "./safety";
import { agentMode } from "./agentlive";
import type { Account, Env, GhlCreds } from "./types";

/**
 * Live flows: the app doing what each Zap did. The watcher (flowwatch.ts) queues every event for a live flow as a
 * pending run; this works through the queue a few at a time, within the Cloudflare limit on outside calls per run,
 * and writes down exactly what it did on each run. A flow is live only when it is switched on (FLOWS_LIVE).
 * Anything that would text a customer stays with the agents: no flow here sends a message.
 */

/** The flows switched live: FLOWS_LIVE is "all" or a comma list of flow keys. Only Zap flows can be live. */
export function liveSet(env: Env): Set<string> {
  const v = ((env as unknown as Record<string, string | undefined>).FLOWS_LIVE ?? "").trim();
  if (v === "all") return new Set(LIVE_FLOWS);
  return new Set(v.split(",").map((x) => x.trim()).filter((x) => LIVE_FLOWS.includes(x)));
}

/** Roughly how many outside calls each flow makes, so a run stays under the limit. */
export const COST: Record<string, number> = { quo_out: 4, quo_in: 5, ag_approved: 8, ag_followup: 10, ag_photos: 10, ag_upgrade: 12, ag_clean: 12, ag_rebook: 9, ag_requote: 12, td_bistro: 14, booking_made: 9, booking_off: 9, lead_lost: 12, lead_intake: 20, ag_details: 9, quo_transcript: 5, contact_update: 3, job_completed: 10, quote_sent: 10, quote_approved: 9, job_created: 8, job_schedule: 8, archived_lost: 7, new_lead: 19, cc_project: 4, sb_lead: 1, sb_quote: 1, sb_sold: 1, sb_installed: 1 };

const split = (p: Person) => {
  const parts = (p.name || "").trim().split(/\s+/);
  return { firstName: p.firstName || parts[0] || "", lastName: p.lastName ?? parts.slice(1).join(" ") };
};

// ---------- GoHighLevel ----------
const cfCache = new Map<string, Record<string, string>>();
/** Custom field keys (contact.jobber_client_url) to ids, read from GoHighLevel. */
async function customFieldIds(c: GhlCreds): Promise<Record<string, string>> {
  if (cfCache.has(c.locationId)) return cfCache.get(c.locationId)!;
  const d = await ghlRaw<{ customFields?: { id: string; fieldKey?: string; name?: string }[] }>(c, "GET", `/locations/${c.locationId}/customFields`).catch(() => ({ customFields: [] }));
  const m = Object.fromEntries((d.customFields ?? []).filter((f) => f.fieldKey).map((f) => [String(f.fieldKey).replace(/^contact\./, ""), f.id]));
  cfCache.set(c.locationId, m);
  return m;
}

/**
 * Find or create the contact by phone or email and bring its details up to date, as the Zaps' "add or update contact" did.
 * Tags are added separately, so the contact's other tags are never replaced.
 */
export async function upsertContact(c: GhlCreds, p: Person, o: { source?: string; fields?: Record<string, string | null | undefined> } = {}): Promise<string> {
  const phone = normalizePhone(p.phone ?? "") ?? undefined;
  const email = (p.email ?? "").trim() || undefined;
  if (!phone && !email) throw new Error("No phone or email to find the contact by");
  const n = split(p);
  const body: Record<string, unknown> = { locationId: c.locationId };
  if (n.firstName) body.firstName = n.firstName;
  if (n.lastName) body.lastName = n.lastName;
  if (phone) body.phone = phone;
  if (email) body.email = email;
  if (p.street) body.address1 = p.street;
  if (p.city) body.city = p.city;
  if (p.postalCode) body.postalCode = p.postalCode;
  if (o.source) body.source = o.source;
  const wanted = Object.entries(o.fields ?? {}).filter(([, v]) => v);
  if (wanted.length) {
    const ids = await customFieldIds(c);
    const cf = wanted.filter(([k]) => ids[k]).map(([k, v]) => ({ id: ids[k], field_value: v }));
    if (cf.length) body.customFields = cf;
  }
  const r = await ghlRaw<{ contact?: { id: string } }>(c, "POST", "/contacts/upsert", body);
  if (!r.contact?.id) throw new Error("GoHighLevel did not return the contact");
  return r.contact.id;
}

/** Moves the contact's lead in this pipeline to the stage, or opens one there, as the Zaps' "add or update opportunity" did. */
export async function setOppStage(c: GhlCreds, contactId: string, pipelineId: string, stageId: string, name: string): Promise<string> {
  const opps = (await listOpportunities(c, contactId)).filter((o) => o.pipelineId === pipelineId);
  const open = opps.find((o) => o.status === "open") ?? opps[0];
  if (open) {
    if (open.pipelineStageId === stageId) return "already in that stage";
    await moveOpportunity(c, open.id, stageId);
    return "moved";
  }
  await createOpportunity(c, { pipelineId, stageId, contactId, name: name || "Lead" });
  return "opened a new lead";
}

/**
 * Adds a note unless the contact already has one saying the same thing (probe is the text to look for).
 * This keeps the app and a Zap that is still running from both writing the same note.
 */
export async function noteOnce(c: GhlCreds, contactId: string, body: string, probe: string | string[]): Promise<boolean> {
  const want = (Array.isArray(probe) ? probe : [probe]).map((x) => x.replace(/\s+/g, " ").trim().slice(0, 80).toLowerCase()).filter((x) => x.length >= 6);
  if (want.length) {
    const d = await ghlRaw<{ notes?: { body?: string }[] }>(c, "GET", `/contacts/${contactId}/notes`).catch(() => ({ notes: [] }));
    if ((d.notes ?? []).some((n) => { const b = (n.body ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").toLowerCase(); return want.some((w) => b.includes(w)); })) return false;
  }
  await addNote(c, contactId, body);
  return true;
}

// ---------- Jobber ----------
async function jobberFindClient(env: Env, a: Account, p: Person): Promise<string | null> {
  const phone = normalizePhone(p.phone ?? "");
  if (phone) {
    const hits = (await findClientsByPhones(env, a, [phone])).get(phone) ?? [];
    const exact = hits.find((h) => h.phones.some((x) => normalizePhone(x.normalizedPhoneNumber || x.number) === phone));
    if (exact) return exact.id;
  }
  const email = (p.email ?? "").trim().toLowerCase();
  if (email) {
    const d = await gql<{ clients: { nodes: { id: string; emails: { address: string }[] }[] } }>(env, a, `query($q: String!) { clients(searchTerm: $q, first: 10) { nodes { id emails { address } } } }`, { q: email });
    const hit = d.clients.nodes.find((x) => x.emails.some((e) => e.address.trim().toLowerCase() === email));
    if (hit) return hit.id;
  }
  return null;
}

const lostTag = (a: Account) => (a === "dunzo" ? "dunzo lost" : "lights lost");
/** Every spelling of the lost tag found in each GoHighLevel account (checked 2026-12-08). The first is the one the app adds; all of them come off when a lead moves on. */
export const LOST_TAGS: Record<Account, string[]> = { dunzo: ["dunzo lost", "dunzo-lost"], lights: ["lights lost", "lost"] };
/**
 * Where a lead is up to is one tag, not a pile of them. When a lead reaches a point, the tags for the points it has left come
 * off. A sent quote only clears "lost", because a customer with a job booked can be sent a second quote and both are then true.
 * Lead sources, services and everything else are never touched. Pure.
 */
export function staleTags(a: Account, tag: string): string[] {
  const lost = LOST_TAGS[a];
  switch (tag) {
    case "quote sent": return [...lost];
    case "quote approved": return ["quote sent", ...lost];
    case "job scheduled": return ["quote sent", "quote approved", "job unscheduled", ...lost];
    case "job unscheduled": return ["quote sent", "quote approved", "job scheduled", ...lost];
    case "dunzo lost": case "lights lost": return ["quote sent", "quote approved", "job scheduled", "job unscheduled"];
    default: return [];
  }
}
/** The tags a finished customer no longer needs. The won tag, lead sources and services all stay. Pure. */
export const CLOSED_OFF = (a: Account): string[] => ["quote sent", "quote approved", "job scheduled", "job unscheduled", ...LOST_TAGS[a], "photos received", "new lead 2026", "new lead 2027", "appointment cancelled", "no show"];
/** How many other jobs of this client are still to be done: not completed and not archived. Pure. */
export const openJobs = (jobs: { id: string; jobStatus: string; completedAt: string | null }[], notId: string): number =>
  jobs.filter((j) => j.id !== notId && !j.completedAt && j.jobStatus !== "archived").length;

type LQ = { id: string; quoteNumber: string; quoteStatus: string };
type LJ = { id: string; jobStatus: string; completedAt: string | null };
/**
 * What to do in Jobber for a lead marked lost. Anything live (an approved quote, a job booked or underway) means a person
 * should look first, so nothing is archived. Otherwise the drafts and the quotes still waiting on an answer go. Pure.
 */
export function lostDecision(quotes: LQ[], jobs: LJ[]): { live: string | null; archive: LQ[] } {
  const open = jobs.filter((j) => !j.completedAt && j.jobStatus !== "archived").length;
  if (open) return { live: `${open} job${open === 1 ? "" : "s"} still to be done`, archive: [] };
  const ok = quotes.find((q) => q.quoteStatus === "approved");
  if (ok) return { live: `quote ${ok.quoteNumber} is approved`, archive: [] };
  return { live: null, archive: quotes.filter((q) => ["draft", "awaiting_response", "changes_requested"].includes(q.quoteStatus)) };
}

/**
 * For a list of lost leads: what is still open on their Jobber client, and (apply) the same archiving the lead_lost flow
 * does. Used once to start a year clean. A client with an approved quote or a job still to do is left for a person.
 */
export async function lostQuotes(env: Env, a: Account, people: { name: string; phone?: string | null; email?: string | null }[], apply: boolean, before?: string) {
  const out: { name: string; client: string | null; live?: string; open: string[]; recent: string[]; archived: string[] }[] = [];
  type Q = LQ & { createdAt: string };
  for (const who of people.slice(0, 8)) {
    const clientId = who.phone || who.email ? await jobberFindClient(env, a, { name: who.name, phone: who.phone, email: who.email }).catch(() => null) : null;
    if (!clientId) { out.push({ name: who.name, client: null, open: [], recent: [], archived: [] }); continue; }
    const j = await gql<{ client: { name: string; quotes: { nodes: Q[] }; jobs: { nodes: LJ[] } } }>(env, a, `query($id: EncodedId!) { client(id: $id) { name quotes(first: 30) { nodes { id quoteNumber quoteStatus createdAt } } jobs(first: 30) { nodes { id jobStatus completedAt } } } }`, { id: clientId });
    const dec = lostDecision(j.client.quotes.nodes, j.client.jobs.nodes);
    // A quote made after the cut off is left alone: they may have come back since they were marked lost.
    const all = dec.archive as Q[], old = all.filter((q) => !before || q.createdAt < before);
    const row = { name: who.name, client: j.client.name, ...(dec.live ? { live: dec.live } : {}), open: old.map((q) => `${q.quoteNumber} (${q.quoteStatus}, ${q.createdAt.slice(0, 10)})`), recent: all.filter((q) => !old.includes(q)).map((q) => `${q.quoteNumber} (${q.quoteStatus}, ${q.createdAt.slice(0, 10)})`), archived: [] as string[] };
    if (apply && old.length) {
      for (const q of old.slice(0, 5)) {
        const res = await gql<{ quoteArchive: { userErrors: { message: string }[] } }>(env, a, `mutation($id: EncodedId!) { quoteArchive(id: $id) { userErrors { message } } }`, { id: q.id });
        if (!res.quoteArchive.userErrors.length) row.archived.push(q.quoteNumber);
      }
      if (row.archived.length) await jobberNoteOnce(env, a, clientId, `Lost lead in GoHighLevel. Archived quote${row.archived.length === 1 ? "" : "s"} ${row.archived.join(", ")} in the year end clean up.`).catch(() => undefined);
    }
    out.push(row);
  }
  return out;
}

/** Adds the tag for where the lead is now and takes off the ones it has left behind. */
async function statusTag(c: GhlCreds, a: Account, contactId: string, tag: string): Promise<void> {
  await addTags(c, contactId, [tag]);
  const off = staleTags(a, tag);
  if (off.length) await removeTags(c, contactId, off).catch(() => undefined);
}

/**
 * The contact for a number that texted or phoned the Quo line, WITHOUT creating a nameless one. The Zaps created a contact
 * for every number, so suppliers and wrong numbers piled up with no name and a GoHighLevel workflow ("Remove Nameless
 * Contacts Coming From Quo") deleted them again. Here an unknown number is only added when Jobber knows who it is.
 */
async function quoContact(env: Env, a: Account, c: GhlCreds, raw: string | undefined, o: { source?: string } = {}): Promise<string> {
  const phone = normalizePhone(raw ?? "");
  if (!phone) throw new Error("SKIP: no usable phone number");
  const d = await ghlRaw<{ contact?: { id?: string } | null }>(c, "GET", `/contacts/search/duplicate?locationId=${c.locationId}&number=${encodeURIComponent(phone)}`);
  if (d.contact?.id) return d.contact.id;
  const known = (await findClientsByPhones(env, a, [phone]).catch(() => new Map<string, { firstName?: string; lastName?: string; name?: string }[]>())).get(phone)?.[0] as { firstName?: string; lastName?: string; name?: string } | undefined;
  const name = [known?.firstName, known?.lastName].filter(Boolean).join(" ").trim() || (known?.name ?? "").trim();
  if (!name) throw new Error("SKIP: this number is not a contact and Jobber does not know it either (a supplier or an unknown caller), so no nameless contact was made");
  return upsertContact(c, { name, phone }, o);
}

/** Adds a note to a Jobber client unless the very same note is already there. True when it was added. */
export async function jobberNoteOnce(env: Env, a: Account, clientId: string, message: string): Promise<boolean> {
  const ex = await gql<{ client: { notes: { nodes: { message?: string | null }[] } } }>(env, a, `query($id: EncodedId!) { client(id: $id) { notes(first: 30) { nodes { ... on ClientNote { message } } } } }`, { id: clientId }).catch(() => null);
  if (ex?.client.notes.nodes.some((n) => (n.message ?? "").trim() === message.trim())) return false;
  await gql(env, a, `mutation($id: EncodedId!, $input: ClientCreateNoteInput!) { clientCreateNote(clientId: $id, input: $input) { userErrors { message } } }`, { id: clientId, input: { message } });
  return true;
}

async function jobberCreateClient(env: Env, a: Account, p: Person, source: string | null): Promise<string> {
  const n = split(p);
  const phone = normalizePhone(p.phone ?? "");
  const input: Record<string, unknown> = { firstName: n.firstName || "New", lastName: n.lastName || "Lead" };
  if (phone) input.phones = [{ number: phone, description: "MOBILE", primary: true }];
  if (p.email) input.emails = [{ address: p.email, primary: true }];
  if (p.street) input.properties = [{ address: { street1: p.street, city: p.city ?? "", province: p.province ?? "CA", postalCode: p.postalCode ?? "", country: "US" } }];
  // The lead source from the tags: Jobber only takes one now, and otherwise writes the app's name there for good.
  if (source) input.sourceAttribution = { sourceText: source };
  const d = await gql<{ clientCreate: { client: { id: string } | null; userErrors: { message: string }[] } }>(env, a, `mutation($input: ClientCreateInput!) { clientCreate(input: $input) { client { id } userErrors { message } } }`, { input });
  if (!d.clientCreate.client) throw new Error("Jobber did not create the client: " + d.clientCreate.userErrors.map((e) => e.message).join("; "));
  return d.clientCreate.client.id;
}

// ---------- The address a lead typed into the website chat ----------
export interface ChatAddress { street: string; city: string; state: string; zip: string }
/** Reads the writer's answer: a small JSON object, or NONE. Needs at least a street with a number in it. Pure. */
export function parseChatAddress(raw: string): ChatAddress | null {
  const m = raw.match(/\{[\s\S]*\}/);
  try {
    const j = JSON.parse(m ? m[0] : "") as Record<string, unknown>;
    const t = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 80) : "");
    const street = t(j.street);
    if (!/\d/.test(street) || street.length < 5) return null;
    return { street, city: t(j.city), state: t(j.state) || "CA", zip: (t(j.zip).match(/\d{5}/) ?? [""])[0] };
  } catch { return null; }
}

/** Everything the customer typed in their GoHighLevel conversation (chat and texts), oldest first. */
async function customerSaid(c: GhlCreds, contactId: string): Promise<string[]> {
  const sr = await ghlRaw<{ conversations?: { id: string }[] }>(c, "GET", `/conversations/search?locationId=${c.locationId}&contactId=${contactId}&limit=1`);
  const id = sr.conversations?.[0]?.id;
  if (!id) return [];
  const d = await ghlRaw<{ messages?: { messages?: { direction?: string; body?: string; dateAdded?: string }[] } }>(c, "GET", `/conversations/${id}/messages?limit=40`);
  return (d.messages?.messages ?? []).filter((m) => m.direction === "inbound" && (m.body ?? "").trim()).sort((x, y) => String(x.dateAdded ?? "").localeCompare(String(y.dateAdded ?? ""))).map((m) => (m.body ?? "").replace(/\s+/g, " ").slice(0, 300));
}

/** Reads the spam checker's answer: REAL, SPAM or UNSURE, then a short reason. Anything unclear counts as UNSURE, so nothing is removed by mistake. Pure. */
export function parseSpam(raw: string): { verdict: "real" | "spam" | "unsure"; why: string } {
  const m = raw.trim().match(/^\W*(real|spam|unsure)\b[\s:,.-]*([\s\S]*)$/i);
  if (!m) return { verdict: "unsure", why: "" };
  return { verdict: m[1].toLowerCase() as "real" | "spam" | "unsure", why: m[2].replace(/\s+/g, " ").trim().slice(0, 140) };
}

/** Is this website chat lead a real enquiry? Only says spam when it is clear. */
async function spamCheck(env: Env, a: Account, name: string, hasDetails: boolean, said: string[]): Promise<{ verdict: "real" | "spam" | "unsure"; why: string }> {
  const { runAgent } = await import("./agents");
  const system = `You check new leads from the website chat of ${a === "lights" ? "a Christmas and permanent lighting company" : "a gutter cleaning company"} in Sacramento. Reply with one word, REAL, SPAM or UNSURE, then a colon and a reason of at most 12 words. SPAM only when it is clear this is not a possible customer: gibberish, a test, abuse, someone selling their own services (marketing, SEO, web design, an influencer or creator asking to collaborate), a job seeker, or a message that has nothing to do with the service. A short, vague or unfinished message from someone who might be a customer is REAL or UNSURE, never SPAM. A real question about lights, gutters, price or a property is REAL even with no phone or email. When in doubt say UNSURE.`;
  const raw = await runAgent(env, { name: "library", system, maxTokens: 60, model: env.BOT_MODEL }, [{ role: "user", content: `Name on the lead: ${name || "none"}\nGave a phone or email: ${hasDetails ? "yes" : "no"}\nWhat they typed:\n${said.join("\n") || "(nothing)"}` }]);
  return parseSpam(raw);
}

/** The website chat and texts never fill in the contact's address. This finds the address the customer typed, if they did. */
function chatAddress(env: Env, said: string[]): Promise<ChatAddress | null> {
  return readAddress(env, said.filter((x) => /\d/.test(x)));
}

/** Could this text hold a street address? A cheap check, so the reader is only asked when it is worth it. Pure. */
export function looksLikeAddress(text: string): boolean {
  return /\b\d{1,6}\s+[A-Za-z0-9.' ]{2,40}\b(st|street|dr|drive|ave|avenue|rd|road|ct|court|ln|lane|way|blvd|boulevard|cir|circle|pl|place|ter|terrace|pkwy|parkway|loop|trail|trl)\b/i.test(text) || /\b\d{1,6}\s+[A-Za-z][A-Za-z .']{2,40},?\s+[A-Za-z .']{3,30},?\s*(ca\s*)?9\d{4}\b/i.test(text);
}

async function readAddress(env: Env, said: string[]): Promise<ChatAddress | null> {
  if (!said.length) return null;
  const { runAgent } = await import("./agents");
  const system = 'Below are messages a customer typed to a home services company in the Sacramento area. If they gave the street address of their property, reply with ONLY this JSON: {"street": "", "city": "", "state": "", "zip": ""}. street is the house number and street name only. Leave out gate codes, unit access notes and anything that is not part of the address. Use only what they typed and never guess a missing part: leave it empty. If they gave no street address, reply with exactly NONE.';
  const raw = await runAgent(env, { name: "library", system, maxTokens: 120, model: env.BOT_MODEL }, [{ role: "user", content: said.join("\n") }]);
  return parseChatAddress(raw);
}

/** Puts an address on the Jobber client as its property, when the client has none. Says what happened. */
async function jobberProperty(env: Env, a: Account, clientId: string, adr: { street: string; city?: string | null; state?: string | null; zip?: string | null }): Promise<string> {
  const has = await gql<{ client: { clientProperties: { nodes: { id: string }[] } } | null }>(env, a, `query($id: EncodedId!) { client(id: $id) { clientProperties(first: 1) { nodes { id } } } }`, { id: clientId }).catch(() => null);
  if (!has?.client) return "Jobber would not show the client's properties";
  if (has.client.clientProperties.nodes.length) return "Jobber already has a property so it was left alone";
  const r = await gql<{ propertyCreate: { properties: { id: string }[]; userErrors: { message: string }[] } }>(env, a, `mutation($clientId: EncodedId!, $input: PropertyCreateInput!) { propertyCreate(clientId: $clientId, input: $input) { properties { id } userErrors { message } } }`, { clientId, input: { properties: [{ address: { street1: adr.street, city: adr.city ?? "", province: adr.state || "CA", postalCode: adr.zip ?? "", country: "US" } }] } }).catch((e) => ({ propertyCreate: { properties: [], userErrors: [{ message: (e as Error).message }] } }));
  return r.propertyCreate.properties.length ? "added to Jobber as the property" : `Jobber refused the property: ${r.propertyCreate.userErrors.map((e) => e.message).join("; ").slice(0, 120)}`;
}

/**
 * A customer texted their address later on. If the contact has no address yet, save it on the GoHighLevel contact and,
 * when their Jobber client has no property, there too. An address that is already on file is never replaced.
 */
export async function lateAddress(env: Env, a: Account, text: string, who: { contactId?: string; phone?: string }): Promise<string> {
  if (!looksLikeAddress(text)) return "";
  const c = credsFor(env, a);
  let id = who.contactId;
  if (!id) {
    const phone = normalizePhone(who.phone ?? "");
    if (!phone) return "";
    id = (await ghlRaw<{ contact?: { id: string } }>(c, "GET", `/contacts/search/duplicate?locationId=${c.locationId}&number=${encodeURIComponent(phone)}`).catch(() => null))?.contact?.id;
    if (!id) return "";
  }
  const ct = (await ghlRaw<{ contact?: { firstName?: string; lastName?: string; phone?: string; email?: string; address1?: string } }>(c, "GET", `/contacts/${id}`)).contact ?? {};
  if ((ct.address1 ?? "").trim()) return "";
  const adr = await readAddress(env, [text.replace(/\s+/g, " ").slice(0, 400)]);
  if (!adr) return "";
  await ghlRaw(c, "PUT", `/contacts/${id}`, { address1: adr.street, ...(adr.city ? { city: adr.city } : {}), state: adr.state, ...(adr.zip ? { postalCode: adr.zip } : {}) });
  const clientId = await jobberFindClient(env, a, { name: "", phone: ct.phone, email: ct.email }).catch(() => null);
  return `Address from their text saved on the contact (${adr.street})` + (clientId ? ", " + (await jobberProperty(env, a, clientId, adr)) : ", no Jobber client to add it to yet");
}

/** Read only: what the spam check would say about a contact. Nothing is changed. */
export async function spamLook(env: Env, a: Account, contactId: string) {
  const c = credsFor(env, a);
  const ct = (await ghlRaw<{ contact?: { firstName?: string; lastName?: string; phone?: string; email?: string } }>(c, "GET", `/contacts/${contactId}`)).contact ?? {};
  const said = await customerSaid(c, contactId);
  const name = [ct.firstName, ct.lastName].filter(Boolean).join(" ");
  return { name, said: said.length, ...(await spamCheck(env, a, name, !!(ct.phone || ct.email), said)) };
}

// ---------- The internal lead form ----------
/** The form the team fills in for a lead, per company: where the lead source and the service are on it. */
export const LEAD_FORMS: Partial<Record<Account, { formId: string; source: string; service: string; by?: string }>> = {
  // "Dunzo External Lead Capture Test": the form on the 01B. Internal Lead Capture - Dunzo workflow.
  dunzo: { formId: "9HAmUg1QoqxrHOIYDtfM", source: "YWQTvtn20xbEJwRVWNSL", service: "YROvtHA9jkQSr6BYFSC2", by: "MlOnGqvVHSqNkMtJixD1" },
  lights: { formId: "SXu7NucKGYnDgmqgs3qj", source: "Pimxf50Ncdtwi3ZjG6l9", service: "9gMTJUqevVVNBxlfaE2x", by: "6uQlYH7BQueTMUkonfpD" },
};
const SERVICE_TAG: Record<string, string> = { "combo package (10% off)": "combo package", "residential christmas lighting": "residential christmas lights", "permanent lighting": "permanent smart lighting", "commercial lighting": "commercial lighting", "bistro and patio lighting": "bistro and patio lighting" };

/** Tags from one form submission: the lead source ("yard sign") and each service ("permanent lighting"). Pure. */
/** Who captured the lead goes to Jobber only: see jobberOnly. */
export const jobberOnly = (t: string) => t.startsWith("captured by ");
export function formTags(others: Record<string, unknown>, f: { source: string; service: string; by?: string }): string[] {
  const out: string[] = [];
  const src = String(others[f.source] ?? "").trim().toLowerCase();
  if (src && src !== "none" && src !== "other") out.push(src);
  const sv = others[f.service];
  for (const x of Array.isArray(sv) ? sv : sv ? [sv] : []) { const k = String(x).trim().toLowerCase(); if (k) out.push(SERVICE_TAG[k] ?? k); }
  const by = f.by ? String(others[f.by] ?? "").trim().toLowerCase() : "";
  if (by && by !== "none") out.push("captured by " + by);
  return [...new Set(out)];
}

/** The contact's newest internal lead form, or null. */
export async function leadFormSub(c: GhlCreds, a: Account, contactId: string, find: string | undefined): Promise<{ createdAt?: string; others: Record<string, unknown> } | null> {
  const f = LEAD_FORMS[a];
  if (!f || !find) return null;
  const d = await ghlRaw<{ submissions?: { contactId?: string; createdAt?: string; others?: Record<string, unknown> }[] }>(c, "GET", `/forms/submissions?locationId=${c.locationId}&formId=${f.formId}&limit=10&q=${encodeURIComponent(find)}`).catch(() => ({ submissions: [] }));
  const mine = (d.submissions ?? []).filter((x) => x.contactId === contactId).sort((x, y) => String(y.createdAt ?? "").localeCompare(String(x.createdAt ?? "")))[0];
  return mine?.others ? { createdAt: mine.createdAt, others: mine.others } : null;
}
/** The lead source and service tags from the contact's newest internal form, or none. */
export async function leadFormTags(c: GhlCreds, a: Account, contactId: string, find: string | undefined): Promise<string[]> {
  const sub = await leadFormSub(c, a, contactId, find);
  return sub ? formTags(sub.others, LEAD_FORMS[a]!) : [];
}

// ---------- CompanyCam and the scoreboard ----------
const CC = "https://api.companycam.com/public_api/v1";
/** Sets the address on a CompanyCam project. True when CompanyCam shows the street afterwards. */
async function ccAddress(tok: string, id: string, p: Person): Promise<boolean> {
  const res = await fetch(`https://api.companycam.com/v2/projects/${id}`, { method: "PUT", headers: { Authorization: `Bearer ${tok}`, Accept: "application/json", "content-type": "application/json" }, body: JSON.stringify({ address: { street_address_1: p.street ?? "", city: p.city ?? "", state: p.province ?? "", postal_code: p.postalCode ?? "", country: "US" } }) });
  if (!res.ok) return false;
  return !!((await res.json().catch(() => null)) as { address?: { street_address_1?: string | null } } | null)?.address?.street_address_1;
}

/** Puts the address on CompanyCam projects the app made without one. A few at a time; pass the next offset back in. */
export async function ccAddressBackfill(env: Env, offset = 0, size = 8): Promise<{ results: string[]; next: number | null }> {
  const tok = ccTok(env);
  if (!tok) throw new Error("CompanyCam is not connected");
  const rows = await sb<{ id: number; subject: string; plan: { data?: { person?: Person } } }[]>(env, "GET", `flow_runs?flow=eq.cc_project&mode=eq.done&verdict_note=like.Created*&select=id,subject,plan&order=id.asc&limit=${size}&offset=${offset}`);
  const results: string[] = [];
  for (const r of rows) {
    const p = r.plan.data?.person;
    const name = [p?.firstName, p?.lastName].filter(Boolean).join(" ") || p?.name || r.subject;
    if (!p?.street) { results.push(`${name}: Jobber had no address`); continue; }
    const s = await fetch(`${CC}/projects/search?query=${encodeURIComponent(name)}&limit=20`, { headers: { Authorization: `Bearer ${tok}`, Accept: "application/json" } });
    const found = s.ok ? ((await s.json()) as { data?: { id: string | number; name?: string; address?: { street_address_1?: string | null } }[] } | { id: string | number; name?: string; address?: { street_address_1?: string | null } }[]) : [];
    const list = Array.isArray(found) ? found : found.data ?? [];
    const blank = list.filter((x) => (x.name ?? "").trim().toLowerCase() === name.toLowerCase() && !x.address?.street_address_1);
    if (!blank.length) { results.push(`${name}: nothing to fix`); continue; }
    for (const x of blank) results.push(`${name}: ${(await ccAddress(tok, String(x.id), p)) ? "address set, " + p.street : "CompanyCam did not take the address"}`);
  }
  return { results, next: rows.length === size ? offset + size : null };
}

const ccTok = (env: Env) => (env as unknown as Record<string, string | undefined>).COMPANYCAM_TOKEN;
const SCOREBOARD = "https://pcjzinbwevnjvojoqdrd.supabase.co/functions/v1/ingest";

async function scoreboard(env: Env, body: Record<string, unknown>): Promise<string> {
  const secret = (env as unknown as Record<string, string | undefined>).SCOREBOARD_INGEST_SECRET;
  if (!secret) throw new Error("SKIP: the scoreboard key is not saved in Settings, Connections. The scoreboard's own Refresh from Jobber still picks this up.");
  const res = await fetch(SCOREBOARD, { method: "POST", headers: { "content-type": "application/json", "x-ingest-secret": secret }, body: JSON.stringify({ source: "jobber", ...body }) });
  if (!res.ok) throw new Error(`Scoreboard said ${res.status}: ${(await res.text()).slice(0, 120)}`);
  return `sent to the scoreboard as ${body.stage}`;
}

/**
 * Re-sends the value of quotes already sent to the scoreboard, read fresh from Jobber. The scoreboard keeps one row per
 * quote and stage, so this corrects the value in place. Needed once: options on a quote used to be added together.
 */
export async function scoreboardResend(env: Env, offset = 0, size = 12): Promise<{ fixed: string[]; next: number | null }> {
  const rows = await sb<{ id: number; flow: string; plan: { data?: JQuote } }[]>(env, "GET", `flow_runs?flow=in.(sb_quote,sb_sold)&mode=eq.done&select=id,flow,plan&order=id.asc&limit=${size}&offset=${offset}`);
  const fixed: string[] = [];
  for (const r of rows) {
    const q = r.plan.data;
    if (!q?.id) continue;
    const d = await gql<{ quote: { amounts: { total: number }; lineItems: { nodes: QItem[] } } | null }>(env, "lights", `query($id: EncodedId!) { quote(id: $id) { amounts { total } lineItems(first: 30) { nodes { name totalPrice optional recommended } } } }`, { id: q.id }).catch(() => null);
    if (!d?.quote) { fixed.push(`${q.quoteNumber}: could not read it from Jobber`); continue; }
    const sold = r.flow === "sb_sold";
    // Sold: what the customer approved. Quote: Jobber's total once something is chosen, else the recommended (or cheapest) option.
    const value = sold ? d.quote.amounts.total : quoteValue({ total: d.quote.amounts.total, items: d.quote.lineItems.nodes });
    await scoreboard(env, { stage: sold ? "sold" : "quote", external_id: q.quoteNumber, client_id: q.person?.jobberId, occurred_at: sold ? q.approvedAt ?? q.updatedAt : q.sentAt ?? q.createdAt, value });
    fixed.push(`${q.quoteNumber} ${sold ? "sold" : "quote"}: ${value}`);
  }
  return { fixed, next: rows.length === size ? offset + size : null };
}


// ---------- One run ----------
type Run = { id: number; flow: string; account: Account; subject: string; plan: { data?: Record<string, unknown>; attempts?: number; catchUp?: boolean; notBefore?: number; stage?: string | null; steps?: string[]; at?: string } };

/** Does one queued run. Returns a short plain note of what was done. Throws on failure; "SKIP:" errors are not retried. */
export async function runOne(env: Env, r: Run): Promise<string> {
  const a = r.account;
  const c = credsFor(env, a);
  const ids = STAGE_IDS[a];
  const d = (r.plan.data ?? {}) as Record<string, unknown>;
  const person = (d.person ?? {}) as Person;
  const contactName = person.name || r.subject;

  switch (r.flow) {
    case "contact_update": {
      const id = await upsertContact(c, person, { source: "Jobber" });
      if (r.plan.catchUp) return "Catch up: brought the contact up to date";
      await addTags(c, id, ["contact details updated"]);
      return "Updated the contact and tagged contact details updated";
    }
    case "job_completed": {
      const id = await upsertContact(c, person, { source: "Jobber" });
      const won = a === "dunzo" ? "dunzo won" : "lights won";
      await addTags(c, id, ["job closed", won]);
      // What the GoHighLevel workflow "Job Closed" did next, with one difference: a customer who still has another job to be
      // done (an install closed with the takedown to come, a second visit) keeps their place in the pipeline until the last one closes.
      let tidy = "";
      const jc = d as unknown as JJob;
      const others = person.jobberId ? await gql<{ client: { jobs: { nodes: { id: string; jobStatus: string; completedAt: string | null }[] } } }>(env, a, `query($id: EncodedId!) { client(id: $id) { jobs(first: 30) { nodes { id jobStatus completedAt } } } }`, { id: person.jobberId }).then((x) => openJobs(x.client.jobs.nodes, jc.id)).catch(() => null) : null;
      if (others === null) tidy = `, tagged ${won}. Could not read their other jobs in Jobber, so the lead was left where it is`;
      else if (others > 0) tidy = `, tagged ${won}. They still have ${others} other job${others === 1 ? "" : "s"} to be done, so the lead stays where it is`;
      else {
        await removeTags(c, id, CLOSED_OFF(a)).catch(() => undefined);
        const opp = (await listOpportunities(c, id)).find((o) => o.pipelineId === ids.pipeline && o.status === "open");
        if (opp) await ghlRaw(c, "PUT", `/opportunities/${opp.id}/status`, { status: "won" });
        tidy = `, tagged ${won}, old status tags taken off, ${opp ? "lead marked won" : "no open lead to close"}`;
      }
      // Dunzo: the customer's Dunzo Health Report Card goes out by text and email now the job is closed, once its card is quoted.
      if (a === "dunzo" && person.jobberId && !r.plan.catchUp) await (await import("./cardauto")).noteJobClosed(env, person.jobberId);
      return "Tagged the contact job closed" + tidy;
    }
    case "quote_sent": {
      const q = d as unknown as JQuote;
      const id = await upsertContact(c, person, { source: "jobber", fields: { jobber_client_url: person.jobberUrl, jobber_created_date: (q.sentAt ?? q.createdAt ?? "").slice(0, 10), message: q.quoteNumber } });
      await statusTag(c, a, id, "quote sent");
      const moved = await setOppStage(c, id, ids.pipeline, ids.quoteSent, contactName);
      // Looks for the old Zap wording as well, so a quote noted before is never noted twice.
      const noted = await noteOnce(c, id, quoteNote({ ...q, person }), [`Quote Number ${q.quoteNumber},`, `Quote Number${q.quoteNumber} |`]);
      return `Tagged quote sent, lead ${moved} (Quote Sent), ${noted ? "quote noted" : "quote note was already there"}`;
    }
    case "quote_approved": {
      const q = d as unknown as JQuote;
      const id = await upsertContact(c, person, { source: "jobber", fields: { jobber_client_url: person.jobberUrl, jobber_created_date: (q.createdAt ?? "").slice(0, 10), message: q.quoteNumber } });
      await statusTag(c, a, id, "quote approved");
      const moved = await setOppStage(c, id, ids.pipeline, ids.quoteApproved, contactName);
      return `Tagged quote approved, lead ${moved} (Quote Approved)`;
    }
    case "job_created": {
      const j = d as unknown as JJob;
      const id = await upsertContact(c, person, { source: "jobber", fields: { jobber_client_url: person.jobberUrl, jobber_created_date: (j.createdAt ?? "").slice(0, 10) } });
      await statusTag(c, a, id, "job scheduled");
      const moved = await setOppStage(c, id, ids.pipeline, ids.jobScheduled, contactName);
      return `Tagged job scheduled, lead ${moved} (Job Scheduled)`;
    }
    case "job_schedule": {
      const j = d as unknown as JJob;
      const dated = j.jobStatus === "upcoming" || j.jobStatus === "today";
      if (!dated && j.jobStatus !== "unscheduled") throw new Error("SKIP: the job is neither scheduled nor unscheduled now");
      const id = await upsertContact(c, person, { source: "jobber", fields: { jobber_created_date: (j.createdAt ?? "").slice(0, 10) } });
      // A job can go back and forth many times before it is closed. Only the tag for where it is now is kept, which is
      // what the GoHighLevel workflow "Job UnScheduled and ReScheduled" tidied up afterwards.
      await statusTag(c, a, id, dated ? "job scheduled" : "job unscheduled");
      const moved = await setOppStage(c, id, ids.pipeline, dated ? ids.jobScheduled : ids.jobUnscheduled, contactName);
      return `Tagged ${dated ? "job scheduled" : "job unscheduled"}, lead ${moved}`;
    }
    case "archived_lost": {
      const j = d as unknown as JJob;
      if (j.completedAt) throw new Error("SKIP: the job was completed, so this is a finished customer, not a lost lead");
      const id = await upsertContact(c, person, {});
      await statusTag(c, a, id, lostTag(a));
      const moved = await setOppStage(c, id, ids.pipeline, ids.lost, contactName);
      return `Tagged ${a === "dunzo" ? "dunzo lost" : "lights lost"}, lead ${moved} (Lost)`;
    }
    case "quo_out": {
      const m = d as { text?: string; other?: string };
      const id = await quoContact(env, a, c, m.other, { source: "Quo Call" });
      const noted = await noteOnce(c, id, `Text sent from Quo: ${(m.text ?? "").slice(0, 3000)}`, m.text ?? "");
      return noted ? "Saved the team's text as a note" : "That text was already saved as a note";
    }
    case "quo_in": {
      const m = d as { text?: string; other?: string; media?: string[] };
      // A photo texted to the Quo number counts as photos received for a lead still waiting on them.
      const photos = (m.media ?? []).length ? await (await import("./agentlive")).photosFromQuo(env, a, m.other).catch(() => "") : "";
      const adr = await lateAddress(env, a, m.text ?? "", { phone: m.other }).catch(() => "");
      // Every text from a customer is kept on their contact. The Zap asked an AI whether it was positive or negative and only
      // kept those, with a tag that a GoHighLevel workflow then took off again. The owner dropped that step (2026-12-08).
      const id = await quoContact(env, a, c, m.other);
      const noted = await noteOnce(c, id, `Text received in Quo: ${(m.text ?? "").slice(0, 3000)}${(m.media ?? []).length ? "\n" + (m.media ?? []).join("\n") : ""}`, m.text || (m.media ?? [])[0] || "");
      return `${noted ? "Saved the customer's text as a note" : "That text was already saved as a note"}${photos ? ". " + photos : ""}${adr ? ". " + adr : ""}`;
    }
    case "quo_transcript": {
      const call = d as { id?: string; other?: string; duration?: number };
      const { quoTranscript } = await import("./quo");
      const t = (await quoTranscript(env, String(call.id ?? "")))[0];
      if (!t || !t.dialogue?.length) {
        if (Date.now() - Date.parse(r.plan.at ?? "") < 3 * 3600_000) throw new Error("WAIT: Quo has not finished the transcript yet");
        throw new Error("SKIP: Quo has no transcript for this call");
      }
      const id = await quoContact(env, a, c, call.other);
      const lines = t.dialogue.map((x) => `${x.identifier === call.other ? "Customer" : "Team"}: ${x.content}`).join("\n");
      const noted = await noteOnce(c, id, `Call transcript (${Math.max(1, Math.round((call.duration ?? t.duration ?? 0) / 60))} min)\n${lines}`.slice(0, 20000), t.dialogue.map((x) => x.content).sort((x, y) => y.length - x.length)[0] ?? "");
      return noted ? "Saved the call transcript as a note" : "That call transcript was already saved";
    }
    case "new_lead": {
      const o = d as { contactId?: string; person?: Person; tags?: string[] };
      if (!o.contactId) throw new Error("SKIP: no GoHighLevel contact on the lead");
      const full = await ghlRaw<{ contact?: { firstName?: string; lastName?: string; phone?: string; email?: string; address1?: string; city?: string; state?: string; postalCode?: string; tags?: string[]; customFields?: { id: string; value?: unknown }[] } }>(c, "GET", `/contacts/${o.contactId}`);
      const ct = full.contact ?? {};
      const p: Person = { name: [ct.firstName, ct.lastName].filter(Boolean).join(" "), firstName: ct.firstName ?? "", lastName: ct.lastName ?? "", phone: ct.phone, email: ct.email, street: ct.address1, city: ct.city, province: ct.state, postalCode: ct.postalCode };
      const isBot = (ct.tags ?? o.tags ?? []).some((t) => t.trim().toLowerCase() === "chatbot");
      const said = isBot || !(ct.address1 ?? "").trim() ? await customerSaid(c, o.contactId).catch(() => [] as string[]) : [];
      // Website chat leads are checked for spam before anything is created.
      let spamNote = "";
      if (isBot) {
        const sp = await spamCheck(env, a, p.name, !!(ct.phone || ct.email), said).catch(() => ({ verdict: "unsure" as const, why: "" }));
        if (sp.verdict === "spam") {
          const inJobber = ct.phone || ct.email ? await jobberFindClient(env, a, p).catch(() => "unknown") : null;
          const ours = await sb<{ id: string }[]>(env, "GET", `messages?contact_id=eq.${encodeURIComponent(o.contactId)}&select=id&limit=1`).catch(() => [{ id: "x" }]);
          // Only removed when nothing else knows them. Otherwise it is tagged and left for a person.
          if (!inJobber && !ours.length) {
            await ghlRaw(c, "DELETE", `/contacts/${o.contactId}`);
            return `Spam from the website chat (${sp.why || "not a customer"}). Removed ${p.name || "the contact"} from GoHighLevel, nothing sent to Jobber.`;
          }
          await addTags(c, o.contactId, ["spam"]).catch(() => undefined);
          return `Looks like spam from the website chat (${sp.why || "not a customer"}), but ${inJobber ? "they are already in Jobber" : "the app has messages with them"}, so they were tagged spam and left for a person.`;
        }
        if (sp.verdict === "unsure") { await addTags(c, o.contactId, ["possible spam"]).catch(() => undefined); spamNote = `, tagged possible spam (${sp.why || "could not tell"})`; }
      }
      // Website chat leads get the service they actually asked about as a tag, in place of the blanket one.
      let chatTags: { add: string[]; remove: string[] } = { add: [], remove: [] };
      if (isBot && said.length) {
        chatTags = (await import("./intake")).chatServiceTags(a, said);
        if (chatTags.add.length) await addTags(c, o.contactId, chatTags.add).catch(() => undefined);
        if (chatTags.remove.length) await removeTags(c, o.contactId, chatTags.remove).catch(() => undefined);
        if (chatTags.add.length) spamNote += `, service from the chat: ${chatTags.add.join(", ")}`;
      }
      // Website chat leads have no address on the contact: read the one they typed, and save it on the contact too.
      let fromChat = "";
      if (!(ct.address1 ?? "").trim()) {
        const adr = await chatAddress(env, said).catch(() => null);
        if (adr) {
          p.street = adr.street; p.city = adr.city || undefined; p.province = adr.state; p.postalCode = adr.zip || undefined;
          await ghlRaw(c, "PUT", `/contacts/${o.contactId}`, { address1: adr.street, ...(adr.city ? { city: adr.city } : {}), state: adr.state, ...(adr.zip ? { postalCode: adr.zip } : {}) }).catch(() => undefined);
          fromChat = `, address from the chat (${adr.street})`;
        }
      }
      // The internal lead form holds the lead source (yard sign) and the service, which never reach the contact itself.
      const fromForm = await leadFormTags(c, a, o.contactId, ct.email || ct.phone);
      if (fromForm.some((t) => !jobberOnly(t))) await addTags(c, o.contactId, fromForm.filter((t) => !jobberOnly(t))).catch(() => undefined);
      const tags = [...new Set([...(ct.tags ?? o.tags ?? []), ...fromForm, ...chatTags.add].map((t) => t.trim()).filter((t) => t && !chatTags.remove.includes(t.toLowerCase())))].slice(0, 30);
      let clientId = await jobberFindClient(env, a, p);
      const made = !clientId;
      const source = made ? (await import("./leadsource")).leadSourceFromTags(tags) : null;
      if (!clientId) clientId = await jobberCreateClient(env, a, p, source);
      else if (p.street) {
        // A client that is already in Jobber with no property gets this address as its property.
        fromChat += ", " + (await jobberProperty(env, a, clientId, { street: p.street, city: p.city, state: p.province, zip: p.postalCode }));
      }
      if (made) fromChat += source ? `, lead source ${source}` : ", NO LEAD SOURCE: no tag names one, so Jobber shows the app's name";
      if (tags.length) await gql(env, a, `mutation($id: EncodedId!, $input: ClientEditInput!) { clientEdit(clientId: $id, input: $input) { userErrors { message } } }`, { id: clientId, input: { tagsToAdd: tags } });
      const ids2 = await customFieldIds(c);
      const want = ids2[a === "dunzo" ? "quote_request_summary" : "latest_quote_summary"];
      const summary = String((ct.customFields ?? []).find((f) => f.id === want)?.value ?? "").trim();
      let noted = "no request summary to add";
      if (summary) {
        const ex = await gql<{ client: { notes: { nodes: { message?: string | null }[] } } }>(env, a, `query($id: EncodedId!) { client(id: $id) { notes(first: 30) { nodes { ... on ClientNote { message } } } } }`, { id: clientId }).catch(() => null);
        if (ex?.client.notes.nodes.some((n) => (n.message ?? "").trim() === summary)) noted = "request summary already noted";
        else { await gql(env, a, `mutation($id: EncodedId!, $input: ClientCreateNoteInput!) { clientCreateNote(clientId: $id, input: $input) { userErrors { message } } }`, { id: clientId, input: { message: summary } }); noted = "request summary noted"; }
      }
      const bookingNote = String((d as { bookingNote?: string }).bookingNote ?? "").trim();
      if (bookingNote) noted += (await jobberNoteOnce(env, a, clientId, bookingNote)) ? ", visit noted" : ", visit already noted";
      return `${made ? "Created the client in Jobber" : "Found the client in Jobber"}, ${tags.length} tag${tags.length === 1 ? "" : "s"} added${fromForm.length ? " (from the lead form: " + fromForm.join(", ") + ")" : ""}, ${noted}${fromChat}${spamNote}`;
    }
    case "lead_intake": {
      const I = await import("./intake");
      const { CLARK_USER } = await import("./booking");
      const o = d as { id?: string; contactId?: string; createdAt?: string };
      if (!o.id || !o.contactId) throw new Error("SKIP: no lead or contact to work on");
      const age = Date.now() - Date.parse(o.createdAt ?? "");
      if (!(age < 24 * 3600_000)) throw new Error("SKIP: the lead is more than a day old, so it is left as it is");
      const { stageIds } = await import("./flowwatch");
      const st = await stageIds(env, a);
      const opp = (await ghlRaw<{ opportunity?: { id: string; status?: string; pipelineStageId?: string; assignedTo?: string | null } }>(c, "GET", `/opportunities/${o.id}`)).opportunity;
      if (!opp || opp.status !== "open") throw new Error("SKIP: the lead is no longer open");
      const full = await ghlRaw<{ contact?: { firstName?: string; lastName?: string; phone?: string; email?: string; address1?: string; city?: string; state?: string; postalCode?: string; assignedTo?: string | null; tags?: string[]; customFields?: { id: string; value?: unknown }[] } }>(c, "GET", `/contacts/${o.contactId}`);
      const ct = full.contact ?? {};
      const name = [ct.firstName, ct.lastName].filter(Boolean).join(" ");
      if (!name && !ct.phone && !ct.email) throw new Error("SKIP: no name, phone or email, so this is not a lead");
      const did: string[] = [];
      // Clark owns every new lead. A lead someone else already holds is only changed in its first quarter hour, so a
      // person who takes it over afterwards is never overruled.
      const mayOwn = (cur: string | null | undefined) => cur !== CLARK_USER && (!cur || age < 15 * 60_000);
      if (mayOwn(opp.assignedTo)) { await ghlRaw(c, "PUT", `/opportunities/${o.id}`, { assignedTo: CLARK_USER }); did.push("Clark made owner"); }
      else did.push(opp.assignedTo === CLARK_USER ? "Clark is already owner" : "someone else holds it, left alone");
      if (mayOwn(ct.assignedTo)) await ghlRaw(c, "PUT", `/contacts/${o.contactId}`, { assignedTo: CLARK_USER });
      // The team's own lead form, when this lead came from it (filled in within the last day).
      const f = LEAD_FORMS[a];
      const sub0 = await leadFormSub(c, a, o.contactId, ct.email || ct.phone);
      const sub = sub0 && Date.now() - Date.parse(sub0.createdAt ?? "") < 26 * 3600_000 ? sub0 : null;
      const trigger = st["internal lead capture - trigger"];
      const inTrigger = !!trigger && opp.pipelineStageId === trigger;
      const internal = inTrigger || !!sub;
      const ids = await customFieldIds(c);
      const field = ids[I.SUMMARY_FIELD[a]];
      let summary = String((ct.customFields ?? []).find((x) => x.id === field)?.value ?? "").trim();
      let by = "";
      if (sub && f) {
        const all = formTags(sub.others, f);
        by = (all.find(jobberOnly) ?? "").replace("captured by ", "");
        const tags = [...all.filter((t) => !jobberOnly(t)), "internal lead"];
        await addTags(c, o.contactId, tags);
        did.push("tags added: " + tags.join(", "));
        if (!summary && field) {
          const sv = sub.others[f.service];
          summary = I.internalSummary(ct.firstName ?? "", { service: (Array.isArray(sv) ? sv : sv ? [sv] : []).join(", "), source: String(sub.others[f.source] ?? ""), by, address: [ct.address1, ct.city, ct.postalCode].filter(Boolean).join(", ") });
          await ghlRaw(c, "PUT", `/contacts/${o.contactId}`, { customFields: [{ id: field, field_value: summary }] });
          did.push("request summary written");
        }
      } else if (internal) { await addTags(c, o.contactId, ["internal lead"]); did.push("tagged internal lead, no form found"); }
      if (inTrigger) {
        const photos = !!sub && I.formHasPhotos(sub.others);
        const to = (photos && st["photos received"]) || st["new lead"];
        if (to) { await moveOpportunity(c, o.id, to); did.push(photos ? "moved to Photos Received (the form has photos)" : "moved to New Lead"); }
      }
      // The team hears about it by text. Only numbers on the setting, and only ones already in GoHighLevel as contacts.
      const phones = I.alertPhones((env as unknown as Record<string, string | undefined>).LEAD_ALERT_PHONES);
      if (!phones.length) did.push("no team text: no numbers are set");
      else {
        const body = I.alertText(a, { name, phone: ct.phone, address: [ct.address1, [ct.city, [ct.state, ct.postalCode].filter(Boolean).join(" ")].filter(Boolean).join(" ")].filter(Boolean).join(", "), summary, internal, by, service: I.serviceFromTags(a, ct.tags) });
        let sent = 0;
        for (const ph of phones) {
          const dup = await ghlRaw<{ contact?: { id?: string } | null }>(c, "GET", `/contacts/search/duplicate?locationId=${c.locationId}&number=${encodeURIComponent(ph)}`).catch(() => null);
          if (!dup?.contact?.id) continue;
          await ghlRaw(c, "POST", "/conversations/messages", { type: "SMS", contactId: dup.contact.id, message: body });
          sent++;
        }
        did.push(`team texted (${sent} of ${phones.length})`);
      }
      return did.join(", ");
    }
    case "td_bistro": {
      const T = await import("./takedown");
      const o = d as { clientId?: string; season?: number; street?: string | null };
      if (!o.clientId || !o.season) throw new Error("SKIP: no client on the takedown");
      if (!ccTok(env)) throw new Error("SKIP: CompanyCam is not connected");
      const { ccSearchProjects, ccProjectPhotos, photoUrl } = await import("./companycam");
      const name = [person.firstName, person.lastName].filter(Boolean).join(" ") || r.subject;
      const street = (o.street ?? person.street ?? "").toLowerCase().slice(0, 8);
      const found = await ccSearchProjects(env, name);
      const project = found.find((x) => !!street && (x.address?.street_address_1 ?? "").toLowerCase().startsWith(street)) ?? found.find((x) => (x.name ?? "").trim().toLowerCase() === name.toLowerCase());
      if (!project) throw new Error("SKIP: no CompanyCam job for this customer");
      const photos = T.takedownPhotos(await ccProjectPhotos(env, String(project.id), 60), r.plan.at ?? new Date().toISOString());
      if (photos.length < 2) {
        if (Date.now() - Date.parse(r.plan.at ?? "") < 2 * 3600_000) throw new Error("WAIT: the crew's takedown photos are not in CompanyCam yet");
        throw new Error("SKIP: no photos from the takedown in CompanyCam");
      }
      const jc = (await gql<{ client: { quotes: { nodes: { quoteNumber: string; title: string | null; quoteStatus: string }[] }; jobs: { nodes: { title: string | null }[] }; clientProperties: { nodes: { id: string; address: { street1: string } }[] } } | null }>(env, "lights", `query($id: EncodedId!) { client(id: $id) { quotes(first: 30) { nodes { quoteNumber title quoteStatus } } jobs(first: 30) { nodes { title } } clientProperties(first: 10) { nodes { id address { street1 } } } } }`, { id: o.clientId })).client;
      if (!jc) throw new Error("SKIP: the client is gone from Jobber");
      const hasQ = jc.quotes.nodes.find((q) => /bistro/i.test(q.title ?? "") && q.quoteStatus.toLowerCase() !== "archived");
      if (hasQ) throw new Error(`SKIP: they already have a bistro quote (#${hasQ.quoteNumber})`);
      if (jc.jobs.nodes.some((j) => /bistro/i.test(j.title ?? ""))) throw new Error("SKIP: they already have bistro lighting from us");
      const look = await T.lookForBistro(env, photos.map((x) => photoUrl(x, "view") ?? "").filter(Boolean));
      if (!look.opportunity) return `Looked at ${Math.min(12, photos.length)} takedown photos: nowhere clear for bistro lighting`;
      const { listQuoteTemplates } = await import("./jobber");
      const tpl = (await listQuoteTemplates(env, "lights")).find((x) => /bistro/i.test(x.name));
      if (!tpl) throw new Error("There is no Bistro Lighting quote template in Jobber to make the draft from");
      const prop = jc.clientProperties.nodes.find((x) => !!street && x.address.street1.toLowerCase().startsWith(street)) ?? jc.clientProperties.nodes[0];
      if (!prop) throw new Error("SKIP: the client has no property in Jobber");
      const notBefore = T.bistroNotBefore(o.season);
      const made = await gql<{ quoteCreate: { quote: { quoteNumber: string } | null; userErrors: { message: string }[] } }>(env, "lights", `mutation($a: QuoteCreateAttributes!) { quoteCreate(attributes: $a) { quote { quoteNumber } userErrors { message } } }`,
        { a: { title: tpl.name, message: tpl.message ?? "", ...(tpl.disclaimer ? { contractDisclaimer: tpl.disclaimer } : {}), ...(tpl.requiredDeposit ? { deposit: tpl.requiredDeposit } : {}), clientId: o.clientId, propertyId: prop.id,
            lineItems: tpl.lineItems.nodes.map((l) => ({ name: l.name, description: l.description ?? "", quantity: l.quantity || 1, unitPrice: l.unitPrice ?? 0, optional: !!l.optional, saveToProductsAndServices: false })),
            notes: [{ message: `DRAFT. Do not send before ${notBefore}. Made by The Partridge Standard app from the takedown photos in CompanyCam. Where: ${look.where}. ${look.why} It has no prices yet.`, pinned: true }] } });
      if (!made.quoteCreate.quote) throw new Error("Jobber would not make the draft: " + made.quoteCreate.userErrors.map((e) => e.message).join("; ").slice(0, 160));
      const cid = await upsertContact(c, person, {}).catch(() => null);
      if (cid) await addTags(c, cid, ["bistro opportunity"]).catch(() => undefined);
      return `Draft bistro quote #${made.quoteCreate.quote.quoteNumber} made (${look.where}). No prices on it yet, and it is not to be sent before ${notBefore}`;
    }
    case "lead_lost": {
      const o = d as { id?: string; contactId?: string };
      if (!o.id || !o.contactId) throw new Error("SKIP: no lead or contact to work on");
      const lost = (await import("./flowwatch")).stageIds(env, a).then((m) => m[Object.keys(m).find((k) => k.startsWith("lost")) ?? ""]);
      const now = (await listOpportunities(c, o.contactId)).find((x) => x.id === o.id);
      if (!now) throw new Error("SKIP: the lead is no longer on the board");
      if (now.status !== "lost" && !(now.status === "open" && now.pipelineStageId === (await lost))) throw new Error("SKIP: the lead is no longer in Lost or marked lost");
      await statusTag(c, a, o.contactId, lostTag(a));
      const full = await ghlRaw<{ contact?: { firstName?: string; lastName?: string; phone?: string; email?: string } }>(c, "GET", `/contacts/${o.contactId}`);
      const ct = full.contact ?? {};
      const p: Person = { name: [ct.firstName, ct.lastName].filter(Boolean).join(" ") || r.subject, firstName: ct.firstName ?? "", lastName: ct.lastName ?? "", phone: ct.phone, email: ct.email };
      const clientId = ct.phone || ct.email ? await jobberFindClient(env, a, p) : null;
      let jobber = "not in Jobber, so nothing to archive there";
      if (clientId) {
        const j = await gql<{ client: { quotes: { nodes: LQ[] }; jobs: { nodes: LJ[] } } }>(env, a, `query($id: EncodedId!) { client(id: $id) { quotes(first: 30) { nodes { id quoteNumber quoteStatus } } jobs(first: 30) { nodes { id jobStatus completedAt } } } }`, { id: clientId });
        const dec = lostDecision(j.client.quotes.nodes, j.client.jobs.nodes);
        if (dec.live) { await (await import("./convo")).alertTeam(env, `${r.subject} was marked lost in ${a === "dunzo" ? "Dunzo" : "Santa's Lights"}, but ${dec.live} in Jobber. The lead is left on the board for one of you to check.`).catch(() => undefined); return `Tagged ${lostTag(a)}, but ${dec.live} in Jobber, so nothing was archived and the lead was left on the board for a person to check (the team was told)`; }
        const done: string[] = [];
        for (const q of dec.archive.slice(0, 4)) {
          const res = await gql<{ quoteArchive: { userErrors: { message: string }[] } }>(env, a, `mutation($id: EncodedId!) { quoteArchive(id: $id) { userErrors { message } } }`, { id: q.id });
          if (!res.quoteArchive.userErrors.length) done.push(q.quoteNumber);
        }
        const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric" }).format(new Date());
        await jobberNoteOnce(env, a, clientId, `Marked lost in GoHighLevel on ${day}.${done.length ? ` Archived quote${done.length === 1 ? "" : "s"} ${done.join(", ")}.` : " No open quotes to archive."}`);
        jobber = done.length ? `archived quote${done.length === 1 ? "" : "s"} ${done.join(", ")} in Jobber and noted it on the client` : "no open quotes in Jobber, noted on the client";
      }
      // Off the board, as the GoHighLevel workflow did: the lost tag and the notes keep the record (owner, 2026-12-09).
      await ghlRaw(c, "DELETE", `/opportunities/${o.id}`);
      return `Tagged ${lostTag(a)}, ${jobber}, lead taken off the board`;
    }
    case "booking_made": {
      const B = await import("./booking");
      const e = d as unknown as import("./booking").BookingData;
      if (!e.contactId) throw new Error("SKIP: no GoHighLevel contact on the booking");
      const { stageIds } = await import("./flowwatch");
      const st = await stageIds(env, a);
      const setId = st["appointment set"];
      if (!setId) throw new Error("SKIP: the pipeline has no Appointment Set stage");
      const full = await ghlRaw<{ contact?: { firstName?: string; lastName?: string; phone?: string; email?: string; tags?: string[] } }>(c, "GET", `/contacts/${e.contactId}`);
      const ct = full.contact ?? {};
      const p: Person = { name: [ct.firstName, ct.lastName].filter(Boolean).join(" ") || e.person?.name || r.subject, firstName: ct.firstName ?? "", lastName: ct.lastName ?? "", phone: ct.phone, email: ct.email };
      const opp = (await listOpportunities(c, e.contactId)).find((o) => o.pipelineId === ids.pipeline && o.status === "open");
      const early = [st["new lead"], st["photos received"], st["internal lead capture - trigger"]].filter(Boolean);
      let did: string, oppId = opp?.id ?? "";
      if (!opp) {
        const made = (await createOpportunity(c, { pipelineId: ids.pipeline, stageId: setId, contactId: e.contactId, name: p.name, assignedTo: B.CLARK_USER })) as { opportunity?: { id?: string } };
        oppId = made?.opportunity?.id ?? "";
        did = "Created the lead in Appointment Set with Clark as owner";
      } else if (opp.pipelineStageId === setId) did = "Already in Appointment Set";
      else if (early.includes(opp.pipelineStageId ?? "")) { await moveOpportunity(c, opp.id, setId); did = "Moved to Appointment Set"; }
      else did = "Left where it is: the lead is already past Appointment Set";
      const off = (ct.tags ?? []).filter((t) => (Object.values(B.OFF_TAG) as string[]).includes(t.trim().toLowerCase()));
      if (off.length) await removeTags(c, e.contactId, off).catch(() => undefined);
      const note = `${B.VISIT_WORD[a] === "walkthrough" ? "Walkthrough" : "Appointment"} booked for ${B.whenPacific(e.startTime)}${e.calendar ? " (" + e.calendar + ")" : ""}.`;
      const clientId = ct.phone || ct.email ? await jobberFindClient(env, a, p) : null;
      if (clientId) return `${did}. ${(await jobberNoteOnce(env, a, clientId, note)) ? "Noted the visit on the Jobber client" : "The visit was already noted in Jobber"}`;
      // Not in Jobber yet: they go through the same steps as any new lead (spam check, address, tags), and the visit is noted at the end.
      if (!liveSet(env).has("new_lead")) return `${did}. Not in Jobber, and the new lead flow is switched off, so nothing was created there`;
      await sb(env, "POST", "flow_runs?on_conflict=key", { flow: "new_lead", account: a, key: `new_lead:${a}:${oppId || e.contactId}:booking`, subject: p.name.slice(0, 120), summary: "Booked a visit and is not in Jobber yet", plan: { steps: [`Find ${p.name} in Jobber by phone or email, or create them`, "Add their tags", "Add the visit time as a note"], at: r.plan.at ?? new Date().toISOString(), data: { id: oppId, contactId: e.contactId, changedAt: r.plan.at, person: p, tags: ct.tags ?? [], bookingNote: note } }, mode: "pending" }, "resolution=ignore-duplicates,return=minimal");
      return `${did}. Not in Jobber yet, so they were queued to be created there with the visit noted`;
    }
    case "booking_off": {
      const B = await import("./booking");
      const e = d as unknown as import("./booking").BookingData;
      if (!e.contactId || (e.how !== "cancelled" && e.how !== "noshow")) throw new Error("SKIP: not a cancelled or missed booking");
      const events = await B.bookingEvents(env, a, Date.now() - 86_400_000, Date.now() + 120 * 86_400_000);
      if (B.hasAnother(events, e.contactId, e.id)) return "They already have another visit booked, so nothing was changed";
      await addTags(c, e.contactId, [B.OFF_TAG[e.how]]);
      const full = await ghlRaw<{ contact?: { firstName?: string; lastName?: string; phone?: string; email?: string } }>(c, "GET", `/contacts/${e.contactId}`);
      const ct = full.contact ?? {};
      const p: Person = { name: [ct.firstName, ct.lastName].filter(Boolean).join(" ") || r.subject, firstName: ct.firstName ?? "", lastName: ct.lastName ?? "", phone: ct.phone, email: ct.email };
      const clientId = ct.phone || ct.email ? await jobberFindClient(env, a, p) : null;
      const word = B.VISIT_WORD[a] === "walkthrough" ? "Walkthrough" : "Appointment";
      const note = e.how === "noshow" ? `${word} on ${B.whenPacific(e.startTime)}: the customer did not show.` : `${word} on ${B.whenPacific(e.startTime)} was cancelled.`;
      const noted = clientId ? ((await jobberNoteOnce(env, a, clientId, note)) ? "noted on the Jobber client" : "already noted in Jobber") : "not in Jobber, so no note there";
      return `Tagged ${B.OFF_TAG[e.how]}, left in Appointment Set for the waiting list, ${noted}`;
    }
    case "cc_project": {
      const e = d as unknown as JClientEvent;
      const tok = ccTok(env);
      if (!tok) throw new Error("SKIP: CompanyCam is not connected");
      const name = [person.firstName, person.lastName].filter(Boolean).join(" ") || e.person?.name || r.subject;
      const s = await fetch(`${CC}/projects/search?query=${encodeURIComponent(name)}&limit=20`, { headers: { Authorization: `Bearer ${tok}`, Accept: "application/json" } });
      const found = s.ok ? ((await s.json()) as { data?: { name?: string; address?: { street_address_1?: string | null } }[] }).data ?? [] : [];
      if (found.some((x) => (x.name ?? "").trim().toLowerCase() === name.toLowerCase() && (!person.street || (x.address?.street_address_1 ?? "").toLowerCase().startsWith(person.street.toLowerCase().slice(0, 8))))) return "A project with this name and address already exists";
      const res = await fetch(`${CC}/projects`, { method: "POST", headers: { Authorization: `Bearer ${tok}`, Accept: "application/json", "content-type": "application/json" }, body: JSON.stringify({ name, address: { street_address_1: person.street ?? "", city: person.city ?? "", state: person.province ?? "", postal_code: person.postalCode ?? "", country: "US" } }) });
      if (!res.ok) throw new Error(`CompanyCam said ${res.status}: ${(await res.text()).slice(0, 120)}`);
      // CompanyCam does not keep the address sent when a project is made, so it is set straight after.
      const made = (await res.json().catch(() => null)) as { id?: string | number } | null;
      if (made?.id && person.street) { const ok = await ccAddress(tok, String(made.id), person); return ok ? "Created the CompanyCam project with its address" : "Created the CompanyCam project, but CompanyCam did not take the address"; }
      return person.street ? "Created the CompanyCam project" : "Created the CompanyCam project. Jobber had no address for this client yet";
    }
    case "sb_lead": { const e = d as unknown as JClientEvent; return scoreboard(env, { stage: "lead", external_id: e.id, client_id: e.id, occurred_at: e.createdAt }); }
    case "sb_quote": { const q = d as unknown as JQuote; return scoreboard(env, { stage: "quote", external_id: q.quoteNumber, client_id: person.jobberId, occurred_at: q.sentAt ?? q.createdAt, value: quoteValue({ total: q.total, items: q.items ?? [] }) }); }
    case "sb_sold": { const q = d as unknown as JQuote; return scoreboard(env, { stage: "sold", external_id: q.quoteNumber, client_id: person.jobberId, occurred_at: q.approvedAt ?? q.updatedAt, value: quoteValue({ total: q.total, items: q.items ?? [] }) }); }
    case "sb_installed": { const j = d as unknown as JJob; return scoreboard(env, { stage: "installed", external_id: String(j.jobNumber), client_id: person.jobberId, occurred_at: j.completedAt, value: j.total }); }
  }
  if (r.flow.startsWith("ag_")) return (await import("./agentlive")).runAgentFlow(env, r);
  throw new Error("SKIP: this flow has no live version");
}

/** Works through the queue of pending live runs, oldest first, until the call budget for this run is used. */
export async function runFlowQueue(env: Env, budget = Number((env as unknown as Record<string, string | undefined>).FLOWS_BUDGET ?? 30)): Promise<{ done: number; failed: number; skipped: number; left: number }> {
  const rows = await sb<Run[]>(env, "GET", "flow_runs?mode=eq.pending&select=id,flow,account,subject,plan&order=plan->catchUp.asc.nullsfirst,created_at.asc&limit=40");
  // What is happening now goes first, new leads ahead of everything; the catch up backlog fills whatever room is left.
  rows.sort((x, y) => Number(!!x.plan.catchUp) - Number(!!y.plan.catchUp) || Number(y.flow === "new_lead") - Number(x.flow === "new_lead"));
  let used = 1, done = 0, failed = 0, skipped = 0;
  const live = liveSet(env);
  for (const r of rows) {
    if ((r.plan.notBefore ?? 0) > Date.now()) continue; // waiting on something, like a transcript
    const cost = COST[r.flow] ?? 6;
    if (used + cost > budget) break;
    used += cost + 1;
    // A flow switched off while runs were waiting goes back to watching, untouched.
    if (!live.has(r.flow) && agentMode(env, r.flow) === "off") { await sb(env, "PATCH", `flow_runs?id=eq.${r.id}&mode=eq.pending`, { mode: "watch" }, "return=minimal"); continue; }
    // Claim it first, so two runs never act on the same event.
    const claimed = await sb<{ id: number }[]>(env, "PATCH", `flow_runs?id=eq.${r.id}&mode=eq.pending`, { mode: "running" }, "return=representation");
    if (!claimed.length) continue;
    try {
      const note = await runOne(env, r);
      await sb(env, "PATCH", `flow_runs?id=eq.${r.id}`, { mode: "done", verdict: "done", verdict_note: note.slice(0, 300) }, "return=minimal");
      done++;
    } catch (e) {
      const msg = (e as Error).message;
      const attempts = (r.plan.attempts ?? 0) + 1;
      if (msg.startsWith("WAIT:")) await sb(env, "PATCH", `flow_runs?id=eq.${r.id}`, { mode: "pending", plan: { ...r.plan, notBefore: Date.now() + 10 * 60_000 }, verdict_note: msg.slice(5).trim() }, "return=minimal");
      else if (msg.startsWith("SKIP:")) { await sb(env, "PATCH", `flow_runs?id=eq.${r.id}`, { mode: "skipped", verdict: "skipped", verdict_note: msg.slice(5).trim().slice(0, 300) }, "return=minimal"); skipped++; }
      else if (attempts < 3) await sb(env, "PATCH", `flow_runs?id=eq.${r.id}`, { mode: "pending", plan: { ...r.plan, attempts }, verdict_note: ("Will try again: " + msg).slice(0, 300) }, "return=minimal");
      else { await sb(env, "PATCH", `flow_runs?id=eq.${r.id}`, { mode: "failed", verdict: "failed", verdict_note: msg.slice(0, 300) }, "return=minimal"); failed++; }
    }
  }
  const left = (await sb<{ id: number }[]>(env, "GET", "flow_runs?mode=eq.pending&select=id&limit=500")).length;
  return { done, failed, skipped, left };
}

/** Queues one event and does it straight away, for things that cannot wait for the next look (a brand new lead). */
export async function runNow(env: Env, row: { flow: string; account: Account; key: string; subject: string; summary: string; data: Record<string, unknown> }): Promise<string> {
  if (!liveSet(env).has(row.flow)) return "That flow is not live";
  const saved = await sb<Run[]>(env, "POST", "flow_runs?on_conflict=key", { flow: row.flow, account: row.account, key: row.key, subject: row.subject.slice(0, 120), summary: row.summary.slice(0, 200), plan: { steps: ["Sent by GoHighLevel the moment it happened"], at: new Date().toISOString(), data: row.data }, mode: "running" }, "resolution=ignore-duplicates,return=representation");
  if (!saved.length) return "Already handled";
  const r = saved[0];
  try {
    const note = await runOne(env, r);
    await sb(env, "PATCH", `flow_runs?id=eq.${r.id}`, { mode: "done", verdict: "done", verdict_note: note.slice(0, 300) }, "return=minimal");
    return note;
  } catch (e) {
    const msg = (e as Error).message;
    // Anything that goes wrong goes back in the queue, so the next look tries again.
    await sb(env, "PATCH", `flow_runs?id=eq.${r.id}`, msg.startsWith("SKIP:") ? { mode: "skipped", verdict: "skipped", verdict_note: msg.slice(5).trim().slice(0, 300) } : { mode: "pending", plan: { ...r.plan, attempts: 1 }, verdict_note: ("Will try again: " + msg).slice(0, 300) }, "return=minimal");
    return msg;
  }
}

/**
 * Takes the takedown jobs back out of GoHighLevel (owner, 2026-12-10: takedowns are just work, GoHighLevel is the CRM).
 * For each "Job created" run done for a Santa's Lights takedown job: the lead it opened is deleted, the job scheduled tag
 * it added comes off, and a contact it made from nothing is deleted. A lead or contact that was there before is left alone.
 */
export async function undoTakedownGhl(env: Env, apply: boolean, max = 4, from = "2026-12-10T05:00:00Z", to = "2026-12-10T06:00:00Z") {
  const { deleteOpportunity, listOpportunitiesDated } = await import("./ghl");
  const { isTakedownJob } = await import("./flows");
  const { takedownWords } = await import("./takedown");
  const c = credsFor(env, "lights");
  const ids = STAGE_IDS.lights;
  const words = takedownWords(env);
  const rows = await sb<{ id: number; subject: string; verdict_note: string | null; plan: { data?: JJob } }[]>(env, "GET",
    `flow_runs?account=eq.lights&flow=eq.job_created&mode=eq.done&created_at=gte.${from}&created_at=lt.${to}&verdict_note=like.Tagged*&select=id,subject,verdict_note,plan&order=id.asc&limit=${max}`);
  const out: { who: string; did: string[] }[] = [];
  for (const r of rows) {
    const j = r.plan.data;
    const did: string[] = [];
    if (!j?.id) { out.push({ who: r.subject, did: ["no job on the run, left alone"] }); continue; }
    const t = await gql<{ job: { title: string | null } | null }>(env, "lights", `query($id: EncodedId!) { job(id: $id) { title } }`, { id: j.id });
    if (!isTakedownJob("lights", t.job?.title, words)) { out.push({ who: r.subject, did: [`job #${j.jobNumber} is "${t.job?.title ?? "?"}", not a takedown, left alone`] }); continue; }
    const phone = normalizePhone(j.person.phone ?? "");
    const email = (j.person.email ?? "").trim();
    let id: string | undefined;
    if (phone) id = (await ghlRaw<{ contact?: { id?: string } | null }>(c, "GET", `/contacts/search/duplicate?locationId=${c.locationId}&number=${encodeURIComponent(phone)}`).catch(() => null))?.contact?.id;
    if (!id && email) id = (await ghlRaw<{ contact?: { id?: string } | null }>(c, "GET", `/contacts/search/duplicate?locationId=${c.locationId}&email=${encodeURIComponent(email)}`).catch(() => null))?.contact?.id;
    if (!id) { did.push("not in GoHighLevel"); }
    else {
      const ct = (await ghlRaw<{ contact?: { dateAdded?: string; tags?: string[] } }>(c, "GET", `/contacts/${id}`)).contact ?? {};
      const made = !!ct.dateAdded && ct.dateAdded >= from && ct.dateAdded < to;
      if (made) {
        did.push("the contact was made by this flow: delete it");
        if (apply) await ghlRaw(c, "DELETE", `/contacts/${id}`);
      } else {
        const opened = (r.verdict_note ?? "").includes("opened a new lead");
        const opps = (await listOpportunitiesDated(c, id)).filter((o) => o.pipelineId === ids.pipeline && o.pipelineStageId === ids.jobScheduled && !!o.createdAt && o.createdAt >= from && o.createdAt < to);
        for (const o of opps) { did.push(`delete the lead "${o.name}" it opened`); if (apply) await deleteOpportunity(c, o.id); }
        if (opened && (ct.tags ?? []).includes("job scheduled")) { did.push("take off the tag job scheduled"); if (apply) await removeTags(c, id, ["job scheduled"]); }
        if (!opened) did.push("lead and tag were already there before, left alone");
      }
    }
    if (apply) await sb(env, "PATCH", `flow_runs?id=eq.${r.id}`, { verdict_note: `Undone (takedown kept out of GoHighLevel): ${did.join("; ")}`.slice(0, 500) }, "return=minimal");
    out.push({ who: r.subject, did });
  }
  return { looked: rows.length, rows: out };
}
