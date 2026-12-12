import { afterEach, describe, expect, it, vi } from "vitest";
import { isWalkthrough, pickWalks, projectWalks, shareToken, walkHashPart, walkKey, walkKeys, walkReadable, walkText, type CcPage, type Walk } from "../src/companycam";
import { ccNotesText, pickNotes, walkNote } from "../src/crewnotes";
import { cardFlags, cleanCard, notesAround, withWalks } from "../src/reportcard";
import { recentWalks } from "../src/cardnotes";
import { spokenLines, walkLines } from "../src/cardauto";
import { ownNotes, walkCcNotes } from "../src/joblearn";
import { lightsWalks, walkLines as llWalkLines } from "../src/lightsload";
import type { Env } from "../src/types";
import { ccwalkShare as share } from "./fixtures/ccwalk-share";

// A test walkthrough (names changed), trimmed: image links replaced, capture details dropped.
const URL1 = "https://app.companycam.com/project_page/abcDEF123_-x";
const page = (o: Partial<CcPage> = {}): CcPage => ({ id: 101, project_id: 1001, type: "Pages::WalkthroughSummary", title: "Front of house", draft: false, shared: true, share_url: URL1, access_limited: false, created_at: "2026-12-12T16:08:13Z", updated_at: "2026-12-12T16:10:00Z", creator: { id: 1, name: "Clark Tester" }, ...o });
const walk = (o: Partial<Walk> = {}): Walk => ({ id: "101", title: "Front of house", by: "Clark Tester", at: "2026-12-12T16:08:13Z", updated: "2026-12-12T16:10:00Z", url: URL1, shared: true, text: "Gutters: front run sagging; 3 downspouts", key: "101:2026-12-12T16:10:00.000Z", ...o });

