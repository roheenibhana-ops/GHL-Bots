import type { Env } from "./types";
import { ccGet, ccToken, isoOf, type Walk } from "./companycam";
import { sb } from "./db";

/**
 * CompanyCam videos (owner, 2026-12-12): the crew take short videos on the roof during a job and talk in them. The Nest
 * hears what is said with Cloudflare Workers AI speech to text (Whisper large v3 turbo, through the `AI` binding in
 * wrangler.toml; no key, no secret) and reads it as the crew's story of the job, the same role as a CompanyCam walkthrough.
 * Read only in CompanyCam. Internal only: never on /r/, the customer's card or a customer text.
 *
 * How it was proven (2026-12-12, video 16601133, 154 s, 141.5 MB .mov): the original file streams from CompanyCam's signed
 * S3 link straight into the model (never held in memory: a Worker has 128 MB), labelled "audio/mp4" (labelled video/* it is
 * refused with 8001), the whole file (a cut file cannot be decoded: the index sits at the end), the turbo model (the old
 * whisper model failed with 8008). It took 6 to 30 seconds and about 47 neurons an audio minute.
 *
 * Each video is transcribed once per version (`library` kind `ccvid`, one row a video: id and `updated_at`), never inside
 * the busy reads: the readers (Rivet, Tinsel, the card reads, job learning) only list a project's videos, read the cache
 * and put a new video on the queue (`projectVideos`); `ccvTick` transcribes one queued video a run on minutes ending 3,
 * and on minutes 3 and 33 also looks for videos on the projects with new photos.
 */

export interface CcVideo {
  id: string | number;
  creator_name?: string;
  project_id?: string | number;
  status?: string;
  internal?: boolean;
  playback_url?: string;
  format?: string;
  thumbnail_urls?: unknown;
  duration?: number;
  captured_at?: number | string;
  created_at?: number | string;
  updated_at?: number | string;
  description?: unknown;
}

export async function ccProjectVideos(env: Env, projectId: string): Promise<CcVideo[]> {
  const r = await ccGet<{ data?: CcVideo[] } | CcVideo[]>(env, `/projects/${encodeURIComponent(projectId)}/videos`, { limit: 50 });
  return Array.isArray(r) ? r : r.data ?? [];
}

type AiLike = { run: (model: string, input: unknown) => Promise<unknown> };
const aiOf = (env: Env, raw?: Env): AiLike | null => ((env as unknown as { AI?: AiLike }).AI ?? (raw as unknown as { AI?: AiLike } | undefined)?.AI ?? null);

/** Tries one video through Workers AI speech to text and says exactly what happened: the feasibility probe, kept as an
 * admin tool (`/admin/dash/cc-video-try`). Admin only; it reads and writes nothing (no cache). */
