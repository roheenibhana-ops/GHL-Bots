import { describe, expect, it, vi } from "vitest";

// Pure helpers only: the database is faked so nothing leaves the test.
vi.mock("../src/db", () => ({ sb: async () => [], sbAll: async () => [] }));

import { parseChecklist, type Checklist } from "../src/materials";
import type { Load } from "../src/lightsload";
import { clock, dayLabel, dzBoard, dzCard, dzTotals, groupDays, llBoard, llCard, llTotals, relDay, splitJobs, timeText, todayOf, type BVisit, type VisitSet } from "../src/loadboard";

const f = (v: unknown, src = "clark") => ({ v, src });
const install = (o: Record<string, unknown> = {}) => parseChecklist(JSON.stringify({
  work: f(["replacement"], "quote"), size: f(5, "quote"), profile: f("K style"), gutterColour: f("White"), gutterFt: f(40),
  downspouts: f(3), downspoutSize: f("2x3"), downspoutColour: f("White"), stories: f(1), roof: f("shingle"), fascia: f("good"), sources: "x", unsure: null, ...o,
}), "install")!;
const clean = (o: Record<string, unknown> = {}) => parseChecklist(JSON.stringify({ guardsOn: f(false), downspouts: f(4), stories: f(2), roof: f("tile"), highRoof: f(false), sources: "y", unsure: null, ...o }), "clean")!;
const load = (o: Partial<Load> = {}): Load => ({ kind: "seasonal", rooflineFt: 100, rooflineColour: "WW", items: [], trackColour: null, permanentFt: null, sources: "", changed: "", unsure: null, ...o });

const TODAY = "2026-12-14";
const v = (jobId: string, date: string, startMin: number | null, o: Partial<BVisit> = {}): BVisit => ({ jobId, date, startMin, allDay: false, crew: ["Sam Lee"], done: false, ...o });
const set = (list: BVisit[], until = "2027-01-11"): VisitSet => ({ list, until });

