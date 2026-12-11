// The morning crew sheet (Roheeni, 2026-12-11): each crew lead gets the day's stops by text at 6:30am Pacific.
// Dunzo Gutters goes to Samuel. Santa's Lights no longer gets one (2026-12-11): Tyler gets the evening load text instead (src/lightsload.ts). It is read from Jobber that morning, so it is whatever is on
// the calendar then, in order: the time, the customer, the address, the work, the notes the crew should know (job and
// visit instructions, and the app's scheduling notes on the client: gate codes, dogs, things to be careful of) and the
// customer's phone, with a Google Maps link for the whole route from the shop.
// CREW_SHEET: off (the default; switched off by the owner 2026-12-11, the crew have the Jobber app), preview (built, sends nothing) or on (texted to the leads).
// It goes only to the team, never to a customer.
import type { Env, Account } from "./types";
import { sb } from "./db";
import { gql } from "./jobber";
import { addTags, credsFor, sendSms, upsertByPhone } from "./ghl";
import { normalizePhone } from "./safety";

const TZ = "America/Los_Angeles";
const E = (env: Env) => env as unknown as Record<string, string | undefined>;
const SHOP = "11440 Sunrise Gold Cir, Rancho Cordova, CA";
const NAME: Record<Account, string> = { dunzo: "Dunzo Gutters", lights: "Santa's Lights" };
const MARKETING = /fair deal|financing|every christmas|guarantee|warranty|why choose|^note|^disclaimer|how to know/i;
/** Client notes worth the crew's eyes: the app's scheduling notes, and anything about getting in or taking care. */
const CREW_NOTE = /scheduling notes|gate|code|lock|key|dog|cat|pet|tile|fragile|careful|ladder|park|driveway|side yard|backyard|knock|ring|call (when|before|on)|text (when|before|on)|don'?t|do not|avoid|solar|skylight/i;

/** Which companies get the morning sheet. Santa's Lights does not (owner via Roheeni, 2026-12-11): the boys have the Jobber
 *  app, so Tyler gets the evening load text from src/lightsload.ts instead. How Dunzo's should work is still to be decided. */
export const SHEET_ACCOUNTS: Account[] = ["dunzo"];
export const sheetMode = (env: Env): "off" | "preview" | "on" => { const m = (E(env).CREW_SHEET ?? "off").trim(); return m === "on" || m === "preview" ? m : "off"; };
export const sheetAt = (env: Env) => { const m = /^(\d{1,2}):(\d{2})$/.exec((E(env).CREW_SHEET_AT ?? "").trim()); const v = m ? Number(m[1]) * 60 + Number(m[2]) : 6 * 60 + 30; return v >= 4 * 60 && v <= 9 * 60 ? v : 6 * 60 + 30; };
export const leadOf = (env: Env, a: Account) => ((a === "dunzo" ? E(env).CREW_LEAD_DUNZO : E(env).CREW_LEAD_LIGHTS) ?? "").trim() || (a === "dunzo" ? "Samuel Wooten" : "Tyler Pepper");
const phoneSetting = (env: Env, a: Account) => normalizePhone((a === "dunzo" ? E(env).CREW_PHONE_DUNZO : E(env).CREW_PHONE_LIGHTS) ?? "");

export type SVisit = { startAt: string | null; endAt: string | null; allDay: boolean; isComplete: boolean; title: string | null; instructions: string | null;
  assignedUsers: { nodes: { name: { full: string } }[] }; client: { id: string; name: string; phones: { number: string; primary: boolean }[] } | null;
  property: { address: { street1: string | null; city: string | null; postalCode: string | null } } | null; job: { jobNumber: number; title: string | null; instructions: string | null } | null; lineItems: { nodes: { name: string }[] } };
export type SStop = { time: string; startMin: number; min: number; client: string; address: string; work: string; job: number | null; notes: string[]; phone: string; crew: string[] };
export type Sheet = { account: Account; date: string; lead: string; stops: SStop[]; text: string[]; maps: string[]; other: number };