export async function tryVideo(env: Env, raw: Env, o: { project: string; video: string; model?: string; mode?: string; maxMb?: number; headOnly?: boolean; url?: string; ct?: string; rangeMb?: number; sample?: boolean; opts?: Record<string, unknown> }): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = { project: o.project, video: o.video };
  const t0 = Date.now();
  const list = await ccProjectVideos(env, o.project);
  out.videosOnProject = list.length;
  const v = list.find((x) => String(x.id) === String(o.video));
  if (!v) return { ...out, error: "video not on project", ids: list.map((x) => x.id) };
  out.meta = { status: v.status, format: v.format, duration: v.duration, creator: v.creator_name, internal: v.internal, updated_at: v.updated_at, captured_at: v.captured_at, hasPlayback: !!v.playback_url, playbackHost: v.playback_url ? new URL(v.playback_url).host : null, playbackPath: v.playback_url ? new URL(v.playback_url).pathname.slice(-40) : null };
  out.raw = { keys: Object.keys(v), thumbnail_urls: v.thumbnail_urls, description: v.description };
  if (!v.playback_url) return { ...out, error: "no playback_url" };
  // Another file to try: only CompanyCam's own hosts, or the fixed public sample the Workers AI docs use.
  const SAMPLE = "https://raw.githubusercontent.com/openai/whisper/main/tests/jfk.flac";
  let src = v.playback_url;
  if (o.sample) src = SAMPLE;
  else if (o.url) {
    const h = new URL(o.url).host;
    if (!/(^|\.)companycam\.com$|^companycam-video\.s3\.amazonaws\.com$|\.cloudfront\.net$/.test(h)) return { ...out, error: "url host not allowed" };
    src = o.url;
  }
  out.src = new URL(src).host + new URL(src).pathname.slice(-48);
  const res = await fetch(src, o.rangeMb ? { headers: { Range: `bytes=0-${Math.floor(o.rangeMb * 1024 * 1024) - 1}` } } : undefined);
  out.fetchStatus = res.status;
  out.contentType = res.headers.get("content-type");
  out.contentLength = Number(res.headers.get("content-length") ?? 0) || null;
  out.acceptRanges = res.headers.get("accept-ranges");
  if (!res.ok || !res.body) return { ...out, error: `fetch ${res.status}` };
  if (/mpegurl/i.test(String(out.contentType)) || /\.m3u8($|\?)/.test(src)) { out.playlist = (await res.text()).slice(0, 3000); return out; }
  if (o.headOnly) { await res.body.cancel(); return out; }
  const maxBytes = (o.maxMb ?? 100) * 1024 * 1024;
  if (out.contentLength && (out.contentLength as number) > maxBytes) { await res.body.cancel(); return { ...out, error: `too big (${out.contentLength} bytes > ${maxBytes})` }; }
  const ai = aiOf(env, raw);
  if (!ai) { await res.body.cancel(); return { ...out, error: "no AI binding" }; }
  const model = o.model || "@cf/openai/whisper-large-v3-turbo";
  const mode = o.mode || "stream";
  out.model = model; out.mode = mode;
  const ct = o.ct || res.headers.get("content-type") || "video/quicktime";
  const t1 = Date.now();
  try {
    let input: unknown;
    if (mode === "stream") input = { ...(o.opts ?? {}), audio: { body: res.body, contentType: ct } };
    else {
      const buf = new Uint8Array(await res.arrayBuffer());
      out.bytes = buf.byteLength;
      if (mode === "b64") {
        let s = "";
        for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        input = { ...(o.opts ?? {}), audio: btoa(s) };
      } else if (mode === "array") input = { audio: [...buf] };
      else input = buf; // "binary": the old whisper model takes raw bytes
    }
    const r = (await ai.run(model, input)) as { text?: string; transcription_info?: unknown; word_count?: number; segments?: unknown[] };
    out.aiMs = Date.now() - t1;
    out.text = String(r?.text ?? "");
    out.chars = (out.text as string).length;
    out.info = r?.transcription_info ?? null;
    out.wordCount = r?.word_count ?? null;
    out.segments = Array.isArray(r?.segments) ? r.segments.length : null;
    out.usage = (r as { usage?: unknown })?.usage ?? null;
    out.keys = r && typeof r === "object" ? Object.keys(r) : typeof r;
  } catch (e) {
    out.aiMs = Date.now() - t1;
    out.error = `AI: ${(e as Error).message}`.slice(0, 800);
  }
  out.totalMs = Date.now() - t0;
  return out;
}

// ---------- The real thing: transcripts cached once per video version, read like walkthroughs ----------

export const VIDEO_MODEL = "@cf/openai/whisper-large-v3-turbo";
/** Longer videos are not transcribed (length is the size proxy: about 1 MB a second). 5 minutes until a longer video has
 * been tried: only 154 s has been (6 to 30 s to hear), and a timed out run may still be charged by Workers AI. */
export const MAX_SECS = 300;
/** A file bigger than this is not sent, whatever its length says. */
export const MAX_BYTES = 800 * 1024 * 1024;
/** A video that failed this many times is left alone until it changes. */
export const MAX_TRIES = 4;
/** How long one transcription may take, fetch and model together: at least 2 minutes, 0.6 s a second of video beyond
 * that (3 minutes for a 5 minute video, well under the cron's wall time). Pure. */
export const VIDEO_WAIT = 120_000;
export const videoWait = (secs: number | null | undefined) => Math.max(VIDEO_WAIT, Math.round((secs ?? 0) * 600));
/** How much longer than LATE_NOTES_WAIT a report card waits for its job's queued videos to be heard. */
export const VIDEO_EXTRA_WAIT = 15 * 60_000;
/** A video that timed out this many times is left alone until it changes (each timeout may still be charged). */
export const MAX_TIMEOUTS = 2;
/** A transcript is cut here (one video's speech, kept whole up to this). */
const MAX_TEXT = 6000;

