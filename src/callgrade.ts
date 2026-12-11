import { runAgent } from "./agents";
import { sb, sbAll } from "./db";
import { BASICS, DIFFERENCE, FINISH, LIGHTS_GENERAL, LINES, PLAYBOOK, cardById, type PlayCard } from "./callplaybook";
import { quoCalls, quoKey, quoNumbers, quoTranscript, quoUsers, type QuoCall, type QuoTranscript } from "./quo";
import type { Env } from "./types";

/**
 * The sales manager's call grades (owner, 2026-12-04). Every phone call in Quo, in and out, is written down. A sales call
 * is graded against the Service Discovery Playbook: what was expected, what happened, how it ended. A missed call is
 * tracked until somebody calls back. Read only: nothing here calls, texts or changes anything in Quo.
 */
export type Rating = "hit" | "partial" | "miss" | "na";
export interface Marks {
  basics: { name: boolean; address: boolean; phone: boolean };
  asked: boolean[];
  listen: { rating: Rating; note?: string };
  recommend: { rating: Rating; note?: string };
  offer: { rating: Rating; note?: string };
  difference: boolean;
  never: { broken: boolean; what?: string };
  finish: { important: boolean; when: boolean; nextStep: boolean };
}
export interface Step { key: string; label: string; expected: string; actual: string; result: Rating; points: number; of: number }

const val = (r: Rating) => (r === "hit" ? 1 : r === "partial" ? 0.5 : 0);
const frac = (n: number, of: number): Rating => (of === 0 ? "na" : n >= of ? "hit" : n === 0 ? "miss" : "partial");
export const letter = (score: number) => (score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 60 ? "D" : "F");

/** The scorecard for one call: each part of the playbook, what was expected, what happened and the points. Pure. */
export function scoreCall(card: PlayCard, m: Marks): { score: number; grade: string; steps: Step[] } {
  const steps: Step[] = [];
  const add = (key: string, label: string, expected: string, actual: string, result: Rating, of: number, share = val(result)) =>
    steps.push({ key, label, expected, actual, result, points: result === "na" ? 0 : Math.round(of * share * 10) / 10, of: result === "na" ? 0 : of });
  const b = [m.basics.name, m.basics.address, m.basics.phone];
  const got = ["name", "address", "phone"].filter((_, i) => b[i]);
  add("basics", "Name, address, phone", BASICS, got.length === 3 ? "Got all three." : got.length ? `Got ${got.join(" and ")}. Missed ${["name", "address", "phone"].filter((_, i) => !b[i]).join(" and ")}.` : "None of the three were taken.", frac(got.length, 3), 10, got.length / 3);
  const asked = card.ask.map((_, i) => !!m.asked[i]);
  const n = asked.filter(Boolean).length;
  if (card.ask.length) add("ask", `Questions ${n}/${card.ask.length}`, card.ask.map((q, i) => `${i + 1}. ${q}`).join("\n"), card.ask.map((q, i) => `${asked[i] ? "✓" : "✗"} ${q}`).join("\n"), frac(n, card.ask.length), 30, card.ask.length ? n / card.ask.length : 0);
  if (card.listen.length) add("listen", "Listened and followed up", card.listen.map((l) => `If they say "${l.say}": ask "${l.ask}" Then: ${l.then}`).join("\n"), m.listen.note || (m.listen.rating === "na" ? "Nothing came up that needed a follow up." : ""), m.listen.rating, 10);
  add("recommend", "Gave options, let them choose", card.recommend.join("\n"), m.recommend.note || "", m.recommend.rating, 15);
  if (card.offer) add("offer", "Always offer", card.offer, m.offer.note || "", m.offer.rating === "na" ? "miss" : m.offer.rating, 5);
  if (card.id !== "SL") add("difference", "Report Card line", DIFFERENCE, m.difference ? "Said it." : "Not said.", m.difference ? "hit" : "miss", 10);
  if (card.never) add("never", "No bad promises", "Never promise: " + card.never, m.never.broken ? "Promised something the playbook says never to: " + (m.never.what || "see the call") : "Nothing promised that should not be.", m.never.broken ? "miss" : "hit", 10);
  const f = FINISH.map((x) => !!m.finish[x.key]);
  add("finish", "Finished strong", FINISH.map((x) => x.text).join("\n"), FINISH.map((x, i) => `${f[i] ? "✓" : "✗"} ${x.text}`).join("\n"), frac(f.filter(Boolean).length, 3), 10, f.filter(Boolean).length / 3);
  const of = steps.reduce((t, s) => t + s.of, 0), pts = steps.reduce((t, s) => t + s.points, 0);
  const score = of ? Math.round((pts / of) * 100) : 0;
  return { score, grade: letter(score), steps };
}

