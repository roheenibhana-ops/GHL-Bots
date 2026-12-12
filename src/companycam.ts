import type { Env } from "./types";

/** CompanyCam: the crew's job photos. Read only here: nothing is changed in CompanyCam. */
const BASE = "https://api.companycam.com/public_api/v1";
export const ccToken = (env: Env): string | undefined => (env as unknown as Record<string, string | undefined>).COMPANYCAM_TOKEN || undefined;

export async function ccGet<T>(env: Env, path: string, params: Record<string, string | number | undefined> = {}, token = ccToken(env)): Promise<T> {
  if (!token) throw new Error("CompanyCam is not connected. Add the access token in Settings.");
  const q = Object.entries(params).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join("&");
  const res = await fetch(`${BASE}${path}${q ? "?" + q : ""}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
  if (!res.ok) throw new Error(`CompanyCam ${path} -> ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
}

export async function ccCheckToken(token: string): Promise<{ ok: boolean; status: number }> {
  const res = await fetch(`${BASE}/companies/current`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } }).catch(() => null);
  return { ok: !!res?.ok, status: res?.status ?? 0 };
}

export interface CcProject {
  id: string; name: string; photo_count?: number; last_activity_at?: string; created_at?: string; project_url?: string;
  address?: { street_address_1?: string | null; city?: string | null; state?: string | null; postal_code?: string | null };
  primary_contact?: { name?: string | null; first_name?: string | null; phone_number?: string | null; email?: string | null } | null;
}
export interface CcPhoto { id: string; captured_at?: string; creator_name?: string; uris?: { type: string; uri?: string; url?: string }[]; photo_url?: string; description?: { plain_text_content?: string | null } | null }
type List<T> = { data: T[]; meta?: { next_cursor?: string | null; has_next?: boolean } };

export const ccSearchProjects = async (env: Env, query: string) => (await ccGet<List<CcProject>>(env, query.trim() ? "/projects/search" : "/projects", query.trim() ? { query: query.trim(), limit: 20 } : { limit: 20 })).data;
export const ccProject = async (env: Env, id: string) => (await ccGet<{ data: CcProject }>(env, `/projects/${encodeURIComponent(id)}`)).data;
export const ccProjectPhotos = async (env: Env, id: string, limit = 60) => (await ccGet<List<CcPhoto>>(env, `/projects/${encodeURIComponent(id)}/photos`, { limit })).data;

export function addressLine(p: CcProject): string {
  const a = p.address ?? {};
  return [a.street_address_1, a.city, a.state, a.postal_code].filter(Boolean).join(", ");
}

/** The best picture address for one photo: a mid sized one for looking at, a small one for lists. Pure. */
export function photoUrl(p: CcPhoto, want: "view" | "thumb" | "full" = "view"): string | null {
  const by = new Map((p.uris ?? []).map((u) => [String(u.type).toLowerCase(), u.uri ?? u.url ?? ""]));
  const order = want === "thumb" ? ["thumbnail", "thumb", "web", "medium", "large", "original"] : want === "full" ? ["original", "large", "web", "medium", "thumbnail"] : ["web", "large", "medium", "original", "thumbnail"];
  for (const k of order) if (by.get(k)) return by.get(k) as string;
  const any = [...by.values()].find(Boolean);
  return any || p.photo_url || null;
}

// ---------- Walkthroughs (owner via Clark, 2026-12-12) ----------
// The crew take photos while walking around the job and talk; CompanyCam's AI "Walkthrough" records it and makes an itemised
// summary page (headings for each part of the job, bullet points for the facts, photos beside them). The Nest reads that
// summary as the crew's story of the job, the same role as Sam's spoken photo descriptions. Read only. The public API lists
// a project's pages but has no content endpoint; the content is read from the page's share link (no token), so only pages
// that are shared (not drafts, not access limited) can be read. The raw transcript is not available (it needs an app login).

export interface CcPage {
  id: string | number; project_id?: string | number; type?: string | null; title?: string | null; draft?: boolean | null; shared?: boolean | null;
  share_url?: string | null; access_limited?: boolean | null; created_at?: string | number | null; updated_at?: string | number | null;
  creator?: { id?: string | number; name?: string | null; email_address?: string | null } | null;
}