// ---------- Pacific time ----------
export const pDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
const pMin = (iso: string) => { const p = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "numeric", hour12: false }).formatToParts(new Date(iso)); return (Number(p.find((x) => x.type === "hour")?.value) % 24) * 60 + Number(p.find((x) => x.type === "minute")?.value); };
/** "-08:00" or "-07:00": Pacific's offset on that date at noon. Pure. */
export function pacOffset(date: string): string {
  const n = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "shortOffset" }).formatToParts(new Date(date + "T20:00:00Z")).find((x) => x.type === "timeZoneName")?.value ?? "GMT-8";
  const h = Number(/GMT([+-]\d+)/.exec(n)?.[1] ?? -8);
  return `${h < 0 ? "-" : "+"}${String(Math.abs(h)).padStart(2, "0")}:00`;
}
export const clock = (m: number) => { const h = Math.floor(m / 60), mm = m % 60; return `${((h + 11) % 12) + 1}:${String(mm).padStart(2, "0")}${h < 12 ? "am" : "pm"}`; };
const dayName = (date: string) => new Date(date + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });

// ---------- Building the sheet (pure) ----------
const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
/** The notes for one stop: visit and job instructions, then the client notes the crew should see. Pure. */
export function crewNotes(v: Pick<SVisit, "instructions" | "job">, clientNotes: string[]): string[] {
  const out: string[] = [];
  const add = (t: string) => { const c = clean(t); if (c && !out.some((x) => x.toLowerCase() === c.toLowerCase())) out.push(c.slice(0, 240)); };
  add(v.instructions ?? "");
  add(v.job?.instructions ?? "");
  for (const n of clientNotes) {
    if (/^scheduling notes/i.test(n.trim())) { n.split("\n").slice(1).forEach((l) => add(l.replace(/^\s*[-•]\s*/, ""))); continue; }
    if (CREW_NOTE.test(n) && n.length <= 400) add(n);
  }
  return out.slice(0, 6);
}
/** Google Maps links for the day, from the shop through every stop and back, at most 9 stops a link. Pure. */
export function mapsLinks(addresses: string[]): string[] {
  const out: string[] = [];
  // The short form (maps/dir/a/b/c) keeps the text small; the zip is enough for Google to find each street.
  const enc = (s: string) => encodeURIComponent(s.replace(/\//g, " ")).replace(/%20/g, "+").replace(/%2C/g, ",");
  for (let i = 0; i < addresses.length; i += 9) {
    const part = addresses.slice(i, i + 9);
    const pts = [i === 0 ? SHOP : addresses[i - 1], ...part, ...(i + 9 >= addresses.length ? [SHOP] : [])];
    out.push(`https://www.google.com/maps/dir/${pts.map(enc).join("/")}`);
  }
  return out;
}
/** "(916) 548-0282" from any US number. Pure. */
export const nicePhone = (raw: string) => { const d = raw.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, ""); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : raw.trim(); };
/** Street, city and zip, without repeating what the street line already has. Pure. */
export function addressOf(street: string, city: string, zip: string): string {
  const st = clean(street), lc = st.toLowerCase();
  return [st, ...(city && !lc.includes(city.toLowerCase()) ? [clean(city)] : []), ...(zip && !lc.includes(zip.slice(0, 5)) ? [clean(zip)] : [])].filter(Boolean).join(", ");
}
/** Is this visit the lead's: they are on it, or nobody is. Pure. */
export const forLead = (v: Pick<SVisit, "assignedUsers">, lead: string) => { const n = v.assignedUsers.nodes.map((x) => clean(x.name.full).toLowerCase()); return !n.length || n.includes(clean(lead).toLowerCase()); };

/** The sheet for one company on one day. Pure. */
export function buildSheet(a: Account, date: string, lead: string, visits: SVisit[], notesBy: Record<string, string[]>): Sheet {
  // A visit is on the day when it starts that day, or started earlier and runs into it (a job over several days).
  const onDay = (v: SVisit) => !!v.startAt && !v.isComplete && pDate(new Date(v.startAt)) <= date && pDate(new Date(v.endAt ?? v.startAt)) >= date;
  const mine = visits.filter((v) => onDay(v) && forLead(v, lead));
  const other = visits.filter(onDay).length - mine.length;
  const stops: SStop[] = mine.map((v) => {
    const cont = pDate(new Date(v.startAt!)) < date;
    const s = v.allDay || cont ? 0 : pMin(v.startAt!);
    const ad = v.property?.address;
    const items = v.lineItems.nodes.map((x) => clean(x.name)).filter((x) => x && !MARKETING.test(x));
    const work = clean(v.job?.title) || items.slice(0, 2).join(", ") || clean(v.title);
    const ph = v.client?.phones.find((p) => p.primary)?.number ?? v.client?.phones[0]?.number ?? "";
    // A visit over several days has no sensible length for one day, so none is shown.
    const len = v.endAt && !v.allDay ? Math.round((Date.parse(v.endAt) - Date.parse(v.startAt!)) / 60000) : 0;
    return { time: cont ? "Carries on" : v.allDay ? "All day" : clock(s), startMin: s, min: len > 0 && len <= 600 ? len : 0,
      client: clean(v.client?.name) || "Customer", address: addressOf(ad?.street1 ?? "", ad?.city ?? "", ad?.postalCode ?? ""), work, job: v.job?.jobNumber ?? null,
      notes: crewNotes(v, notesBy[v.client?.id ?? ""] ?? []), phone: ph ? nicePhone(ph) : "", crew: v.assignedUsers.nodes.map((x) => clean(x.name.full)) };
  }).sort((x, y) => x.startMin - y.startMin);
  const maps = mapsLinks(stops.map((s) => s.address).filter(Boolean));
  const first = lead.split(" ")[0];
  const head = `Morning ${first}, ${NAME[a]} for ${dayName(date)}: ${stops.length} stop${stops.length > 1 ? "s" : ""}, first at ${stops[0]?.time ?? ""}.`;
  const route = maps.map((m, k) => `${k ? "Route, part " + (k + 1) : "Route"}: ${m}`);
  const blocks = stops.map((s, i) => [`${i + 1}. ${s.time} ${s.client}${s.min ? ` (${s.min} min)` : ""}`, s.address, `${s.work}${s.job ? `, job ${s.job}` : ""}`,
    ...(s.notes.length ? [`Notes: ${s.notes.join("; ")}`] : []), ...(s.phone ? [`Phone: ${s.phone}`] : [])].join("\n"));
  return { account: a, date, lead, stops, maps, other, text: stops.length ? capTexts(chunk([head, ...route, ...blocks]), stops.length) : [] };
}
/** At most 6 texts: past that, the rest are on the dashboard. Pure. */
export function capTexts(texts: string[], stops: number, max = 6): string[] {
  if (texts.length <= max) return texts;
  const kept = texts.slice(0, max - 1);
  const shown = kept.join("\n\n").match(/^\d+\. /gm)?.length ?? 0;
  return [...kept, `And ${stops - shown} more stops: see Schedule plan, Crew sheet.`];
}
/** One part longer than `max` cut into pieces at "; " (then ", ", then a space), so nothing in it is dropped. Pure. */
export function split(p: string, max: number): string[] {
  if (p.length <= max) return [p];
  const out: string[] = [];
  let rest = p;
  while (rest.length > max) {
    const head = rest.slice(0, max);
    let at = -1, gap = 0;
    for (const sep of ["; ", ", ", " "]) { const i = head.lastIndexOf(sep); if (i > 0) { at = i; gap = sep.length; break; } }
    if (at < 0) { at = max; gap = 0; }
    out.push(rest.slice(0, at + (gap > 1 ? 1 : 0)).trim());
    rest = rest.slice(at + gap).trim();
  }
  if (rest) out.push(rest);
  return out;
}
/** Splits the sheet into texts of at most 1200 characters, never in the middle of a stop. Pure. */
export function chunk(parts: string[], max = 1200): string[] {
  const out: string[] = [];
  let cur = "";
  for (const p of parts.flatMap((x) => split(x, max))) {
    if (cur && cur.length + 2 + p.length > max) { out.push(cur); cur = p; } else cur = cur ? `${cur}\n\n${p}` : p;
  }
  if (cur) out.push(cur);
  return out;
}

// ---------- Reading Jobber ----------
const VBITS = "startAt endAt allDay isComplete title instructions assignedUsers(first: 6) { nodes { name { full } } } client { id name phones { number primary } } property { address { street1 city postalCode } } job { jobNumber title instructions } lineItems(first: 5) { nodes { name } }";
export async function readSheet(env: Env, a: Account, date: string): Promise<Sheet> {
  const off = pacOffset(date);
  const next = new Date(Date.parse(date + "T12:00:00Z") + 86_400_000).toISOString().slice(0, 10);
  const visits: SVisit[] = [];
  let after: string | null = null;
  for (let i = 0; i < 3; i++) {
    const d: { visits: { nodes: SVisit[]; pageInfo: { hasNextPage: boolean; endCursor: string } } } = await gql(env, a,
      `query($a: ISO8601DateTime!, $b: ISO8601DateTime!, $c: String) { visits(first: 40, after: $c, filter: { startAt: { after: $a, before: $b } }) { nodes { ${VBITS} } pageInfo { hasNextPage endCursor } } }`,
      { a: `${new Date(Date.parse(date + "T12:00:00Z") - 3 * 86_400_000).toISOString().slice(0, 10)}T00:00:00${off}`, b: `${next}T00:00:00${pacOffset(next)}`, c: after });
    visits.push(...d.visits.nodes);
    if (!d.visits.pageInfo.hasNextPage) break;
    after = d.visits.pageInfo.endCursor;
  }
  const lead = leadOf(env, a);
  const ids = [...new Set(visits.filter((v) => forLead(v, lead)).map((v) => v.client?.id).filter((x): x is string => !!x))].slice(0, 40);
  const notesBy: Record<string, string[]> = {};
  for (let i = 0; i < ids.length; i += 20) {
    const part = ids.slice(i, i + 20);
    const q = `query { ${part.map((id, k) => `c${k}: client(id: "${id.replace(/"/g, "")}") { notes(first: 15) { nodes { ... on ClientNote { message } } } }`).join(" ")} }`;
    const r = await gql<Record<string, { notes: { nodes: { message?: string | null }[] } } | null>>(env, a, q, {}).catch(() => ({} as Record<string, null>));
    part.forEach((id, k) => { notesBy[id] = (r[`c${k}`]?.notes.nodes ?? []).map((n) => n.message ?? "").filter(Boolean); });
  }
  return buildSheet(a, date, lead, visits, notesBy);
}