export const OUTCOMES = ["Booked", "Quote to send", "Photos requested", "Call back promised", "Not interested", "No clear next step", "Other"] as const;

function system(): string {
  return [
    "You are the sales manager for Dunzo Gutters, a home exterior service company in Sacramento. You review one recorded phone call and mark it against the company's Service Discovery Playbook. You are fair and exact: you mark only what is in the transcript.",
    "",
    "FIRST decide what kind of call it is.",
    '- "sales": someone is asking about, or being called back about, a service they might buy (a new enquiry, a quote, a lead being followed up). Only these are marked against the playbook.',
    '- "customer": an existing job or customer matter: scheduling, access, payment, a complaint, a crew question.',
    '- "other": a vendor, a wrong number, spam, staff talking to each other, a personal call, or a voicemail greeting with nobody talking.',
    'Also say which company it is about: "dunzo" (gutters, roof, solar panels, windows, pressure washing, bird proofing), "lights" (Santa\'s Lights: Christmas and holiday lighting) or "unknown". Santa\'s Lights has no playbook card yet: for a Santa\'s Lights sales call give card "SL" and fill in only basics, recommend and finish.',
    "",
    "THE PLAYBOOK. For a Dunzo sales call pick the one card that fits the main service discussed.",
    ...PLAYBOOK.map((c) => [`CARD ${c.id}: ${c.title}`, `Questions: ${c.ask.map((q, i) => `(${i + 1}) ${q}`).join(" ")}`, `Listen: ${c.listen.map((l) => `if "${l.say}" ask "${l.ask}" then ${l.then}`).join("; ")}`, `Recommend, giving options and letting them choose: ${c.recommend.join(" / ")}`, `Always offer: ${c.offer ?? "nothing extra"}`, `Never promise: ${c.never}`].join("\n")),
    "",
    "ON EVERY SALES CALL the team member should also:",
    `- ${BASICS}`,
    `- Say the Gutter Health Report Card line: "${DIFFERENCE}" (the idea in their own words counts).`,
    `- Finish strong: ${FINISH.map((f) => f.text).join(" / ")}`,
    "",
    "HOW TO MARK:",
    "- A question counts as asked when the team member asked it in any wording, or the customer had already clearly answered it and the team member picked up on it. It does not count when the topic never came up.",
    "- basics: true for each of name, address and phone that the team member took or confirmed on the call. On a call back to a known lead, confirming counts.",
    '- listen: "hit" when the team member followed up on what the customer raised the way the card says, "partial" when some was followed up, "miss" when the customer raised something on the card and it was ignored, "na" when nothing on the card\'s list came up.',
    '- recommend: "hit" when options were given and the customer was asked to choose, "partial" when only one thing was put forward or a price was given with no options, "miss" when nothing was recommended.',
    '- offer: "hit" when the card\'s always offer was made, "miss" when it was not, "na" when the card has none.',
    "- never.broken: true only when the team member clearly promised something the card says never to promise. Say what.",
    "- Notes are one short plain sentence each, saying what happened on this call. No names of team members in notes.",
    `- outcome is one of: ${OUTCOMES.join(", ")}.`,
    "- The transcript is machine made and may have wrong words. Do not mark someone down for a transcription error.",
    "",
    'OUTPUT one JSON object and nothing else: {"kind": "sales|customer|other", "about": "dunzo|lights|unknown", "card": "01".."09", "SL" or null, "customer": "the customer\'s name if said, else null", "basics": {"name": bool, "address": bool, "phone": bool}, "asked": [one bool per question on the chosen card, in order], "listen": {"rating": "hit|partial|miss|na", "note": ""}, "recommend": {"rating": "hit|partial|miss", "note": ""}, "offer": {"rating": "hit|miss|na", "note": ""}, "difference": bool, "never": {"broken": bool, "what": ""}, "finish": {"important": bool, "when": bool, "nextStep": bool}, "outcome": "", "outcomeNote": "one sentence: how the call ended and what happens next", "summary": "two sentences: what the customer wanted and what happened", "best": "the one thing done well, one sentence", "fix": "the one thing to do differently next time, one sentence", "moment": "a short quote from the call where it went wrong, or empty"}',
    'For kind "customer" or "other", fill kind, about, customer, outcome, outcomeNote and summary, and leave the rest out.',
  ].join("\n");
}