describe("splitJobs: upcoming, not booked and past, by Pacific date", () => {
  const jobs = [
    { jobId: "a", dates: ["2026-12-15"] },
    { jobId: "b", dates: [] as string[] },
    { jobId: "c", dates: ["2026-12-10"] },
    { jobId: "d", dates: ["2026-12-14"] },
    { jobId: "e", dates: ["2027-02-01"] },
  ];
  it("uses Jobber's visits for the day, time and crew when they were read", () => {
    const r = splitJobs(jobs, set([v("a", "2026-12-15", 480), v("d", "2026-12-14", 600, { done: true })]), TODAY);
    expect(r.upcoming.map((j) => j.jobId)).toEqual(["a", "e"]);
    expect(r.upcoming[0].visit).toEqual({ date: "2026-12-15", startMin: 480, allDay: false, crew: ["Sam Lee"], from: "jobber" });
    // A date after what the read covers still counts, from the job list, with no time.
    expect(r.upcoming[1].visit).toMatchObject({ date: "2027-02-01", startMin: null, from: "list" });
    expect(r.unbooked.map((j) => j.jobId)).toEqual(["b"]);
    // A visit done today, and a visit before today never closed in Jobber, are past.
    expect(r.past.map((j) => j.jobId).sort()).toEqual(["c", "d"]);
  });
  it("falls back on the job list's dates when Jobber was not read", () => {
    const r = splitJobs(jobs, null, TODAY);
    expect(r.upcoming.map((j) => j.jobId)).toEqual(["a", "d", "e"]);
    expect(r.unbooked.map((j) => j.jobId)).toEqual(["b"]);
    expect(r.past.map((j) => j.jobId)).toEqual(["c"]);
  });
  it("a list date inside the read with no visit in Jobber is not booked any more", () => {
    const r = splitJobs([{ jobId: "x", dates: ["2026-12-20"] }], set([]), TODAY);
    expect(r.unbooked.map((j) => j.jobId)).toEqual(["x"]);
    // It had a date, so it is marked as booked outside the read or unscheduled, not plainly not booked.
    expect(r.unbooked[0].outside).toBe(true);
    expect(splitJobs([{ jobId: "y", dates: [] }], set([]), TODAY).unbooked[0].outside).toBe(false);
    expect(splitJobs([{ jobId: "y", dates: ["2026-12-20"] }], null, TODAY).upcoming).toHaveLength(1);
  });
  it("a job with several upcoming days is on every one of them (as Tyler's text counts it)", () => {
    const r = splitJobs([{ jobId: "m", dates: ["2026-12-14", "2026-12-16"] }], set([v("m", "2026-12-14", 480), v("m", "2026-12-14", 780), v("m", "2026-12-16", 540, { crew: ["Tyler"] })]), TODAY);
    expect(r.upcoming.map((j) => [j.visit.date, j.visit.startMin, j.visitNo, j.visitOf])).toEqual([["2026-12-14", 480, 1, 2], ["2026-12-16", 540, 2, 2]]);
    const g = groupDays(r.upcoming.map((j) => ({ ...j, job: 1 })), TODAY);
    expect(g.map((d) => d.date)).toEqual(["2026-12-14", "2026-12-16"]);
    // With no read, every list date from today counts.
    expect(splitJobs([{ jobId: "m", dates: ["2026-12-13", "2026-12-14", "2026-12-16"] }], null, TODAY).upcoming.map((j) => j.visit.date)).toEqual(["2026-12-14", "2026-12-16"]);
  });
  it("a cut short read (complete for no day) does not drop a booked job whose visit it missed", () => {
    // until is the day before today: the read covers no day completely, in whatever order Jobber returned it.
    const cut = set([v("a", "2026-12-20", 480)], "2026-12-13");
    const r = splitJobs([{ jobId: "a", dates: ["2026-12-15", "2026-12-20", "2027-01-20"] }, { jobId: "z", dates: ["2026-12-16"] }], cut, TODAY);
    expect(r.unbooked).toEqual([]);
    expect(r.upcoming.filter((j) => j.jobId === "z").map((j) => [j.visit.date, j.visit.from])).toEqual([["2026-12-16", "list"]]);
    // For a job the read has visits for, list dates up to the last day it reached are left to the read; later ones count.
    expect(r.upcoming.filter((j) => j.jobId === "a").map((j) => [j.visit.date, j.visit.from])).toEqual([["2026-12-20", "jobber"], ["2027-01-20", "list"]]);
  });
  it("takes the earliest open visit from today, and a visit yesterday does not count", () => {
    const r = splitJobs([{ jobId: "m", dates: [] }], set([v("m", "2026-12-13", 420), v("m", "2026-12-18", 540), v("m", "2026-12-16", 600)]), TODAY);
    expect(r.upcoming[0].visit.date).toBe("2026-12-16");
  });
});

describe("grouping by day and time", () => {
  it("orders days, then each day's jobs by start (no time last), then job number", () => {
    const P = (date: string, startMin: number | null) => ({ date, startMin, allDay: false, crew: [], from: "jobber" as const });
    const g = groupDays([
      { job: 9, visit: P("2026-12-15", null) }, { job: 3, visit: P("2026-12-15", 600) }, { job: 4, visit: P("2026-12-14", 480) },
      { job: 1, visit: P("2026-12-15", 480) }, { job: 2, visit: P("2026-12-15", 480) },
    ], TODAY);
    expect(g.map((d) => [d.date, d.rel, d.jobs.map((j) => j.job)])).toEqual([["2026-12-14", "Today", [4]], ["2026-12-15", "Tomorrow", [1, 2, 3, 9]]]);
    expect(g[0].label).toBe("Monday, Dec 14");
  });
  it("labels and times", () => {
    expect(dayLabel("2026-12-19")).toBe("Saturday, Dec 19");
    expect(relDay("2026-12-16", TODAY)).toBe("");
    expect(clock(480)).toBe("8:00am");
    expect(clock(13 * 60 + 5)).toBe("1:05pm");
    expect(timeText({ date: TODAY, startMin: null, allDay: true, crew: [], from: "jobber" })).toBe("All day");
    expect(timeText({ date: TODAY, startMin: null, allDay: false, crew: [], from: "list" })).toBe("Time not read");
  });
  it("today is the Pacific date", () => {
    // 2026-12-15 06:00 UTC is still the 14th in Sacramento.
    expect(todayOf(Date.parse("2026-12-15T06:00:00Z"))).toBe("2026-12-14");
  });
});