/** CC_VIDEO: on (default) or off. Off: no video is listed, queued or transcribed, and readers read none. */
export const ccvMode = (env: Env): "on" | "off" => ((((env as unknown as Record<string, string | undefined>).CC_VIDEO) ?? "on").trim() === "off" ? "off" : "on");

export type VidStatus = "pending" | "done" | "failed" | "skipped" | "gone";
/** One video's cache row (`library` kind `ccvid`, company all). `key` is the version the status is about; `text` belongs
 * to `textKey`, so a changed video keeps its last transcript until the new one is done. */
export interface VidBody {
  videoId: string; projectId: string; key: string; status: VidStatus; tries: number;
  by: string | null; at: string; secs: number | null;
  text: string; textKey?: string; words?: number; doneAt?: string; retryAt?: string; err?: string; why?: string;
  /** What the crew typed on the video in CompanyCam (its description), plain text; read with the words heard. */
  note?: string; timeouts?: number;
}
export type VidRow = { id: number; body: VidBody };

/** The cache key: video id and when it was last changed. Pure. */
export const vidKey = (v: Pick<CcVideo, "id" | "updated_at" | "created_at">) => `vid:${v.id}:${isoOf(v.updated_at) || isoOf(v.created_at)}`;
/** Whether CompanyCam has finished with the video (active, or no status given). Pure. */
export const videoActive = (v: Pick<CcVideo, "status">) => !v.status || /^active$/i.test(String(v.status));
/** The video's length in whole seconds, or null. Pure. */
export function secsOf(v: Pick<CcVideo, "duration">): number | null {
  const d = Number(v.duration);
  return Number.isFinite(d) && d > 0 ? Math.round(d) : null;
}
/** Too long to transcribe (MAX_SECS). Pure. */
export const tooLong = (v: Pick<CcVideo, "duration">) => (secsOf(v) ?? 0) > MAX_SECS;

/**
 * What Whisper heard, cleaned: one line, cut at max. Nothing when it heard almost nothing (fewer than 4 words) or only the
 * stock words Whisper makes up over silence or wind ("Thank you.", "Thanks for watching!"). Pure.
 */
export function cleanTranscript(t: unknown, max = MAX_TEXT): string {
  const s = String(t ?? "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  if (s.split(" ").filter((w) => /[a-z0-9]/i.test(w)).length < 4) return "";
  if (/^(?:(?:thank you(?: (?:so|very) much)?|thanks(?: for watching)?|you|bye|okay|ok|please subscribe)[.!,?]*\s*)+$/i.test(s)) return "";
  return s.length > max ? s.slice(0, max - 3).replace(/\s+\S*$/, "") + "..." : s;
}

/** When a failed video is tried again: 30 minutes, then 1, 2 and 4 hours. Pure. */
export const retryAfter = (tries: number) => Math.min(4, 0.5 * 2 ** Math.max(0, tries - 1)) * 3_600_000;
/** Whether a row is waiting to be transcribed now. Pure. */
export function vidDue(b: Pick<VidBody, "status" | "tries" | "retryAt">, now: number): boolean {
  if (b.status === "pending") return !b.retryAt || Date.parse(b.retryAt) <= now;
  return b.status === "failed" && b.tries < MAX_TRIES && (!b.retryAt || Date.parse(b.retryAt) <= now);
}
/** The plain text the crew typed on a video (CompanyCam's description, a string or rich text with plain_text_content), one
 * line, at most 1000 characters; "" with none. Pure. */
export function descOf(v: Pick<CcVideo, "description">): string {
  const d = v.description as unknown;
  const t = typeof d === "string" ? d : d && typeof d === "object" ? String((d as { plain_text_content?: unknown }).plain_text_content ?? "") : "";
  return t.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1000);
}
/** A short stable hash of a text (for a read key). Pure. */
const shortHash = (t: string) => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36); };
/** The newest row of each video (rows newest first). Pure. */
export function latestRows(rows: VidRow[]): Map<string, VidRow> {
  const m = new Map<string, VidRow>();
  for (const r of [...rows].sort((a, b) => b.id - a.id)) if (r.body?.videoId && !m.has(String(r.body.videoId))) m.set(String(r.body.videoId), r);
  return m;
}
/** A cached transcript as a walk, so every reader takes it the way it takes a walkthrough; null with no text. Pure. */
export function vidWalk(b: VidBody): Walk | null {
  const heard = cleanTranscript(b.text);
  const note = String(b.note ?? "").trim();
  const text = [heard, note ? `Typed on the video: ${note}` : ""].filter(Boolean).join(" ");
  if (!text) return null;
  const base = b.textKey || b.key;
  const updated = base.split(":").slice(2).join(":");
  // A typed note is in the key, so changing it reads the job again; a video without one keys exactly as before.
  const key = note ? `${base}#n${shortHash(note)}` : base;
  return { id: `vid:${b.videoId}`, title: "", by: b.by ?? null, at: b.at || updated, updated, url: null, shared: false, text, key, projectId: String(b.projectId ?? ""), video: { secs: b.secs ?? null } };
}
/** A new cache row for a video seen for the first time, or a new version of one (its last transcript kept). Pure. */
export function queueBody(v: CcVideo, projectId: string, was: VidBody | null): VidBody {
  const long = tooLong(v);
  return {
    videoId: String(v.id), projectId: String(v.project_id ?? projectId), key: vidKey(v), status: long ? "skipped" : "pending", tries: 0,
    by: String(v.creator_name ?? "").replace(/\s+/g, " ").trim().slice(0, 60) || null, at: isoOf(v.captured_at) || isoOf(v.created_at), secs: secsOf(v),
    text: was?.text ?? "", ...(was?.textKey || (was?.text && was.key) ? { textKey: was.textKey || was.key } : {}), ...(long ? { why: `longer than ${MAX_SECS / 60} minutes` } : {}),
    ...(descOf(v) ? { note: descOf(v) } : {}),
  };
}

