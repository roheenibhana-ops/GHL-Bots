import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanTranscript, ccvSlot, ccvTick, descOf, latestRows, MAX_SECS, MAX_TIMEOUTS, MAX_TRIES, videosDue, videoWait, projectsToLook, projectVideos, queueBody, retryAfter, transcribe, VIDEO_MODEL, vidDue, vidKey, vidWalk, tooLong, type CcVideo, type VidBody, type VidRow } from "../src/ccvideo";
import { projectWalks, walkHashPart, walkKeys, type CcPage } from "../src/companycam";
import { pickNotes, walkNote } from "../src/crewnotes";
import { cardFlags, cleanCard, notesAround, withWalks } from "../src/reportcard";
import { spokenLines, videoLines } from "../src/cardauto";
import { ownNotes, walkCcNotes } from "../src/joblearn";
import { recentWalks } from "../src/cardnotes";
import { videoFits } from "../src/materials";
import type { Env } from "../src/types";

const PLAY = "https://companycam-video.s3.amazonaws.com/v/16601133.mov?X-Amz-Signature=abc";
const SAID = "Okay, so here's how I ran it. The front gutter is sagging by the downspout. There are three downspouts on this side.";
const video = (o: Partial<CcVideo> = {}): CcVideo => ({ id: 16601133, creator_name: "Sam Crew", project_id: 94359365, status: "active", internal: false, playback_url: PLAY, format: "m3u8", duration: 154, captured_at: 1769472000, created_at: 1769472100, updated_at: "2026-01-27T18:29:25Z", ...o });
const KEY = "vid:16601133:2026-01-27T18:29:25.000Z";
const done = (o: Partial<VidBody> = {}): VidBody => ({ videoId: "16601133", projectId: "94359365", key: KEY, status: "done", tries: 1, by: "Sam Crew", at: "2026-01-27T00:00:00.000Z", secs: 154, text: SAID, textKey: KEY, ...o });
const env = { COMPANYCAM_TOKEN: "t", SUPABASE_URL: "https://sb.example", SUPABASE_SERVICE_KEY: "k" } as unknown as Env;
const json = (x: unknown) => new Response(JSON.stringify(x), { status: 200 });

type Stub = { videos?: CcVideo[] | "fail"; rows?: VidRow[] | "fail"; pages?: CcPage[]; photos?: unknown[]; file?: Response };
function stub(o: Stub) {
  const seen: { method: string; url: string; body?: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => {
    const url = String(u), method = init?.method ?? "GET";
    seen.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.includes("/public_api/v1/projects/") && url.includes("/videos")) return o.videos === "fail" ? new Response("busy", { status: 503 }) : json({ data: o.videos ?? [] });
    if (url.includes("/public_api/v1/projects/") && url.includes("/pages")) return json({ data: o.pages ?? [], meta: { has_next: false } });
    if (url.includes("/public_api/v1/photos")) return json({ data: o.photos ?? [] });
    if (url.includes("/rest/v1/library") && method === "GET") {
      if (url.includes("kind=eq.ccvstate")) return json([]);
      return o.rows === "fail" ? new Response("down", { status: 500 }) : json(o.rows ?? []);
    }
    if (url.includes("/rest/v1/library")) return new Response("", { status: 201 });
    if (url.startsWith("https://companycam-video.s3.amazonaws.com/")) return o.file ?? new Response("moviebytes", { status: 200, headers: { "content-type": "video/quicktime", "content-length": "10" } });
    return new Response("no", { status: 404 });
  }));
  return seen;
}
afterEach(() => vi.unstubAllGlobals());

