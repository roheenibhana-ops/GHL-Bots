// "On our way" texts (item 1 on the What to automate next list, Roheeni, 2026-12-11).
//
// Many customers ask to be texted before the crew arrives. Every two minutes in the day the app reads today's visits in
// Jobber for both companies. When the crew marks a visit done, the customer of that crew's next visit gets a text that
// the crew is on the way, with a rough time from the drive. The first visit of the day gets it when the crew should be
// leaving the shop for it. Nothing goes before 8am or after the evening cut off, so an 8am first stop gets no text (they
// had Jobber's reminder the evening before).
// OTW_MODE: off, preview (writes down what it would have sent and when, sends nothing; the default) or on.
// Every text is checked before it goes: opted out, do not disturb, do not text tags and notes all win. Signed as the team.
import type { Env, Account } from "./types";
import { sb } from "./db";
import { gql } from "./jobber";
import { credsFor, getContact, ghlRaw, sendSms } from "./ghl";
import { inSendWindow, normalizePhone } from "./safety";
import { pacOffset } from "./crewsheet";

const TZ = "America/Los_Angeles";
const E = (env: Env) => env as unknown as Record<string, string | undefined>;
const NAME: Record<Account, string> = { dunzo: "Dunzo Gutters", lights: "Santa's Lights" };
const SHOP = { lat: 38.59792, lng: -121.26121 };
const STALE_MIN = 60; // a visit marked done more than an hour ago is too late to tell the next customer anything

export const otwMode = (env: Env): "off" | "preview" | "on" => { const m = (E(env).OTW_MODE ?? "preview").trim(); return m === "on" || m === "off" ? m : "preview"; };

export type OVisit = { id: string; startAt: string | null; endAt: string | null; allDay: boolean; isComplete: boolean; completedAt: string | null;
  assignedUsers: { nodes: { id: string }[] }; client: { id: string; firstName: string | null; name: string; phones: { number: string; primary: boolean }[] } | null;
  property: { address: { street1: string | null; coordinates: { latitude: number; longitude: number } | null } } | null };
export type Due = { visitId: string; client: string; first: string; phone: string | null; eta: number | null; why: string; crew: string };

