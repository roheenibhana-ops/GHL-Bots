import { beforeEach, describe, expect, it, vi } from "vitest";

// An in memory library for the value cache, and a fake Jobber.
const store: { id: number; kind: string; body: Record<string, unknown> }[] = [];
const calls: string[] = [];
vi.mock("../src/db", () => ({
  sb: async (_env: unknown, method: string, path: string, body?: { kind?: string; body?: Record<string, unknown> }) => {
    calls.push(`${method} ${path.split("?")[0]}`);
    const ck = decodeURIComponent(path.match(/body->>ck=eq\.([^&]+)/)?.[1] ?? "");
    if (method === "GET") return store.filter((r) => r.kind === "uhvalue" && r.body.ck === ck).slice(-1).map((r) => ({ body: r.body }));
    if (method === "PATCH") { const hit = store.filter((r) => r.kind === "uhvalue" && r.body.ck === ck); hit.forEach((r) => { r.body = body!.body!; }); return hit; }
    if (method === "POST") { store.push({ id: store.length + 1, kind: body!.kind!, body: body!.body! }); return null; }
    return null;
  },
  sbAll: async () => store.filter((r) => r.kind === "uhvalue").map((r) => ({ body: r.body })),
}));
let jobber: (account: string, vars: Record<string, unknown>) => unknown = () => ({ clients: { nodes: [] } });
vi.mock("../src/jobber", () => ({
  gql: async (_env: unknown, account: string, _q: string, vars: Record<string, unknown>) => jobber(account, vars),
  isThrottled: (e: unknown) => /Throttled/.test(String((e as Error)?.message ?? e)),
  errorText: (e: unknown) => String((e as Error)?.message ?? e),
}));

import { bandFor, budgetText, gestureBudget, gestureRules, parseBand, parseIdeas, pickValues, pickValuesWhy, readValue, saveValue, validGesture, valueFrom, valueMap, watchBudgetLine, GESTURE_DEFAULTS, type UhValue } from "../src/uhvalue";
import { mergeSettings, validSetting, SETTINGS } from "../src/settings";
import type { Env } from "../src/types";

const R = gestureRules({});

describe("gesture budget settings", () => {
  it("reads a band: a percent or a range, then the smallest and biggest dollars", () => {
    expect(parseBand("4-6,25,75")).toEqual({ pctLo: 4, pctHi: 6, min: 25, max: 75 });
    expect(parseBand("10%, $50, $200")).toEqual({ pctLo: 10, pctHi: 10, min: 50, max: 200 });
    expect(parseBand("15 to 25,100,500")).toEqual({ pctLo: 15, pctHi: 25, min: 100, max: 500 });
  });
  it("refuses bands that do not make sense", () => {
    for (const bad of ["", "5", "5,75,25", "6-4,25,75", "150,25,75", "abc", "5,25,0"]) expect(parseBand(bad)).toBeNull();
  });
  it("defaults are the owner's budgets", () => {
    expect(R.ab).toEqual({ pctLo: 4, pctHi: 6, min: 25, max: 75 });
    expect(R.c).toEqual({ pctLo: 8, pctHi: 12, min: 50, max: 200 });
    expect(R.df).toEqual({ pctLo: 15, pctHi: 25, min: 100, max: 500 });
    expect(R.topSpend).toBe(5000);
    expect(R.clarkOver).toBe(500);
  });
  it("a bad setting falls back to its default, the good ones are kept", () => {
    const r = gestureRules({ GESTURE_AB: "nonsense", GESTURE_C: "10,60,250", GESTURE_TOP_SPEND: "-3", GESTURE_CLARK_OVER: "800" });
    expect(r.ab).toEqual(R.ab);
    expect(r.c).toEqual({ pctLo: 10, pctHi: 10, min: 60, max: 250 });
    expect(r.topSpend).toBe(5000);
    expect(r.clarkOver).toBe(800);
  });
  it("the Settings page validates them, empty means the default", () => {
    expect(SETTINGS.filter((s) => s.key.startsWith("GESTURE_")).map((s) => s.key).sort()).toEqual(Object.keys(GESTURE_DEFAULTS).sort());
    expect(validSetting("GESTURE_C", "8-12,50,200")).toBeNull();
    expect(validSetting("GESTURE_C", "")).toBeNull();
    expect(validSetting("GESTURE_C", "lots")).toMatch(/percent/);
    expect(validSetting("GESTURE_TOP_SPEND", "7500")).toBeNull();
    expect(validSetting("GESTURE_TOP_SPEND", "$7,500")).toMatch(/dollar/);
    expect(validGesture("GESTURE_CLARK_OVER", "0")).toMatch(/dollar/);
  });
  it("saved settings reach the environment", () => {
    const e = mergeSettings({} as Env, { GESTURE_DF: "20,150,600" }) as unknown as Record<string, string>;
    expect(gestureRules(e).df).toEqual({ pctLo: 20, pctHi: 20, min: 150, max: 600 });
  });
});