describe("video helpers", () => {
  it("keys a video by id and version, and knows a long one", () => {
    expect(vidKey(video())).toBe(KEY);
    expect(vidKey(video({ updated_at: undefined }))).toBe("vid:16601133:2026-01-27T00:01:40.000Z");
    expect(tooLong(video())).toBe(false);
    expect(MAX_SECS).toBe(300);
    expect(tooLong(video({ duration: 300 }))).toBe(false);
    expect(tooLong(video({ duration: 301 }))).toBe(true);
    expect(tooLong(video({ duration: undefined }))).toBe(false);
  });
  it("keeps real speech and drops what Whisper makes up over silence", () => {
    expect(cleanTranscript(`  ${SAID}\n `)).toBe(SAID);
    expect(cleanTranscript("")).toBe("");
    expect(cleanTranscript(" Thank you. ")).toBe("");
    expect(cleanTranscript("Thanks for watching!")).toBe("");
    expect(cleanTranscript("you you you you")).toBe("");
    expect(cleanTranscript("Okay here.")).toBe("");
    expect(cleanTranscript("word ".repeat(3000)).length).toBeLessThanOrEqual(6000);
  });
  it("retries a failure later and gives up after MAX_TRIES", () => {
    const now = Date.parse("2026-12-12T20:00:00Z");
    expect(retryAfter(1)).toBe(30 * 60_000);
    expect(retryAfter(3)).toBe(2 * 3_600_000);
    expect(retryAfter(9)).toBe(4 * 3_600_000);
    expect(vidDue({ status: "pending", tries: 0 }, now)).toBe(true);
    expect(vidDue({ status: "failed", tries: 1, retryAt: "2026-12-12T21:00:00Z" }, now)).toBe(false);
    expect(vidDue({ status: "failed", tries: 1, retryAt: "2026-12-12T19:00:00Z" }, now)).toBe(true);
    expect(vidDue({ status: "failed", tries: MAX_TRIES }, now)).toBe(false);
    expect(vidDue({ status: "done", tries: 1 }, now)).toBe(false);
    expect(vidDue({ status: "skipped", tries: 0 }, now)).toBe(false);
  });
  it("makes a cached transcript a walk labelled as a video, and nothing without words", () => {
    const w = vidWalk(done())!;
    expect(w).toMatchObject({ id: "vid:16601133", text: SAID, key: KEY, url: null, shared: false, projectId: "94359365", video: { secs: 154 } });
    expect(walkKeys([w])).toEqual([`walk:${KEY}`]);
    expect(vidWalk(done({ text: "" }))).toBeNull();
    const n = walkNote(w);
    expect(n.keep).toBe(true);
    expect(n.label).toBe("CompanyCam video by Sam (3 min), speech to text so some words may be wrong");
    expect(n.text).toBe(SAID);
    expect(walkNote({ ...w, video: { secs: 40 }, by: null }).label).toBe("CompanyCam video (40 s), speech to text so some words may be wrong");
  });
  it("queues a new video, a long one as skipped, and keeps the last transcript of a changed one", () => {
    expect(queueBody(video(), "94359365", null)).toMatchObject({ videoId: "16601133", key: KEY, status: "pending", tries: 0, by: "Sam Crew", secs: 154, text: "" });
    expect(queueBody(video({ duration: 900 }), "94359365", null)).toMatchObject({ status: "skipped", why: "longer than 5 minutes" });
    const changed = queueBody(video({ updated_at: "2026-02-01T00:00:00Z" }), "94359365", done());
    expect(changed).toMatchObject({ status: "pending", key: "vid:16601133:2026-02-01T00:00:00.000Z", text: SAID, textKey: KEY });
    expect(vidWalk(changed)!.key).toBe(KEY);
  });
  it("takes the newest row of each video", () => {
    const m = latestRows([{ id: 1, body: done({ text: "old words here now" }) }, { id: 5, body: done() }]);
    expect(m.get("16601133")!.id).toBe(5);
  });
  it("runs on minutes ending 3 (none of quote learning's, Tinsel's or the complaint watch's), and looks on 3 and 33", () => {
    expect(ccvSlot(Date.parse("2026-12-12T20:03:00Z"))).toEqual({ run: true, look: true });
    expect(ccvSlot(Date.parse("2026-12-12T20:13:00Z"))).toEqual({ run: true, look: false });
    expect(ccvSlot(Date.parse("2026-12-12T20:33:00Z"))).toEqual({ run: true, look: true });
    for (const m of [2, 7, 12, 17, 32, 37]) expect(ccvSlot(Date.parse(`2026-12-12T20:${String(m).padStart(2, "0")}:00Z`)).run).toBe(false);
  });
  it("waits longer for a longer video, at least 2 minutes", () => {
    expect(videoWait(null)).toBe(120_000);
    expect(videoWait(154)).toBe(120_000);
    expect(videoWait(300)).toBe(180_000);
  });
  it("reads the text typed on a video with the words heard, in the key only when there is one", () => {
    expect(descOf({ description: "  Back fascia rotten " })).toBe("Back fascia rotten");
    expect(descOf({ description: { plain_text_content: "Three downspouts" } })).toBe("Three downspouts");
    expect(descOf({ description: null })).toBe("");
    const w = vidWalk(done({ note: "Back fascia rotten" }))!;
    expect(w.text).toBe(`${SAID} Typed on the video: Back fascia rotten`);
    expect(w.key).toMatch(new RegExp(`^${KEY}#n[a-z0-9]+$`));
    expect(w.updated).toBe("2026-01-27T18:29:25.000Z");
    expect(vidWalk(done())!.key).toBe(KEY);
    expect(vidWalk(done({ text: "", note: "Gate code 1234 dog in yard" }))!.text).toBe("Typed on the video: Gate code 1234 dog in yard");
    expect(queueBody(video({ description: "Back fascia rotten" }), "94359365", null).note).toBe("Back fascia rotten");
  });
  it("looks at projects with new photos, each at most every 30 minutes", () => {
    const now = Date.parse("2026-12-12T20:00:00Z");
    const photos = [{ project_id: 1, created_at: "2026-12-12T19:00:00Z" }, { project_id: 2, created_at: "2026-12-12T19:50:00Z" }, { project_id: 3, created_at: "2026-12-01T19:00:00Z" }, { project_id: 4, created_at: "2026-12-12T18:00:00Z" }];
    expect(projectsToLook(photos, {}, now)).toEqual(["2", "1", "4"]);
    expect(projectsToLook(photos, { "2": now - 10 * 60_000 }, now)).toEqual(["1", "4"]);
    expect(projectsToLook(photos, {}, now, 1)).toEqual(["2"]);
  });
});