// ---------- Pure ----------
const pDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
type LL = { lat: number; lng: number };
const km = (a: LL, b: LL) => { const R = 6371, dLat = ((b.lat - a.lat) * Math.PI) / 180, dLng = ((b.lng - a.lng) * Math.PI) / 180; const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
const drive = (k: number) => Math.round((k * 1.3) / 45 * 60);
const ll = (v: OVisit): LL | null => { const c = v.property?.address.coordinates; return c ? { lat: c.latitude, lng: c.longitude } : null; };
/** About how long until the crew gets there: the drive, rounded up to 5 minutes, at least 10, at most 60. Null when it cannot be worked out. Pure. */
export function etaMin(from: LL | null, to: LL | null): number | null {
  if (!from || !to) return null;
  return Math.min(60, Math.max(10, Math.ceil(drive(km(from, to)) / 5) * 5));
}

/**
 * Which customers should be told now. Visits are grouped by the crew on them (the same people) and taken in time order
 * for today. The next visit is due when the one before it was marked done in the last hour; the first one is due from
 * when the crew should leave the shop for it until an hour after its start. Done, all day and already told visits are
 * skipped. Pure.
 */
export function dueNow(visits: OVisit[], today: string, now: number, told: Set<string>): Due[] {
  const day = visits.filter((v) => v.startAt && !v.allDay && pDate(new Date(v.startAt)) === today && (!v.endAt || pDate(new Date(v.endAt)) === today))
    .sort((a, b) => Date.parse(a.startAt!) - Date.parse(b.startAt!));
  const crews = new Map<string, OVisit[]>();
  for (const v of day) { const k = v.assignedUsers.nodes.map((u) => u.id).sort().join("+") || "nobody"; crews.set(k, [...(crews.get(k) ?? []), v]); }
  const out: Due[] = [];
  for (const [crew, vs] of crews) {
    if (crew === "nobody") continue; // no crew on it: nobody to follow
    vs.forEach((v, i) => {
      if (v.isComplete || told.has(v.id) || !v.client) return;
      const start = Date.parse(v.startAt!);
      const base = { visitId: v.id, client: v.client.name.trim(), first: (v.client.firstName ?? "").trim() || v.client.name.trim().split(/\s+/)[0], phone: v.client.phones.find((p) => p.primary)?.number ?? v.client.phones[0]?.number ?? null, crew };
      if (i === 0) {
        const eta = etaMin(SHOP, ll(v));
        const leave = start - (eta ?? 20) * 60_000;
        if (now >= leave && now <= start + 60 * 60_000) out.push({ ...base, eta, why: "first visit of the day: the crew is leaving the shop" });
        return;
      }
      const prev = vs[i - 1];
      if (!prev.isComplete || !prev.completedAt) return;
      const doneAt = Date.parse(prev.completedAt);
      // Only a visit done this morning or afternoon counts, and only the next one after it.
      if (now - doneAt > STALE_MIN * 60_000 || now < doneAt) return;
      out.push({ ...base, eta: etaMin(ll(prev), ll(v)), why: `the crew marked ${prev.client?.name.trim() ?? "the visit before"} done at ${new Date(doneAt).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" })}` });
    });
  }
  return out;
}

/** The text. No hyphens or dashes, signed as the team, a rough time and never a promise. Pure. */
export function otwText(a: Account, first: string, eta: number | null): string {
  const hi = first ? `Hi ${first}` : "Hi there";
  const when = eta ? ` and should be with you in about ${eta} minutes` : " and should be with you shortly";
  return `${hi}, the ${NAME[a]} crew is on the way to you now${when}. The ${NAME[a]} team`;
}

// ---------- The run ----------
type Entry = { visitId: string; account: Account; client: string; at: string; text: string; why: string; status: "would send" | "sent" | "skipped" | "failed"; note?: string };
type Log = { date: string; entries: Entry[] };
async function loadLog(env: Env) {
  const [row] = await sb<{ id: number; body: Log }[]>(env, "GET", "library?kind=eq.otw&company=eq.all&select=id,body&order=id.desc&limit=1");
  return row ?? null;
}
async function saveLog(env: Env, id: number | null, body: Log): Promise<number | null> {
  if (id) { await sb(env, "PATCH", `library?id=eq.${id}`, { body }, "return=minimal"); return id; }
  return (await sb<{ id: number }[]>(env, "POST", "library", { kind: "otw", company: "all", body }, "return=representation"))[0]?.id ?? null;
}
export async function otwLog(env: Env): Promise<Log | null> { return (await loadLog(env))?.body ?? null; }

const VB = "id startAt endAt allDay isComplete completedAt assignedUsers(first: 6) { nodes { id } } client { id firstName name phones { number primary } } property { address { street1 coordinates { latitude longitude } } }";
async function todaysVisits(env: Env, a: Account, today: string): Promise<OVisit[]> {
  const next = new Date(Date.parse(today + "T12:00:00Z") + 86_400_000).toISOString().slice(0, 10);
  const r = await gql<{ visits: { nodes: OVisit[] } }>(env, a, `query($a: ISO8601DateTime!, $b: ISO8601DateTime!) { visits(first: 60, filter: { startAt: { after: $a, before: $b } }) { nodes { ${VB} } } }`,
    { a: `${today}T00:00:00${pacOffset(today)}`, b: `${next}T00:00:00${pacOffset(next)}` });
  return r.visits.nodes;
}

/** Every two minutes in the day. True when it wrote or sent something. */
export async function otwTick(env: Env, now = Date.now()): Promise<boolean> {
  const mode = otwMode(env);
  if (mode === "off") return false;
  if (new Date(now).getUTCMinutes() % 2 !== 0) return false;
  // Inside the sending window only: nothing before 8am or after the evening cut off.
  if (!inSendWindow(new Date(now), TZ, Number(env.BOT_END_HOUR), Number(env.BOT_START_HOUR))) return false;
  const today = pDate(new Date(now));
  const row = await loadLog(env);
  const log: Log = row?.body.date === today ? row.body : { date: today, entries: [] };
  let id: number | null = row?.id ?? null;
  const told = new Set(log.entries.map((e) => e.visitId));
  let wrote = false, sends = 0;
  for (const a of ["dunzo", "lights"] as Account[]) {
    const due = dueNow(await todaysVisits(env, a, today), today, now, told);
    for (const d of due) {
      if (sends >= 3) break; // the rest go next time, within the call limit
      const text = otwText(a, d.first, d.eta);
      const e: Entry = { visitId: d.visitId, account: a, client: d.client, at: new Date(now).toISOString(), text, why: d.why, status: mode === "on" ? "sent" : "would send" };
      told.add(d.visitId);
      if (mode === "on") {
        // Claimed in the log first, so a run cut short never texts the same customer twice.
        e.status = "failed"; e.note = "stopped before it went";
        log.entries.push(e); id = await saveLog(env, id, log);
        const r = await sendOne(env, a, d, text).catch((x) => ({ ok: false, why: (x as Error).message.slice(0, 160) }));
        e.status = r.ok ? "sent" : r.why.startsWith("SKIP") ? "skipped" : "failed";
        e.note = r.ok ? undefined : r.why.replace(/^SKIP: /, "");
        sends++;
      } else log.entries.push(e);
      wrote = true;
    }
  }
  if (wrote) await saveLog(env, id, log);
  return wrote;
}

/** Finds the customer in GoHighLevel by their Jobber phone, checks they may be texted, and sends. */
async function sendOne(env: Env, a: Account, d: Due, text: string): Promise<{ ok: boolean; why: string }> {
  const phone = normalizePhone(d.phone ?? "");
  if (!phone) return { ok: false, why: "SKIP: no mobile number in Jobber" };
  const c = credsFor(env, a);
  const dup = await ghlRaw<{ contact?: { id?: string } | null }>(c, "GET", `/contacts/search/duplicate?locationId=${c.locationId}&number=${encodeURIComponent(phone)}`);
  const cid = dup.contact?.id;
  if (!cid) return { ok: false, why: "SKIP: not in GoHighLevel" };
  const ct = await getContact(c, cid);
  const { unsafe } = await import("./agentlive");
  const stop = await unsafe(env, ct);
  if (stop) return { ok: false, why: `SKIP: ${stop}` };
  await sendSms(c, cid, text);
  await sb(env, "POST", "messages", { account: a, contact_id: cid, direction: "outbound", body: text, status: "sent", sent_at: new Date().toISOString(), campaign: "otw", segment: `otw:${d.visitId}`, contact_name: d.client, phone_e164: phone }, "return=minimal");
  return { ok: true, why: "" };
}