/** A project's pages (walkthrough summaries and other kinds), at most maxPages list calls. onCall counts each call. */
export async function ccProjectPages(env: Env, projectId: string, maxPages = 2, onCall: () => void = () => undefined): Promise<CcPage[]> {
  const out: CcPage[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    onCall();
    const r = await ccGet<List<CcPage>>(env, `/projects/${encodeURIComponent(projectId)}/pages`, cursor ? { cursor } : {});
    out.push(...(r.data ?? []));
    cursor = r.meta?.has_next && r.meta.next_cursor ? r.meta.next_cursor : undefined;
    if (!cursor) break;
  }
  return out;
}

/** A walkthrough summary page (never a report or any other page kind). Pure. */
export const isWalkthrough = (p: Pick<CcPage, "type">) => /^Pages::WalkthroughSummary$/i.test(String(p.type ?? ""));
/** The token in a page's share link (https://app.companycam.com/project_page/<token>), or null. Pure. */
export function shareToken(url: unknown): string | null {
  const m = String(url ?? "").match(/^https:\/\/app\.companycam\.com\/project_page\/([A-Za-z0-9_-]{6,200})\/?(?:[?#].*)?$/);
  return m ? m[1] : null;
}
/** Whether the app can read a walkthrough: shared, not a draft, not access limited, with a share link. Pure. */
export const walkReadable = (p: CcPage) => !p.draft && p.shared === true && p.access_limited !== true && !!shareToken(p.share_url);
/** An ISO time from CompanyCam's ISO string or unix seconds, "" when unknown. Pure. */
export function isoOf(x: unknown): string {
  if (typeof x === "number" && Number.isFinite(x)) return new Date(x < 1e12 ? x * 1000 : x).toISOString();
  if (typeof x === "string" && x.trim()) { if (/^\d+$/.test(x.trim())) return isoOf(Number(x.trim())); const t = Date.parse(x); return Number.isFinite(t) ? new Date(t).toISOString() : ""; }
  return "";
}

export interface WalkSection { heading: string; items: string[]; photos: string[] }
type TipNode = { type?: unknown; text?: unknown; attrs?: Record<string, unknown> | null; content?: unknown };
const kids = (n: TipNode): TipNode[] => (Array.isArray(n.content) ? (n.content as unknown[]).filter((c): c is TipNode => !!c && typeof c === "object") : []);
const squash = (s: string) => s.replace(/\s+/g, " ").trim();
/** All the words in a node (text nodes, hard breaks as spaces), lists left out. Pure. */
function inline(n: TipNode): string {
  if (n.type === "text") return typeof n.text === "string" ? n.text : "";
  if (n.type === "hardBreak") return " ";
  if (n.type === "bulletList" || n.type === "orderedList" || n.type === "photoCaptureDetailsV2") return "";
  return kids(n).map(inline).join("");
}
/**
 * A walkthrough summary (a TipTap document) as sections: each heading with the bullet points under it and the photos beside
 * them, and as plain text, one line a section: "Heading: item; item". Unknown node types are looked into for text; photo
 * capture details (who took it, when) are not text. Never throws. Pure.
 */
export function walkText(doc: unknown, max = 4000): { sections: WalkSection[]; text: string } {
  const sections: WalkSection[] = [];
  let cur: WalkSection = { heading: "", items: [], photos: [] };
  const start = (heading: string) => { if (cur.heading || cur.items.length || cur.photos.length) sections.push(cur); cur = { heading, items: [], photos: [] }; };
  const photo = (src: unknown) => { if (typeof src === "string" && /^https:\/\//.test(src) && !cur.photos.includes(src)) cur.photos.push(src); };
  const item = (t: string) => { const s = squash(t); if (s) cur.items.push(s); };
  const visit = (n: TipNode, depth: number): void => {
    if (!n || typeof n !== "object" || depth > 40) return;
    switch (n.type) {
      case "heading": start(squash(inline(n))); return;
      case "paragraph": case "text": item(inline(n)); return;
      case "listItem": {
        item(kids(n).filter((c) => c.type !== "bulletList" && c.type !== "orderedList").map(inline).join(" "));
        for (const c of kids(n)) if (c.type === "bulletList" || c.type === "orderedList") visit(c, depth + 1);
        return;
      }
      case "flexPhoto": case "image": photo(n.attrs?.src); for (const c of kids(n)) visit(c, depth + 1); return;
      case "photoCaptureDetailsV2": photo((n.attrs?.photo as { src?: unknown } | undefined)?.src); return;
      default: for (const c of kids(n)) visit(c, depth + 1);
    }
  };
  try { visit((doc ?? {}) as TipNode, 0); } catch { /* a strange document gives what was read so far */ }
  start("");
  const lines = sections.filter((s) => s.heading || s.items.length).map((s) => (s.heading && s.items.length ? `${s.heading}: ${s.items.join("; ")}` : s.heading || s.items.join("; ")));
  let text = lines.join("\n");
  if (text.length > max) text = text.slice(0, max - 3).replace(/\s+\S*$/, "") + "...";
  return { sections, text };
}

/** The itemised summary behind a shared walkthrough page (no token: the share link's own JSON), or null. One call. */
export async function ccWalkthrough(page: Pick<CcPage, "share_url">, timeoutMs = 8000): Promise<{ title: string; text: string; sections: WalkSection[] } | null> {
  const token = shareToken(page.share_url);
  if (!token) return null;
  const res = await fetch(`https://app.companycam.com/v3/pages/share/${encodeURIComponent(token)}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`CompanyCam walkthrough -> ${res.status}`);
  const j = (await res.json()) as { data?: { title?: unknown; tiptapContent?: unknown } };
  const w = walkText(j.data?.tiptapContent);
  return { title: typeof j.data?.title === "string" ? squash(j.data.title).slice(0, 160) : "", ...w };
}

/** One walkthrough as the Nest uses it. text is "" when it is not shared or could not be read. */
export interface Walk { id: string; title: string; by: string | null; at: string; updated: string; url: string | null; shared: boolean; text: string; /** The cache key of the version the text is from. */ key?: string; /** The CompanyCam project it is on. */ projectId?: string; /** A CompanyCam video heard with speech to text (src/ccvideo.ts), not a walkthrough: its length in seconds. */ video?: { secs: number | null } }
/** The cache key: page id and when it was last changed, so a walkthrough is fetched once per change. Pure. */
export const walkKey = (p: Pick<CcPage, "id" | "updated_at" | "created_at">) => `${p.id}:${isoOf(p.updated_at) || isoOf(p.created_at)}`;
/** The keys of the walkthroughs that have text, for a read hash: nothing at all for a job without one. Pure. */
export const walkKeys = (walks: Walk[]) => walks.filter((w) => w.text).map((w) => `walk:${w.key ?? `${w.id}:${w.updated}`}`);
/** The walkthroughs' part of a read hash: "" for a job without one, so its hash is exactly as before walkthroughs. Pure. */
export const walkHashPart = (keys: string[] | undefined) => (keys?.length ? `\n${keys.join(" ")}` : "");
/** The project's walkthroughs worth looking at: walkthrough summaries only, not drafts, newest first, at most max. Pure. */
export function pickWalks(pages: CcPage[], max = 3): CcPage[] {
  return pages.filter((p) => isWalkthrough(p) && !p.draft)
    .sort((a, b) => (isoOf(b.created_at) || "").localeCompare(isoOf(a.created_at) || ""))
    .filter((p, i, all) => all.findIndex((q) => String(q.id) === String(p.id)) === i)
    .slice(0, max);
}
type WalkBody = { key: string; pageId: string; projectId?: string; title?: string; by?: string | null; at?: string; url?: string | null; text: string };
type WalkRow = { id: number; body: WalkBody };
const safeId = (x: unknown) => `"${String(x).replace(/[^A-Za-z0-9_-]/g, "")}"`;
/** Cached walkthroughs (newest row per page first) as walks, those with text only: what stands in for a project whose pages
 * list could not be read, so a brief CompanyCam failure does not change a job's read hash. Pure. */
export function walksFromCache(rows: WalkRow[]): Walk[] {
  const seen = new Set<string>();
  const out: Walk[] = [];
  for (const r of rows) {
    const b = r.body;
    if (!b?.pageId || seen.has(String(b.pageId))) continue;
    seen.add(String(b.pageId));
    if (!b.text || !b.key) continue;
    const updated = String(b.key).slice(String(b.pageId).length + 1);
    out.push({ id: String(b.pageId), title: String(b.title ?? ""), by: b.by ?? null, at: String(b.at ?? "") || updated, updated, url: b.url ?? null, shared: !!b.url, text: String(b.text), key: b.key, ...(b.projectId ? { projectId: String(b.projectId) } : {}) });
  }
  return out;
}
/**
 * The walkthroughs in these CompanyCam projects (newest first, at most `max` in all) with their summary text. Calls: one
 * pages list a project (two when it has more than a page), one library read when a shared walkthrough is found, and for each
 * walkthrough new or changed since it was cached one share fetch and one library write (at most `maxFetch`). Never more than
 * maxCalls. It never throws. A project whose list fails (or is over the calls) gives its cached walkthroughs instead (one
 * more library read). `ok` is false when what was read may be short of what was read before: the cache could not be read,
 * or there were no calls left for it. Then a caller with an earlier read keeps that one, so the read hash does not flip.
 * A walkthrough that is new and not yet fetched (calls, or the fetch failed) simply has no text yet; ok stays true.
 * With `videos`, the projects' transcribed CompanyCam videos come after the walkthroughs as walks with `video` set (at
 * most that many more calls, never transcribing here).
 */
export async function projectWalks(env: Env, projectIds: string[], o: { max?: number; maxFetch?: number; maxCalls?: number; maxProjects?: number; /** Calls for CompanyCam videos on top of maxCalls (src/ccvideo.ts `projectVideos`); 0 or left out: none. */ videos?: number; /** New videos put on the transcription queue (default 1). */ videoQueue?: number } = {}): Promise<{ walks: Walk[]; calls: number; ok: boolean }> {
  const w = await walksOnly(env, projectIds, o);
  if (!o.videos || o.videos <= 0 || !ccToken(env)) return w;
  // The crew's roof videos (owner, 2026-12-12), heard with speech to text: read from the cache only (ccvTick transcribes),
  // after the walkthroughs, and only those with words, so a job without videos is exactly as before. Only as many projects
  // as the calls can list and still read the cache (a list a project plus one): fewer calls, no videos read at all.
  const projects = Math.min(o.maxProjects ?? 2, new Set(projectIds.map(String)).size, o.videos - 1);
  if (projects < 1) return w;
  const v = await (await import("./ccvideo")).projectVideos(env, projectIds, { maxCalls: o.videos, maxProjects: projects, queue: o.videoQueue }).catch(() => ({ walks: [] as Walk[], calls: 0, ok: false }));
  return { walks: [...w.walks, ...v.walks], calls: w.calls + v.calls, ok: w.ok && v.ok };
}
async function walksOnly(env: Env, projectIds: string[], o: { max?: number; maxFetch?: number; maxCalls?: number; maxProjects?: number }): Promise<{ walks: Walk[]; calls: number; ok: boolean }> {
  const max = o.max ?? 3, maxFetch = o.maxFetch ?? 2, maxCalls = o.maxCalls ?? 8;
  let calls = 0, ok = true;
  if (!ccToken(env)) return { walks: [], calls, ok };
  const pages: CcPage[] = [];
  const failed: string[] = [];
  for (const id of [...new Set(projectIds.map(String))].slice(0, o.maxProjects ?? 2)) {
    if (calls >= maxCalls) { failed.push(id); continue; }
    try { pages.push(...(await ccProjectPages(env, id, Math.min(2, maxCalls - calls), () => { calls++; })).map((p) => ({ ...p, project_id: p.project_id ?? id }))); }
    catch { failed.push(id); }
  }
  const { sb } = await import("./db");
  // A project whose list could not be read: its cached walkthroughs stand in.
  let stand: Walk[] = [];
  if (failed.length) {
    if (calls < maxCalls) {
      calls++;
      try { stand = walksFromCache(await sb<WalkRow[]>(env, "GET", `library?kind=eq.ccwalk&company=eq.all&body->>projectId=in.(${failed.map(safeId).join(",")})&select=id,body&order=id.desc&limit=30`)); }
      catch { ok = false; }
    } else ok = false;
  }
  const chosen = pickWalks(pages, max);
  const walks: Walk[] = chosen.map((p) => ({ id: String(p.id), title: squash(String(p.title ?? "")).slice(0, 160), by: squash(String(p.creator?.name ?? "")) || null, at: isoOf(p.created_at), updated: isoOf(p.updated_at) || isoOf(p.created_at), url: walkReadable(p) ? String(p.share_url) : null, shared: walkReadable(p), text: "", projectId: String(p.project_id ?? "") }));
  const done = () => ({ walks: [...walks, ...stand.filter((s) => !walks.some((w) => w.id === s.id))].sort((a, b) => (b.at || "").localeCompare(a.at || "")).slice(0, max), calls, ok });
  const readable = chosen.filter(walkReadable);
  if (!readable.length) return done();
  if (calls >= maxCalls) { ok = false; return done(); }
  calls++;
  let rows: WalkRow[] = [];
  let readOk = true;
  try { rows = await sb<WalkRow[]>(env, "GET", `library?kind=eq.ccwalk&company=eq.all&body->>pageId=in.(${readable.map((p) => safeId(p.id)).join(",")})&select=id,body&order=id.desc`); }
  catch { readOk = false; ok = false; }
  let fetched = 0;
  for (const p of readable) {
    const w = walks.find((x) => x.id === String(p.id))!;
    const row = rows.find((r) => r.body?.pageId === String(p.id));
    const key = walkKey(p);
    if (row && row.body.key === key) { w.text = String(row.body.text ?? ""); w.key = key; continue; }
    // Not fetched when the cache could not be read: it would be written again as a new row, and fetched every look.
    if (readOk && fetched < maxFetch && calls + 2 <= maxCalls) {
      fetched++; calls++;
      const got = await ccWalkthrough(p).catch(() => null);
      // An empty summary (CompanyCam may still be writing it) is not cached, so the next look reads it again.
      if (got && got.text) {
        w.text = got.text; w.key = key;
        if (got.title && !w.title) w.title = got.title;
        const body = { key, pageId: String(p.id), projectId: String(p.project_id ?? ""), title: w.title, by: w.by, at: w.at, url: w.url, text: got.text, sections: got.sections.length };
        calls++;
        await (row ? sb(env, "PATCH", `library?id=eq.${row.id}`, { body }, "return=minimal") : sb(env, "POST", "library", { kind: "ccwalk", company: "all", body }, "return=minimal")).catch(() => undefined);
        continue;
      }
    }
    // Not fetched this time (calls, or the fetch failed): the last version read stands in until the next look.
    if (row) { w.text = String(row.body.text ?? ""); w.key = row.body.key; }
  }
  return done();
}

/** Words that mark a note (or a CompanyCam project name) as the other company's: the two share addresses (Lights customers
 * are copied into Dunzo), so a Lights note "160 lf warm white" must never be read as Dunzo gutter feet, nor a Dunzo
 * "gutter 140 ft" as Lights roofline feet. */
export const OTHER_COMPANY: Record<"dunzo" | "lights", RegExp> = {
  dunzo: /\blights?\b|lighting|bulbs?|\bWW\b|\bCC\b|\bMC\b|warm white|cool white|multi ?colou?r|candy cane|wreaths?|\bC9\b|minleon|christmas|santa/i,
  lights: /gutters?|down ?spouts?|\bguards?\b|miters?|fascia|\bclean(?:ing|ed)?\b|dunzo/i,
};