export function parseJson(raw: string): Record<string, unknown> | null {
  const a = raw.indexOf("{"), b = raw.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { const x = JSON.parse(raw.slice(a, b + 1)); return x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null; } catch { return null; }
}
const rating = (x: unknown, allowNa = true): Rating => (x === "hit" || x === "partial" || x === "miss" || (allowNa && x === "na") ? (x as Rating) : "miss");
const str = (x: unknown, max = 400) => (typeof x === "string" ? x.trim().slice(0, max) : "");
/** The agent's answer, tidied into marks. Anything missing counts as not done. Pure. */
export function cleanMarks(o: Record<string, unknown>): Marks {
  const g = (k: string) => (o[k] && typeof o[k] === "object" ? (o[k] as Record<string, unknown>) : {});
  return {
    basics: { name: g("basics").name === true, address: g("basics").address === true, phone: g("basics").phone === true },
    asked: Array.isArray(o.asked) ? o.asked.map((x) => x === true) : [],
    listen: { rating: rating(g("listen").rating), note: str(g("listen").note) },
    recommend: { rating: rating(g("recommend").rating, false), note: str(g("recommend").note) },
    offer: { rating: rating(g("offer").rating), note: str(g("offer").note) },
    difference: o.difference === true,
    never: { broken: g("never").broken === true, what: str(g("never").what) },
    finish: { important: g("finish").important === true, when: g("finish").when === true, nextStep: g("finish").nextStep === true },
  };
}

const NOT_ANSWERED = ["missed", "no-answer", "abandoned", "busy", "failed", "canceled"];
/** What happened on the line, before anyone reads the words. Pure. */
export function callStatus(c: QuoCall): "talked" | "short" | "missed" | "voicemail" | "noanswer" | "ai" {
  if (c.aiHandled) return "ai";
  const answered = !NOT_ANSWERED.includes(c.status) && (c.direction === "outgoing" || !!c.answeredAt || c.duration >= 45);
  if (c.direction === "incoming" && (!answered || (c.voicemail && c.voicemail.status === "completed" && !c.answeredAt))) return c.voicemail?.transcript || c.voicemail?.status === "completed" ? "voicemail" : "missed";
  if (c.direction === "outgoing" && (NOT_ANSWERED.includes(c.status) || c.duration < 20)) return "noanswer";
  return c.duration >= 45 ? "talked" : "short";
}

export interface CallRow {
  id: string; at: string; day: string; direction: string; status: string; duration: number; phone: string | null; who: string | null; line: string | null;
  graded: boolean; score: number | null; grade: string | null; card: string | null; about: string | null; body: Record<string, unknown>;
}
const pacificDay = (iso: string | number) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const digits = (s: string) => s.replace(/\D/g, "").slice(-10);

type State = { floor: string; numbers: Record<string, { name: string; phone: string }>; users: Record<string, string>; loadedAt: number };
async function getState(env: Env, now: number): Promise<{ id: number | null; s: State }> {
  const rows = await sb<{ id: number; body: State }[]>(env, "GET", "library?kind=eq.callgrade&select=id,body&order=id.desc&limit=1");
  if (rows[0]) return { id: rows[0].id, s: rows[0].body };
  // Starts from the beginning of today in Sacramento.
  const day = pacificDay(now);
  return { id: null, s: { floor: new Date(Date.parse(day + "T08:00:00Z")).toISOString(), numbers: {}, users: {}, loadedAt: 0 } };
}
async function putState(env: Env, id: number | null, s: State): Promise<void> {
  if (id) await sb(env, "PATCH", `library?id=eq.${id}`, { body: s }, "return=minimal");
  else await sb(env, "POST", "library", { company: "all", kind: "callgrade", body: s }, "return=minimal");
}

