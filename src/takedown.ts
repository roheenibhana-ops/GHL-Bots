import { runAgent, type Turn } from "./agents";
import { sb } from "./db";
import type { Person, Plan } from "./flows";
import { gql } from "./jobber";
import type { Env } from "./types";

/**
 * Santa's Lights takedowns (owner, 2026-12-08). From January 2 the crew takes the lights down, looks over the outside of
 * the home and fills in a Dunzo report card while they are there. Three things hang off a takedown being closed in Jobber:
 *  1. The customer gets a repeat quote for next season with a $100 deposit, by text and email (ag_requote).
 *  2. The takedown photos are looked at for somewhere bistro lighting would suit. If there is, a bistro quote is made and
 *     left as a draft. Nothing about it goes to the customer before March (td_bistro).
 *  3. The report card goes the usual way. A Lights customer who is not in Dunzo's Jobber yet is copied across first
 *     (bringFromLights).
 */
const E = (env: Env) => env as unknown as Record<string, string | undefined>;
/** Takedowns before this day are never acted on. */
export const takedownFrom = (env: Env) => (/^\d{4}-\d{2}-\d{2}$/.test(E(env).TAKEDOWN_FROM ?? "") ? E(env).TAKEDOWN_FROM! : "2027-01-02");
export const takedownWords = (env: Env) => (E(env).TAKEDOWN_WORDS ?? "take down,takedown,removal").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
export const REQUOTE_DEPOSIT = 100;

/** Is this Jobber task or visit a lights takedown, going by its title? Pure. */
export function isTakedown(title: string | null | undefined, words: string[]): boolean {
  const t = (title ?? "").toLowerCase().replace(/\s+/g, " ");
  return words.some((w) => t.includes(w));
}

type JC = { id: string; firstName: string; lastName: string; name?: string; phones?: { number: string; primary: boolean }[]; emails?: { address: string; primary: boolean }[] };
type Addr = { street1?: string | null; city?: string | null; province?: string | null; postalCode?: string | null };
export interface TdEvent { id: string; kind: "task" | "visit"; title: string; at: string; client: JC | null; address?: Addr | null }
const C = "id firstName lastName name phones { number primary } emails { address primary }";
const person = (c: JC, a?: Addr | null): Person => ({ name: [c.firstName, c.lastName].filter(Boolean).join(" ").trim() || c.name || "", firstName: c.firstName ?? "", lastName: c.lastName ?? "", phone: c.phones?.find((p) => p.primary)?.number ?? c.phones?.[0]?.number ?? null, email: c.emails?.find((p) => p.primary)?.address ?? c.emails?.[0]?.address ?? null, street: a?.street1 ?? null, city: a?.city ?? null, province: a?.province ?? null, postalCode: a?.postalCode ?? null, jobberId: c.id });

/** The season a takedown closes: lights taken down in January 2027 were the 2026 season. Pure. */
export const seasonOf = (at: string) => { const d = new Date(at); return d.getUTCMonth() <= 5 ? d.getUTCFullYear() - 1 : d.getUTCFullYear(); };

/**
 * One closed takedown becomes two queued jobs, once per customer per season however many visits the takedown took. Pure.
 */
export function planTakedowns(events: TdEvent[], from: string, words: string[]): Plan[] {
  const out: Plan[] = [];
  for (const e of events) {
    if (!e.client?.id || !isTakedown(e.title, words) || e.at.slice(0, 10) < from) continue;
    const p = person(e.client, e.address), season = seasonOf(e.at);
    const base = { account: "lights" as const, subject: p.name || "A customer", at: e.at, data: { person: p, clientId: e.client.id, season, title: e.title, street: e.address?.street1 ?? null } };
    out.push({ ...base, flow: "ag_requote", key: `ag_requote:lights:${e.client.id}:${season}`, summary: `Takedown closed: ${e.title}`.slice(0, 190), steps: ["Make next season's quote from this season's job, with a $100 deposit", "Text and email it to the customer"] });
    out.push({ ...base, flow: "td_bistro", key: `td_bistro:lights:${e.client.id}:${season}`, summary: `Takedown closed: ${e.title}`.slice(0, 190), steps: ["Look at the takedown photos for somewhere bistro lighting would suit", "If there is, make a draft bistro quote in Jobber. Nothing is sent."] });
  }
  return out;
}

