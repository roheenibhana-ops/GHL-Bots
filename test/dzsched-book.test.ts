import { describe, expect, it, vi, beforeEach } from "vitest";

const calls: { q: string; v?: Record<string, unknown> }[] = [];
let failX = true;
vi.mock("../src/db", () => ({
  sb: vi.fn(async (_e: unknown, method: string, path: string) => (method === "GET" && /dzbooked/.test(path)
    ? [{ id: 1, body: { jX: { visitId: "vX", jobNumber: "1", client: "X", date: "2026-12-15", start: 480, min: 60, crew: true } } }] : [])),
  sbAll: vi.fn(async () => []),
}));
vi.mock("../src/jobber", () => ({
  gql: vi.fn(async (_e: unknown, _a: string, q: string, v?: Record<string, unknown>) => {
    calls.push({ q, v });
    if (/visit\(id/.test(q)) return { v0: { id: "vX", startAt: "2026-12-15T16:00:00Z", isComplete: false }, v1: { id: "vN", startAt: null, isComplete: false } };
    if (/visitEditSchedule/.test(q)) return v?.id === "vX" && failX ? { visitEditSchedule: { visit: null, userErrors: [{ message: "no" }] } } : { visitEditSchedule: { visit: { id: v?.id }, userErrors: [] } };
    return {};
  }),
}));

import { bookPlan } from "../src/dzsched";

const stop = (jobId: string, visitId: string, startMin: number, kind: string) => ({ jobId, visitId, jobNumber: jobId, client: jobId, city: "", street: "", lat: null, lng: null, min: 60, startMin, driveMin: 0, kind, by: "2026-12-30", late: false, why: "" });
// Tomorrow (Dec 15): new job N takes 8:00, the app's visit X is retimed from 8:00 to 10:00 on the same day.
const plan = { at: "", mode: "live", today: "2026-12-14", firstDate: "2026-12-15", tomorrowOpen: true, held: [], unplaced: [], counts: {}, rules: [], blocked: [],
  days: [{ date: "2026-12-15", fixed: [], endMin: 0, driveMin: 0, stops: [stop("jN", "vN", 480, "new"), stop("jX", "vX", 600, "move")] }] };
const noon = Date.parse("2026-12-14T20:00:00Z"); // 12pm Pacific

describe("bookPlan never puts two visits in one slot tomorrow", () => {
  beforeEach(() => { calls.length = 0; });
  it("retimes tomorrow's own visit before anything goes onto tomorrow, and holds the new one when that fails", async () => {
    failX = true;
    const r = await bookPlan({} as never, plan as never, [], 6, () => noon);
    const moved = calls.filter((c) => /visitEditSchedule/.test(c.q)).map((c) => c.v?.id);
    expect(moved).toEqual(["vX"]); // N was never moved onto 8:00 while X still sits there
    expect(r.tomorrowLeft).toBeGreaterThan(0); // so the run plans again with tomorrow as it stands
    expect(r.log.some((l) => l.jobNumber === "jN" && /planned again/.test(l.note ?? ""))).toBe(true);
  });
  it("moves the new visit once tomorrow's own visit is out of its slot", async () => {
    failX = false;
    const r = await bookPlan({} as never, plan as never, [], 6, () => noon);
    expect(calls.filter((c) => /visitEditSchedule/.test(c.q)).map((c) => c.v?.id)).toEqual(["vX", "vN"]);
    expect(r.booked).toBe(2);
    expect(r.tomorrowLeft).toBe(0);
  });
});