const safeId = (x: unknown) => `"${String(x).replace(/[^A-Za-z0-9_-]/g, "")}"`;
const libGet = (env: Env, projectIds: string[]) => sb<VidRow[]>(env, "GET", `library?kind=eq.ccvid&company=eq.all&body->>projectId=in.(${projectIds.map(safeId).join(",")})&select=id,body&order=id.desc&limit=200`);
const libPut = (env: Env, row: VidRow | null | undefined, body: VidBody) => (row ? sb(env, "PATCH", `library?id=eq.${row.id}`, { body }, "return=minimal") : sb(env, "POST", "library", { kind: "ccvid", company: "all", body }, "return=minimal"));

/**
 * The transcribed videos in these CompanyCam projects (newest first, at most `max`), as walks. Calls: one videos list a
 * project (at most maxProjects), one cache read when a project has a video (or its list failed), and one write for each
 * video new or changed since it was cached (at most `queue`), never more than maxCalls. It never transcribes (that is
 * `ccvTick`'s) and never throws. A project whose list fails gives its cached transcripts instead. `ok` is false when what
 * was read may be short of what was read before (the cache could not be read, or no calls were left for it), so a caller
 * with an earlier read keeps that one and its read hash does not flip. A project with no videos costs its list call only
 * and gives nothing, so a job without videos reads and hashes exactly as before.
 */
