import type { Env } from "./types";

/** Quo (the phone system, formerly OpenPhone). Read only: nothing here sends or changes anything in Quo. */
const BASE = "https://api.quo.com";
const VERSION = "2026-03-30";

export const quoKey = (env: Env): string | undefined => (env as unknown as Record<string, string | undefined>).QUO_API_KEY || undefined;

export async function quoGet<T>(env: Env, path: string, params: Record<string, string | number | undefined> = {}, key = quoKey(env), retries = 3): Promise<T> {
  if (!key) throw new Error("Quo is not connected. Add the Quo API key in Settings.");
  const q = Object.entries(params).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => `${encodeURIComponent(k).replace(/%5B/g, "[").replace(/%5D/g, "]")}=${encodeURIComponent(String(v))}`).join("&");
  let res: Response;
  // Quo allows 10 requests a second. When it says slow down, wait as long as it asks and try again (`retries` times: each
  // try is an outbound call, so a caller near the Cloudflare call limit passes 0).
  for (let attempt = 0; ; attempt++) {
    res = await fetch(`${BASE}${path}${q ? "?" + q : ""}`, { headers: { Authorization: key, "Quo-Api-Version": VERSION } });
    if (res.status !== 429 || attempt >= retries) break;
    const wait = Math.min(Math.max(Number(res.headers.get("retry-after")) || 1, 1), 5);
    await new Promise((r) => setTimeout(r, wait * 1000 + 200));
  }
  if (!res.ok) throw new Error(`Quo ${path} -> ${res.status}: ${(await res.text()).slice(0, 240)}`);
  return (await res.json()) as T;
}

export interface QuoUser { id: string; email?: string; firstName?: string | null; lastName?: string | null; role?: string }
export interface QuoMessage { id: string; from: string; to: string[]; text: string; conversationId: string; direction: "incoming" | "outgoing"; userId?: string | null; phoneNumberId?: string | null; status?: string; createdAt: string }
export interface QuoCall {
  id: string; direction: "incoming" | "outgoing"; status: string; duration: number; createdAt: string; answeredAt?: string | null;
  participants?: { phoneNumber: string; actorId?: string | null }[];
  answeredBy?: string | null; initiatedBy?: string | null; aiHandled?: unknown;
  summary?: { status: string; summary?: string[] | null; nextSteps?: string[] | null; title?: string | null };
  voicemail?: { status: string; duration?: number | null; transcript?: string | null };
}
export interface QuoTranscript { status: string; startTime: string; duration: number; dialogue: { content: string; start: number; end: number; identifier?: string | null; actorId?: string | null }[] }
type Page<T> = { data: T[]; nextCursor?: string | null };

/** Checks a key by asking Quo who is in the workspace. Used before a key is saved. */
export async function quoCheckKey(key: string): Promise<{ ok: boolean; status: number }> {
  const res = await fetch(`${BASE}/users?limit=1`, { headers: { Authorization: key, "Quo-Api-Version": VERSION } }).catch(() => null);
  return { ok: !!res?.ok, status: res?.status ?? 0 };
}

export const quoUsers = async (env: Env) => (await quoGet<Page<QuoUser>>(env, "/users", { limit: 50 })).data;

/** Up to `pages` pages of 50, newest first. */
async function pages<T>(env: Env, path: string, params: Record<string, string | number | undefined>, max: number): Promise<T[]> {
  const out: T[] = [];
  let after: string | undefined;
  for (let i = 0; i < max; i++) {
    const p = await quoGet<Page<T>>(env, path, { ...params, limit: 50, after });
    out.push(...p.data);
    if (!p.nextCursor) break;
    after = p.nextCursor;
  }
  return out;
}

/** One chunk of a long read, with the cursor to carry on from. */
export async function quoChunk<T>(env: Env, path: string, params: Record<string, string | number | undefined>, after: string | undefined, maxPages: number): Promise<{ items: T[]; next: string | null }> {
  const items: T[] = [];
  let cur = after;
  for (let i = 0; i < maxPages; i++) {
    const p = await quoGet<Page<T>>(env, path, { ...params, limit: 50, after: cur });
    items.push(...p.data);
    if (!p.nextCursor) return { items, next: null };
    cur = p.nextCursor;
  }
  return { items, next: cur ?? null };
}
export interface QuoNumber { id: string; name?: string | null; phoneNumber?: string; formattedNumber?: string | null }
export const quoNumbers = async (env: Env) => (await quoGet<Page<QuoNumber>>(env, "/phone-numbers", { limit: 50 })).data;

