import { expect, it } from "vitest";
import { capped, checkSlip, entryRow, goneFrom, handlers, lockCutoff, lockPlan, parseSlipDate, readTags, slipIntake, slipSummary, slipsView, warehouseView, withEmployee } from "../src/sbd/api_ops";
import { newReviews, previousTotal, snapshotReviews, withSnapshot } from "../src/sbd/reviews";
import { JS } from "../src/sbd/ui_ops";

it("has every ops endpoint and tab", () => {
  expect(Object.keys(handlers).sort()).toEqual(["entry", "lock", "reconcile", "reviews", "slipIngest", "slips", "tags", "upkeep", "warehouse"]);
  for (const tab of ["sbTab('prod','screen','Warehouse screen',tvTab,5)", "sbTab('prod','slips','Yellow slips',slipsTab,6)", "sbTab('today','entry','Daily entry',entryTab,5)", "sbTab('goals','upkeep','Refresh and upkeep',upkeepTab,20)"]) expect(JS).toContain(tab);
  expect(JS.includes("`") || JS.includes("${")).toBe(false);
  new Function("el", "api", "sbTab", "sbGet", "sbPost", "sbLoad", "sbMoney", "sbDay", "sbCard", "sbTable", "toast", JS)(0, 0, () => 0, 0, 0, 0, 0, 0, 0, 0, 0);
});

it("counts the month's slips per person and who is at or near the limit", () => {
  const s = slipSummary([...Array(8).fill({ employee: "Al" }), ...Array(6).fill({ employee: "Bo" }), { employee: "Cy" }], null);
  expect(s).toEqual({ count: 15, threshold: 8, over: ["Al"], near: ["Bo"] });
  expect(slipSummary([{ employee: "Al" }, { employee: "Al" }], 2).over).toEqual(["Al"]);
});

it("lays the month out by Saturday to Friday weeks with the reasons", () => {
  const v = slipsView(
    [{ id: "1", employee: "Al", slip_date: "2026-12-01", note: "Bulb out." }, { id: "2", employee: "Al", slip_date: "2026-12-05", note: "bulb out" }, { id: "3", employee: "Bo", slip_date: "2026-12-31", note: "Starting total from the Word tracker" }, { id: "4", employee: "Gone", slip_date: "2026-12-02", note: "" }],
    [{ name: "Bo", sort: 2 }, { name: "Al", sort: 1 }], { threshold: 2, escalate_to: "Sam" }, "2026-12-07");
  expect(v.employees).toEqual(["Al", "Bo"]);
  expect(v.table.weeks[0]).toMatchObject({ from: "2026-12-01", to: "2026-12-04" });
  expect(v.table.rows[0]).toMatchObject({ name: "Al", total: 2, tone: "red" });
  expect(v.table.rows[0].perWeek.slice(0, 2)).toEqual([1, 1]);
  expect(v.table.rows[1]).toMatchObject({ name: "Bo", total: 1, tone: "orange" });
  expect(v.table.weekTotals.reduce((a: number, n: number) => a + n, 0)).toBe(v.table.total);
  expect(v.over).toEqual([{ name: "Al", total: 2 }]);
  expect(v.why).toEqual([{ text: "Bulb out.", n: 2 }]);
  expect(v.slips).toHaveLength(4);
  expect(slipsView([], [], null, "2026-12-07")).toMatchObject({ threshold: 8, escalate_to: "the Field Operations Manager and the Director of Operations" });
});

it("checks a new slip the way the old form did", () => {
  expect(checkSlip({ employee: " Al ", date: "2026-12-01", note: " Bulb out " })).toEqual({ employee: "Al", slip_date: "2026-12-01", note: "Bulb out" });
  expect(() => checkSlip({ employee: "", date: "2026-12-01", note: "Bulb out" })).toThrow(/employee/);
  expect(() => checkSlip({ employee: "Al", date: "12/1", note: "Bulb out" })).toThrow(/date/);
  expect(() => checkSlip({ employee: "Al", date: "2026-12-01", note: "x" })).toThrow(/why/);
});