describe("projectVideos (readers: list and cache only, never transcribe)", () => {
  it("costs one call and gives nothing for a project without videos", async () => {
    const seen = stub({ videos: [] });
    expect(await projectVideos(env, ["94359365"])).toEqual({ walks: [], calls: 1, ok: true, queued: 0 });
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe("https://api.companycam.com/public_api/v1/projects/94359365/videos?limit=50");
  });
  it("puts a new video on the queue and gives no text yet", async () => {
    const seen = stub({ videos: [video()], rows: [] });
    const r = await projectVideos(env, ["94359365"]);
    expect(r).toMatchObject({ walks: [], calls: 3, ok: true, queued: 1 });
    const post = seen.find((s) => s.method === "POST")!;
    expect(post.body).toMatchObject({ kind: "ccvid", company: "all", body: { videoId: "16601133", status: "pending", key: KEY } });
    // Never fetches the video or calls a model here.
    expect(seen.some((s) => s.url.includes("s3.amazonaws.com"))).toBe(false);
  });
  it("gives a transcribed video from the cache and writes nothing", async () => {
    const seen = stub({ videos: [video()], rows: [{ id: 7, body: done() }] });
    const r = await projectVideos(env, ["94359365"]);
    expect(r.calls).toBe(2);
    expect(r.walks.map((w) => w.text)).toEqual([SAID]);
    expect(seen.filter((s) => s.method !== "GET")).toHaveLength(0);
  });
  it("skips videos CompanyCam has not finished, and those not on the list any more", async () => {
    stub({ videos: [video({ status: "processing" })], rows: [{ id: 7, body: done() }] });
    expect((await projectVideos(env, ["94359365"])).walks).toEqual([]);
  });
  it("gives the cached transcripts when the videos list fails, so the read hash stays the same", async () => {
    stub({ videos: "fail", rows: [{ id: 7, body: done() }] });
    const r = await projectVideos(env, ["94359365"]);
    expect(r.ok).toBe(true);
    expect(r.walks.map((w) => w.key)).toEqual([KEY]);
  });
  it("says ok false when the cache cannot be read or there are no calls left for it", async () => {
    stub({ videos: [video()], rows: "fail" });
    expect((await projectVideos(env, ["94359365"])).ok).toBe(false);
    stub({ videos: [video()], rows: [] });
    const tight = await projectVideos(env, ["94359365"], { maxCalls: 1 });
    expect(tight).toMatchObject({ ok: false, calls: 1 });
  });
  it("does nothing when switched off or without a token", async () => {
    const seen = stub({ videos: [video()] });
    expect(await projectVideos({ ...env, CC_VIDEO: "off" } as unknown as Env, ["1"])).toEqual({ walks: [], calls: 0, ok: true, queued: 0 });
    expect(await projectVideos({} as Env, ["1"])).toEqual({ walks: [], calls: 0, ok: true, queued: 0 });
    expect(seen).toHaveLength(0);
  });
});