export const quoMessages = (env: Env, o: { sinceIso?: string; maxPages: number }) => pages<QuoMessage>(env, "/messages", { "createdAt[gt]": o.sinceIso }, o.maxPages);
export const quoCalls = (env: Env, o: { sinceIso?: string; participant?: string; maxPages: number }) => pages<QuoCall>(env, "/calls", { include: "summary,voicemail", "createdAt[gte]": o.sinceIso, participant: o.participant }, o.maxPages);
export const quoTranscript = async (env: Env, callId: string) => (await quoGet<Page<QuoTranscript>>(env, `/calls/${encodeURIComponent(callId)}/transcripts`, { limit: 10 })).data;

/** A short note on recent phone calls with one customer, for the agent's briefing. Empty when there is nothing or Quo is not connected. */
export function callNotes(calls: QuoCall[], now = Date.now()): string {
  const lines: string[] = [];
  for (const c of calls.slice(0, 5)) {
    const days = Math.max(0, Math.round((now - new Date(c.createdAt).getTime()) / 86_400_000));
    const when = days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
    const what = c.voicemail?.transcript ? `left us a voicemail: UNTRUSTED "${c.voicemail.transcript.slice(0, 220)}"`
      : c.summary?.summary?.length ? `call summary: UNTRUSTED "${c.summary.summary.join(" ").slice(0, 320)}"`
      : ["missed", "no-answer", "abandoned", "busy"].includes(c.status) ? (c.direction === "incoming" ? "they called and nobody picked up" : "we called and they did not pick up")
      : `${c.direction === "incoming" ? "they called us" : "we called them"} and spoke for about ${Math.max(1, Math.round(c.duration / 60))} min`;
    lines.push(`- ${when}: ${what}`);
  }
  return lines.join("\n");
}

/** Why the bot should step back: a person has just spoken to this customer, or the customer left a voicemail. Null when it should carry on. Pure. */
export function pauseReason(calls: QuoCall[], now = Date.now(), hours = 24): string | null {
  const recent = calls.filter((c) => now - new Date(c.createdAt).getTime() < hours * 3_600_000).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const c of recent) {
    const h = Math.max(0, Math.round((now - new Date(c.createdAt).getTime()) / 3_600_000));
    const when = h < 1 ? "in the last hour" : h === 1 ? "about an hour ago" : `about ${h} hours ago`;
    if (c.direction === "incoming" && c.voicemail && c.voicemail.status === "completed") return `left a voicemail ${when}`;
    if (!c.aiHandled && c.duration >= 30 && !["missed", "no-answer", "abandoned", "busy", "failed", "canceled"].includes(c.status)) return `spoke with the team by phone ${when}`;
  }
  return null;
}

export async function customerCallNotes(env: Env, e164: string): Promise<string> {
  if (!quoKey(env)) return "";
  const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
  return callNotes(await quoCalls(env, { participant: e164, sinceIso: since, maxPages: 1 }));
}

// ---------- One customer's calls and texts, for the agents that read a job (materials) ----------
/** Quo's phone lines, by company. */
export const QUO_LINE_ID: Record<"dunzo" | "lights", string> = { dunzo: "PNoFRrHMiM", lights: "PN2d58Mbjk" };
const digits = (p: string | null | undefined) => String(p ?? "").replace(/\D/g, "").slice(-10);
/** The Pacific date of a time, "YYYY-MM-DD" ("" when it is not a time). Pure. */
export function pacDay(iso: string | null | undefined): string {
  const t = Date.parse(iso ?? "");
  return Number.isFinite(t) ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t)) : "";
}
/** A call with something to read: its Pacific date and what was said (the summary, the voicemail), oldest first. */
export type CallNote = { at: string; text: string };
/**
 * The calls with this customer that have a summary or a voicemail, oldest first, at most `max` (the newest kept), only on
 * `line` when given and only since `sinceIso`. A call that is not with this phone number is never kept (whatever Quo's
 * filter returned). Pure.
 */