it("takes a posted slip like the old slip-ingest", () => {
  expect(parseSlipDate("2026-10-16T09:00:00Z")).toBe("2026-10-16");
  expect(parseSlipDate("10/6/2026")).toBe("2026-10-06");
  expect(() => parseSlipDate("next week")).toThrow(/must look like/);
  expect(() => parseSlipDate("")).toThrow(/required/);
  expect(slipIntake({ id: 7, employee: " Al ", date: "10/16/2026", note: " Bulb out " })).toEqual({ row: { external_id: "7", employee: "Al", slip_date: "2026-10-16", note: "Bulb out" } });
  expect(slipIntake({ external_id: "r9", deleted: "TRUE" })).toEqual({ remove: "r9" });
  expect(() => slipIntake({ employee: "Al", date: "2026-10-16" })).toThrow(/id is required/);
  expect(() => slipIntake({ id: "1", date: "2026-10-16" })).toThrow(/employee is required/);
  expect(() => slipIntake([1])).toThrow(/JSON object/);
  expect(withEmployee([{ name: "Al", sort: 4 }], "al")).toBeNull();
  expect(withEmployee([{ name: "Al", sort: 4 }], "Bo")).toEqual([{ name: "Al", sort: 4 }, { name: "Bo", sort: 5 }]);
});

it("saves reviews every time and labor only when typed", () => {
  expect(entryRow({ date: "2026-12-07", reviews: "3", labor: "" })).toEqual({ date: "2026-12-07", reviews: 3 });
  expect(entryRow({ date: "2026-12-07", reviews: "-2", labor: "120.5" })).toEqual({ date: "2026-12-07", reviews: 0, labor: 120.5 });
  expect(() => entryRow({ reviews: 1 })).toThrow("Pick a date.");
});

it("stops asking Jobber at the page limit and never clears more than 60", async () => {
  let calls = 0;
  const c = capped(async () => { calls++; return { data: {} }; }, 2);
  await c.gql("q"); await c.gql("q");
  expect((await c.gql("q")).errors).toBeTruthy();
  expect([calls, c.used(), c.hit()]).toEqual([2, 2, true]);
  expect(goneFrom(["1", "2", "3"], new Set(["2"]), true, "sales")).toEqual({ gone: ["1", "3"] });
  const many = Array.from({ length: 61 }, (_, i) => String(i));
  expect(goneFrom(many, new Set(), true, "sales").error).toMatch(/61 sales look deleted/);
  expect(goneFrom(many, new Set(), false, "sales").error).toBeUndefined();
});

it("reads each tag under the rules", () => {
  const r = readTags({ clients: 4, withTags: 3, tagsSupported: true, complete: true, sources: [{ source: "(none)", clients: 4 }], tags: [{ label: "Yard Sign 2026", clients: 2 }, { label: "Permanent", clients: 1 }, { label: "Quote sent", clients: 1 }, { label: "Mystery", clients: 1 }] }, "yard sign = Yard Signs");
  expect(r.tags.map((t) => [t.source, t.lighting, t.status, t.open])).toEqual([["Yard Signs", null, false, false], [null, "Permanent", false, false], [null, null, true, false], [null, null, false, true]]);
  expect(r.open).toBe(1);
});

it("locks lead sources a batch at a time", () => {
  expect(lockCutoff("2026-01-01", "2026-12-07")).toBe("2027-01-01");
  expect(lockCutoff(null, "2026-12-07")).toBe("2027-01-01");
  const rows = [{ lead_source: "A" }, { lead_source: "A" }, { lead_source: "B" }, { lead_source: "" }, { lead_source: null }];
  expect(lockPlan(rows)).toEqual({ sources: ["A", "B"], clients: 3, left: 0 });
  expect(lockPlan(rows, 1)).toEqual({ sources: ["A"], clients: 2, left: 1 });
});

