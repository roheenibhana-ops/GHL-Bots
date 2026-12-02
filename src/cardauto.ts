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
interface Watch { since: number; pending: Record<string, { last: number; photos: string[] }>; reminded?: string }
type Photo = CcPhoto & { project_id?: string | number; created_at?: string | number };
const when = (v: string | number | undefined) => (typeof v === "number" ? (v < 1e12 ? v * 1000 : v) : Date.parse(String(v ?? "")) || 0);
const QUIET = 90_000; // a short pause after the last upload, so both sides of the card are in before it is read

async function getWatch(env: Env): Promise<{ id: number | null; w: Watch }> {
  const rows = await sb<{ id: number; body: Watch }[]>(env, "GET", "library?kind=eq.cardwatch&select=id,body&order=id.desc&limit=1");
  // The first look starts from now: old photos are not read by themselves.
  return rows[0] ? { id: rows[0].id, w: { since: rows[0].body.since, pending: rows[0].body.pending ?? {}, reminded: rows[0].body.reminded } } : { id: null, w: { since: Date.now(), pending: {} } };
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