/** One look at Santa's Lights' Jobber for takedowns closed since the last look. Reads only. */
export async function watchTakedowns(env: Env, now = Date.now()): Promise<{ seen: number; errors: string[] }> {
  if (env.FLOWS_WATCH === "off") return { seen: 0, errors: [] };
  const from = takedownFrom(env);
  // Nothing to look for until the day before takedowns start.
  if (new Date(now + 86_400_000).toISOString().slice(0, 10) < from) return { seen: 0, errors: [] };
  const rows = await sb<{ id: number; body: { since: string } }[]>(env, "GET", "library?kind=eq.takedownstate&select=id,body&order=id.desc&limit=1");
  const since = rows[0]?.body.since ?? new Date(now - 3_600_000).toISOString();
  const started = new Date(now - 60_000).toISOString();
  const errors: string[] = [];
  let plans: Plan[] = [];
  try {
    const d = await gql<{
      tasks: { nodes: { id: string; title: string | null; isComplete: boolean; client: JC | null; property: { address: Addr } | null }[] };
      visits: { nodes: { id: string; title: string | null; completedAt: string | null; client: JC; property: { address: Addr } | null; job: { title: string | null } }[] };
    }>(env, "lights", `query($r: Iso8601DateTimeRangeInput!) {
      tasks(filter: { completedAt: $r }, first: 50) { nodes { id title isComplete client { ${C} } property { address { street1 city province postalCode } } } }
      visits(filter: { completedAt: $r }, first: 50) { nodes { id title completedAt client { ${C} } property { address { street1 city province postalCode } } job { title } } }
    }`, { r: { after: since } });
    const at = new Date(now).toISOString();
    const events: TdEvent[] = [
      ...d.tasks.nodes.filter((t) => t.isComplete).map((t) => ({ id: t.id, kind: "task" as const, title: t.title ?? "", at, client: t.client, address: t.property?.address })),
      ...d.visits.nodes.map((v) => ({ id: v.id, kind: "visit" as const, title: `${v.job?.title ?? ""} ${v.title ?? ""}`.trim(), at: v.completedAt ?? at, client: v.client, address: v.property?.address })),
    ];
    plans = planTakedowns(events, from, takedownWords(env));
  } catch (e) { errors.push((e as Error).message.slice(0, 160)); }
  let seen = 0;
  if (plans.length) {
    const { liveSet } = await import("./flowlive");
    const { agentMode } = await import("./agentlive");
    const live = liveSet(env);
    const out = plans.map((p) => ({ flow: p.flow, account: p.account, key: p.key, subject: p.subject.slice(0, 120), summary: p.summary.slice(0, 200), plan: { steps: p.steps, stage: null, at: p.at, data: p.data ?? null }, mode: live.has(p.flow) || agentMode(env, p.flow) !== "off" ? "pending" : "watch" }));
    seen = (await sb<{ id: number }[]>(env, "POST", "flow_runs?on_conflict=key", out, "resolution=ignore-duplicates,return=representation")).length;
  }
  if (!errors.length) {
    if (rows[0]) await sb(env, "PATCH", `library?id=eq.${rows[0].id}`, { body: { since: started } }, "return=minimal");
    else await sb(env, "POST", "library", { company: "all", kind: "takedownstate", body: { since: started } }, "return=minimal");
  }
  return { seen, errors };
}

// ---------- 1. The repeat quote ----------
export interface JobLine { name: string; description: string | null; quantity: number; unitPrice: number; totalPrice?: number | null }
export interface SeasonJob { id: string; jobNumber: number; title: string | null; createdAt: string; total: number; jobStatus: string; property: { id: string } | null; lineItems: { nodes: JobLine[] } }
export interface ClientQuote { id: string; quoteNumber: string; title: string | null; quoteStatus: string; createdAt: string }

/** The Christmas job to repeat: this season's, with a price on it, the newest. Permanent lighting is never repeated. Pure. */
export function seasonJob(jobs: SeasonJob[], season: number): SeasonJob | null {
  const from = `${season}-01-01`, to = `${season + 1}-01-15`;
  return jobs.filter((j) => /christmas|seasonal|holiday/i.test(`${j.title ?? ""} ${j.lineItems.nodes.map((l) => l.name).join(" ")}`) && !/removal|take ?down/i.test(j.title ?? "") && j.createdAt >= from && j.createdAt < to && j.total > 0)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
}
/** A quote for next season that is already there: a Christmas quote made since this season's takedowns began, not archived. Pure. */
export function nextSeasonQuote(quotes: ClientQuote[], season: number): ClientQuote | null {
  return quotes.find((q) => /christmas|seasonal|holiday/i.test(q.title ?? "") && q.createdAt >= `${season + 1}-01-01` && q.quoteStatus.toLowerCase() !== "archived") ?? null;
}
/** A 3 year agreement on this season's job ("3-YEAR LOYALTY SAVINGS": 2026, 2027 and 2028 at 10% off in years 2 and 3, or a
 *  price protection plan). Next season is already agreed, so the usual repeat quote at the same price with a deposit is wrong
 *  for them: it waits until Clark says how those customers are handled. Pure. */
export const threeYearLine = (job: SeasonJob) => job.lineItems.nodes.find((l) => /\b(3|three)[\s-]*(year|yr|season)s?\b.*\b(loyalty|price protection|agreement|contract)/i.test(l.name))?.name ?? null;
/** The lines of the repeat quote: what they had this season, at the same prices. Pure. */
export function repeatLines(job: SeasonJob) {
  return job.lineItems.nodes.filter((l) => l.name.trim()).map((l) => ({ name: l.name.slice(0, 250), description: l.description ?? "", quantity: l.quantity || 1, unitPrice: l.unitPrice ?? 0, saveToProductsAndServices: false }));
}
const nextYear = (season: number) => season + 1;
/** What the quote itself says at the top. House style: no dashes or hyphens. Pure. */
export const requoteMessage = (season: number) => `Thank you for having us light up your home this season. This is the same display for Christmas ${nextYear(season)}, at the same price. A $${REQUOTE_DEPOSIT} deposit holds your place on next season's install list.`;
/** The text that carries the quote link. Signed by the team, no dashes or hyphens. Pure. */
export function requoteText(first: string | null | undefined, season: number, link: string): string {
  const hi = first?.trim() ? `Hi ${first.trim()}, thank` : "Thank";
  return `${hi} you for having us light up your home this Christmas. Your lights are down and packed away. Here is the same display for Christmas ${nextYear(season)}: ${link} A $${REQUOTE_DEPOSIT} deposit holds your place on our install list. Would you like any changes to it? Just reply and let us know. The Santa's Lights team`;
}
const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export function requoteEmailHtml(first: string | null | undefined, season: number, link: string): string {
  const p = (x: string) => `<p style="margin:0 0 14px">${x}</p>`;
  return `<div style="font:16px/1.5 Arial,Helvetica,sans-serif;color:#111">${p(first?.trim() ? `Hi ${esc(first.trim())},` : "Hi,")}${p("Thank you for having us light up your home this Christmas. Your lights are down and packed away.")}${p(`We have put together the same display for Christmas ${nextYear(season)}, at the same price. A $${REQUOTE_DEPOSIT} deposit holds your place on our install list.`)}${p("Would you like any changes to the display? Just reply to this email and let us know.")}${p(`<a href="${link}" style="display:inline-block;background:#b3121d;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none">See your quote and hold your place</a>`)}${p(`Or open this link: <a href="${link}">${link}</a>`)}${p("The Santa's Lights team")}</div>`;
}