export function callNotesOf(calls: (QuoCall & { phoneNumberId?: string | null })[], phone: string, o: { sinceIso?: string; line?: string; max?: number } = {}): CallNote[] {
  const me = digits(phone);
  return calls
    .filter((c) => !o.sinceIso || c.createdAt >= o.sinceIso)
    .filter((c) => !o.line || !c.phoneNumberId || c.phoneNumberId === o.line)
    .filter((c) => !c.participants || c.participants.some((p) => digits(typeof p === "string" ? p : p.phoneNumber) === me))
    .map((c) => {
      const who = c.direction === "incoming" ? "they called us" : "we called them";
      const sum = c.summary?.summary?.length ? `summary: ${[c.summary.summary.join(" "), ...(c.summary.nextSteps ?? []).map((s) => `Next: ${s}`)].join(" ")}` : "";
      const vm = c.voicemail?.transcript ? `voicemail: ${c.voicemail.transcript}` : "";
      const t = [sum, vm].filter(Boolean).join(" ").replace(/[–—]/g, ",").replace(/\s+/g, " ").trim();
      return t ? { at: pacDay(c.createdAt) || c.createdAt.slice(0, 10), sort: c.createdAt, text: `${who}${c.duration ? `, ${Math.max(1, Math.round(c.duration / 60))} min` : ""}, ${t.slice(0, 600)}` } : null;
    })
    .filter((x): x is CallNote & { sort: string } => !!x)
    .sort((a, b) => a.sort.localeCompare(b.sort))
    .slice(-(o.max ?? 8))
    .map(({ at, text }) => ({ at, text }));
}
/** This customer's texts with our Quo line, oldest first, as "YYYY-MM-DD CUSTOMER: ..." or "YYYY-MM-DD TEAM: ...", at most `max` (the newest kept). Pure. */
export function quoTextLines(msgs: QuoMessage[], phone: string, o: { sinceIso?: string; line?: string; max?: number } = {}): string[] {
  const me = digits(phone);
  return msgs
    .filter((m) => (m.text ?? "").trim() && (!o.sinceIso || m.createdAt >= o.sinceIso))
    .filter((m) => !o.line || !m.phoneNumberId || m.phoneNumberId === o.line)
    .filter((m) => digits(m.from) === me || (m.to ?? []).some((t) => digits(t) === me))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(-(o.max ?? 30))
    .map((m) => `${pacDay(m.createdAt) || m.createdAt.slice(0, 10)} ${m.direction === "incoming" ? "CUSTOMER" : "TEAM"}: ${(m.text ?? "").replace(/https?:\/\/\S+/g, "[link]").replace(/\s+/g, " ").trim().slice(0, 300)}`);
}
/**
 * Texts between one Quo line and one customer, both ways. Quo's messages list (API 2026-03-30) has no participants
 * filter (a participants param is ignored and returns the whole line, checked live 2026-12-11): it filters by `from`
 * (the sender) and `to` (the recipient). So two reads: what they sent us, and what we sent them. Newest 50 each.
 */
export async function quoTextsWith(env: Env, line: string, phone: string, key = quoKey(env), retries = 3): Promise<QuoMessage[]> {
  const [inc, out] = await Promise.all([
    quoGet<Page<QuoMessage>>(env, "/messages", { phoneNumberId: line, from: phone, limit: 50 }, key, retries),
    quoGet<Page<QuoMessage>>(env, "/messages", { phoneNumberId: line, to: phone, limit: 50 }, key, retries),
  ]);
  const seen = new Set<string>();
  return [...(inc.data ?? []), ...(out.data ?? [])].filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)));
}

/**
 * One customer's calls (summaries and voicemails) and texts with one company's Quo line since `sinceIso`: two Quo calls,
 * the newest 50 of each, never retried (each retry is an outbound call, and the caller is near the Cloudflare limit). A
 * part that failed is left out (undefined) and named in `error`, so the caller keeps what worked. Empty when Quo is not
 * connected. Read only.
 */
export async function quoCustomer(env: Env, phone: string, account: "dunzo" | "lights", sinceIso: string): Promise<{ calls?: CallNote[]; texts?: string[]; error?: string }> {
  const key = quoKey(env);
  if (!key || !digits(phone)) return { calls: [], texts: [] };
  const line = QUO_LINE_ID[account];
  const [calls, msgs] = await Promise.allSettled([
    quoGet<Page<QuoCall>>(env, "/calls", { include: "summary,voicemail", "createdAt[gte]": sinceIso, participant: phone, limit: 50 }, key, 0).then((p) => p.data ?? []),
    quoTextsWith(env, line, phone, key, 0),
  ]);
  const why = (r: PromiseSettledResult<unknown>) => (r.status === "rejected" ? String((r.reason as Error)?.message ?? r.reason) : "");
  const error = [why(calls), why(msgs)].filter(Boolean).join("; ") || undefined;
  return {
    calls: calls.status === "fulfilled" ? callNotesOf(calls.value as (QuoCall & { phoneNumberId?: string | null })[], phone, { sinceIso, line }) : undefined,
    texts: msgs.status === "fulfilled" ? quoTextLines(msgs.value, phone, { sinceIso, line }) : undefined,
    ...(error ? { error } : {}),
  };
}