/** The lead's phone: the setting, or else their Jobber user's phone. */
async function leadPhone(env: Env, a: Account): Promise<string | null> {
  const set = phoneSetting(env, a);
  if (set) return set;
  const lead = leadOf(env, a).toLowerCase();
  const r = await gql<{ users: { nodes: { name: { full: string }; phone: { friendly: string } | null; status: string }[] } }>(env, a, "query { users(first: 50) { nodes { name { full } phone { friendly } status } } }");
  const u = r.users.nodes.find((x) => x.status === "ACTIVATED" && clean(x.name.full).toLowerCase() === lead && x.phone?.friendly);
  return u ? normalizePhone(u.phone!.friendly) : null;
}

// ---------- The morning run ----------
type Done = { at: string; sent: number; stops: number; to?: string; error?: string; mode?: string; sending?: boolean };
type Log = { date: string; done: Partial<Record<Account, Done>>; sheets?: Partial<Record<Account, Sheet>> };
async function loadLog(env: Env) {
  const [row] = await sb<{ id: number; body: Log }[]>(env, "GET", "library?kind=eq.crewsheet&company=eq.all&select=id,body&order=id.desc&limit=1");
  return row ?? null;
}
async function saveLog(env: Env, id: number | null, body: Log): Promise<number | null> {
  if (id) { await sb(env, "PATCH", `library?id=eq.${id}`, { body }, "return=minimal"); return id; }
  return (await sb<{ id: number }[]>(env, "POST", "library", { kind: "crewsheet", company: "all", body }, "return=representation"))[0]?.id ?? null;
}
export async function lastLog(env: Env): Promise<Log | null> { return (await loadLog(env))?.body ?? null; }