type RClient = JC & { jobs: { nodes: SeasonJob[] }; quotes: { nodes: ClientQuote[] }; clientProperties: { nodes: { id: string }[] } };
export type RequotePlan = { problem: string } | { client: RClient; job: SeasonJob; propertyId: string; lines: ReturnType<typeof repeatLines>; total: number };
/** Reads the customer's jobs and quotes, and says what the repeat quote would be. Reads only. */
export async function requotePlan(env: Env, clientId: string, season: number): Promise<RequotePlan> {
  const d = await gql<{ client: RClient | null }>(env, "lights",
    `query($id: EncodedId!) { client(id: $id) { ${C} clientProperties(first: 5) { nodes { id } } jobs(first: 20, sort: [{ key: CREATED_AT, direction: DESCENDING }]) { nodes { id jobNumber title createdAt total jobStatus property { id } lineItems(first: 25) { nodes { name description quantity unitPrice totalPrice } } } } quotes(first: 30) { nodes { id quoteNumber title quoteStatus createdAt } } } }`, { id: clientId });
  if (!d.client) return { problem: "the client is gone from Jobber" };
  const job = seasonJob(d.client.jobs.nodes, season);
  if (!job) return { problem: "there is no priced Christmas job this season to repeat" };
  const deal = threeYearLine(job);
  if (deal) return { problem: `they are on a 3 year agreement (${deal.trim()}), so next season is already agreed: held for Clark` };
  const has = nextSeasonQuote(d.client.quotes.nodes, season);
  if (has) return { problem: `they already have a quote for next season (#${has.quoteNumber})` };
  const propertyId = job.property?.id ?? d.client.clientProperties.nodes[0]?.id;
  if (!propertyId) return { problem: "the client has no property in Jobber" };
  const lines = repeatLines(job);
  return { client: d.client, job, propertyId, lines, total: lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0) };
}

/** Makes the repeat quote in Jobber. send: it is marked as sent, so the customer's link works. Otherwise it stays a draft. */
export async function makeRequote(env: Env, clientId: string, propertyId: string, job: SeasonJob, lines: ReturnType<typeof repeatLines>, season: number, send: boolean) {
  const d = await gql<{ quoteCreate: { quote: { id: string; quoteNumber: string; jobberWebUri: string; clientHubUri: string | null } | null; userErrors: { message: string }[] } }>(env, "lights",
    `mutation($a: QuoteCreateAttributes!) { quoteCreate(attributes: $a) { quote { id quoteNumber jobberWebUri clientHubUri } userErrors { message } } }`,
    { a: { title: job.title?.trim() || "Christmas Light Package", message: requoteMessage(season), clientId, propertyId, deposit: { rate: REQUOTE_DEPOSIT, type: "Unit" }, lineItems: lines,
        notes: [{ message: `Repeat quote for Christmas ${nextYear(season)}, made by The Partridge Standard app when the takedown was closed. Same lines and prices as job #${job.jobNumber}.` }],
        ...(send ? { transitionQuoteTo: "AWAITING_RESPONSE" } : {}) } });
  if (!d.quoteCreate.quote) throw new Error("Jobber would not make the quote: " + d.quoteCreate.userErrors.map((e) => e.message).join("; ").slice(0, 200));
  return d.quoteCreate.quote;
}

// ---------- 2. Bistro lighting ----------
export interface BistroLook { opportunity: boolean; where: string; why: string }
/** Reads the answer about the photos. Anything unclear is a no. Pure. */
export function parseBistro(raw: string): BistroLook {
  try {
    const j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as Record<string, unknown>;
    return { opportunity: j.opportunity === true && String(j.where ?? "").trim().length > 2, where: String(j.where ?? "").slice(0, 200), why: String(j.why ?? "").slice(0, 300) };
  } catch { return { opportunity: false, where: "", why: "" }; }
}
/** Photos from around the takedown: the two days before it was closed, and anything after. Pure. */
export function takedownPhotos<T extends { captured_at?: string | number }>(photos: T[], closedAt: string): T[] {
  const t = Date.parse(closedAt) - 2 * 86_400_000;
  const when = (v: string | number | undefined) => (typeof v === "number" ? (v < 1e12 ? v * 1000 : v) : Date.parse(String(v ?? "")) || 0);
  return photos.filter((p) => when(p.captured_at) >= t);
}
export async function lookForBistro(env: Env, urls: string[]): Promise<BistroLook> {
  const content: Exclude<Turn["content"], string> = [];
  urls.slice(0, 12).forEach((url, i) => { content.push({ type: "text", text: `Photo ${i + 1}` }); content.push({ type: "image", source: { type: "url", url } }); });
  content.push({ type: "text", text: "That is every photo. Answer with the JSON only." });
  const system = [
    "You work for Santa's Lights, a Sacramento lighting company. A crew took these photos at a home while taking down its Christmas lights.",
    "Bistro lighting is strings of warm bulbs hung over an outdoor living space on posts and a support cable: a patio, deck, pergola, courtyard, pool surround or a backyard seating or dining area.",
    "Decide whether the photos clearly show a space like that where bistro lighting would suit, and which does not already have string lights over it. A front yard, a driveway, a roofline or a plain lawn is not one. If you cannot see such a space, the answer is no. Do not guess.",
    'Reply with JSON only: {"opportunity": true or false, "where": "the space, in a few plain words", "why": "one plain sentence on what you saw"}',
  ].join("\n");
  return parseBistro(await runAgent(env, { name: "report", system, maxTokens: 600, model: env.BOT_MODEL }, [{ role: "user", content }]));
}
/** The day a bistro quote may first go to a customer: March 1 after the takedown. Pure. */
export const bistroNotBefore = (season: number) => `${season + 1}-03-01`;

