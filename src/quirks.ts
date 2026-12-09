/**
 * Customer quirks for scheduling (owner and Clark, 2026-12-10). For each Santa's Lights takedown customer the app reads
 * what they and the team have said, in Quo (texts, call summaries, voicemails), in GoHighLevel (the conversation and
 * notes) and in Jobber (client notes), and picks out anything that matters for booking a visit: an HOA rule or deadline,
 * "I need them down as soon as possible", "I have to be home", only certain days, gate codes, dogs, things to be careful
 * of. Found quirks are written once on the client's notes in Jobber so the team always knows, for installs too.
 * Internal only: nothing here goes to a customer.
 */
import { runAgent } from "./agents";
import { sb } from "./db";
import { jobberNoteOnce } from "./flowlive";
import { credsFor, ghlRaw } from "./ghl";
import { gql } from "./jobber";
import { quoGet, quoKey, type QuoCall, type QuoMessage } from "./quo";
import { normalizePhone } from "./safety";
import type { Env } from "./types";

export type TdJob = { jobId: string; jobNumber: number; title: string; clientId: string; client: string; propertyId: string; street: string; city: string; zip: string; lat: number; lng: number; total: number; items: string[]; installMin: number; installVisits: number; lastRemovalMin: number | null };
export type Quirk = { kind: "hoa" | "deadline" | "home" | "days" | "access" | "pets" | "care" | "other"; text: string; by?: string | null; days?: string[] | null; avoid?: string[] | null };
export type QuirkRow = { clientId: string; client: string; quirks: Quirk[]; sources: string[]; noted: boolean; at: string; error?: string };

const QUO_LINES = ["PN2d58Mbjk", "PNoFRrHMiM"]; // Santa's Lights, Dunzo
export const NOTE_HEAD = "Scheduling notes (read from texts and calls by the app):";

export const tdList = async (env: Env): Promise<TdJob[]> =>
  (await sb<{ body: { jobs: TdJob[] } }[]>(env, "GET", "library?kind=eq.tdlist&company=eq.lights&select=body&order=id.desc&limit=1"))[0]?.body.jobs ?? [];
export const quirkRows = async (env: Env): Promise<QuirkRow[]> =>
  (await sb<{ body: QuirkRow }[]>(env, "GET", "library?kind=eq.quirks&company=eq.lights&select=body&limit=1000")).map((r) => r.body);

/** The note written on the client in Jobber. Pure. */
export function quirkNote(q: Quirk[]): string {
  return [NOTE_HEAD, ...q.map((x) => `- ${x.text.replace(/\s+/g, " ").trim()}`)].join("\n");
}

/** Reads the model's answer. Tolerates code fences and stray words. Pure. */
export function parseQuirks(raw: string): Quirk[] {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return [];
  try {
    const d = JSON.parse(m[0]) as { quirks?: Quirk[] };
    const kinds = ["hoa", "deadline", "home", "days", "access", "pets", "care", "other"];
    return (d.quirks ?? []).filter((x) => x && typeof x.text === "string" && x.text.trim() && kinds.includes(x.kind))
      .map((x) => ({ kind: x.kind, text: x.text.trim().slice(0, 220), by: /^\d{4}-\d{2}-\d{2}$/.test(x.by ?? "") ? x.by : null, days: Array.isArray(x.days) ? x.days.filter((d) => /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/.test(d)) : null, avoid: Array.isArray(x.avoid) ? x.avoid.filter((d) => /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/.test(d)) : null }))
      .slice(0, 8);
  } catch { return []; }
}

