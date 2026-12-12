import { runAgent, type Turn } from "./agents";
import { sb } from "./db";
import { addressLine, ccProject, ccProjectPhotos, photoUrl, projectWalks, type Walk } from "./companycam";
import { AREAS, cardFlags, cleanCard, withWalks, type CardData, type ReportCard, personName } from "./reportcard";
import { notesBy, notesText, photoTime, pickNotes, walkNote } from "./crewnotes";
import type { Env } from "./types";

/**
 * A report card made from the crew's job photos and the notes they typed on them, for a job where nobody photographed
 * the paper card. It is a stand in, and it is held: no quote is made and nothing goes to the customer until the real
 * card is photographed (which replaces it) or a person says it is good (owner, 2026-12-04).
 */
export const notesId = (projectId: string) => `${projectId}-notes`;

function system(): string {
  return [
    "You work for Dunzo Gutters. A crew finished a job and took photos, some with a note typed or spoken on them, but did not fill in the paper Gutter Health Report Card. From the photos and notes, fill in the card the way a careful office person would, so the customer can still get a report.",
    "",
    "THE CARD has six areas, each with a grade (A best, then B, C, D, F worst) and things Dunzo can recommend:",
    ...AREAS.map((a) => `- ${a.name}: ${a.actions.join(", ")}`),
    "",
    "RULES:",
    "- A note named CompanyCam Walkthrough is the itemised summary CompanyCam made from what the crew said while walking around the job taking photos (headings for each part, then the facts). Read it as the crew's notes for the whole job.",
    "- One note may be the crew lead's spoken walkthrough of the whole job, often long and sitting on just one photo. It covers several areas and several photos, not only the photo it is on. Read all of it and use it for every area it describes. Numbers he says (how many downspouts or filters, feet of gutter, one or two story, home or roof square feet, buckets of debris removed) go in count, feet, home or bucketsRemoved.",
    "- Only what the photos and notes clearly show. Fewer details is fine. Never invent a number: no feet, no counts, no sizes unless a note states one.",
    "- The notes are often spoken into the phone, so expect wrong words that sound like the right ones. Work out what a gutter tech most likely said when it is clear from the photo, and use it. When a note states a number (how many downspouts or filters, feet of gutter, one or two story, square feet of the home or roof, buckets of debris removed), put it in count, feet, home or bucketsRemoved.",
    "- Grade an area only when you can see or read its condition. Leave every other grade null. An area you recommend work for cannot be A.",
    "- Recommend an action only when a photo or note shows the need. Use the exact action labels above.",
    "- why is one short plain sentence a homeowner will read, saying what was seen. Write it yourself in neutral words. Do not copy the crew's wording.",
    "- Leave out anything about people: tenants, owners, neighbours, who is to blame, how anyone lives. Leave out complaints, jokes, slang and anything about the crew's own difficulty or safety. If a note is only that, ignore it.",
    "- If a note is garbled and you cannot tell what it means, ignore it and say so in unclear.",
    "- No prices, no dates for work, no promises.",
    "",
    'OUTPUT: one JSON object and nothing else: {"servicedToday": ["Gutter cleaning" if the photos show cleaned gutters, else leave empty], "grades": {' + AREAS.map((a) => `"${a.key}": "A|B|C|D|F or null"`).join(", ") + '}, "recommendations": [{"area": "exact area name", "actions": ["exact labels"], "feet": number or null, "count": number or null, "why": "one plain sentence"}], "home": {"stories": 1|2|null, "homeSqft": number or null, "roofSqft": number or null}, "bucketsRemoved": number or null, "unclear": ["short notes for the office about anything you could not use"]}',
  ].join("\n");
}

/** The JSON object in the agent's answer, or null. Pure. */
export function parseNotesCard(raw: string): Record<string, unknown> | null {
  const a = raw.indexOf("{"), b = raw.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { const x = JSON.parse(raw.slice(a, b + 1)); return x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null; } catch { return null; }
}