// ---------- 3. A Lights customer who is not in Dunzo's Jobber ----------
type LC = JC & { companyName?: string | null; clientProperties: { nodes: { address: Addr & { street1: string } }[] } };
/**
 * The crew filled in a Dunzo report card at a Lights home, and the customer is not in Dunzo's Jobber. Found in Santa's
 * Lights' Jobber by phone, or by name and street, they are copied across with their property. Returns the Dunzo client
 * and property for the quote, or null when no single Lights client fits. Looks in Dunzo by their phone numbers first, so
 * a customer under a different name there is used, not doubled.
 */
export async function bringFromLights(env: Env, who: { phone: string | null; name: string; street: string }): Promise<{ clientId: string; propertyId: string; made: boolean; name: string } | null> {
  const { findClientsByPhones } = await import("./jobber");
  const { addressKey, pickClient } = await import("./quote");
  const { normalizePhone } = await import("./safety");
  const key = (s: string) => addressKey(s, "").split("|")[0];
  const want = key(who.street);
  const F = `${C} companyName clientProperties(first: 25) { nodes { address { street1 city province postalCode } } }`;
  let hit: LC | null = null;
  if (who.phone) {
    const hits = (await findClientsByPhones(env, "lights", [who.phone])).get(who.phone) ?? [];
    const id = pickClient(hits, who.name.split(/\s+/)[0] ?? "", who.name).client?.id;
    if (id) hit = (await gql<{ client: LC | null }>(env, "lights", `query($id: EncodedId!) { client(id: $id) { ${F} } }`, { id })).client;
  } else if (who.name && want) {
    const found = (await gql<{ clients: { nodes: LC[] } }>(env, "lights", `query($q: String!) { clients(searchTerm: $q, first: 10) { nodes { ${F} } } }`, { q: who.name })).clients.nodes;
    const at = found.filter((c) => c.clientProperties.nodes.some((p) => key(p.address.street1) === want));
    hit = pickClient(at.map((c) => ({ ...c, name: c.name ?? `${c.firstName} ${c.lastName}` })), who.name.split(/\s+/)[0] ?? "", who.name).client;
  }
  if (!hit) return null;
  const prop = hit.clientProperties.nodes.find((p) => want && key(p.address.street1) === want) ?? (hit.clientProperties.nodes.length === 1 ? hit.clientProperties.nodes[0] : null);
  if (!prop) return null;
  const address = { street1: prop.address.street1, city: prop.address.city ?? "", province: prop.address.province ?? "CA", postalCode: prop.address.postalCode ?? "", country: "US" };
  const phones = [...new Set((hit.phones ?? []).map((p) => normalizePhone(p.number)).filter(Boolean) as string[])];
  // Already in Dunzo under one of their numbers: use that client, and add the property if it is not there.
  const mine = phones.length ? await findClientsByPhones(env, "dunzo", phones) : new Map<string, { id: string; name: string }[]>();
  const known = [...new Map([...mine.values()].flat().map((c) => [c.id, c])).values()];
  if (known.length > 1) return null;
  if (known.length === 1) {
    const d = await gql<{ client: { clientProperties: { nodes: { id: string; address: { street1: string } }[] } } | null }>(env, "dunzo", `query($id: EncodedId!) { client(id: $id) { clientProperties(first: 25) { nodes { id address { street1 } } } } }`, { id: known[0].id });
    const there = d.client?.clientProperties.nodes.find((p) => key(p.address.street1) === key(address.street1));
    if (there) return { clientId: known[0].id, propertyId: there.id, made: false, name: known[0].name };
    const pc = await gql<{ propertyCreate: { properties: { id: string }[]; userErrors: { message: string }[] } }>(env, "dunzo", `mutation($clientId: EncodedId!, $input: PropertyCreateInput!) { propertyCreate(clientId: $clientId, input: $input) { properties { id } userErrors { message } } }`, { clientId: known[0].id, input: { properties: [{ address }] } });
    const pid = pc.propertyCreate.properties[0]?.id;
    return pid ? { clientId: known[0].id, propertyId: pid, made: false, name: known[0].name } : null;
  }
  const primary = hit.phones?.find((p) => p.primary)?.number ?? hit.phones?.[0]?.number;
  const email = hit.emails?.find((p) => p.primary)?.address ?? hit.emails?.[0]?.address;
  const cc = await gql<{ clientCreate: { client: { id: string; name: string; clientProperties: { nodes: { id: string }[] } } | null; userErrors: { message: string }[] } }>(env, "dunzo",
    `mutation($input: ClientCreateInput!) { clientCreate(input: $input) { client { id name clientProperties(first: 5) { nodes { id } } } userErrors { message } } }`,
    { input: { firstName: hit.firstName ?? "", lastName: hit.lastName ?? "", ...(hit.companyName ? { companyName: hit.companyName } : {}),
        ...(primary ? { phones: [{ number: primary, description: "MOBILE", smsAllowed: true, primary: true }] } : {}),
        ...(email ? { emails: [{ address: email, primary: true }] } : {}),
        properties: [{ address }], receivesQuoteFollowUps: false } });
  const made = cc.clientCreate.client;
  if (!made?.clientProperties.nodes[0]) throw new Error("Jobber would not make the client: " + cc.clientCreate.userErrors.map((e) => e.message).join("; ").slice(0, 160));
  return { clientId: made.id, propertyId: made.clientProperties.nodes[0].id, made: true, name: made.name };
}