describe("walkText", () => {
  it("turns the CompanyCam summary into sections and plain lines", () => {
    const w = walkText(share.data.tiptapContent);
    expect(w.sections.map((s) => s.heading)).toEqual(["Table, bench, and Christmas tree decor", "Kids Play Area and Holiday Decor", "Kitchen Bath and Living Area Furnishings", "Living room items and future rug replacement", "Chandelier and Updated Area"]);
    expect(w.sections[0].items).toEqual(["8-foot bench and 8-foot table present", "8 picture frames", "10-foot Christmas tree with warm white minis and pink minis wrapped around it"]);
    expect(w.sections[0].photos).toEqual(["https://img.companycam.com/fixture/1.jpg", "https://img.companycam.com/fixture/2.jpg"]);
    expect(w.sections[4].photos).toHaveLength(2);
    const lines = w.text.split("\n");
    expect(lines).toHaveLength(5);
    expect(lines[0]).toBe("Table, bench, and Christmas tree decor: 8-foot bench and 8-foot table present; 8 picture frames; 10-foot Christmas tree with warm white minis and pink minis wrapped around it");
    // Photo capture details (who took it, when) are not text.
    expect(w.text).not.toMatch(/Clark Tester|08:06|img\.companycam/);
  });
  it("never throws on strange documents and reads unknown nodes for text", () => {
    expect(walkText(null)).toEqual({ sections: [], text: "" });
    expect(walkText("nonsense").text).toBe("");
    expect(walkText({ type: "doc", content: [null, 5, { type: "mystery", content: [{ type: "paragraph", content: [{ type: "text", text: "Loose  note" }] }] }] }).text).toBe("Loose note");
    const nested = { type: "doc", content: [{ type: "heading", content: [{ type: "text", text: "Back" }] }, { type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Leak" }, { type: "hardBreak" }, { type: "text", text: "at seam" }] }, { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "left corner" }] }] }] }] }] }] };
    expect(walkText(nested).text).toBe("Back: Leak at seam; left corner");
    const long = { type: "doc", content: Array.from({ length: 200 }, (_, i) => ({ type: "paragraph", content: [{ type: "text", text: `item number ${i} words` }] })) };
    expect(walkText(long, 300).text.length).toBeLessThanOrEqual(300);
  });
});

describe("which walkthroughs", () => {
  it("reads only shared walkthrough summaries with a CompanyCam share link", () => {
    expect(shareToken(URL1)).toBe("abcDEF123_-x");
    expect(shareToken("https://evil.example.com/project_page/abcdefgh")).toBeNull();
    expect(isWalkthrough(page())).toBe(true);
    expect(isWalkthrough(page({ type: "Pages::Report" }))).toBe(false);
    expect(walkReadable(page())).toBe(true);
    expect(walkReadable(page({ shared: false }))).toBe(false);
    expect(walkReadable(page({ access_limited: true }))).toBe(false);
    expect(walkReadable(page({ draft: true }))).toBe(false);
    expect(walkReadable(page({ share_url: null }))).toBe(false);
  });
  it("picks walkthroughs only, no drafts, newest first, at most 3", () => {
    const got = pickWalks([page({ id: 1, created_at: "2026-12-01T00:00:00Z" }), page({ id: 2, type: "Pages::Report", created_at: "2026-12-11T00:00:00Z" }), page({ id: 3, draft: true }), page({ id: 4, created_at: "2026-12-10T00:00:00Z" }), page({ id: 5, created_at: "2026-12-09T00:00:00Z" }), page({ id: 6, created_at: "2026-11-01T00:00:00Z" }), page({ id: 4, created_at: "2026-12-10T00:00:00Z" })]);
    expect(got.map((p) => p.id)).toEqual([4, 5, 1]);
  });
});

describe("cache keys and read hashes", () => {
  it("keys a walkthrough by page id and when it last changed", () => {
    expect(walkKey(page())).toBe("101:2026-12-12T16:10:00.000Z");
    expect(walkKey(page({ updated_at: "2026-12-13T01:00:00Z" }))).not.toBe(walkKey(page()));
    expect(walkKey(page({ updated_at: null }))).toBe("101:2026-12-12T16:08:13.000Z");
  });
  it("adds nothing to a read hash for a job without a walkthrough", () => {
    expect(walkHashPart(undefined)).toBe("");
    expect(walkHashPart([])).toBe("");
    expect(walkKeys([walk({ text: "" })])).toEqual([]);
    expect(walkKeys([walk()])).toEqual(["walk:101:2026-12-12T16:10:00.000Z"]);
    expect(walkHashPart(walkKeys([walk()]))).toBe("\nwalk:101:2026-12-12T16:10:00.000Z");
  });
});

describe("projectWalks", () => {
  afterEach(() => vi.unstubAllGlobals());
  const env = { COMPANYCAM_TOKEN: "t", SUPABASE_URL: "https://sb.example", SUPABASE_SERVICE_KEY: "k" } as unknown as Env;
  function stub(pages: CcPage[], cached: { key: string; text: string } | null) {
    const seen: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => {
      const url = String(u);
      seen.push(`${init?.method ?? "GET"} ${url}`);
      const json = (x: unknown) => new Response(JSON.stringify(x), { status: 200 });
      if (url.includes("/public_api/v1/projects/") && url.includes("/pages")) return json({ data: pages, meta: { has_next: false } });
      if (url.includes("/rest/v1/library") && (init?.method ?? "GET") === "GET") return json(cached ? [{ id: 9, body: { pageId: "101", ...cached } }] : []);
      if (url.includes("/rest/v1/library")) return new Response("", { status: 201 });
      if (url.startsWith("https://app.companycam.com/v3/pages/share/")) return json(share);
      return new Response("no", { status: 404 });
    }));
    return seen;
  }
  it("fetches a new walkthrough once and caches it", async () => {
    const seen = stub([page()], null);
    const r = await projectWalks(env, ["1001"]);
    expect(r.walks).toHaveLength(1);
    expect(r.walks[0].text).toMatch(/^Table, bench/);
    expect(r.walks[0].by).toBe("Clark Tester");
    expect(r.calls).toBe(4);
    expect(seen.filter((s) => s.startsWith("POST")).length).toBe(1);
    // The share link is read with no token.
    const shareCall = (fetch as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls.find((c) => String(c[0]).includes("/v3/pages/share/"))!;
    expect(JSON.stringify(shareCall[1]?.headers ?? {})).not.toMatch(/Bearer/);
  });
  it("uses the cache while the walkthrough is unchanged, and fetches again once it changes", async () => {
    let seen = stub([page()], { key: "101:2026-12-12T16:10:00.000Z", text: "cached text" });
    let r = await projectWalks(env, ["1001"]);
    expect(r.walks[0].text).toBe("cached text");
    expect(r.calls).toBe(2);
    expect(seen.some((s) => s.includes("/v3/pages/share/"))).toBe(false);
    seen = stub([page({ updated_at: "2026-12-12T18:00:00Z" })], { key: "101:2026-12-12T16:10:00.000Z", text: "cached text" });
    r = await projectWalks(env, ["1001"]);
    expect(r.walks[0].text).toMatch(/^Table, bench/);
    expect(seen.filter((s) => s.startsWith("PATCH")).length).toBe(1);
  });
  it("lists a walkthrough that is not shared without reading it, and stays inside its calls", async () => {
    const seen = stub([page({ shared: false, share_url: null })], null);
    const r = await projectWalks(env, ["1001"]);
    expect(r.walks).toEqual([expect.objectContaining({ shared: false, url: null, text: "" })]);
    expect(r.calls).toBe(1);
    expect(seen).toHaveLength(1);
    stub([page()], null);
    const tight = await projectWalks(env, ["1001"], { maxCalls: 2 });
    expect(tight.calls).toBeLessThanOrEqual(2);
    expect(tight.walks[0].text).toBe("");
  });
  it("costs nothing without a CompanyCam token", async () => {
    const r = await projectWalks({} as Env, ["1"]);
    expect(r).toEqual({ walks: [], calls: 0, ok: true });
  });
  function stub2(o: { listFails?: boolean; libFails?: boolean; rows?: unknown[]; emptyShare?: boolean; pages?: CcPage[] }) {
    const seen: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string, init?: RequestInit) => {
      const url = String(u);
      seen.push(`${init?.method ?? "GET"} ${url}`);
      const json = (x: unknown) => new Response(JSON.stringify(x), { status: 200 });
      if (url.includes("/public_api/v1/projects/") && url.includes("/pages")) return o.listFails ? new Response("busy", { status: 503 }) : json({ data: o.pages ?? [page()], meta: { has_next: false } });
      if (url.includes("/rest/v1/library") && (init?.method ?? "GET") === "GET") return o.libFails ? new Response("down", { status: 500 }) : json(o.rows ?? []);
      if (url.includes("/rest/v1/library")) return new Response("", { status: 201 });
      if (url.startsWith("https://app.companycam.com/v3/pages/share/")) return json(o.emptyShare ? { data: { title: "x", tiptapContent: { type: "doc", content: [] } } } : share);
      return new Response("no", { status: 404 });
    }));
    return seen;
  }
  it("gives the cached walkthroughs when the pages list fails, so the read hash stays the same", async () => {
    const before = await (async () => { stub2({ rows: [{ id: 9, body: { pageId: "101", key: "101:2026-12-12T16:10:00.000Z", text: "cached text" } }] }); return projectWalks(env, ["1001"]); })();
    const seen = stub2({ listFails: true, rows: [{ id: 9, body: { pageId: "101", projectId: "1001", key: "101:2026-12-12T16:10:00.000Z", text: "cached text", title: "Front of house", by: "Clark Tester", at: "2026-12-12T16:08:13.000Z", url: URL1 } }, { id: 8, body: { pageId: "101", key: "101:old", text: "older" } }] });
    const r = await projectWalks(env, ["1001"]);
    expect(r.ok).toBe(true);
    expect(walkKeys(r.walks)).toEqual(walkKeys(before.walks));
    expect(r.walks[0]).toMatchObject({ text: "cached text", projectId: "1001", shared: true });
    expect(seen.some((x) => x.includes("projectId=in.(%221001%22)") || x.includes('projectId=in.("1001")'))).toBe(true);
  });
  it("says not ok, and writes nothing, when the cache cannot be read", async () => {
    let seen = stub2({ libFails: true });
    let r = await projectWalks(env, ["1001"]);
    expect(r.ok).toBe(false);
    expect(r.walks[0].text).toBe("");
    expect(seen.some((x) => x.startsWith("POST") || x.startsWith("PATCH") || x.includes("/v3/pages/share/"))).toBe(false);
    seen = stub2({ listFails: true, libFails: true });
    r = await projectWalks(env, ["1001"]);
    expect(r.ok).toBe(false);
    expect(r.walks).toEqual([]);
  });
  it("never caches an empty summary, so the next look reads it again", async () => {
    const seen = stub2({ emptyShare: true });
    const r = await projectWalks(env, ["1001"]);
    expect(r.ok).toBe(true);
    expect(r.walks[0].text).toBe("");
    expect(seen.some((x) => x.startsWith("POST") || x.startsWith("PATCH"))).toBe(false);
  });
});