describe("projectWalks with videos", () => {
  it("a job without videos hashes exactly as before", async () => {
    stub({ videos: [], pages: [] });
    const before = await projectWalks(env, ["94359365"], { maxFetch: 1, maxCalls: 4 });
    const after = await projectWalks(env, ["94359365"], { maxFetch: 1, maxCalls: 4, videos: 3 });
    expect(walkHashPart(walkKeys(after.walks))).toBe(walkHashPart(walkKeys(before.walks)));
    expect(walkHashPart(walkKeys(after.walks))).toBe("");
    expect(after.calls).toBe(before.calls + 1);
  });
  it("lists only as many projects as the calls can list and still read the cache", async () => {
    let seen = stub({ videos: [video()], rows: [{ id: 7, body: done() }], pages: [] });
    const two = await projectWalks(env, ["1", "2"], { maxFetch: 1, maxCalls: 4, videos: 2 });
    expect(seen.filter((s) => s.url.includes("/videos"))).toHaveLength(1);
    expect(two.walks.map((w) => w.id)).toEqual(["vid:16601133"]);
    seen = stub({ videos: [video()], rows: [{ id: 7, body: done() }], pages: [] });
    await projectWalks(env, ["1", "2"], { maxFetch: 1, maxCalls: 4, videos: 1 });
    expect(seen.some((s) => s.url.includes("/videos"))).toBe(false);
  });
  it("adds a transcribed video after the walkthroughs, its key in the hash", async () => {
    stub({ videos: [video()], rows: [{ id: 7, body: done() }], pages: [] });
    const r = await projectWalks(env, ["94359365"], { maxFetch: 1, maxCalls: 4, videos: 3 });
    expect(r.walks.map((w) => w.id)).toEqual(["vid:16601133"]);
    expect(walkHashPart(walkKeys(r.walks))).toBe(`\nwalk:${KEY}`);
  });
  it("reads no videos without the videos option (callers that did not ask)", async () => {
    const seen = stub({ videos: [video()], rows: [{ id: 7, body: done() }], pages: [] });
    const r = await projectWalks(env, ["94359365"]);
    expect(r.walks).toEqual([]);
    expect(seen.some((s) => s.url.includes("/videos"))).toBe(false);
  });
});