// ---------- 4. Booking the takedown plan into Jobber (owner, 2026-12-10) ----------
/**
 * Puts the saved takedown plan into Santa's Lights' Jobber the way last season's were made: one job per home titled
 * "Removal", one $0 line, one visit on the planned day at the planned time. The team is not notified and nothing goes
 * to the customer from here. Once per home: what was made is kept by property (library kind tdbooked), so running it
 * again only makes what is missing. Jobber's own visit reminders are a Jobber setting the app cannot see or change.
 */
export interface TdStop { client: string; clientId: string; propertyId: string; startMin: number; min: number; street?: string }
/** Wall clock HH:MM:SS from minutes after midnight. Pure. */
export const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00`;
/** The jobCreate input for one stop on one day. Pure. */
export function removalJob(s: TdStop, date: string) {
  return {
    propertyId: s.propertyId, title: "Removal",
    invoicing: { invoicingType: "FIXED_PRICE", invoicingSchedule: "NEVER" },
    timeframe: { startAt: date, durationUnits: "DAYS", durationValue: 1 },
    scheduling: { createVisits: true, notifyTeam: false, startTime: hhmm(s.startMin), endTime: hhmm(Math.min(s.startMin + Math.max(15, s.min), 23 * 60 + 59)) },
    lineItems: [{ name: "Removal", quantity: 1, unitPrice: 0, saveToProductsAndServices: false }],
  };
}
type Booked = Record<string, { id: string; number: number; date: string; start?: number }>;
export async function bookTakedowns(env: Env, max = 15, dry = false): Promise<{ made: { client: string; date: string; job?: number }[]; already: number; left: number; errors: string[] }> {
  const [row] = await sb<{ body: { days: { date: string; stops: TdStop[] }[] } }[]>(env, "GET", "library?kind=eq.tdplan&company=eq.lights&select=body&order=id.desc&limit=1");
  if (!row) throw new Error("no takedown plan saved");
  const [bk] = await sb<{ id: number; body: Booked }[]>(env, "GET", "library?kind=eq.tdbooked&company=eq.lights&select=id,body&order=id.desc&limit=1");
  const booked: Booked = bk?.body ?? {};
  let bid = bk?.id ?? null;
  const all = row.body.days.flatMap((d) => d.stops.map((s) => ({ s, date: d.date })));
  // Booked means booked this season: last season's entry for the same home does not count (takedowns repeat every year).
  const from = takedownFrom(env);
  const isBooked = (pid: string) => !!booked[pid] && booked[pid].date >= from;
  const todo = all.filter((x) => !isBooked(x.s.propertyId));
  const out = { made: [] as { client: string; date: string; job?: number }[], already: all.length - todo.length, left: 0, errors: [] as string[] };
  for (const { s, date } of todo.slice(0, max)) {
    if (dry) { out.made.push({ client: s.client, date }); continue; }
    try {
      const r = await gql<{ jobCreate: { job: { id: string; jobNumber: number } | null; userErrors: { message: string }[] } }>(env, "lights",
        `mutation($i: JobCreateAttributes!) { jobCreate(input: $i) { job { id jobNumber } userErrors { message } } }`, { i: removalJob(s, date) });
      if (!r.jobCreate.job) { out.errors.push(`${s.client}: ${r.jobCreate.userErrors.map((e) => e.message).join("; ").slice(0, 160)}`); continue; }
      booked[s.propertyId] = { id: r.jobCreate.job.id, number: r.jobCreate.job.jobNumber, date, start: s.startMin };
      out.made.push({ client: s.client, date, job: r.jobCreate.job.jobNumber });
      // Saved after every job, so a run cut short never makes the same job twice.
      if (bid) await sb(env, "PATCH", `library?id=eq.${bid}`, { body: booked }, "return=minimal");
      else bid = (await sb<{ id: number }[]>(env, "POST", "library", { kind: "tdbooked", company: "lights", body: booked }, "return=representation"))[0]?.id ?? null;
    } catch (e) { out.errors.push(`${s.client}: ${(e as Error).message.slice(0, 160)}`); break; }
  }
  out.left = all.filter((x) => !isBooked(x.s.propertyId)).length - (dry ? Math.min(max, todo.length) : 0);
  return out;
}

// Wall clock in Pacific for an ISO instant, as "YYYY-MM-DD HH:MM".
export function pacificStamp(iso: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}
export function visitSchedule(s: TdStop, date: string) {
  const end = Math.min(s.startMin + Math.max(15, s.min), 23 * 60 + 59);
  const at = (m: number) => ({ date, time: hhmm(m), timezone: "America/Los_Angeles" });
  return { startAt: at(s.startMin), endAt: at(end) };
}

// Moves the visits already booked in Jobber to the dates and times of the saved plan. Changes the schedule only:
// Jobber's visitEditSchedule has no notify option and this sends nothing to customers or the team.
type Booked2 = Record<string, { id: string; number: number; date: string; start?: number }>;
export async function moveTakedowns(env: Env, max = 12, dry = true, verify = false, skip = 0, after?: string): Promise<{ moved: { client: string; job: number; from: string; to: string }[]; same: number; left: number; errors: string[] }> {
  const [row] = await sb<{ body: { days: { date: string; stops: TdStop[] }[] } }[]>(env, "GET", "library?kind=eq.tdplan&company=eq.lights&select=body&order=id.desc&limit=1");
  if (!row) throw new Error("no takedown plan saved");
  const [bk] = await sb<{ id: number; body: Booked2 }[]>(env, "GET", "library?kind=eq.tdbooked&company=eq.lights&select=id,body&order=id.desc&limit=1");
  if (!bk) throw new Error("nothing booked yet");
  const booked = bk.body;
  // With after set (the evening recut), only days after it: earlier homes are done or already put on a later day.
  const all = row.body.days.filter((d) => !after || d.date > after).flatMap((d) => d.stops.map((s) => ({ s, date: d.date }))).filter((x) => booked[x.s.propertyId] && booked[x.s.propertyId].date >= takedownFrom(env));
  // verify reads every booked visit from Jobber, not just the ones the app thinks are off. It never writes.
  if (verify) dry = true;
  const todo = verify ? all.slice(skip) : all.filter((x) => { const b = booked[x.s.propertyId]; return b.date !== x.date || b.start !== x.s.startMin; });
  const out = { moved: [] as { client: string; job: number; from: string; to: string }[], same: all.length - todo.length, left: 0, errors: [] as string[] };
  let done = 0;
  for (const { s, date } of todo) {
    if (done >= max) break;
    const b = booked[s.propertyId];
    const want = `${date} ${hhmm(s.startMin).slice(0, 5)}`;
    try {
      const r = await gql<{ job: { visits: { nodes: { id: string; startAt: string | null; completedAt: string | null }[] } } | null }>(env, "lights",
        `query($id: EncodedId!) { job(id: $id) { visits(first: 5) { nodes { id startAt completedAt } } } }`, { id: b.id });
      const v = (r.job?.visits.nodes ?? []).filter((n) => !n.completedAt);
      if (v.length !== 1) { out.errors.push(`${s.client} (#${b.number}): ${v.length} open visits, left alone`); done++; continue; }
      const from = v[0].startAt ? pacificStamp(v[0].startAt) : "unscheduled";
      if (from !== want) {
        if (dry) { out.moved.push({ client: s.client, job: b.number, from, to: want }); done++; continue; }
        const m = await gql<{ visitEditSchedule: { visit: { startAt: string } | null; userErrors: { message: string }[] } }>(env, "lights",
          `mutation($id: EncodedId!, $i: VisitEditScheduleInput!) { visitEditSchedule(id: $id, input: $i) { visit { startAt } userErrors { message } } }`, { id: v[0].id, i: visitSchedule(s, date) });
        if (!m.visitEditSchedule.visit) { out.errors.push(`${s.client} (#${b.number}): ${m.visitEditSchedule.userErrors.map((e) => e.message).join("; ").slice(0, 160)}`); done++; continue; }
        out.moved.push({ client: s.client, job: b.number, from, to: pacificStamp(m.visitEditSchedule.visit.startAt) });
      }
      if (dry) { done++; continue; }
      booked[s.propertyId] = { ...b, date, start: s.startMin };
      await sb(env, "PATCH", `library?id=eq.${bk.id}`, { body: booked }, "return=minimal");
      done++;
    } catch (e) { out.errors.push(`${s.client}: ${(e as Error).message.slice(0, 160)}`); break; }
  }
  out.left = all.filter((x) => { const b = booked[x.s.propertyId]; return b.date !== x.date || b.start !== x.s.startMin; }).length;
  return out;
}

