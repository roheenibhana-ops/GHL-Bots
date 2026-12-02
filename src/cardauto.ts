import { runAgent, type Turn } from "./agents";
import { ccGet, ccProject, ccToken, photoUrl, type CcPhoto } from "./companycam";
import { alertTeam } from "./convo";
import { sb } from "./db";
import { credsFor, getContact, sendSms, upsertByPhone } from "./ghl";
import { nextStep } from "./opsreport";
import { readCards, type ReportCard } from "./reportcard";
import { inSendWindow, isSmsDnd, normalizePhone } from "./safety";
import type { Env } from "./types";

/**
 * The parts of the report card module that run without anyone pressing a button:
 * reading a card soon after the crew photographs it, and one reminder a day when cards are waiting on a person.
 * Plus the one thing a person does press: texting the approved checkup link to the customer.
 * Nothing here sends anything to a customer by itself.
 */
interface Watch { since: number; pending: Record<string, { last: number; photos: string[] }>; reminded?: string; queue?: string[] }
type Photo = CcPhoto & { project_id?: string | number; created_at?: string | number };
const when = (v: string | number | undefined) => (typeof v === "number" ? (v < 1e12 ? v * 1000 : v) : Date.parse(String(v ?? "")) || 0);
const QUIET = 60_000; // a short pause after the last upload, so both sides of the card are in before it is read

async function getWatch(env: Env): Promise<{ id: number | null; w: Watch }> {
  const rows = await sb<{ id: number; body: Watch }[]>(env, "GET", "library?kind=eq.cardwatch&select=id,body&order=id.desc&limit=1");
  // The first look starts from now: old photos are not read by themselves.
  return rows[0] ? { id: rows[0].id, w: { since: rows[0].body.since, pending: rows[0].body.pending ?? {}, reminded: rows[0].body.reminded, queue: rows[0].body.queue ?? [] } } : { id: null, w: { since: Date.now(), pending: {} } };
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
      const fresh = read.cards.filter((c) => c.status === "draft" && !(c as { quote?: unknown }).quote).map((c) => c.id);
      if (fresh.length) { const again = await getWatch(env); await putWatch(env, again.id, { ...again.w, queue: [...new Set([...(again.w.queue ?? []), ...fresh])].slice(-30) }); }
    } else out.read = "no report card in the new photos";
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
  await alertTeam(env, `From The Partridge Standard app: ${stuck.length} report card${stuck.length === 1 ? " is" : "s are"} waiting on someone: ${waitingLine(stuck)}. Open Job reports in the app.`);
  return `reminded: ${stuck.length} waiting`;
}

/** The text that carries the checkup link. House style: no dashes or hyphens, signed by the team. Pure. */
export function checkupText(firstName: string | null | undefined, link: string): string {
  const hi = firstName?.trim() ? `Hi ${firstName.trim()}, here` : "Hi, here";
  return `${hi} is your home checkup from Dunzo Gutters, with photos of what we found: ${link} The Dunzo Gutters team`;
}