describe("walkthroughs as the crew's notes", () => {
  it("keeps a walkthrough whole beside the longest spoken note", () => {
    const story = "Front gutters packed, about six buckets. ".repeat(40);
    const w = walkNote({ title: "Front of house", by: "Clark Tester", text: "Gutters: front sagging\nDownspouts: 3 crushed" });
    expect(w).toMatchObject({ keep: true, label: 'CompanyCam Walkthrough "Front of house" by Clark', text: "Gutters: front sagging | Downspouts: 3 crushed" });
    const got = pickNotes([{ text: story, by: "Sam" }, { text: "x".repeat(800) }, w], 3000, 2000);
    expect(got.find((n) => n.index === 2)).toMatchObject({ whole: true, label: w.label });
    expect(got.find((n) => n.index === 0)!.text.length).toBeGreaterThan(0);
    expect(got.reduce((s, n) => s + n.text.length, 0)).toBeLessThanOrEqual(2000);
  });
  it("never lets walkthroughs push the spoken story out", () => {
    const story = "Sam: back run sagging, six buckets out. ".repeat(80);
    const big = walkNote({ title: "A", by: "Sam", text: "Part: " + "fact here; ".repeat(400) });
    const big2 = walkNote({ title: "B", by: "Sam", text: "Other: " + "more facts; ".repeat(400) });
    // Rivet with walkthroughs: 2000 a note, 8000 in all, walkthroughs 4000 between them.
    const got = pickNotes([{ text: "short caption" }, { text: story }, big, big2], 2000, 8000);
    expect(got.find((n) => n.index === 1)!.text.length).toBe(2000);
    expect(got.find((n) => n.index === 0)).toBeTruthy();
    expect(got.filter((n) => n.label).reduce((s, n) => s + n.text.length, 0)).toBeLessThanOrEqual(4000);
    // Only walkthroughs: they may use all of it.
    expect(pickNotes([big], 2000, 8000)[0].whole).toBe(true);
    // No walkthrough: exactly as before.
    expect(pickNotes([{ text: "a" }, { text: story }], 2000, 4000).map((n) => n.text.length)).toEqual([1, 2000]);
  });
  it("heads a walkthrough line in Sam's checklist by its name", () => {
    const n = walkNote({ title: "Walk", by: "Sam Smith", text: "Back: 40 ft" });
    const t = ccNotesText([{ at: "Dec 12", t: n.text, keep: true, label: n.label }, { at: "Dec 11", t: "old note" }], String);
    expect(t).toBe('Dec 12 CompanyCam Walkthrough "Walk" by Sam: Back: 40 ft\nDec 11: old note');
  });
  it("takes walkthroughs from the card's visit only, and keeps one that is not shared for the email", () => {
    const at = Date.parse("2026-12-12T16:00:00Z");
    const photos = [{ captured_at: "2026-12-12T16:05:00Z", description: { plain_text_content: "Back corner leaking" }, creator_name: "Sam Smith" }];
    const old = walk({ id: "7", at: "2026-10-01T16:00:00Z", text: "Old visit" });
    const got = notesAround(photos, at, [walk(), old])!;
    expect(got.walks.map((w) => w.id)).toEqual(["101"]);
    expect(got.notes.map((n) => n.label ?? "photo")).toEqual(["photo", 'CompanyCam Walkthrough "Front of house" by Clark']);
    const unshared = notesAround([], at, [walk({ shared: false, url: null, text: "" })])!;
    expect(unshared.notes).toEqual([]);
    expect(unshared.walks).toHaveLength(1);
    expect(notesAround([], at, [])).toBeNull();
    // With no time for the card and none on the photos, a walkthrough's time does not become the anchor.
    expect(notesAround([{ description: { plain_text_content: "no time" } }], 0, [walk()])).toBeNull();
    expect(recentWalks(photos, [walk(), old]).map((w) => w.id)).toEqual(["101"]);
  });
  it("names the walkthroughs on the card for the team and flags one that is not shared", () => {
    const card = cleanCard({ grades: {}, recommendations: [] });
    expect(withWalks(card, [])).toBe(card);
    const c = withWalks(card, [walk(), walk({ id: "2", title: "Side", shared: false, url: null })]);
    expect(c.walks).toEqual([{ title: "Front of house", url: URL1, by: "Clark Tester", shared: true }, { title: "Side", url: null, by: "Clark Tester", shared: false }]);
    // Survives a person's edit, and a link that is not CompanyCam's is dropped.
    expect(cleanCard(c as unknown as Record<string, unknown>).walks).toEqual(c.walks);
    expect(cleanCard({ walks: [{ title: "x", url: "https://evil.example/p", shared: true }] }).walks).toEqual([{ title: "x", url: null, by: null, shared: false }]);
    expect(cleanCard({ walks: [{ title: "y", url: URL1 + "/", shared: true }] }).walks?.[0].shared).toBe(true);
    expect(cardFlags(c, true, true).some((f) => /\("Side"\) is not shared/.test(f))).toBe(true);
    expect(cardFlags(card, true, true).some((f) => /walkthrough/i.test(f))).toBe(false);
    const lines = spokenLines(c);
    expect(lines[0]).toMatch(/CompanyCam walkthroughs/);
    expect(lines[1]).toBe(`- "Front of house" by Clark Tester: ${URL1}`);
    expect(lines[2]).toMatch(/"Side" by Clark Tester: walkthrough not shared, so the app could not read it\. Open it in CompanyCam\./);
    expect(walkLines(undefined)).toEqual([]);
    expect(spokenLines(card)).toEqual([]);
  });
});

