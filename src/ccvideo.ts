import type { Env } from "./types";
import { ccGet } from "./companycam";

/** CompanyCam videos: what the crew say on the roof. Read only. A feasibility probe for now (admin route only). */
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

/** Tries one video through Workers AI speech to text and says exactly what happened. Admin only, reads only. */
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
  const SAMPLE = "https://github.com/Azure-Samples/cognitive-services-speech-sdk/raw/master/samples/cpp/windows/console/samples/enrollment_audio_katie.wav";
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
    out.keys = r && typeof r === "object" ? Object.keys(r) : typeof r;
  } catch (e) {
    out.aiMs = Date.now() - t1;
    out.error = `AI: ${(e as Error).message}`.slice(0, 800);
  }
  out.totalMs = Date.now() - t0;
  return out;
}