describe("transcribe", () => {
  it("streams the whole file into the turbo model labelled audio/mp4", async () => {
    stub({});
    const run = vi.fn(async () => ({ text: SAID }));
    const r = await transcribe({ run }, PLAY);
    expect(r.text).toBe(SAID);
    const [model, input] = run.mock.calls[0] as unknown as [string, { audio: { body: unknown; contentType: string } }];
    expect(model).toBe(VIDEO_MODEL);
    expect(model).toBe("@cf/openai/whisper-large-v3-turbo");
    expect(input.audio.contentType).toBe("audio/mp4");
    expect(input.audio.body).toBeInstanceOf(ReadableStream);
    // Never a Range header: a cut file cannot be decoded.
    const call = (fetch as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0];
    expect(JSON.stringify(call[1]?.headers ?? {})).not.toMatch(/Range/i);
  });
  it("refuses a file that is too big without sending it, and times out", async () => {
    stub({ file: new Response("x", { status: 200, headers: { "content-length": String(900 * 1024 * 1024) } }) });
    const run = vi.fn(async () => ({ text: SAID }));
    await expect(transcribe({ run }, PLAY)).rejects.toThrow(/^too big/);
    expect(run).not.toHaveBeenCalled();
    stub({});
    await expect(transcribe({ run: () => new Promise(() => undefined) }, PLAY, { timeoutMs: 20 })).rejects.toThrow(/timed out/);
  });
});