describe("company filter and Tinsel", () => {
  it("splits a walkthrough into sections so only the other company's parts are dropped", () => {
    const notes = walkCcNotes([{ at: "2026-12-12T16:08:13Z", by: "Sam Smith", text: "Gutters: back run 60 ft, 3 downspouts\nRoofline: warm white C9 lights 120 ft" }, { at: "", by: null, text: "no time" }]);
    expect(notes).toEqual([{ at: "2026-12-12T16:08:13Z", t: "Gutters: back run 60 ft, 3 downspouts", by: "Sam" }, { at: "2026-12-12T16:08:13Z", t: "Roofline: warm white C9 lights 120 ft", by: "Sam" }]);
    expect(ownNotes("dunzo", notes).map((n) => n.t)).toEqual(["Gutters: back run 60 ft, 3 downspouts"]);
    expect(ownNotes("lights", notes).map((n) => n.t)).toEqual(["Roofline: warm white C9 lights 120 ft"]);
  });
  it("leaves out Tinsel walkthroughs on a project named as Dunzo's and names the project", () => {
    const ws = [walk({ id: "1", projectId: "p1" }), walk({ id: "2", projectId: "p2" }), walk({ id: "3" })];
    const got = lightsWalks(ws, [{ id: "p1", name: "Jane Doe" }, { id: "p2", name: "Jane Doe Dunzo gutters" }]);
    expect(got.map((w) => [w.id, w.project])).toEqual([["1", "Jane Doe"], ["3", undefined]]);
    expect(llWalkLines([{ ...got[0], at: "Dec 12" }], String)[0]).toMatch(/^Dec 12 \(Jane Doe, CompanyCam Walkthrough "Front of house" by Clark\): /);
  });
  it("gives Tinsel one dated line a walkthrough, none without", () => {
    expect(llWalkLines([], String)).toEqual([]);
    expect(llWalkLines([{ title: "Roof", by: "Tyler B", text: "Front: 80 ft\nGarage: 40 ft", at: "Dec 12" }, { title: "Empty", by: null, text: "", at: "x" }], String)).toEqual(['Dec 12 (CompanyCam Walkthrough "Roof" by Tyler): Front: 80 ft | Garage: 40 ft']);
  });
});