/** Sends one sheet to the lead. The lead's contact is tagged so no bot ever answers them. */
export async function sendSheet(env: Env, s: Sheet): Promise<{ sent: number; to: string; error?: string }> {
  return sendLeadTexts(env, s.account, s.text);
}
/** Texts the crew lead of a company (team only, never a customer). Also used by the Santa's Lights load text (src/lightsload.ts). */
export async function sendLeadTexts(env: Env, a: Account, texts: string[]): Promise<{ sent: number; to: string; error?: string }> {
  const to = await leadPhone(env, a);
  if (!to) throw new Error(`no phone for ${leadOf(env, a)}: add it in Settings`);
  const c = credsFor(env, a);
  const { contact } = await upsertByPhone(c, to);
  await addTags(c, contact.id, ["team", "bot-paused"]).catch(() => undefined);
  let sent = 0;
  try { for (const t of texts) { await sendSms(c, contact.id, t); sent++; } }
  catch (e) { return { sent, to: to.slice(-4), error: `${sent} of ${texts.length} texts went, then: ${(e as Error).message.slice(0, 120)}` }; }
  return { sent, to: to.slice(-4) };
}

/** One company a minute from 6:30am Pacific, once a day. True when it did something.
 *  The day is claimed in the log before anything is texted, so a run cut short never sends the sheet twice. */