export async function projectVideos(env: Env, projectIds: string[], o: { maxCalls?: number; maxProjects?: number; max?: number; queue?: number } = {}): Promise<{ walks: Walk[]; calls: number; ok: boolean; queued: number }> {
  const maxCalls = o.maxCalls ?? 4, max = o.max ?? 6;
  let calls = 0, ok = true, queued = 0;
  if (!ccToken(env) || ccvMode(env) === "off" || maxCalls <= 0) return { walks: [], calls, ok, queued };
  const ids = [...new Set(projectIds.map(String))].slice(0, o.maxProjects ?? 2);
  const listed: (CcVideo & { pid: string })[] = [];
  const failed: string[] = [];
  for (const id of ids) {
    if (calls >= maxCalls) { failed.push(id); continue; }
    calls++;
    try { listed.push(...(await ccProjectVideos(env, id)).filter((v) => v && v.id != null && videoActive(v)).map((v) => ({ ...v, pid: String(v.project_id ?? id) }))); }
    catch { failed.push(id); }
  }
  if (!listed.length && !failed.length) return { walks: [], calls, ok, queued };
  if (calls >= maxCalls) return { walks: [], calls, ok: false, queued };
  calls++;
  let rows: VidRow[];
  try { rows = await libGet(env, [...new Set([...listed.map((v) => v.pid), ...failed])]); }
  catch { return { walks: [], calls, ok: false, queued }; }
  const latest = latestRows(rows);
  const walks: Walk[] = [];
  // A project whose list could not be read: its cached transcripts stand in.
  for (const r of latest.values()) if (failed.includes(String(r.body.projectId))) { const w = vidWalk(r.body); if (w) walks.push(w); }
  for (const v of listed) {
    let row = latest.get(String(v.id));
    const key = vidKey(v);
    if (!row || row.body.key !== key) {
      // New, or changed since it was queued: on the queue for ccvTick (its last transcript stands in meanwhile).
      if (queued < (o.queue ?? 1) && calls < maxCalls) {
        calls++; queued++;
        const body = queueBody(v, v.pid, row?.body ?? null);
        await libPut(env, row, body).catch(() => undefined);
      }
    } else if (descOf(v) !== String(row.body.note ?? "") && queued < (o.queue ?? 1) && calls < maxCalls) {
      // Only the typed note changed: written straight on (no new transcription).
      calls++; queued++;
      const note = descOf(v);
      const body: VidBody = { ...row.body, note: note || undefined };
      const ok = await libPut(env, row, body).then(() => true, () => false);
      if (ok) row = { ...row, body };
    }
    const w = row ? vidWalk(row.body) : null;
    if (w) walks.push(w);
  }
  const out = walks.filter((w, i, all) => all.findIndex((x) => x.id === w.id) === i).sort((a, b) => (b.at || "").localeCompare(a.at || "")).slice(0, max);
  return { walks: out, calls, ok, queued };
}

/** How many of a project's videos are waiting to be heard now (one library read; 0 when it cannot be read). */
export async function videosDue(env: Env, projectId: string, now = Date.now()): Promise<number> {
  if (!ccToken(env) || ccvMode(env) === "off" || !/^\d+$/.test(String(projectId))) return 0;
  const rows = await libGet(env, [String(projectId)]).catch(() => [] as VidRow[]);
  return [...latestRows(rows).values()].filter((r) => vidDue(r.body, now)).length;
}

/** The Workers AI binding, or null when this Worker has none. */
export const aiBinding = (env: Env, raw?: Env): AiLike | null => aiOf(env, raw);

/**
 * One video through speech to text: the file streamed from its link into the model, labelled audio/mp4, the whole file.
 * Throws "too big" when the file is over maxBytes (nothing is sent), and on any failure or after timeoutMs.
 */