describe("Dunzo day totals and cards", () => {
  it("adds measured gutter feet per size and colour, never the supplier's 20", () => {
    const t = dzTotals([install(), install({ gutterFt: f(60) }), install({ gutterFt: f(30, "estimate"), size: f(6, "quote") }), install({ gutterFt: f(null) }), clean(), null]);
    expect(t.gutter).toEqual([{ what: '5" K-style White', ft: 100, jobs: 2, est: false }, { what: '6" K-style White', ft: 30, jobs: 1, est: true }]);
    expect(t.gutterToMeasure).toBe(1);
    expect(t.downspouts).toEqual([{ what: "2x3 White", n: 12, est: false }]);
    expect(t).toMatchObject({ jobs: 6, installs: 4, cleans: 1, notRead: 1 });
    // The clean with no guards gets one filter per downspout (the owner's default).
    expect(t.filters).toBe(4);
    expect(t.filtersEst).toBe(true);
  });
  it("counts guards by product", () => {
    const t = dzTotals([install({ work: f(["guards"], "quote"), guardProduct: f("Leaf Blaster"), guardFt: f(80) }), install({ work: f(["guards"], "quote"), guardProduct: f("Leaf Blaster"), guardFt: f(40) })]);
    expect(t.guards).toEqual([{ what: "Leaf Blaster", ft: 120, jobs: 2, est: false }]);
  });
  it("the card shows what to bring with tags and what is still to check", () => {
    const c = dzCard(install({ gutterColour: f("Brown", "photo"), downspoutColour: f(null) }))!;
    expect(c.bring[0]).toEqual({ label: "Gutter", bits: [{ t: "40 + 20 ft", src: "clark" }, { t: '5"', src: "quote" }, { t: "K-style", src: "clark" }, { t: "Brown", src: "photo", tag: "from photo, check" }] });
    expect(c.bring.find((r) => r.label === "Downspouts")!.bits[0].t).toBe("3 × 2x3");
    expect(c.check).toContain("End caps: count");
    expect(c.est).toBe(true);
    const k = dzCard(clean())!;
    expect(k.chips.map((x) => x.t)).toEqual(["Standard clean", "Guards off", "4 downspouts"]);
    expect(k.bring[0]).toMatchObject({ label: "Filters", bits: [{ t: "4", tag: "default" }] });
    expect(dzCard(null)).toBeNull();
  });
});

describe("Lights day totals and cards", () => {
  it("adds feet per colour with Tinsel's extra rule, estimates counted and flagged", () => {
    const t = llTotals([
      { load: load() }, { load: load({ rooflineFt: 205, rooflineEst: true }) }, { load: load({ rooflineColour: "CC", rooflineFt: 50, items: [{ what: '36" wreath', count: 2, colour: null }] }) },
      { load: load({ rooflineFt: null }) }, { load: load({ kind: "permanent", rooflineFt: null, rooflineColour: null, permanentFt: 80, permanentEst: true, trackSuggested: "Brown" }) }, { load: null },
    ], 10);
    // 305 ft warm white + 10% = 335.5, rounded up to 340; 50 ft candy cane + 10% = 55, up to 60.
    expect(t.colours).toEqual([{ code: "WW", words: "warm white", ft: 305, withExtra: 340, est: true, jobs: 2 }, { code: "CC", words: "candy cane", ft: 50, withExtra: 60, est: false, jobs: 1 }]);
    expect(t.permanent).toEqual({ jobs: 1, ft: 80, est: true, noFeet: 0, noTrack: 1 });
    expect(t.extras).toEqual(["2 wreaths 36in"]);
    expect(t).toMatchObject({ jobs: 6, notRead: 1, noFeet: 1, estJobs: 2 });
  });
  it("the card marks estimates and a suggested track colour", () => {
    expect(llCard(load({ rooflineEst: true }))).toMatchObject({ feet: 100, est: true, colour: "WW", colourWords: "warm white", check: ["Roofline footage is an estimate from photos"] });
    expect(llCard(load({ kind: "permanent", rooflineFt: null, rooflineColour: null, permanentFt: 90, trackSuggested: "Brown" }))).toMatchObject({ kind: "permanent", feet: 90, track: null, suggested: "Brown", check: ["Track colour only suggested from photos"] });
    expect(llCard(load({ rooflineFt: null, rooflineColour: null }), false)!.check).toEqual([]);
  });
});

