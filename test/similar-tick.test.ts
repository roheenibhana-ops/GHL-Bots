import { describe, expect, it, vi } from "vitest";

// The history harvest with a faked database (one simhist row kept in memory) and a faked Jobber: nothing leaves the test.
const db = vi.hoisted(() => ({ row: null as null | { id: number; body: unknown }, posts: 0, patches: 0, reads: [] as string[] }));
const jb = vi.hoisted(() => ({ calls: [] as { account: string; vars: Record<string, unknown> }[], pages: [] as unknown[], throttle: false, fail: false }));
vi.mock("../src/db", () => ({
  sb: async (_env: unknown, method: string, path: string, body?: { body?: unknown; company?: string }) => {
    if (method === "GET") { db.reads.push(path); return db.row ? [db.row] : []; }
    if (method === "POST") { db.posts++; db.row = { id: 1, body: body!.body }; return []; }
    if (method === "PATCH") { db.patches++; db.row = { id: 1, body: body!.body }; return []; }
    return [];
  },
  sbAll: async (_env: unknown, path: string) => { db.reads.push(path); return []; },
}));
vi.mock("../src/jobber", async (orig) => ({
  ...(await orig<typeof import("../src/jobber")>()),
  gql: async (_env: unknown, account: string, _q: string, vars: Record<string, unknown>) => {
    jb.calls.push({ account, vars });
    if (jb.throttle) throw new Error("Throttled");
    if (jb.fail) throw new Error("Field 'nope' does not exist");
    return jb.pages.shift();
  },
}));

import { simTick, type SimStore } from "../src/similar";
import type { Env } from "../src/types";

const env = {} as Env;
// 2026-12-12 10:30 UTC: an even hour, so Dunzo's turn.
const T = Date.parse("2026-12-12T10:30:00Z");
const page = (ids: string[], more: boolean) => ({ jobs: { nodes: ids.map((id, i) => ({ id, jobNumber: 100 + i, title: "Gutter cleaning", completedAt: "2026-05-01T20:00:00Z", client: { name: "Ann Lee" },
  property: { address: { street1: `${i} Oak St`, city: "Folsom", postalCode: "95630" } }, lineItems: { nodes: [{ name: "Gutter cleaning, 2 story", description: null, quantity: 2400 }, { name: "Clog Hog downspout filter", description: null, quantity: 6 }] } })),
  pageInfo: { hasNextPage: more, endCursor: more ? "c1" : null } } });

describe("simTick: the hourly history harvest", () => {
  it("runs on minute 30 only, folds the records in first, then pages back through Jobber and keeps its place", async () => {
    expect(await simTick(env, T - 60_000)).toBe(false);
    // First: the records (one read of mat and one of jl), no Jobber call.
    expect(await simTick(env, T)).toBe(true);
    expect(jb.calls).toHaveLength(0);
    expect(db.reads.some((p) => p.includes("kind=eq.mat&company=eq.dunzo"))).toBe(true);
    expect(db.reads.some((p) => p.includes("kind=eq.jl&company=eq.dunzo"))).toBe(true);
    // Then one page a run, from July 2025 up to the first run, with the cursor kept.
    jb.pages.push(page(["A", "B"], true));
    await simTick(env, T + 3_600_000 * 2);
    expect(jb.calls[0]).toMatchObject({ account: "dunzo", vars: { f: { completedAt: { after: "2025-07-01T00:00:00Z" } }, c: null } });
    let s = db.row!.body as SimStore;
    expect(Object.keys(s.lines)).toEqual(["A", "B"]);
    expect(s.lines.A).toMatchObject({ downspouts: 6, stories: 2, sqft: 2400, zip: "95630" });
    expect(s.back).toMatchObject({ cursor: "c1", done: false });
    const before = s.back.before;
    // Throttled: nothing lost, the same place next time.
    jb.throttle = true;
    // Throttled: false, so the rest of the minute (Quote draft, the flows) still runs.
    expect(await simTick(env, T + 3_600_000 * 4)).toBe(false);
    jb.throttle = false;
    s = db.row!.body as SimStore;
    expect(s.back.cursor).toBe("c1");
    expect(s.log[0].note).toMatch(/busy/);
    jb.pages.push(page(["C"], false));
    await simTick(env, T + 3_600_000 * 6);
    expect(jb.calls[2].vars).toMatchObject({ c: "c1", f: { completedAt: { before } } });
    s = db.row!.body as SimStore;
    expect(s.back.done).toBe(true);
    expect(Object.keys(s.lines).sort()).toEqual(["A", "B", "C"]);
    // Done for today: no Jobber call until tomorrow's forward page.
    const n = jb.calls.length;
    expect(await simTick(env, T + 3_600_000 * 8)).toBe(false);
    expect(jb.calls.length).toBe(n);
    // Odd hours are Lights' turn.
    db.row = null;
    await simTick(env, T + 3_600_000);
    expect(db.reads.some((p) => p.includes("kind=eq.ll&company=eq.lights"))).toBe(true);
  });
  it("reads only the record fields it uses, and rests 24 hours after 3 problems in a row", async () => {
    db.row = null; db.reads = []; jb.calls = []; jb.pages = [];
    await simTick(env, T);
    expect(db.reads.find((p) => p.includes("kind=eq.mat"))).toMatch(/select=jobId:body->jobId,.*list:body->list,preAt:body->pre->at/);
    jb.fail = true;
    for (let i = 1; i <= 3; i++) expect(await simTick(env, T + 3_600_000 * 2 * i)).toBe(false);
    const s = db.row!.body as SimStore;
    expect(s.errUntil).toBeTruthy();
    expect(s.log[0].note).toMatch(/resting 24 hours/);
    const n = jb.calls.length;
    expect(n).toBe(3);
    // Resting: no Jobber call on the next turn.
    expect(await simTick(env, T + 3_600_000 * 8)).toBe(false);
    expect(jb.calls.length).toBe(n);
    jb.fail = false;
  });
  it("does nothing when switched off", async () => {
    expect(await simTick({ SIMILAR_JOBS: "off" } as unknown as Env, T)).toBe(false);
  });
});