/** Whether there is enough to make a stand in card from: a typed note, or a few photos. Pure. */
/**
 * Which photos go to the reader as images (the first 20 with a picture) with their notes, and the notes on every other
 * photo, which go as text only. Pure.
 */
export function notesLayout(hasPicture: boolean[], picked: { index: number; text: string }[], max = 20): { shown: { i: number; note: string }[]; extra: string[] } {
  const shown = hasPicture.map((ok, i) => (ok ? i : -1)).filter((i) => i >= 0).slice(0, max).map((i) => ({ i, note: picked.find((n) => n.index === i)?.text ?? "" }));
  const on = new Set(shown.map((s) => s.i));
  return { shown, extra: picked.filter((n) => !on.has(n.index)).map((n) => n.text) };
}
/** The walkthroughs and videos from the same visit as the photos: within 2.5 days of the newest photo (or, with no photo
 * times, of the newest walkthrough), so one from an earlier visit to the same house is left out. Only the photos anchor the
 * window when they have times: a video from a later visit (a takedown, a return) never moves it. Pure. */
export function recentWalks(photos: { captured_at?: unknown }[], walks: Walk[]): Walk[] {
  const newest = Math.max(0, ...photos.map((p) => photoTime(p.captured_at))) || Math.max(0, ...walks.map((w) => photoTime(w.at)));
  return walks.filter((w) => photoTime(w.at) && Math.abs(newest - photoTime(w.at)) <= 2.5 * 86_400_000);
}
export const enoughForNotes = (photos: number, notes: number) => notes >= 1 || photos >= 3;

type Had = { id: string; status: string; quote?: unknown; created_at: string };
/** How long a job's report card and quote stand before a new visit can get a stand in of its own. */
const HAD_DAYS = 120;
/**
 * True when the job needs no stand in: its real card came in within 18 hours, or it already had a report card that was
 * approved or quoted. A crew going back to do the quoted work uploads photos with no card, and that is not a new report
 * or a second quote (owner, 2026-12-07). Pure.
 */
export function hasCardAlready(have: Had[], notes: string, now: number): boolean {
  return have.some((c) => c.id !== notes && (now - Date.parse(c.created_at) < 18 * 3600_000 || ((c.status === "checked" || !!c.quote) && now - Date.parse(c.created_at) < HAD_DAYS * 86400_000)));
}
export interface Earlier { day: string; quoteNumber?: string; jobberWebUri?: string }
type Seen = { id: string; project_id?: string | number | null; address?: string | null; status?: string; created_at?: string; quote?: { quoteNumber?: string; jobberWebUri?: string } | null; card?: { fromNotes?: boolean } | null };
/**
 * The real report card a visit goes back to: same job or same street, approved or quoted, more than 18 hours and less
 * than 120 days before the visit. The day's list tags such a visit as a visit back, not as a job with no card (owner, 2026-12-07). Pure.
 */
export function earlierCard(cards: Seen[], project: string, street: string, at: number): Earlier | null {
  const st = street.trim().toLowerCase();
  const hit = cards.filter((c) => !c.card?.fromNotes && (c.status === "checked" || !!c.quote))
    .filter((c) => String(c.project_id ?? "") === project || (st.length >= 6 && (c.address ?? "").toLowerCase().startsWith(st)))
    .filter((c) => { const t = Date.parse(c.created_at ?? ""); return at - t > 18 * 3600_000 && at - t < HAD_DAYS * 86400_000; })
    .sort((a, b) => Date.parse(b.created_at ?? "") - Date.parse(a.created_at ?? ""))[0];
  if (!hit) return null;
  const day = new Date(hit.created_at ?? "").toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric" });
  return { day, ...(hit.quote?.quoteNumber ? { quoteNumber: hit.quote.quoteNumber } : {}), ...(hit.quote?.jobberWebUri ? { jobberWebUri: hit.quote.jobberWebUri } : {}) };
}
/**
 * Reads the job's cards and says whether it already had its report card and quote. Also looks by street, because a crew
 * can open a new CompanyCam job for the visit back to the same house.
 */