describe("the boards", () => {
  const dj = (jobId: string, job: number, dates: string[], list: Checklist | null, o: Record<string, unknown> = {}) => ({
    jobId, job, client: `Client ${job}`, title: "Gutter replacement", kind: list?.kind ?? "install", dates, planned: null, list, street: "1 Elm St", card: null, status: "would write", photos: 0, used: [], sources: "", unsure: null,
    block: null, written: null, wouldWrite: null, handsOff: null, asked: null, wouldAsk: null, askBlocked: null, noAsk: null, errors: [], form: false, ...o,
  });
  it("Dunzo: only scheduled jobs by day, not booked ones collapsed, test jobs and past jobs out", () => {
    const b = dzBoard([dj("a", 1, ["2026-12-15"], install()), dj("b", 2, [], clean(), { planned: "Planned 2026-12-17" }), dj("c", 3, ["2026-12-01"], install()), dj("t", 4, ["2026-12-15"], install(), { client: "Vic Testing 1234" })],
      set([v("a", "2026-12-15", 540)]), TODAY);
    expect(b.days.map((d) => [d.date, d.jobs.map((j) => [j.job, j.time, j.crew])])).toEqual([["2026-12-15", [[1, "9:00am", "Sam Lee"]]]]);
    expect(b.unbooked).toEqual([{ job: 2, client: "Client 2", kind: "clean", card: null, planned: "Planned 2026-12-17", check: 0 }]);
    expect(b.days[0].jobs[0]).toMatchObject({ visitNo: 1, visitOf: 1 });
    expect(b.pastCount).toBe(1);
    expect(b.kpis).toEqual({ week: 1, toCheck: 1, estimates: 0 });
    expect(b.days[0].totals.gutter[0].ft).toBe(40);
  });
  it("Lights: the same, with the extra percent in the day's totals", () => {
    const lj = (jobId: string, job: number, dates: string[], l: Load | null) => ({ jobId, job, client: `C${job}`, title: "Christmas lights", dates, kind: "seasonal", load: l, street: "", status: "", photos: 0, line: null, written: null, handsOff: null, asked: null, wouldAsk: null, askBlocked: null, errors: [], sources: "" });
    const b = llBoard([lj("a", 10, ["2026-12-14"], load()), lj("b", 11, ["2026-12-14"], load({ rooflineFt: 200, rooflineEst: true })), lj("c", 12, [], null)], null, TODAY, 10);
    expect(b.days).toHaveLength(1);
    expect(b.days[0].rel).toBe("Today");
    expect(b.days[0].jobs.map((j) => j.time)).toEqual(["Time not read", "Time not read"]);
    expect(b.days[0].totals.colours[0]).toMatchObject({ ft: 300, withExtra: 330, est: true });
    expect(b.kpis).toEqual({ week: 2, toCheck: 1, estimates: 1 });
    expect(b.unbooked.map((u) => u.job)).toEqual([12]);
  });
  it("a job on two days is in both days' totals but counted once in the KPIs; a stale list date is marked", () => {
    const lj = (jobId: string, job: number, dates: string[], l: Load | null) => ({ jobId, job, client: `C${job}`, title: "Christmas lights", dates, kind: "seasonal", load: l, street: "", status: "", photos: 0, line: null, written: null, handsOff: null, asked: null, wouldAsk: null, askBlocked: null, errors: [], sources: "" });
    const b = llBoard([lj("a", 10, ["2026-12-14", "2026-12-16"], load({ rooflineEst: true })), lj("s", 11, ["2026-12-20"], load())], set([v("a", "2026-12-14", 480), v("a", "2026-12-16", 480)]), TODAY, 10);
    expect(b.days.map((d) => [d.date, d.totals.colours[0].ft])).toEqual([["2026-12-14", 100], ["2026-12-16", 100]]);
    expect(b.kpis).toEqual({ week: 1, toCheck: 1, estimates: 1 });
    expect(b.unbooked).toEqual([{ job: 11, client: "C11", kind: "seasonal", check: 0, note: "Booked outside the next 28 days, or unscheduled" }]);
  });
  it("extras are grouped as in Tyler's text (wreaths by size)", () => {
    const w = (what: string) => load({ items: [{ what, count: 1, colour: null }] });
    const t = llTotals([{ load: w('24" wreath') }, { load: w("Wreath 24 inch") }], 0);
    expect(t.extras).toHaveLength(1);
  });
});