// Puts the named crew on every booked takedown visit. Only the assignment changes; the app sends nothing.
type Booked3 = Record<string, { id: string; number: number; date: string; start?: number; crew?: string }>;
export async function assignTakedowns(env: Env, userIds: string[], max = 12, dry = true): Promise<{ assigned: { client: string; job: number }[]; same: number; left: number; errors: string[] }> {
  if (!userIds.length) throw new Error("no crew given");
  const crew = [...userIds].sort().join(",");
  const [bk] = await sb<{ id: number; body: Booked3 }[]>(env, "GET", "library?kind=eq.tdbooked&company=eq.lights&select=id,body&order=id.desc&limit=1");
  if (!bk) throw new Error("nothing booked yet");
  const booked = bk.body;
  const from = takedownFrom(env);
  const keys = Object.keys(booked).filter((k) => booked[k].date >= from).sort((a, b) => (booked[a].date + String(booked[a].start ?? 0).padStart(4, "0")).localeCompare(booked[b].date + String(booked[b].start ?? 0).padStart(4, "0")));
  const todo = keys.filter((k) => booked[k].crew !== crew);
  const out = { assigned: [] as { client: string; job: number }[], same: keys.length - todo.length, left: 0, errors: [] as string[] };
  for (const k of todo.slice(0, max)) {
    const b = booked[k];
    try {
      const r = await gql<{ job: { client: { name: string } | null; visits: { nodes: { id: string; completedAt: string | null }[] } } | null }>(env, "lights",
        `query($id: EncodedId!) { job(id: $id) { client { name } visits(first: 5) { nodes { id completedAt } } } }`, { id: b.id });
      const v = (r.job?.visits.nodes ?? []).filter((n) => !n.completedAt);
      const name = r.job?.client?.name ?? `#${b.number}`;
      if (v.length !== 1) { out.errors.push(`${name} (#${b.number}): ${v.length} open visits, left alone`); continue; }
      if (dry) { out.assigned.push({ client: name, job: b.number }); continue; }
      const m = await gql<{ visitEditAssignedUsers: { visit: { id: string } | null; userErrors: { message: string }[] } }>(env, "lights",
        `mutation($id: EncodedId!, $i: VisitEditAssignedUsersInput!) { visitEditAssignedUsers(visitId: $id, input: $i) { visit { id } userErrors { message } } }`, { id: v[0].id, i: { assignedUserIds: userIds } });
      if (!m.visitEditAssignedUsers.visit) { out.errors.push(`${name} (#${b.number}): ${m.visitEditAssignedUsers.userErrors.map((e) => e.message).join("; ").slice(0, 160)}`); continue; }
      booked[k] = { ...b, crew };
      await sb(env, "PATCH", `library?id=eq.${bk.id}`, { body: booked }, "return=minimal");
      out.assigned.push({ client: name, job: b.number });
    } catch (e) { out.errors.push(`#${b.number}: ${(e as Error).message.slice(0, 160)}`); break; }
  }
  out.left = keys.filter((k) => booked[k].crew !== crew).length;
  return out;
}