export async function gather(env: Env, j: TdJob): Promise<{ text: string; sources: string[] }> {
  const parts: string[] = [], sources: string[] = [];
  const jc = await gql<{ client: { phones: { number: string }[]; notes: { nodes: { message?: string | null; createdAt?: string }[] } } | null }>(env, "lights",
    `query($id: EncodedId!) { client(id: $id) { phones { number } notes(first: 25) { nodes { ... on ClientNote { message createdAt } } } } }`, { id: j.clientId });
  const phones = [...new Set((jc.client?.phones ?? []).map((p) => normalizePhone(p.number)).filter(Boolean) as string[])].slice(0, 2);
  const jn = (jc.client?.notes.nodes ?? []).filter((n) => n.message && !n.message.startsWith(NOTE_HEAD));
  if (jn.length) { sources.push("Jobber notes"); parts.push(("JOBBER CLIENT NOTES:\n" + jn.map((n) => `- ${(n.createdAt ?? "").slice(0, 10)} ${(n.message ?? "").replace(/\s+/g, " ").slice(0, 400)}`).join("\n")).slice(0, 3500)); }
  const phone = phones[0];
  if (phone) {
    const c = credsFor(env, "lights");
    const dup = await ghlRaw<{ contact?: { id?: string } | null }>(c, "GET", `/contacts/search/duplicate?locationId=${c.locationId}&number=${encodeURIComponent(phone)}`).catch(() => null);
    const cid = dup?.contact?.id;
    if (cid) {
      const [notes, conv] = await Promise.all([
        ghlRaw<{ notes?: { body?: string; dateAdded?: string }[] }>(c, "GET", `/contacts/${cid}/notes`).catch(() => ({ notes: [] })),
        ghlRaw<{ conversations?: { id: string }[] }>(c, "GET", `/conversations/search?locationId=${c.locationId}&contactId=${cid}&limit=1`).catch(() => ({ conversations: [] })),
      ]);
      // The old GoHighLevel agents' own notes to the team ("INTERNAL — Clark, ...") are about the pipeline, never the customer.
      const gn = (notes.notes ?? []).filter((n) => (n.body ?? "").trim() && !/^\s*(INTERNAL|\[app\]|App:)/i.test(n.body ?? "")).slice(-20);
      if (gn.length) { sources.push("GoHighLevel notes"); parts.push(("GOHIGHLEVEL NOTES:\n" + gn.map((n) => `- ${(n.dateAdded ?? "").slice(0, 10)} ${(n.body ?? "").replace(/\s+/g, " ").slice(0, 400)}`).join("\n")).slice(0, 3000)); }
      const convId = conv.conversations?.[0]?.id;
      if (convId) {
        const m = await ghlRaw<{ messages?: { messages?: { direction?: string; body?: string; dateAdded?: string; messageType?: string }[] } }>(c, "GET", `/conversations/${convId}/messages?limit=60`).catch(() => null);
        const ms = (m?.messages?.messages ?? []).filter((x) => (x.body ?? "").trim() && /SMS|EMAIL|CALL|WEBCHAT|FB|IG/i.test(x.messageType ?? "SMS")).reverse();
        if (ms.length) { sources.push(`GoHighLevel conversation (${ms.length})`); parts.push(("GOHIGHLEVEL CONVERSATION (oldest first):\n" + ms.map((x) => `${(x.dateAdded ?? "").slice(0, 10)} ${x.direction === "inbound" ? "CUSTOMER" : "US"}: ${(x.body ?? "").replace(/\s+/g, " ").slice(0, 300)}`).join("\n")).slice(-5000)); }
      }
    }
    if (quoKey(env)) {
      const texts: QuoMessage[] = [];
      for (const line of QUO_LINES) {
        const r = await quoGet<{ data: QuoMessage[] }>(env, "/messages", { phoneNumberId: line, "participants[]": phone, limit: 50 }).catch(() => ({ data: [] }));
        // Only this customer's messages, whatever the filter returned.
        texts.push(...r.data.filter((m) => normalizePhone(m.from) === phone || (m.to ?? []).some((t) => normalizePhone(t) === phone)));
      }
      if (texts.length) { sources.push(`Quo texts (${texts.length})`); parts.push(("QUO TEXTS (oldest first):\n" + texts.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((x) => `${x.createdAt.slice(0, 10)} ${x.direction === "incoming" ? "CUSTOMER" : "US"}: ${(x.text ?? "").replace(/\s+/g, " ").slice(0, 300)}`).join("\n")).slice(-4000)); }
      const calls = await quoGet<{ data: QuoCall[] }>(env, "/calls", { participant: phone, include: "summary,voicemail", limit: 30 }).catch(() => ({ data: [] as QuoCall[] }));
      calls.data = calls.data.filter((x) => !x.participants || x.participants.some((p) => normalizePhone(p.phoneNumber) === phone));
      const cl = calls.data.map((x) => [x.summary?.summary?.join(" "), x.voicemail?.transcript ? "Voicemail: " + x.voicemail.transcript : ""].filter(Boolean).join(" ")).filter((t) => t.trim());
      if (cl.length) { sources.push("Quo calls"); parts.push(("QUO CALL SUMMARIES AND VOICEMAILS:\n" + calls.data.filter((x) => x.summary?.summary?.length || x.voicemail?.transcript).map((x) => `${x.createdAt.slice(0, 10)}: ${[x.summary?.summary?.join(" "), x.voicemail?.transcript ? "Voicemail: " + x.voicemail.transcript : ""].filter(Boolean).join(" ").replace(/\s+/g, " ").slice(0, 500)}`).join("\n")).slice(0, 3000)); }
    }
  }
  return { text: parts.join("\n\n").slice(0, 18000), sources };
}