export async function jobHadCard(env: Env, projectId: string, street?: string): Promise<boolean> {
  const pick = "select=id,status,quote,created_at";
  const have = await sb<Had[]>(env, "GET", `report_cards?project_id=eq.${encodeURIComponent(projectId)}&${pick}`);
  const st = (street ?? "").replace(/[*%,()]/g, " ").trim();
  const near = st.length >= 6 ? await sb<Had[]>(env, "GET", `report_cards?address=ilike.${encodeURIComponent(st + "*")}&${pick}`) : [];
  return hasCardAlready([...have, ...near], notesId(projectId), Date.now());
}
/** Makes the stand in card for a job and saves it as a draft. Null when there is too little to go on, or a real card already exists. */
export async function draftFromNotes(env: Env, projectId: string): Promise<ReportCard | null> {
  const id = notesId(projectId);
  const have = await sb<Had[]>(env, "GET", `report_cards?project_id=eq.${encodeURIComponent(projectId)}&select=id,status,quote,created_at`);
  if (hasCardAlready(have, id, Date.now())) return null; // the real card came in, or the job already had its report and quote
  if (have.some((c) => c.id === id && (c.status === "checked" || c.quote))) return null; // already approved: left alone
  const project = await ccProject(env, projectId);
  const fetched = await ccProjectPhotos(env, projectId, 60);
  // Notes are read from every photo fetched, not only the 20 sent as images: in a big upload the spoken story can sit on
  // an older photo (owner, 2026-12-12).
  // Notes from an earlier visit to the same house are left out: only photos within 2.5 days of the newest one.
  // CompanyCam walkthroughs of the job (owner, 2026-12-12) are the crew's story too, from the same 2.5 days, and so are
  // the crew's roof videos already heard with speech to text (ccvTick; a new one is queued here).
  const { walks: allWalks } = await projectWalks(env, [projectId], { maxFetch: 1, maxCalls: 4, videos: 3 }).catch(() => ({ walks: [] as Walk[] }));
  const walks = recentWalks(fetched, allWalks);
  const newest = Math.max(0, ...fetched.map((p) => photoTime(p.captured_at)));
  const recent = (p: { captured_at?: unknown }) => !newest || !photoTime(p.captured_at) || newest - photoTime(p.captured_at) <= 2.5 * 86_400_000;
  const raw = fetched.map((p) => ({ url: photoUrl(p, "view") ?? photoUrl(p, "full") ?? "", note: recent(p) ? (p.description?.plain_text_content ?? "").trim() : "", by: p.creator_name ?? null }));
  // A long spoken note is read in full: each note up to 3000 characters, 8000 in all, the longest and each walkthrough kept
  // whole (owner, 2026-12-12). Walkthroughs come after the photos, so the photo indexes stay as they are.
  const picked = pickNotes([...raw.map((p) => ({ text: p.note, by: p.by })), ...walks.filter((w) => w.text).map(walkNote)]);
  const walkPicked = picked.filter((n) => n.index >= raw.length);
  const { shown, extra } = notesLayout(raw.map((p) => !!p.url), picked.filter((n) => n.index < raw.length));
  const photos = shown.map((s) => ({ url: raw[s.i].url, note: s.note }));
  if (!enoughForNotes(photos.length, picked.length)) return null;
  const content: Exclude<Turn["content"], string> = [];
  photos.forEach((p, i) => { content.push({ type: "text", text: `Photo ${i + 1}${p.note ? `. The crew's note: "${p.note}"` : ". No note."}` }); content.push({ type: "image", source: { type: "url", url: p.url } }); });
  for (const n of extra) content.push({ type: "text", text: `Note on a photo not shown: "${n}"` });
  for (const n of walkPicked) content.push({ type: "text", text: `${n.label ?? "CompanyCam Walkthrough"}: "${n.text}"` });
  content.push({ type: "text", text: "That is every photo. Fill in the card." });
  const out = parseNotesCard(await runAgent(env, { name: "report", system: system(), maxTokens: 3000, model: env.BOT_MODEL }, [{ role: "user", content }]));
  if (!out) return null;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const card: CardData = withWalks(cleanCard({ ...out, date: today, tech: null, fromNotes: true, ...(picked.length ? { crewNotes: { by: notesBy(picked), text: notesText(picked) } } : {}) }), walks);
  if (!card.recommendations.length && !Object.values(card.grades).some(Boolean)) return null;
  const now = new Date().toISOString();
  await sb(env, "POST", "report_cards?on_conflict=id", [{ id, project_id: projectId, project_name: personName(project.name ?? "") || null, address: addressLine(project) || null, front: null, back: null, card, flags: cardFlags(card, false, false), status: "draft", updated_at: now }], "resolution=merge-duplicates,return=minimal");
  const [saved] = await sb<ReportCard[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(id)}&limit=1`);
  return saved ?? null;
}

/** What the stand in card says, as lines for the team's email or the approval page. Pure. */
export function notesLines(card: CardData): string[] {
  const key = (name: string) => AREAS.find((a) => a.name === name)?.key;
  const recs = card.recommendations.map((r) => { const k = key(r.area); const g = k ? card.grades[k] : null; return `- ${r.area}${g ? ` (grade ${g})` : ""}: ${r.actions.join(", ") || "noted"}${r.why ? `. ${r.why}` : ""}`; });
  return recs.length ? recs : ["- Nothing to recommend could be told from the photos."];
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
/** The key in the approval link, so only someone with the email can approve. */
export async function approveKey(env: Env, id: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.ADMIN_TOKEN.trim()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode("notes-card:" + id))).slice(0, 32);
}

/** A person says the customer should get the report made from photos: it goes out the usual way, by text and email. */
export async function approveNotes(env: Env, id: string): Promise<{ ok: boolean; said: string }> {
  const [rc] = await sb<(ReportCard & { shared?: boolean; quote?: { quoteNumber: string; clientId?: string } | null })[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(id)}&limit=1`);
  if (!rc || !rc.card.fromNotes) return { ok: false, said: "This draft is no longer here. The real report card has probably come in and replaced it." };
  if (!rc.quote?.clientId) return { ok: false, said: "The quote for this job is not made yet, so the app does not know which customer this is. Try again in a few minutes." };
  if (rc.shared) return { ok: true, said: "Already done: this report is on its way to the customer, or has gone." };
  await (await import("./cardquote")).shareCard(env, id, true);
  await (await import("./cardauto")).awaitCard(env, id, rc.quote.clientId);
  return { ok: true, said: "Done. The report goes to the customer by text and email, between 8am and 8pm." };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
/** The small page the approval link opens: what the draft says, and one button. Pure. */
export function approvePage(job: string, address: string | null, lines: string[], done?: string): string {
  const body = done
    ? `<p class="done">${esc(done)}</p>`
    : `<p>There was no paper report card for this job, so the app made this one from the crew's photos and notes. The draft quote is in Jobber. The customer gets this report by itself one hour after the job is closed, unless the paper card is photographed first.</p><ul>${lines.map((l) => `<li>${esc(l.replace(/^- /, ""))}</li>`).join("")}</ul><form method="post"><button>Send this report to the customer</button></form><p class="sub">Press this to send it now. It goes by text and email.</p>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Report card from photo notes</title><style>body{font:16px/1.5 Arial,Helvetica,sans-serif;color:#14171c;max-width:560px;margin:0 auto;padding:28px 18px}h1{font-size:21px;margin:0 0 2px}.sub{color:#6a7280;font-size:14px}li{margin:0 0 8px}button{font:inherit;font-weight:700;background:#0b7a4b;color:#fff;border:0;border-radius:8px;padding:13px 18px;cursor:pointer}.done{background:#e8f5ee;color:#0b7a4b;font-weight:700;padding:14px;border-radius:8px}</style></head><body><h1>${esc(job)}</h1><p class="sub">${esc(address ?? "")}</p>${body}</body></html>`;
}