describe("ccvTick", () => {
  const T = Date.parse("2026-12-12T20:13:00Z");
  const queued: VidRow = { id: 7, body: { videoId: "16601133", projectId: "94359365", key: KEY, status: "pending", tries: 0, by: "Sam Crew", at: "2026-01-27T00:00:00.000Z", secs: 154, text: "" } };
  const withAi = (run: (m: string, i: unknown) => Promise<unknown>) => ({ ...env, AI: { run } }) as unknown as Env;
  const lastPatch = (seen: ReturnType<typeof stub>) => seen.filter((s) => s.method === "PATCH").at(-1)!.body as { body: VidBody };
  it("waits for its minutes, a token, the switch and the AI binding", async () => {
    stub({ rows: [queued], videos: [video()] });
    const ai = withAi(async () => ({ text: SAID }));
    expect(await ccvTick(ai, Date.parse("2026-12-12T20:02:00Z"))).toBe(false);
    // 4pm Pacific (Atlas and the takedown recut): no video work.
    expect(await ccvTick(ai, Date.parse("2026-12-13T00:13:00Z"))).toBe(false);
    expect(await ccvTick(env, T)).toBe(false);
    expect(await ccvTick({ ...ai, CC_VIDEO: "off" } as unknown as Env, T)).toBe(false);
  });
  it("claims the oldest queued video, hears it and caches the words", async () => {
    const seen = stub({ rows: [queued], videos: [video()] });
    const run = vi.fn(async () => ({ text: ` ${SAID} ` }));
    const r = await ccvTick(withAi(run), T);
    expect(r).toMatchObject({ video: "16601133" });
    expect(String((r as Record<string, unknown>).did)).toMatch(/^transcribed: \d+ words/);
    const patches = seen.filter((s) => s.method === "PATCH");
    expect((patches[0].body as { body: VidBody }).body).toMatchObject({ status: "failed", tries: 1, err: "started, not finished" });
    expect(lastPatch(seen).body).toMatchObject({ status: "done", text: SAID, textKey: KEY, tries: 1 });
    expect(run).toHaveBeenCalledTimes(1);
    // Calls: queue read, duplicate check, claim, list, file, save (and the model).
    expect(seen.length).toBe(6);
    expect(seen[0].url).toContain("order=body->>retryAt.asc.nullsfirst,id.asc");
  });
  it("caches no speech as done with no words", async () => {
    const seen = stub({ rows: [queued], videos: [video()] });
    const r = await ccvTick(withAi(async () => ({ text: "Thank you." })), T);
    expect((r as Record<string, unknown>).did).toBe("no speech heard");
    expect(lastPatch(seen).body).toMatchObject({ status: "done", text: "", words: 0 });
  });
  it("a failure is cached with a retry time and never throws", async () => {
    const seen = stub({ rows: [queued], videos: [video()] });
    const r = await ccvTick(withAi(async () => { throw new Error("8008: Internal server error"); }), T);
    expect(String((r as Record<string, unknown>).did)).toMatch(/^failed: 8008/);
    expect(lastPatch(seen).body).toMatchObject({ status: "failed", tries: 1, err: "8008: Internal server error" });
    expect(Date.parse(lastPatch(seen).body.retryAt!)).toBeGreaterThan(Date.now());
  });
  it("hears only the newest row of a video and sets older duplicates aside", async () => {
    const dup: VidRow = { id: 9, body: { ...queued.body } };
    const seen = stub({ rows: [queued, dup], videos: [video()] });
    const run = vi.fn(async () => ({ text: SAID }));
    const r = await ccvTick(withAi(run), T);
    expect(r).toMatchObject({ video: "16601133", duplicates: 1 });
    const patches = seen.filter((s) => s.method === "PATCH");
    expect(patches[0].url).toContain("id=eq.7");
    expect((patches[0].body as { body: VidBody }).body).toMatchObject({ status: "skipped", why: "duplicate row" });
    expect(patches.at(-1)!.url).toContain("id=eq.9");
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("skips a video that timed out MAX_TIMEOUTS times (a timeout may still be charged)", async () => {
    const seen = stub({ rows: [{ id: 7, body: { ...queued.body, status: "failed", tries: 1, timeouts: MAX_TIMEOUTS - 1, retryAt: "2026-01-01T00:00:00Z" } }], videos: [video()] });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const p = ccvTick(withAi(() => new Promise(() => undefined)), T);
      await vi.advanceTimersByTimeAsync(130_000);
      await p;
    } finally { vi.useRealTimers(); }
    expect(lastPatch(seen).body).toMatchObject({ status: "skipped", timeouts: MAX_TIMEOUTS });
  });
  it("a card waiting for its notes hears only its own job's videos, and never looks", async () => {
    const seen = stub({ rows: [queued], videos: [video()] });
    const r = await ccvTick(withAi(async () => ({ text: SAID })), Date.parse("2026-12-12T20:03:00Z"), undefined, true, { hearOnly: true, project: "94359365" });
    expect(r).toMatchObject({ video: "16601133" });
    expect(seen[0].url).toContain("body->>projectId=eq.94359365");
    expect(seen.some((s) => s.url.includes("/photos"))).toBe(false);
  });
  it("counts a project's videos still waiting to be heard", async () => {
    stub({ rows: [queued, { id: 3, body: done({ videoId: "5" }) }] });
    expect(await videosDue(env, "94359365", Date.parse("2026-12-12T20:00:00Z"))).toBe(1);
    expect(await videosDue(env, "abc")).toBe(0);
  });
  it("gives up after MAX_TRIES", async () => {
    const seen = stub({ rows: [{ id: 7, body: { ...queued.body, status: "failed", tries: MAX_TRIES - 1, retryAt: "2026-01-01T00:00:00Z" } }], videos: [video()] });
    await ccvTick(withAi(async () => { throw new Error("3030: Failed to decode audio file"); }), T);
    expect(lastPatch(seen).body).toMatchObject({ status: "skipped", tries: MAX_TRIES });
  });
  it("skips a long video, marks a deleted one gone, and waits for one not ready", async () => {
    let seen = stub({ rows: [queued], videos: [video({ duration: 1200 })] });
    const run = vi.fn(async () => ({ text: SAID }));
    await ccvTick(withAi(run), T);
    expect(lastPatch(seen).body).toMatchObject({ status: "skipped" });
    seen = stub({ rows: [queued], videos: [] });
    await ccvTick(withAi(run), T);
    expect(lastPatch(seen).body).toMatchObject({ status: "gone" });
    seen = stub({ rows: [queued], videos: [video({ playback_url: undefined })] });
    await ccvTick(withAi(run), T);
    expect(lastPatch(seen).body).toMatchObject({ status: "failed", err: "not ready in CompanyCam" });
    expect(run).not.toHaveBeenCalled();
  });
  it("on minutes 3 and 33 looks at projects with new photos, queues their videos and does nothing more", async () => {
    const seen = stub({ photos: [{ project_id: 94359365, created_at: new Date(Date.now() - 3_600_000).toISOString() }], videos: [video()], rows: [] });
    const run = vi.fn(async () => ({ text: SAID }));
    const r = await ccvTick(withAi(run), Date.parse("2026-12-12T20:33:00Z"));
    expect(r).toMatchObject({ looked: 1, queued: 1 });
    expect(r).not.toHaveProperty("video");
    expect(run).not.toHaveBeenCalled();
    expect(seen.some((s) => s.method === "POST" && (s.body as { kind?: string }).kind === "ccvid")).toBe(true);
    expect(seen.some((s) => s.method === "POST" && (s.body as { kind?: string }).kind === "ccvstate")).toBe(true);
  });
});

describe("videos on the card and in the notes (team only)", () => {
  const w = vidWalk(done())!;
  it("reads a video near the card's visit as a note kept whole, not one from another visit", () => {
    const at = Date.parse("2026-01-27T01:00:00Z");
    const said = notesAround([], at, [w])!;
    expect(said.notes.map((n) => n.text)).toEqual([SAID]);
    expect(said.notes[0].label).toMatch(/^CompanyCam video by Sam/);
    expect(notesAround([], Date.parse("2026-02-10T00:00:00Z"), [w])).toBeNull();
  });
  it("anchors the card's window on the photos, so a video from a later visit never moves it", () => {
    const photos = [{ captured_at: Date.parse("2026-01-27T00:00:00Z") / 1000 }];
    const later = { ...w, id: "vid:2", at: "2026-03-01T00:00:00.000Z" };
    expect(recentWalks(photos, [w, later]).map((x) => x.id)).toEqual([w.id]);
    expect(recentWalks([], [w, later]).map((x) => x.id)).toEqual([later.id]);
  });
  it("Rivet leaves out a video from long before the job", () => {
    expect(videoFits("2026-01-01T00:00:00Z", "2026-12-01T00:00:00Z")).toBe(false);
    expect(videoFits("2026-11-20T00:00:00Z", "2026-12-01T00:00:00Z")).toBe(true);
    expect(videoFits("", "2026-12-01T00:00:00Z")).toBe(true);
    expect(videoFits("2026-01-01T00:00:00Z", null)).toBe(true);
  });
  it("lists videos apart from walkthroughs, never as not shared", () => {
    const card = withWalks(cleanCard({}), [w]);
    expect(card.walks).toBeUndefined();
    expect(card.videos).toEqual([{ by: "Sam Crew", secs: 154, at: "2026-01-27T00:00:00.000Z" }]);
    expect(cardFlags(card, true, true).join(" ")).not.toMatch(/not shared/);
    expect(withWalks(card, [w])).toBe(card);
    expect(cleanCard(JSON.parse(JSON.stringify(card))).videos).toEqual(card.videos);
    expect(videoLines(card.videos)[1]).toBe("- Video by Sam Crew, 3 min, Jan 26");
    expect(spokenLines(card).join("\n")).toMatch(/CompanyCam videos heard/);
    expect(videoLines(undefined)).toEqual([]);
  });
  it("keeps the spoken story first and a video within the walkthroughs' share", () => {
    const picked = pickNotes([{ text: "short photo note about the gutters", by: "Sam" }, walkNote(w)]);
    expect(picked.map((p) => p.whole)).toEqual([true, true]);
  });
  it("job learning reads a video a sentence at a time, the other company's sentences dropped", () => {
    const notes = walkCcNotes([{ at: w.at, by: w.by, text: "The front gutter is sagging. The warm white lights are on the roof. Three downspouts here.", video: w.video }]);
    expect(notes).toHaveLength(3);
    expect(ownNotes("dunzo", notes).map((n) => n.t)).toEqual(["The front gutter is sagging.", "Three downspouts here."]);
    // A walkthrough is still split by line only.
    expect(walkCcNotes([{ at: w.at, by: null, text: "A: one. Two." }])).toHaveLength(1);
  });
});