function baseRow(c: QuoCall, s: State): CallRow {
  const ours = new Set(Object.values(s.numbers).map((n) => digits(n.phone)));
  const parts = (c.participants ?? []).map((p) => (typeof p === "string" ? p : p.phoneNumber)).filter(Boolean) as string[];
  const phone = parts.find((p) => !ours.has(digits(p))) ?? null;
  const user = c.direction === "incoming" ? c.answeredBy : c.initiatedBy ?? (c as unknown as { actorId?: string }).actorId;
  const lineId = (c as unknown as { phoneNumberId?: string }).phoneNumberId ?? "";
  return {
    id: c.id, at: c.createdAt, day: pacificDay(c.createdAt), direction: c.direction, status: callStatus(c), duration: Math.round(c.duration ?? 0), phone,
    who: (user && s.users[user]) || null, line: s.numbers[lineId] ? [s.numbers[lineId].name, s.numbers[lineId].phone].filter(Boolean).join(" ") : null, graded: false, score: null, grade: null, card: null, about: null,
    body: { ...(c.voicemail?.transcript ? { voicemail: c.voicemail.transcript.slice(0, 600) } : {}), ...(c.summary?.summary?.length ? { quoSummary: c.summary.summary.join(" ").slice(0, 600) } : {}) },
  };
}

function transcriptText(parts: QuoTranscript[], users: Record<string, string>, max = 14000): string {
  return parts.flatMap((p) => p.dialogue ?? []).map((d) => `${d.actorId ? `TEAM (${users[d.actorId] ?? "team member"})` : "CUSTOMER"}: ${d.content.replace(/\s+/g, " ")}`).join("\n").slice(0, max);
}

/** Reads one call's words and marks it. Returns the row to save. */
export async function gradeOne(env: Env, row: CallRow, text: string): Promise<CallRow> {
  const raw = await runAgent(env, { name: "coach", system: system(), cachePrefix: system(), maxTokens: 2500, model: env.BOT_MODEL }, [{ role: "user", content: `PHONE CALL (${row.direction === "incoming" ? "the customer called in" : "the team called out"}, ${Math.max(1, Math.round(row.duration / 60))} min${row.line ? `, on the company line "${row.line}"` : ""})\n\n${text}` }]);
  const o = parseJson(raw);
  if (!o) return { ...row, body: { ...row.body, note: "The call could not be marked: the reviewer's answer was not readable." } };
  const kind = o.kind === "sales" || o.kind === "customer" || o.kind === "other" ? o.kind : "other";
  const about = o.about === "dunzo" || o.about === "lights" ? o.about : "unknown";
  const common = { kind, customer: str(o.customer, 80) || null, outcome: (OUTCOMES as readonly string[]).includes(String(o.outcome)) ? String(o.outcome) : "Other", outcomeNote: str(o.outcomeNote), summary: str(o.summary, 600) };
  const card = kind !== "sales" ? null : about === "lights" ? LIGHTS_GENERAL : cardById(typeof o.card === "string" ? o.card.replace(/\D/g, "").padStart(2, "0") : null);
  if (!card) return { ...row, about, body: { ...row.body, ...common } };
  const sc = scoreCall(card, cleanMarks(o));
  return { ...row, about, graded: true, score: sc.score, grade: sc.grade, card: card.id, body: { ...row.body, ...common, cardTitle: card.title, steps: sc.steps, best: str(o.best), fix: str(o.fix), moment: str(o.moment, 300) } };
}