// ---- Keeping the takedown jobs tidy in Jobber (Clark, 2026-12-10) ----
// A takedown is not billed, so its job is set to never invoice, and once its visit is done the job is closed, so it goes
// to Archived instead of sitting in Action Required the way last January's did. Nothing is sent to anyone.
type BookedT = Record<string, { id: string; number: number; date: string; start?: number; crew?: string; noInvoice?: boolean; closed?: boolean; looked?: string }>;
async function bookedRow(env: Env) {
  const [bk] = await sb<{ id: number; body: BookedT }[]>(env, "GET", "library?kind=eq.tdbooked&company=eq.lights&select=id,body&order=id.desc&limit=1");
  if (!bk) throw new Error("nothing booked yet");
  return bk;
}

/** Sets each booked takedown job to never invoice. */
export async function noInvoiceTakedowns(env: Env, max = 12, dry = true): Promise<{ done: number[]; left: number; errors: string[] }> {
  const bk = await bookedRow(env);
  const from = takedownFrom(env);
  const keys = Object.keys(bk.body).filter((k) => bk.body[k].date >= from && !bk.body[k].noInvoice);
  const out = { done: [] as number[], left: 0, errors: [] as string[] };
  for (const k of keys.slice(0, max)) {
    const b = bk.body[k];
    if (dry) { out.done.push(b.number); continue; }
    try {
      const r = await gql<{ jobEdit: { job: { id: string } | null; userErrors: { message: string }[] } }>(env, "lights",
        `mutation($id: EncodedId!, $i: JobEditInput!) { jobEdit(jobId: $id, input: $i) { job { id } userErrors { message } } }`, { id: b.id, i: { invoicing: { invoicingType: "FIXED_PRICE", invoicingSchedule: "NEVER" } } });
      if (!r.jobEdit.job) { out.errors.push(`#${b.number}: ${r.jobEdit.userErrors.map((e) => e.message).join("; ").slice(0, 160)}`); continue; }
      bk.body[k] = { ...b, noInvoice: true };
      await sb(env, "PATCH", `library?id=eq.${bk.id}`, { body: bk.body }, "return=minimal");
      out.done.push(b.number);
    } catch (e) { out.errors.push(`#${b.number}: ${(e as Error).message.slice(0, 160)}`); break; }
  }
  out.left = Object.keys(bk.body).filter((k) => bk.body[k].date >= from && !bk.body[k].noInvoice).length;
  return out;
}

/** Which job is due a look: its day has come, it is not closed yet, least recently looked at first. Pure. */
export function closeDue(booked: BookedT, today: string, max: number): string[] {
  return Object.keys(booked).filter((k) => !booked[k].closed && booked[k].date <= today)
    .sort((a, b) => (booked[a].looked ?? "").localeCompare(booked[b].looked ?? "") || booked[a].date.localeCompare(booked[b].date)).slice(0, max);
}