it("keeps Google review readings the way the old scoreboard did", async () => {
  expect(newReviews(null, 40)).toBe(0);
  expect(newReviews(42, 40)).toBe(0);
  const list = [{ day: "2026-12-05", total: 40, rating: 4.9 }, { day: "2026-12-07", total: 44, rating: 4.9 }];
  expect(previousTotal(list, "2026-12-07")).toBe(40);
  expect(previousTotal(list, "2026-12-05")).toBeNull();
  expect(withSnapshot(list, { day: "2026-12-07", total: 45, rating: 5 }).map((s) => s.total)).toEqual([40, 45]);
  const saved: unknown[] = [];
  const deps = { placeId: "abc", apiKey: "k", today: "2026-12-07", previousTotal: async () => 40, saveSnapshot: async (s: unknown) => { saved.push(s); }, loadManualReviews: async () => 1, saveManualReviews: async (d: string, n: number) => { saved.push([d, n]); }, fetchFn: async () => ({ ok: true, status: 200, json: async () => ({ rating: 4.9, userRatingCount: 43 }) }) };
  expect(await snapshotReviews(deps)).toEqual({ ok: true, total: 43, rating: 4.9, newToday: 3 });
  expect(saved).toEqual([{ day: "2026-12-07", total: 43, rating: 4.9 }, ["2026-12-07", 3]]);
  expect((await snapshotReviews({ ...deps, apiKey: "" })).skipped).toMatch(/key is not set/);
  expect((await snapshotReviews({ ...deps, placeId: " " })).skipped).toMatch(/Place ID/);
});

it("works out the warehouse screen from the old scoreboard's maths", () => {
  const settings = { season_start: "2026-09-01", season_end: "2026-12-24", revenue_goal: 100000, close_rate_goal: 0.5, labor_rate_target: 0.3, sales_revenue_per_week: 5000 };
  const rows = [
    { date: "2025-10-01", revenue_sold: 2000, revenue_installed: 1000, jobs_sold: 1, leads: 1, quotes: 1 },
    { date: "2026-10-01", revenue_sold: 30000, revenue_installed: 20000, jobs_sold: 10, leads: 12, quotes: 20, labor: 4000, revenue_costed: 20000 },
    { date: "2026-12-07", revenue_sold: 4000, revenue_installed: 5000, jobs_sold: 2, leads: 3, quotes: 4, labor: 1000, revenue_costed: 5000 },
    { date: "2026-12-08", revenue_sold: 1000, revenue_installed: 0, jobs_sold: 1, leads: 1, quotes: 1 },
  ];
  const v = warehouseView({
    settings, rows, today: "2026-12-08", marketing: [], payroll: [],
    jobs: [{ occurred_at: "2026-12-01T20:00:00Z", labor_hours: 12, labor_hours_per_person: 4, job_kind: "christmas" }, { occurred_at: "2026-12-02T20:00:00Z", labor_hours: 8, labor_hours_per_person: 0, job_kind: "christmas" }],
    lastYearJobs: [5, 6, 7].map((h) => ({ labor_hours_per_person: h, job_kind: "christmas" })),
    salesRows: [{ date: "2026-12-07", salesperson: "Ann Lee", revenue_sold: 2500, jobs_sold: 1, jobs_completed: 2 }, { date: "2026-12-08", salesperson: "Gone Guy", revenue_sold: 1000, jobs_sold: 1, jobs_completed: 0 }],
    lastSeason: [], plan: { weeks: 10, revenue_target: 100000, avg_ticket: 3000 }, people: [{ name: "Ann" }, { name: "New Rep" }, { name: "Gone", end_date: "2026-11-30" }],
    leads: { total: 16, missing: 2 }, slipInfo: { count: 3, threshold: 8, over: [], near: [] },
  });
  expect(v.santa).toMatchObject({ progress: 0.25, jobsThisWeek: 3, newThisWeek: 4, daysToChristmas: 16 });
  expect(v.team).toMatchObject({ goal: 10000, sold: 5000, remaining: 5000, jobsToday: 1 });
  expect(v.reps.map((r) => [r.name, r.pct])).toEqual([["Ann Lee", 0.5], ["New Rep", 0]]);
  expect(v.production).toMatchObject({ pct: 0.25, weekJobs: 2, callbacks: 3, avgJob: 3000 });
  expect(v.production.expected).toBe(v.santa.pace);
  expect(v.yoy.speed.christmas).toMatchObject({ now: 4, then: 6 });
  expect(v.yoy.speed.permanent.v).toBeNull();
  expect(v.labor.rate).toBeCloseTo(0.2);
  expect(v.missing).toEqual({ total: 16, missing: 2 });
  expect(v.lastLabor).toBeNull();
});