describe("gestureBudget", () => {
  it("grade A or B: about 5% of the job, between $25 and $75", () => {
    expect(gestureBudget({ grade: "A", jobValue: 1000, rules: R })).toMatchObject({ lo: 40, hi: 60, level: 1, bumped: false, clarkDecides: false, known: true });
    expect(gestureBudget({ grade: "B", jobValue: 200, rules: R })).toMatchObject({ lo: 25, hi: 25 });
    expect(gestureBudget({ grade: "B", jobValue: 5000, rules: R })).toMatchObject({ lo: 75, hi: 75, clarkDecides: false });
    // 6% of a $9,000 job is over $500: the percent decides it is Clark's, whatever the band.
    expect(gestureBudget({ grade: "B", jobValue: 9000, rules: R })).toMatchObject({ lo: 360, hi: 540, clarkDecides: true });
  });
  it("grade C: about 10%, $50 to $200", () => {
    expect(gestureBudget({ grade: "C", jobValue: 1000, rules: R })).toMatchObject({ lo: 80, hi: 120, level: 2 });
    expect(gestureBudget({ grade: "C", jobValue: 300, rules: R })).toMatchObject({ lo: 50, hi: 50 });
  });
  it("grade D or F: 15 to 25%, up to $500", () => {
    expect(gestureBudget({ grade: "D", jobValue: 1200, rules: R })).toMatchObject({ lo: 180, hi: 300, level: 3, clarkDecides: false });
  });
  it("an ordinary D or F customer whose percent of the job goes over $500 is Clark to decide, with the raw range", () => {
    const b = gestureBudget({ grade: "D", jobValue: 4000, rules: R });
    expect(b).toMatchObject({ level: 3, bumped: false, lo: 600, hi: 1000, clarkDecides: true, over: true });
    expect(budgetText(b)).toBe("$600 to $1,000");
    expect(b.why).toMatch(/past the band's \$500/);
    expect(b.why).toMatch(/Clark to decide/);
    expect(gestureBudget({ grade: "F", jobValue: 10000, rules: R })).toMatchObject({ lo: 1500, hi: 2500, clarkDecides: true });
    // Past the band but not over the Clark amount: kept inside the band, not Clark's.
    expect(gestureBudget({ grade: "C", jobValue: 3000, rules: R })).toMatchObject({ lo: 200, hi: 200, clarkDecides: false });
    expect(gestureBudget({ grade: "D", jobValue: 2000, rules: R })).toMatchObject({ lo: 300, hi: 500, clarkDecides: false });
  });
  it("found by name: the reason says to check it is the same person", () => {
    expect(gestureBudget({ grade: "C", jobValue: 1000, rules: R, byName: true }).why).toMatch(/by name/);
  });
  it("unknown job value uses the band's dollar range", () => {
    expect(gestureBudget({ grade: "C", rules: R })).toMatchObject({ lo: 50, hi: 200, known: false });
    expect(gestureBudget({ grade: "A", jobValue: 0, rules: R })).toMatchObject({ lo: 25, hi: 75, known: false });
  });
  it("lifetime spend over $5,000 moves the customer up one band", () => {
    const b = gestureBudget({ grade: "A", jobValue: 1000, lifetime: 6200, rules: R });
    expect(b).toMatchObject({ level: 2, bumped: true, lo: 80, hi: 120 });
    expect(b.why).toMatch(/moved up/);
    expect(gestureBudget({ grade: "A", jobValue: 1000, lifetime: 5000, rules: R }).bumped).toBe(false);
  });
  it("a top customer at D or F can go past $500, and that is Clark to decide", () => {
    expect(bandFor(4, R).max).toBe(1000);
    const b = gestureBudget({ grade: "F", jobValue: 4000, lifetime: 12000, rules: R });
    expect(b).toMatchObject({ level: 4, bumped: true, lo: 600, hi: 1000, clarkDecides: true });
    expect(b.why).toMatch(/Clark to decide/);
    expect(gestureBudget({ grade: "D", lifetime: 8000, rules: R })).toMatchObject({ lo: 100, hi: 1000, clarkDecides: true });
  });
  it("anything over the Clark amount is flagged, whatever the band", () => {
    const r = gestureRules({ GESTURE_C: "10,50,900" });
    expect(gestureBudget({ grade: "C", jobValue: 8000, rules: r })).toMatchObject({ hi: 800, clarkDecides: true });
  });
  it("text: a range or about one amount", () => {
    expect(budgetText({ lo: 50, hi: 120 })).toBe("$50 to $120");
    expect(budgetText({ lo: 75, hi: 75 })).toBe("about $75");
    expect(budgetText({ lo: 600, hi: 1000 })).toBe("$600 to $1,000");
  });
});

describe("job value and lifetime spend", () => {
  const dz = [{ id: "c1", name: "Ann Lee", jobs: { nodes: [
    { jobNumber: 320, title: "Gutter install", total: 2400, createdAt: "2026-10-02T10:00:00Z" },
    { jobNumber: 410, title: "Gutter clean", total: 300, createdAt: "2026-12-01T10:00:00Z" },
    { jobNumber: 411, title: "Test job", total: 999, createdAt: "2026-12-02T10:00:00Z" },
  ] }, quotes: { nodes: [] } }];
  const lt = [{ id: "c9", name: "Ann Lee", jobs: { nodes: [{ jobNumber: 77, title: "Christmas lights", total: 3100, createdAt: "2025-11-01T10:00:00Z" }, { jobNumber: 78, title: "Removal", total: 0, createdAt: "2026-01-05T10:00:00Z" }] } }];
  it("the day cut is in Pacific time, and jobs archived with no work done are left out", () => {
    // 2026-12-02T05:00Z is the evening of Dec 1 in Sacramento: on or before a Dec 1 complaint.
    const late = [{ id: "c1", name: "Ann Lee", jobs: { nodes: [
      { jobNumber: 1, total: 500, createdAt: "2026-11-01T10:00:00Z" },
      { jobNumber: 2, total: 700, createdAt: "2026-12-02T05:00:00Z" },
      { jobNumber: 3, total: 900, createdAt: "2026-12-02T09:00:00Z" },
    ] } }];
    expect(valueFrom({ dunzo: late }, { company: "dunzo", day: "2026-12-01" }).job?.number).toBe(2);
    const arch = [{ id: "c1", name: "Ann Lee", jobs: { nodes: [
      { jobNumber: 4, total: 1000, jobStatus: "archived", createdAt: "2026-10-01T10:00:00Z" },
      { jobNumber: 5, total: 400, jobStatus: "archived", completedAt: "2026-09-02T10:00:00Z", createdAt: "2026-09-01T10:00:00Z" },
    ] } }];
    const v = valueFrom({ dunzo: arch }, { company: "dunzo" });
    expect(v.lifetime.total).toBe(400);
    expect(v.job?.number).toBe(5);
  });
  it("the job is the newest made on or before the complaint day, in the complaint's company", () => {
    const v = valueFrom({ dunzo: dz, lights: lt }, { company: "dunzo", day: "2026-11-15" });
    expect(v.job).toMatchObject({ value: 2400, number: 320, company: "dunzo", kind: "job" });
    expect(v.lifetime).toEqual({ dunzo: 2700, lights: 3100, total: 5800 });
  });
  it("no job before the complaint: the newest job; none at all: an approved quote", () => {
    expect(valueFrom({ dunzo: dz }, { company: "dunzo", day: "2026-01-01" }).job?.number).toBe(410);
    const q = valueFrom({ dunzo: [{ id: "x", name: "B C", jobs: { nodes: [] }, quotes: { nodes: [{ quoteNumber: 5, quoteStatus: "draft", amounts: { total: 900 } }, { quoteNumber: 6, quoteStatus: "approved", amounts: { total: 650 }, createdAt: "2026-12-01" }] } }] }, { company: "dunzo" });
    expect(q.job).toMatchObject({ value: 650, kind: "quote", number: 6 });
    expect(q.lifetime.total).toBe(0);
  });
  it("a known company with no job there falls back to the other company's job", () => {
    expect(valueFrom({ lights: lt }, { company: "dunzo", day: "2026-12-10" }).job?.company).toBe("lights");
  });
});

describe("the value cache", () => {
  beforeEach(() => { store.length = 0; calls.length = 0; });
  it("picks open customers never read first (newest complaint first), then values a week old", () => {
    const now = Date.parse("2026-12-12T12:00:00Z");
    const cands = [
      { ck: "a", resolved: false, day: "2026-12-01", phone: "9165550001" },
      { ck: "b", resolved: false, day: "2026-12-10", phone: "9165550002" },
      { ck: "c", resolved: true, day: "2026-12-11", phone: "9165550003" },
      { ck: "d", resolved: false, day: "2026-12-11", phone: "9165550004" },
      { ck: "e", resolved: false, day: "2026-12-11", phone: "9165550005" },
      { ck: "f", resolved: false, day: "2026-12-11" },
    ];
    const cache = { d: { at: "2026-12-12T01:00:00Z" }, e: { at: "2026-12-04T01:00:00Z" } };
    expect(pickValues(cands, cache, now, 5)).toEqual(["b", "a", "e"]);
    expect(pickValues(cands, cache, now, 1)).toEqual(["b"]);
    // Read two days ago: not again (the old rule read it daily).
    expect(pickValues(cands, { ...cache, e: { at: "2026-12-10T01:00:00Z" } }, now, 5)).toEqual(["b", "a"]);
  });
  it("a newer complaint after the read makes it due; a rescan of an old complaint does not", () => {
    const now = Date.parse("2026-12-12T20:00:00Z");
    const cache = { a: { at: "2026-12-11T18:00:00Z" }, b: { at: "2026-12-11T18:00:00Z" } };
    const cands = [
      { ck: "a", resolved: false, day: "2026-12-12", newest: "2026-12-12T19:00:00Z", phone: "9165550001" },
      { ck: "b", resolved: false, day: "2026-11-01", newest: "2026-12-12T19:00:00Z", phone: "9165550002" },
    ];
    expect(pickValuesWhy(cands, cache, now, 5)).toEqual([{ ck: "a", why: "newer" }]);
  });
  it("saves one row per customer and keeps ideas asked for earlier", async () => {
    const env = {} as Env;
    const v: UhValue = { ck: "p9165550001", at: "2026-12-12T00:00:00Z", lifetime: { dunzo: 100, lights: 0, total: 100 }, matched: { dunzo: 1 } };
    await saveValue(env, { ...v, ideas: { at: "2026-12-12T00:00:00Z", fix: ["a card"], budget: "$25 to $75" } });
    await saveValue(env, { ...v, at: "2026-12-13T00:00:00Z", lifetime: { dunzo: 400, lights: 0, total: 400 } }, (await valueMap(env))[v.ck]);
    const m = await valueMap(env);
    expect(store.length).toBe(1);
    expect(m[v.ck].lifetime.total).toBe(400);
    expect(m[v.ck].ideas?.fix).toEqual(["a card"]);
  });
  it("reads both companies by phone, keeps only the same phone, and Throttled is thrown", async () => {
    jobber = (account) => ({ clients: { nodes: account === "dunzo"
      ? [{ id: "1", name: "Ann Lee", phones: [{ number: "(916) 555-0001" }], jobs: { nodes: [{ jobNumber: 1, title: "Clean", total: 250, createdAt: "2026-11-01" }] } }, { id: "2", name: "Other", phones: [{ number: "916 555 0099" }], jobs: { nodes: [{ total: 9000 }] } }]
      : [{ id: "3", name: "Ann Lee", phones: [{ number: "+19165550001" }], jobs: { nodes: [{ jobNumber: 2, title: "Lights", total: 5000, createdAt: "2025-11-01" }] } }] } });
    const v = await readValue({} as Env, { ck: "x", phone: "+19165550001", company: "dunzo", day: "2026-11-20" });
    expect(v).toMatchObject({ by: "phone", matched: { dunzo: 1, lights: 1 }, lifetime: { dunzo: 250, lights: 5000, total: 5250 }, job: { value: 250 } });
    expect(gestureBudget({ grade: "A", jobValue: v.job?.value, lifetime: v.lifetime.total, rules: R })).toMatchObject({ bumped: true, level: 2, lo: 50, hi: 50 });
    jobber = () => { throw new Error("Throttled"); };
    await expect(readValue({} as Env, { ck: "x", phone: "+19165550001", company: "dunzo" })).rejects.toThrow(/Throttled/);
    jobber = (account) => { if (account === "lights") throw new Error("boom"); return { clients: { nodes: [] } }; };
    expect((await readValue({} as Env, { ck: "x", name: "Ann Lee", company: "dunzo" })).error).toMatch(/Lights: boom/);
  });
  it("by name: a company with two clients of that name is not counted", async () => {
    jobber = (account) => ({ clients: { nodes: account === "dunzo"
      ? [{ id: "1", name: "John Smith", jobs: { nodes: [{ total: 300, createdAt: "2026-11-01" }] } }, { id: "2", name: "John Smith", jobs: { nodes: [{ total: 9000, createdAt: "2026-10-01" }] } }]
      : [{ id: "3", name: "John Smith", jobs: { nodes: [{ jobNumber: 7, total: 800, createdAt: "2025-11-01" }] } }] } });
    const v = await readValue({} as Env, { ck: "x", name: "John Smith", company: "dunzo" });
    expect(v).toMatchObject({ by: "name", matched: { dunzo: 0, lights: 1 }, lifetime: { dunzo: 0, lights: 800, total: 800 } });
    expect(v.note).toMatch(/Dunzo: 2 clients with this name/);
  });
  it("no phone and no full name: nothing is read", async () => {
    jobber = () => { throw new Error("should not be called"); };
    expect((await readValue({} as Env, { ck: "x", name: "Ann", company: "dunzo" })).error).toMatch(/No phone/);
  });
});

describe("for the reader", () => {
  it("the watch gets the budget at each grade when the value is known", () => {
    const line = watchBudgetLine({ ck: "x", at: "", job: { value: 1000, company: "dunzo", kind: "job" }, lifetime: { dunzo: 1000, lights: 0, total: 1000 }, matched: {} }, R);
    expect(line).toContain("grade A or B $40 to $60");
    expect(line).toContain("grade C $80 to $120");
    expect(line).toContain("grade D or F $150 to $250");
    expect(watchBudgetLine({ ck: "x", at: "", lifetime: { dunzo: 0, lights: 0, total: 0 }, matched: {} }, R)).toBe("");
    // A message to the other company: that job is not used.
    const lt = { ck: "x", at: "", job: { value: 4000, company: "lights" as const, kind: "job" as const }, lifetime: { dunzo: 0, lights: 4000, total: 4000 }, matched: {} };
    expect(watchBudgetLine(lt, R, "dunzo")).toContain("the job value is not known");
    expect(watchBudgetLine(lt, R, "lights")).toContain("their last job was $4,000");
    expect(watchBudgetLine({ ...lt, lifetime: { dunzo: 0, lights: 0, total: 0 } }, R, "dunzo")).toBe("");
  });
  it("ideas: two to four lines, no em dashes", () => {
    expect(parseIdeas('{"fix":["Fix the leak — Clark calls","A card from Clark, about $30"]}')).toEqual(["Fix the leak, Clark calls", "A card from Clark, about $30"]);
    expect(parseIdeas("nonsense")).toEqual([]);
  });
});

import { subjectCompany } from "../src/uhvalue";
describe("subjectCompany", () => {
  it("reads the company from what the complaint is about", () => {
    expect(subjectCompany("He paid about $10,000 for permanent Minleon lights and says the brightness is worse")).toBe("lights");
    expect(subjectCompany("Never heard back about the downspouts")).toBe("dunzo");
    expect(subjectCompany("Gutters clogged again and the lights fell down")).toBeUndefined();
    expect(subjectCompany("Nobody called back")).toBeUndefined();
  });
});

describe("valueFrom project", () => {
  it("counts jobs of one project in the same company together", () => {
    const c = (jobs: { n: number; t: number; at: string; title: string }[]) => [{ name: "J", jobs: { nodes: jobs.map((j) => ({ jobNumber: j.n, title: j.title, total: j.t, jobStatus: "active", createdAt: j.at, completedAt: null })) } }];
    const v = valueFrom({ lights: c([{ n: 806, t: 400, at: "2026-09-05T04:54:53Z", title: "Purchase" }, { n: 790, t: 10000, at: "2026-08-20T00:00:00Z", title: "Install" }, { n: 500, t: 2000, at: "2025-11-01T00:00:00Z", title: "Old season" }]) } as never, { company: "lights", day: "2026-12-11" });
    expect(v.job?.value).toBe(10400);
    expect(v.job?.parts).toBe(2);
    expect(v.lifetime.total).toBe(12400);
  });
});