const SYSTEM = `You help a Christmas lights company in Sacramento (Santa's Lights) schedule installs and takedowns. You read one customer's history: texts, call summaries, voicemails and staff notes. Pick out only what the crew or the scheduler must know when booking a visit at this home:
- hoa: an HOA or community rule about when lights must be up or down (give the date as "by" when one is stated or clear)
- deadline: they want lights down (or up) by a certain date, or as soon as possible
- home: someone must be home, or they will be away (give dates if stated)
- days: days or times that suit or do not suit (days = suitable weekdays, avoid = weekdays to avoid, three letter names)
- access: gate codes, side gate, where to park, ladder access, locked yard, who to call on arrival
- pets: dogs or other animals
- care: things to be careful of (plants, sprinklers, roof, fragile items, solar panels, a past complaint about the crew)
- other: anything else that changes how the visit is booked or done
Things already written in the notes count too (gate codes, keys, dogs): list them, so the scheduler has everything in one place.
Rules: only what was actually said in this history, by the customer or the team. Never guess or add anything. Skip sales talk, prices, payment and marketing. Skip anything that was only true for a past visit and clearly no longer matters. Write each as one short plain line the crew can act on, with the date it was said if it helps (e.g. "Dec 2025: has a dog in the side yard, call before opening the gate").
Answer with JSON only: {"quirks":[{"kind":"...","text":"...","by":"YYYY-MM-DD or null","days":null,"avoid":null}]}. No quirks found: {"quirks":[]}.`;

/** Reads the next few takedown customers for quirks and notes them in Jobber. About 13 outside calls each. */
export async function quirksNext(env: Env, max = 3, write = true, reverse = false): Promise<{ done: QuirkRow[]; left: number }> {
  const list = await tdList(env);
  const seen = new Set((await quirkRows(env)).map((r) => r.clientId));
  const todo = [...new Map(list.filter((j) => !seen.has(j.clientId)).map((j) => [j.clientId, j])).values()];
  if (reverse) todo.reverse();
  const done: QuirkRow[] = [];
  for (const j of todo.slice(0, max)) {
    let row: QuirkRow;
    try {
      const g = await gather(env, j);
      const quirks = g.text.trim() ? parseQuirks(await runAgent(env, { name: "report", system: SYSTEM, maxTokens: 700 }, [{ role: "user", content: `Customer: ${j.client}, ${j.street}, ${j.city}. Today is ${new Date().toISOString().slice(0, 10)}.\n\n${g.text}` }])) : [];
      const noted = write && quirks.length ? await jobberNoteOnce(env, "lights", j.clientId, quirkNote(quirks)) : false;
      row = { clientId: j.clientId, client: j.client, quirks, sources: g.sources, noted, at: new Date().toISOString() };
    } catch (e) {
      row = { clientId: j.clientId, client: j.client, quirks: [], sources: [], noted: false, at: new Date().toISOString(), error: (e as Error).message.slice(0, 200) };
    }
    await sb(env, "POST", "library", { kind: "quirks", company: "lights", body: row }, "return=minimal");
    done.push(row);
  }
  return { done, left: Math.max(0, todo.length - done.length) };
}