export async function sheetTick(env: Env, now = Date.now()): Promise<boolean> {
  const mode = sheetMode(env);
  if (mode === "off") return false;
  const d = new Date(now);
  const date = pDate(d);
  const min = pMin(d.toISOString());
  if (min < sheetAt(env) || min >= 11 * 60) return false;
  const row = await loadLog(env);
  const log: Log = row?.body.date === date ? row.body : { date, done: {}, sheets: {} };
  // Done for the day, unless it was only a preview and the sheet has since been switched on.
  const a = SHEET_ACCOUNTS.find((x) => !log.done[x] || (mode === "on" && log.done[x]!.mode === "preview" && !log.done[x]!.error));
  if (!a) return false;
  const at = new Date(now).toISOString();
  let id: number | null = row?.id ?? null;
  try {
    const s = await readSheet(env, a, date);
    log.sheets = { ...(log.sheets ?? {}), [a]: s };
    if (mode === "on" && s.text.length) {
      log.done[a] = { at, sent: 0, stops: s.stops.length, mode, sending: true };
      id = await saveLog(env, id, log);
      const r = await sendSheet(env, s);
      log.done[a] = { at, sent: r.sent, stops: s.stops.length, to: r.to, mode, ...(r.error ? { error: r.error } : {}) };
      if (r.error) { const { alertTeam } = await import("./convo"); await alertTeam(env, `Crew sheet for ${NAME[a]}: ${r.error}`).catch(() => undefined); }
    } else log.done[a] = { at, sent: 0, stops: s.stops.length, mode };
  } catch (e) {
    const was = log.done[a];
    log.done[a] = { at, sent: was?.sent ?? 0, stops: was?.stops ?? 0, mode, error: (e as Error).message.slice(0, 200) };
    if (mode === "on") { const { alertTeam } = await import("./convo"); await alertTeam(env, `Crew sheet for ${NAME[a]} did not go: ${(e as Error).message.slice(0, 120)}`).catch(() => undefined); }
  }
  await saveLog(env, id, log);
  return true;
}