/**
 * Texts the approved checkup link to the customer on the CompanyCam job. Only ever run by a person pressing the button.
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
  const text = checkupText(first, `${origin}/c/${rc.share_id}`);
  const creds = credsFor(env, "dunzo");
  const contact = await getContact(creds, (await upsertByPhone(creds, phone)).contact.id);
  const tags = (contact.tags ?? []).map((t) => t.toLowerCase());
  if (isSmsDnd(contact) || tags.includes("bot-opted-out")) throw new Error("This customer has opted out of texts. Send the link another way.");
  if ((await sb<{ contact_id: string }[]>(env, "GET", `optouts?contact_id=eq.${encodeURIComponent(contact.id)}&select=contact_id&limit=1`)).length) throw new Error("This customer has opted out of texts. Send the link another way.");
  const before = await sb<{ sent_at: string | null }[]>(env, "GET", `messages?campaign=eq.checkup&contact_id=eq.${encodeURIComponent(contact.id)}&body=like.*${encodeURIComponent(rc.share_id)}*&select=sent_at&limit=1`);
  if (before.length) throw new Error("This checkup was already texted to them" + (before[0].sent_at ? " on " + new Date(before[0].sent_at).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric" }) : "") + ".");
  if (dryRun) return { to: phone, text, sent: false };
  if (!inSendWindow(new Date(), "America/Los_Angeles", Number(env.BOT_END_HOUR), Number(env.BOT_START_HOUR))) throw new Error("It is outside 8am to 8pm in Sacramento. Send it during the day.");
  await sendSms(creds, contact.id, text);
  await sb(env, "POST", "messages", { account: "dunzo", contact_id: contact.id, direction: "outbound", body: text, status: "sent", sent_at: new Date().toISOString(), campaign: "checkup", contact_name: project.primary_contact?.name ?? first, phone_e164: phone }, "return=minimal");
  return { to: phone, text, sent: true };
}

/** Where the app lives, for the links it puts in quotes and emails. */
const ORIGIN = (env: Env) => ((env as unknown as Record<string, string | undefined>).PUBLIC_URL ?? "https://ghl-bots.roheeni-bhana.workers.dev").replace(/\/$/, "");
const NOTIFY = (env: Env) => ((env as unknown as Record<string, string | undefined>).CARD_NOTIFY_EMAILS ?? "clark@dunzogutters.com,Kristina@thepartridgestandard.com").split(",").map((x) => x.trim()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The body of a team email: one paragraph a line, with web addresses made into links. Pure. */
export function teamEmailHtml(lines: string[]): string {
  const body = lines.filter(Boolean).map((l) => `<p style="margin:0 0 10px">${esc(l).replace(/(https?:\/\/\S+)/g, '<a href="$1">$1</a>')}</p>`).join("");
  return `<div style="font:15px/1.5 Arial,Helvetica,sans-serif;color:#111">${body}<p style="margin:16px 0 0;color:#666;font-size:13px">Sent by The Partridge Standard app.</p></div>`;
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
  if (out.every((x) => !x.endsWith("sent"))) await alertTeam(env, `From The Partridge Standard app: ${subject}. (The email could not be sent, so this is a text.)`).catch(() => undefined);
  return out;
}

/**
 * One new card, all the way to a draft quote in Jobber, with nobody pressing anything (owner's decision, 2026-12-02):
 * photos picked, priced from the price book, the customer checkup link made, the draft quote created, and the team emailed.
 * The draft in Jobber is where a person looks it over. Nothing here reaches the customer: a person sends the quote from Jobber.
 */
export async function autoQuote(env: Env, id: string, to?: string[]): Promise<Record<string, unknown>> {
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
  const withPhotos = await RC.pickJobPhotos(env, id).catch(() => null);
  const rc = withPhotos ?? rc0;
  const flags = rc.flags?.length ? ["Check before sending:", ...rc.flags.map((f) => "- " + f)] : [];
  const priced = priceCard(rc.card, RC.cleanFacts(rc.quote_facts ?? {}));
  if (priced.needs.length) {
    const sent = await emailTeam(env, `Report card for ${job} needs a number before it can be quoted`, [`The crew's report card for ${job} (${cardDate}) was read, but the app cannot price it yet.`, "Still needed:", ...priced.needs.map((n) => "- " + n), "Type it in at the Price step on Job reports, or ask the tech to write it on the card and photograph it again.", ...flags, see], to);
    return { job, quoted: false, why: priced.needs, email: sent };
  }
  await CQ.shareCard(env, id, true);
  const r = await CQ.cardQuote(env, id, true, ORIGIN(env)).catch((e) => ({ plan: { ok: false, problems: [(e as Error).message], lines: [], total: 0, notIncluded: [], photos: 0, client: null } as unknown as import("./cardquote").CardQuotePlan, quote: undefined }));
  if (!r.quote) {
    const sent = await emailTeam(env, `Report card for ${job} could not be made into a quote`, [`The crew's report card for ${job} (${cardDate}) was read and priced, but the draft quote could not be made in Jobber.`, "Why:", ...r.plan.problems.map((x) => "- " + x), ...flags, see], to);
    return { job, quoted: false, why: r.plan.problems, email: sent };
  }
  const usd = (n: number) => "$" + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const sent = await emailTeam(env, `New draft quote #${r.quote.quoteNumber} in Jobber: ${job}, ${usd(r.plan.total)}`, [
    `A draft quote was made from the crew's report card for ${job} (${cardDate}).`,
    `Quote #${r.quote.quoteNumber} for ${r.plan.client?.name ?? job}: ${usd(r.plan.total)} with every line ticked. It is a draft. The customer has not been sent anything.`,
    `Open it in Jobber, read it, and send it: ${r.quote.jobberWebUri}`,
    ...r.plan.lines.map((l) => `- ${l.name}: ${usd(l.unitPrice)}`),
    ...(r.plan.notIncluded.length ? ["Not on the quote, needs a price from Clark:", ...r.plan.notIncluded.map((x) => "- " + x)] : []),
    ...flags,
    `${r.plan.photos} job photo${r.plan.photos === 1 ? "" : "s"} attached to the quote's internal note.`,
  ], to);
  return { job, quoted: true, quote: r.quote.quoteNumber, total: r.plan.total, email: sent };
}

/** Takes the next newly read card through to its draft quote. One a run. */
export async function autoQuoteNext(env: Env): Promise<Record<string, unknown> | null> {
  if ((env as unknown as Record<string, string | undefined>).CARD_AUTOQUOTE === "off") return null;
  const { id, w } = await getWatch(env);
  const next = (w.queue ?? [])[0];
  if (!next) return null;
  await putWatch(env, id, { ...w, queue: (w.queue ?? []).slice(1) }); // taken off first, so a card is never quoted twice
  return autoQuote(env, next);
}