export async function transcribe(ai: AiLike, url: string, o: { maxBytes?: number; timeoutMs?: number } = {}): Promise<{ text: string; ms: number; bytes: number | null }> {
  const t0 = Date.now();
  const ctl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, rej) => { timer = setTimeout(() => { ctl.abort(); rej(new Error("timed out")); }, o.timeoutMs ?? VIDEO_WAIT); });
  try {
    const res = await Promise.race([fetch(url, { signal: ctl.signal }), late]);
    if (!res.ok || !res.body) throw new Error(`video fetch ${res.status}`);
    const bytes = Number(res.headers.get("content-length") ?? 0) || null;
    if (bytes && bytes > (o.maxBytes ?? MAX_BYTES)) { await res.body.cancel().catch(() => undefined); throw new Error(`too big (${bytes} bytes)`); }
    const out = (await Promise.race([ai.run(VIDEO_MODEL, { audio: { body: res.body, contentType: "audio/mp4" } }), late])) as { text?: unknown } | null;
    return { text: String(out?.text ?? ""), ms: Date.now() - t0, bytes };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Projects with photos in the last 2 days, newest first, each looked at for videos at most every 30 minutes. Pure. */
export function projectsToLook(photos: { project_id?: unknown; created_at?: unknown; captured_at?: unknown }[], checked: Record<string, number>, now: number, n = 3): string[] {
  const newest = new Map<string, number>();
  for (const p of photos) {
    const id = String(p.project_id ?? "");
    const at = Date.parse(isoOf(p.created_at) || isoOf(p.captured_at)) || 0;
    if (!/^\d+$/.test(id) || !at || now - at > 2 * 86_400_000) continue;
    newest.set(id, Math.max(newest.get(id) ?? 0, at));
  }
  return [...newest.entries()].filter(([id]) => now - (checked[id] ?? 0) >= 30 * 60_000)
    .sort((a, b) => (checked[a[0]] ?? 0) - (checked[b[0]] ?? 0) || b[1] - a[1]).slice(0, n).map(([id]) => id);
}
/** Whether this minute is a video minute (minutes ending 3, UTC: only the 5 minute answers and the day's schedule note share
 * them, and Quote draft's step on the odd minutes after it), and whether it also looks for new videos (3 and 33). Pure. */
export const ccvSlot = (t: number) => { const m = new Date(t).getUTCMinutes(); return { run: m % 10 === 3, look: m % 30 === 3 }; };

const pacHour = (t: number) => Number(new Date(t).toLocaleString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", hour12: false })) % 24;
type CcvState = { checked: Record<string, number>; last?: Record<string, unknown> };
/**
 * The video step (minutes ending 3 UTC, when nothing earlier in the minute took it). On minutes 3 and 33 it first
 * looks at up to 3 projects with new photos for new videos (about 6 calls). Then the oldest queued video is claimed
 * (written as tried, so a run that dies does not loop on it), listed again for a fresh link, and transcribed: about 5
 * calls, the Workers AI call counted as one. Not false whenever it looked or claimed (so the rest of the minute waits);
 * a failure is cached with a retry time and never breaks the run. Reads only in CompanyCam.
 */
export async function ccvTick(env: Env, t: number, raw?: Env, force = false, o: { /** Hear only (no look for new videos). */ hearOnly?: boolean; /** Only this project's queued videos (a card waiting for its notes). */ project?: string } = {}): Promise<Record<string, unknown> | false> {
  const slot = ccvSlot(t);
  if (!force && !slot.run) return false;
  // 4pm to 5pm Pacific belongs to the evening schedule runs (Atlas from 16:05 with its 16:30 cut off, the takedown recut
  // from 16:40), which come after this step in the minute: no video work then (a card waiting for its notes still hears).
  if (!force && pacHour(t) === 16) return false;
  if (!ccToken(env) || ccvMode(env) === "off") return false;
  const ai = aiOf(env, raw);
  if (!ai) return false;
  const now = Date.now();
  const out: Record<string, unknown> = {};
  if ((slot.look || force) && !o.hearOnly) {
    try {
      const [st] = await sb<{ id: number; body: CcvState }[]>(env, "GET", "library?kind=eq.ccvstate&company=eq.all&select=id,body&order=id.desc&limit=1");
      const checked = Object.fromEntries(Object.entries(st?.body?.checked ?? {}).filter(([, at]) => now - at < 3 * 86_400_000));
      const r = await ccGet<{ data?: { project_id?: unknown; created_at?: unknown; captured_at?: unknown }[] } | { project_id?: unknown }[]>(env, "/photos", { limit: 50 });
      const look = projectsToLook(Array.isArray(r) ? r : r.data ?? [], checked, now);
      if (look.length) {
        const got = await projectVideos(env, look, { maxCalls: look.length + 4, maxProjects: look.length, queue: 3 });
        for (const id of look) checked[id] = now;
        out.looked = look.length; out.queued = got.queued;
      }
      const body: CcvState = { checked };
      await (st ? sb(env, "PATCH", `library?id=eq.${st.id}`, { body }, "return=minimal") : sb(env, "POST", "library", { kind: "ccvstate", company: "all", body }, "return=minimal"));
    } catch (e) { out.lookError = String((e as Error).message).slice(0, 160); }
    // Looking at projects costs up to about 11 calls: that minute does not also transcribe (call limit), unless forced.
    if (!force && out.looked) return out;
  }
  let rows: VidRow[];
  // Due first: rows with no retry time (new), then the earliest retry times, so old failures waiting on a later retry never
  // hide a due row behind them.
  try { rows = await sb<VidRow[]>(env, "GET", `library?kind=eq.ccvid&company=eq.all&body->>status=in.(pending,failed)&body->>tries=lt.${MAX_TRIES}${o.project ? `&body->>projectId=eq.${String(o.project).replace(/[^A-Za-z0-9_-]/g, "")}` : ""}&select=id,body&order=body->>retryAt.asc.nullsfirst,id.asc&limit=50`); }
  catch { return Object.keys(out).length ? out : false; }
  // Two readers can each queue the same new video: only the newest row of a video is heard, older ones are set aside.
  const newest = latestRows(rows);
  const dups = rows.filter((r) => newest.get(String(r.body?.videoId))?.id !== r.id);
  for (const d of dups.slice(0, 2)) await sb(env, "PATCH", `library?id=eq.${d.id}`, { body: { ...d.body, status: "skipped", why: "duplicate row" } }, "return=minimal").catch(() => undefined);
  if (dups.length) out.duplicates = dups.length;
  let next = [...newest.values()].sort((a, b) => a.id - b.id).find((r) => vidDue(r.body, now));
  if (!next) return Object.keys(out).length ? out : false;
  // A newer row of the same video that is not waiting (done, skipped) means this one is an old duplicate: set aside.
  try {
    const all = await sb<VidRow[]>(env, "GET", `library?kind=eq.ccvid&company=eq.all&body->>videoId=eq.${encodeURIComponent(String(next.body.videoId).replace(/[^A-Za-z0-9_-]/g, ""))}&select=id,body&order=id.desc&limit=5`);
    const top = all.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0);
    if (top && top !== next.id) {
      await sb(env, "PATCH", `library?id=eq.${next.id}`, { body: { ...next.body, status: "skipped", why: "duplicate row" } }, "return=minimal").catch(() => undefined);
      out.did = "duplicate set aside";
      return out;
    }
  } catch { /* the claim below still stops a loop */ }
  const b = next.body;
  const tries = (b.tries ?? 0) + 1;
  // Claimed first: a run that dies mid way leaves it failed with a retry time, never looping on it.
  await sb(env, "PATCH", `library?id=eq.${next.id}`, { body: { ...b, status: "failed", tries, retryAt: new Date(now + retryAfter(tries)).toISOString(), err: "started, not finished" } }, "return=minimal").catch(() => undefined);
  out.video = b.videoId;
  const save = (body: VidBody) => sb(env, "PATCH", `library?id=eq.${next.id}`, { body }, "return=minimal").catch(() => undefined);
  let v: CcVideo | undefined;
  try { v = (await ccProjectVideos(env, b.projectId)).find((x) => String(x.id) === String(b.videoId)); }
  catch (e) { out.did = "list failed: " + String((e as Error).message).slice(0, 120); return out; }
  if (!v) { await save({ ...b, status: "gone", tries, why: "no longer on the project" }); out.did = "gone"; return out; }
  const key = vidKey(v);
  const base: VidBody = { ...b, key, by: b.by ?? (String(v.creator_name ?? "").trim() || null), at: b.at || isoOf(v.captured_at) || isoOf(v.created_at), secs: secsOf(v) ?? b.secs, tries, note: descOf(v) || undefined };
  if (tooLong(v)) { await save({ ...base, status: "skipped", why: `longer than ${MAX_SECS / 60} minutes` }); out.did = "skipped: too long"; return out; }
  if (!videoActive(v) || !v.playback_url) { await save({ ...base, status: "failed", retryAt: new Date(now + retryAfter(tries)).toISOString(), err: "not ready in CompanyCam" }); out.did = "not ready"; return out; }
  try {
    const got = await transcribe(ai, v.playback_url, { timeoutMs: videoWait(secsOf(v)) });
    const text = cleanTranscript(got.text);
    await save({ ...base, status: "done", text, textKey: key, words: text ? text.split(" ").length : 0, doneAt: new Date().toISOString(), retryAt: undefined, err: undefined });
    out.did = text ? `transcribed: ${text.split(" ").length} words in ${Math.round(got.ms / 1000)} s` : "no speech heard";
  } catch (e) {
    const msg = String((e as Error).message).slice(0, 200);
    const timeouts = (b.timeouts ?? 0) + (/timed out/.test(msg) ? 1 : 0);
    if (/^too big/.test(msg)) await save({ ...base, status: "skipped", why: msg });
    // A timeout may still be charged: after MAX_TIMEOUTS it is left alone, as after MAX_TRIES of any failure, until the video changes.
    else if (timeouts >= MAX_TIMEOUTS) await save({ ...base, status: "skipped", timeouts, err: msg, why: `timed out ${timeouts} times` });
    else await save({ ...base, status: tries >= MAX_TRIES ? "skipped" : "failed", timeouts, retryAt: new Date(Date.now() + retryAfter(tries)).toISOString(), err: msg, ...(tries >= MAX_TRIES ? { why: `failed ${tries} times` } : {}) });
    out.did = "failed: " + msg;
  }
  return out;
}