/** Closes each takedown job whose visit has been completed, from 7pm Pacific each day. Runs on the cron; reads nothing before the first takedown day. */
export async function closeTakedowns(env: Env, max = 6, now = Date.now()): Promise<{ closed: number[]; open: number; errors: string[] }> {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date(now));
  const out = { closed: [] as number[], open: 0, errors: [] as string[] };
  if (today < takedownFrom(env)) return out;
  // Once a day, in the evening, after the crew has stopped their timers (Clark, 2026-12-10).
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", hourCycle: "h23" }).format(new Date(now)));
  if (hour < 19) return out;
  const bk = await bookedRow(env).catch(() => null);
  if (!bk) return out;
  const due = closeDue(bk.body, today, max);
  if (!due.length) return out;
  const stamp = new Date(now).toISOString();
  for (const k of due) {
    const b = bk.body[k];
    try {
      const r = await gql<{ job: { title: string | null; jobStatus: string; visits: { nodes: { completedAt: string | null }[] } } | null }>(env, "lights",
        `query($id: EncodedId!) { job(id: $id) { title jobStatus visits(first: 5) { nodes { completedAt } } } }`, { id: b.id });
      const j = r.job;
      if (!j || j.jobStatus === "archived") { bk.body[k] = { ...b, closed: true, looked: stamp }; continue; }
      const v = j.visits.nodes;
      if (!isTakedown(j.title, takedownWords(env)) || !v.length || v.some((x) => !x.completedAt)) { bk.body[k] = { ...b, looked: stamp }; out.open++; continue; }
      const c = await gql<{ jobClose: { job: { jobStatus: string } | null; userErrors: { message: string }[] } }>(env, "lights",
        `mutation($id: EncodedId!, $i: JobCloseInput!) { jobClose(jobId: $id, input: $i) { job { jobStatus } userErrors { message } } }`, { id: b.id, i: { modifyIncompleteVisitsBy: "COMPLETE_PAST_DESTROY_FUTURE" } });
      if (!c.jobClose.job) { out.errors.push(`#${b.number}: ${c.jobClose.userErrors.map((e) => e.message).join("; ").slice(0, 160)}`); bk.body[k] = { ...b, looked: stamp }; continue; }
      bk.body[k] = { ...b, closed: true, looked: stamp };
      out.closed.push(b.number);
    } catch (e) { out.errors.push(`#${b.number}: ${(e as Error).message.slice(0, 160)}`); break; }
  }
  await sb(env, "PATCH", `library?id=eq.${bk.id}`, { body: bk.body }, "return=minimal");
  return out;
}

/**
 * Last season's takedown jobs still open in Jobber ($0, titled Removal, before this season's bookings): closed so they go to Archived.
 * Ones already in Requires invoicing are left: their invoice reminder was made when they were closed, and only Jobber itself can delete it.
 */
export async function closeOldRemovals(env: Env, max = 10, dry = true, before?: number): Promise<{ closed: { job: number; was: string }[]; left: number; errors: string[] }> {
  const out = { closed: [] as { job: number; was: string }[], left: 0, errors: [] as string[] };
  if (before === undefined) {
    // This season's takedown jobs are the ones booked since the first takedown day; anything numbered below them is older.
    const bk = await bookedRow(env);
    const nums = Object.values(bk.body).filter((b) => b.date >= takedownFrom(env)).map((b) => b.number);
    if (!nums.length) throw new Error("no takedowns booked this season yet, so there is nothing to tell old from new");
    before = Math.min(...nums);
  }
  const limit = before;
  const open: { id: string; jobNumber: number; jobStatus: string }[] = [];
  let after: string | null = null;
  for (let p = 0; p < 16; p++) {
    const r: { jobs: { nodes: { id: string; jobNumber: number; title: string | null; total: number; jobStatus: string }[]; pageInfo: { hasNextPage: boolean; endCursor: string } } } = await gql(env, "lights",
      `query($a: String) { jobs(first: 50, after: $a, searchTerm: "Removal") { nodes { id jobNumber title total jobStatus } pageInfo { hasNextPage endCursor } } }`, { a: after });
    for (const j of r.jobs.nodes) if (j.jobNumber < limit && j.title === "Removal" && Number(j.total) === 0 && j.jobStatus !== "archived" && j.jobStatus !== "requires_invoicing") open.push(j);
    if (!r.jobs.pageInfo.hasNextPage) break;
    after = r.jobs.pageInfo.endCursor;
  }
  open.sort((a, b) => a.jobNumber - b.jobNumber);
  for (const j of open.slice(0, max)) {
    if (dry) { out.closed.push({ job: j.jobNumber, was: j.jobStatus }); continue; }
    try {
      // Never invoice first: a job still set to invoice on completion stays in Requires invoicing even once closed.
      const e = await gql<{ jobEdit: { job: { id: string } | null; userErrors: { message: string }[] } }>(env, "lights",
        `mutation($id: EncodedId!, $i: JobEditInput!) { jobEdit(jobId: $id, input: $i) { job { id } userErrors { message } } }`, { id: j.id, i: { invoicing: { invoicingType: "FIXED_PRICE", invoicingSchedule: "NEVER" } } });
      if (!e.jobEdit.job) { out.errors.push(`#${j.jobNumber}: ${e.jobEdit.userErrors.map((x) => x.message).join("; ").slice(0, 160)}`); continue; }
      const c = await gql<{ jobClose: { job: { jobStatus: string } | null; userErrors: { message: string }[] } }>(env, "lights",
        `mutation($id: EncodedId!, $i: JobCloseInput!) { jobClose(jobId: $id, input: $i) { job { jobStatus } userErrors { message } } }`, { id: j.id, i: { modifyIncompleteVisitsBy: "COMPLETE_PAST_DESTROY_FUTURE" } });
      if (!c.jobClose.job) { out.errors.push(`#${j.jobNumber}: ${c.jobClose.userErrors.map((x) => x.message).join("; ").slice(0, 160)}`); continue; }
      out.closed.push({ job: j.jobNumber, was: `${j.jobStatus} -> ${c.jobClose.job.jobStatus}` });
    } catch (e) { out.errors.push(`#${j.jobNumber}: ${(e as Error).message.slice(0, 160)}`); break; }
  }
  out.left = open.length - (dry ? 0 : out.closed.length);
  return out;
}