/** One step of the watch. Writes down new calls; marks one talked call a run. Null when there was nothing to do. */
export async function gradeCallsNext(env: Env, now = Date.now()): Promise<Record<string, unknown> | null> {
  if (!quoKey(env)) return null;
  const st = await getState(env, now);
  const s = st.s;
  if (now - (s.loadedAt ?? 0) > 86400_000 || !Object.keys(s.numbers).length) {
    const [nums, users] = await Promise.all([quoNumbers(env), quoUsers(env)]);
    s.numbers = Object.fromEntries(nums.map((n) => [n.id, { name: n.name ?? n.formattedNumber ?? "", phone: n.phoneNumber ?? "" }]));
    s.users = Object.fromEntries(users.map((u) => [u.id, [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email || "Team"]));
    s.loadedAt = now;
    await putState(env, st.id, s);
  }
  const since = new Date(Math.max(Date.parse(s.floor), now - 36 * 3600_000)).toISOString();
  const calls = await quoCalls(env, { sinceIso: since, maxPages: 3 });
  const have = new Set((await sbAll<{ id: string }>(env, `call_grades?at=gte.${encodeURIComponent(since)}&select=id`)).map((r) => r.id));
  // A call is left for a few minutes after it ends, so Quo has time to write its transcript.
  const settled = calls.filter((c) => !have.has(c.id) && Date.parse(c.createdAt) + (c.duration ?? 0) * 1000 + 6 * 60_000 < now).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (!settled.length) return null;
  const rows = settled.map((c) => baseRow(c, s));
  const quick = rows.filter((r) => r.status !== "talked");
  if (quick.length) await sb(env, "POST", "call_grades?on_conflict=id", quick, "resolution=ignore-duplicates,return=minimal");
  for (const r of rows.filter((x) => x.status === "talked")) {
    const text = transcriptText(await quoTranscript(env, r.id).catch(() => []), s.users);
    if (text.length < 80) {
      if (now - Date.parse(r.at) < 2 * 3600_000) continue; // Quo may still be writing it
      await sb(env, "POST", "call_grades?on_conflict=id", [{ ...r, body: { ...r.body, note: "Quo has no transcript for this call, so it could not be marked." } }], "resolution=ignore-duplicates,return=minimal");
      continue;
    }
    const done = await gradeOne(env, r, text);
    await sb(env, "POST", "call_grades?on_conflict=id", [done], "resolution=ignore-duplicates,return=minimal");
    return { noted: quick.length, graded: done.id, grade: done.grade, kind: done.body.kind };
  }
  return quick.length ? { noted: quick.length } : null;
}

/** Which company a call belongs to: what was talked about when it was marked, otherwise the phone line it came in on. Pure. */
export function companyOf(r: Pick<CallRow, "about" | "line">): "dunzo" | "lights" | "unknown" {
  if (r.about === "dunzo" || r.about === "lights") return r.about;
  return LINES[digits(r.line ?? "")] ?? "unknown";
}

/** Fills in the phone line on calls written down before it was kept, and marks again any sales call left unmarked. A few a run. */
export async function tidyCalls(env: Env, now = Date.now()): Promise<Record<string, unknown>> {
  const st = await getState(env, now);
  const calls = await quoCalls(env, { sinceIso: new Date(Math.max(Date.parse(st.s.floor), now - 36 * 3600_000)).toISOString(), maxPages: 3 });
  const rows = await sbAll<CallRow>(env, `call_grades?at=gte.${encodeURIComponent(st.s.floor)}&select=*`);
  let relined = 0, remarked = 0;
  for (const r of rows) {
    const c = calls.find((x) => x.id === r.id);
    if (!c) continue;
    const fresh = baseRow(c, st.s);
    const stale = r.status === "talked" && !r.graded && r.body.kind === "sales" && remarked < 3;
    if (stale) {
      const text = transcriptText(await quoTranscript(env, r.id).catch(() => []), st.s.users);
      if (text.length >= 80) { const done = await gradeOne(env, fresh, text); await sb(env, "PATCH", `call_grades?id=eq.${encodeURIComponent(r.id)}`, { who: done.who, line: done.line, graded: done.graded, score: done.score, grade: done.grade, card: done.card, about: done.about, body: done.body }, "return=minimal"); remarked++; continue; }
    }
    if (fresh.line !== r.line || fresh.who !== r.who) { await sb(env, "PATCH", `call_grades?id=eq.${encodeURIComponent(r.id)}`, { line: fresh.line, who: fresh.who }, "return=minimal"); relined++; }
  }
  return { rows: rows.length, relined, remarked };
}

export interface Returned { at: string; minutes: number; how: string; who: string | null }
/** For a missed call: the first time after it that the two sides spoke or the team rang back. Pure. */
export function returnedCall(missed: Pick<CallRow, "at" | "phone">, later: Pick<CallRow, "at" | "phone" | "direction" | "status" | "who">[]): Returned | null {
  if (!missed.phone) return null;
  const p = digits(missed.phone);
  const hit = later.filter((c) => c.phone && digits(c.phone) === p && c.at > missed.at && (c.direction === "outgoing" || c.status === "talked" || c.status === "short")).sort((a, b) => a.at.localeCompare(b.at))[0];
  if (!hit) return null;
  return { at: hit.at, minutes: Math.round((Date.parse(hit.at) - Date.parse(missed.at)) / 60_000), how: hit.direction === "outgoing" ? (hit.status === "noanswer" ? "Team rang back, no answer" : "Team rang back") : "They rang again and got through", who: hit.who };
}

/** Everything for one day's page: each call, the missed ones with whether they were returned, and the totals. */
export async function callDay(env: Env, day?: string, co: string = "all", now = Date.now()): Promise<Record<string, unknown>> {
  const mine = (r: Pick<CallRow, "about" | "line">) => (co !== "dunzo" && co !== "lights") || companyOf(r) === co;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(day ?? "") ? (day as string) : pacificDay(now);
  const rows = (await sbAll<CallRow>(env, `call_grades?day=eq.${d}&select=*&order=at.asc`)).filter(mine);
  const from = rows[0]?.at;
  const later = from ? await sbAll<CallRow>(env, `call_grades?at=gte.${encodeURIComponent(from)}&select=at,phone,direction,status,who&order=at.asc`) : [];
  // A call Quo's AI answered was not answered by a person, so it is tracked for a call back like a missed one.
  const unanswered = (r: CallRow) => r.direction === "incoming" && (r.status === "missed" || r.status === "voicemail" || r.status === "ai");
  const calls = rows.map((r) => ({ ...r, company: companyOf(r), returned: unanswered(r) ? returnedCall(r, later) : undefined }));
  const graded = calls.filter((c) => c.graded);
  const missed = calls.filter(unanswered);
  const avg = graded.length ? Math.round(graded.reduce((t, c) => t + (c.score ?? 0), 0) / graded.length) : null;
  // The last seven days: who is doing what, and the part of the playbook that is skipped most.
  const weekFrom = new Date(Date.parse(d + "T12:00:00Z") - 6 * 86400_000).toISOString().slice(0, 10);
  const week = (await sbAll<Pick<CallRow, "who" | "score" | "body" | "day" | "about" | "line">>(env, `call_grades?graded=is.true&day=gte.${weekFrom}&day=lte.${d}&select=who,score,body,day,about,line`)).filter(mine);
  const by = new Map<string, number[]>();
  const stepMiss = new Map<string, { label: string; miss: number; of: number }>();
  for (const w of week) {
    const k = w.who ?? "Unknown"; by.set(k, [...(by.get(k) ?? []), w.score ?? 0]);
    for (const s of ((w.body.steps as Step[] | undefined) ?? [])) {
      if (s.result === "na") continue;
      const label = s.key === "ask" ? "Questions" : s.label;
      const x = stepMiss.get(s.key) ?? { label, miss: 0, of: 0 }; x.of++; if (s.result !== "hit") x.miss++; stepMiss.set(s.key, x);
    }
  }
  return {
    day: d, today: pacificDay(now), co, calls,
    totals: { calls: calls.length, talked: calls.filter((c) => c.status === "talked" || c.status === "short").length, graded: graded.length, avg, grade: avg === null ? null : letter(avg), missed: missed.length, notReturned: missed.filter((c) => !c.returned).length, won: graded.filter((c) => ["Booked", "Quote to send", "Photos requested"].includes(String(c.body.outcome))).length },
    week: { calls: week.length, people: [...by.entries()].map(([who, xs]) => ({ who, calls: xs.length, avg: Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) })).sort((a, b) => b.calls - a.calls), steps: [...stepMiss.values()].map((x) => ({ label: x.label, missed: Math.round((x.miss / x.of) * 100), of: x.of })).sort((a, b) => b.missed - a.missed) },
  };
}
