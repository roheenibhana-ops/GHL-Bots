import { describe, it, expect } from "vitest";
import { dzPlan, holdWhy, lay, workDates, usualCrew, addDays, fixedFrom, type WJob, type Fixed, type Rules, type Ours } from "../src/dzsched";
import { AGENT_TEXT } from "../src/flows";
import { promisesDate } from "../src/bot";

const R: Rules = { startMin: 480, endMin: 990, maxMin: 240, deadlineDays: 14, weekdays: [1, 2, 3, 4, 5], off: new Set(), nDays: 30 };
let n = 0;
const job = (o: Partial<WJob> = {}): WJob => {
  n++;
  return { id: "J" + n, jobNumber: String(400 + n), client: "C" + n, street: "", city: "Folsom", lat: 38.68, lng: -121.17, total: 259, items: [], createdAt: "2026-12-07T18:00:00Z",
    visitId: "V" + n, title: "Gutter cleaning", notes: "", approvedAt: "2026-12-07T18:00:00Z", doneVisits: 0, min: 60, why: "", ...o };
};
const TODAY = "2026-12-11"; // a Friday

describe("Dunzo scheduler", () => {
  it("never books today or tomorrow, and skips weekends", () => {
    const p = dzPlan([job()], {}, [], TODAY, R);
    expect(p.firstDate).toBe("2026-12-13");
    expect(p.days[0].date).toBe("2026-12-14"); // Monday
  });
  it("work days skip days off", () => {
    expect(workDates("2026-12-21", { weekdays: [1, 2, 3, 4, 5], off: new Set(["2026-12-24", "2026-12-25"]), nDays: 4 })).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-28"]);
  });
  it("lays a day from 8am with lunch, and refuses one past the end", () => {
    const l = lay([job({ min: 120 }), job({ min: 120 }), job({ min: 120 })], [], R)!;
    expect(l.order[0].startMin).toBe(480);
    expect(l.order[2].startMin).toBeGreaterThanOrEqual(480 + 240 + 30);
    expect(lay([job({ min: 240 }), job({ min: 240 }), job({ min: 60 })], [], R)).toBeNull();
  });
  it("steps round Clark's visits and leaves a day he filled", () => {
    const fx: Fixed[] = [{ date: "2026-12-14", start: 480, end: 600, allDay: false, lat: 38.68, lng: -121.17, client: "Clark", jobNumber: "1" }];
    const l = lay([job()], fx, R)!;
    expect(l.order[0].startMin).toBe(600);
    const full: Fixed[] = [{ ...fx[0], allDay: true }];
    const p = dzPlan([job()], {}, full, TODAY, R);
    expect(p.days.find((d) => d.stops.length)!.date).toBe("2026-12-15");
  });
  it("leaves big jobs, return visits and timing notes for Clark", () => {
    expect(holdWhy(job({ min: 300 }), 240)).toMatch(/big job/);
    expect(holdWhy(job({ doneVisits: 1 }), 240)).toMatch(/return visit/);
    expect(holdWhy(job({ notes: "Please call first, dogs" }), 240)).toMatch(/call first/);
    expect(holdWhy(job({ notes: "Blow off roof = Main house + shed" }), 240)).toBeNull();
    expect(holdWhy(job({ lat: null }), 240)).toMatch(/map/);
    const p = dzPlan([job({ min: 300 }), job()], {}, [], TODAY, R);
    expect(p.held).toHaveLength(1);
    expect(p.counts.new).toBe(1);
  });
  it("groups by area: a far job does not join a Folsom day", () => {
    const p = dzPlan([job({ approvedAt: "2026-12-01T00:00:00Z" }), job({ city: "Lincoln", lat: 38.89, lng: -121.29 }), job()], {}, [], TODAY, R);
    const d1 = p.days[0];
    expect(d1.stops.map((s) => s.city)).toEqual(["Folsom", "Folsom"]);
    expect(p.days[1].stops[0].city).toBe("Lincoln");
  });
  it("the job waiting longest starts the first day", () => {
    const old = job({ city: "Lincoln", lat: 38.89, lng: -121.29, approvedAt: "2026-11-20T00:00:00Z" });
    const p = dzPlan([job(), old], {}, [], TODAY, R);
    expect(p.days[0].stops[0].jobId).toBe(old.id);
  });
  it("keeps a job the app booked on its day, and locks tomorrow", () => {
    const a = job(), b = job();
    const ours: Ours = { [a.id]: { visitId: a.visitId, jobNumber: a.jobNumber, client: a.client, date: "2026-12-16", start: 480, min: 60 }, [b.id]: { visitId: b.visitId, jobNumber: b.jobNumber, client: b.client, date: "2026-12-12", start: 600, min: 60 } };
    const p = dzPlan([a, b, job()], ours, [], TODAY, R);
    const all = p.days.flatMap((d) => d.stops.map((s) => ({ ...s, date: d.date })));
    expect(all.find((s) => s.jobId === a.id)).toMatchObject({ date: "2026-12-16", kind: "stay" });
    expect(all.find((s) => s.jobId === b.id)).toMatchObject({ date: "2026-12-12", kind: "locked", startMin: 600 });
    expect(p.counts.locked).toBe(1);
  });
  it("moves a booked job when Clark fills its day", () => {
    const a = job();
    const ours: Ours = { [a.id]: { visitId: a.visitId, jobNumber: a.jobNumber, client: a.client, date: "2026-12-16", start: 480, min: 60 } };
    const fx: Fixed[] = [{ date: "2026-12-16", start: 0, end: 1440, allDay: true, lat: null, lng: null, client: "Clark", jobNumber: "9" }];
    const p = dzPlan([a], ours, fx, TODAY, R);
    const s = p.days.flatMap((d) => d.stops.map((x) => ({ ...x, date: d.date }))).find((x) => x.jobId === a.id)!;
    expect(s.kind).toBe("move");
    expect(s.date).toBe("2026-12-14");
    expect(s.was).toBe("2026-12-16 8:00am");
  });
  it("marks a job past 2 weeks as late", () => {
    const fx: Fixed[] = workDates("2026-12-13", { ...R, nDays: 12 }).map((d) => ({ date: d, start: 0, end: 1440, allDay: true, lat: null, lng: null, client: "Clark", jobNumber: "" }));
    const p = dzPlan([job({ approvedAt: "2026-12-01T18:00:00Z" })], {}, fx, TODAY, R);
    expect(p.counts.late).toBe(1);
    expect(p.days[0].stops[0].by).toBe(addDays("2026-12-01", 14));
  });
  it("the usual crew is everyone on a third of last month's visits", () => {
    const v = (ids: string[], start = "2026-12-05T16:00:00Z") => ({ start, end: null, minutes: 60, allDay: false, lat: null, lng: null, total: 0, items: [], crew: ids.map((x) => x + " name"), crewIds: ids });
    const c = usualCrew([v(["a", "b"]), v(["b", "a", "c"]), v(["c", "a", "b"]), v(["a"]), v(["d"]), v(["a", "b"]), v(["z"], "2026-10-01T00:00:00Z"), v(["z"], "2026-10-02T00:00:00Z")], "2026-11-11T00:00:00Z");
    expect(c.ids).toEqual(["a", "b", "c"]);
  });
  it("the approval text says 2 weeks, by route, the day before, no need to be home, and keeps the duplicate check phrase", () => {
    const t = AGENT_TEXT.dunzo.approved("Sam");
    expect(t).toMatch(/approving your/);
    expect(t).toMatch(/2 weeks/);
    expect(t).toMatch(/day before/);
    expect(t).not.toMatch(/[—–-]/);
    expect(promisesDate(t)).toBe(false);
  });
});

describe("Dunzo scheduler, review fixes", () => {
  it("a visit over several days blocks every day it runs", () => {
    const f = fixedFrom([{ start: "2026-12-15T16:00:00Z", end: "2026-12-17T23:00:00Z", minutes: null, allDay: false, lat: 1, lng: 1, total: 0, items: [], crew: [] }]);
    expect(f.map((x) => [x.date, x.allDay])).toEqual([["2026-12-15", false], ["2026-12-16", true], ["2026-12-17", false]]);
    expect(f[0].end).toBe(1440);
    expect(f[2].start).toBe(0);
    expect(f[2].end).toBe(15 * 60);
  });
  it("a booked job that fits nowhere keeps its slot, and nothing else takes it", () => {
    const a = job(), b = job();
    const ours: Ours = { [a.id]: { visitId: a.visitId, jobNumber: a.jobNumber, client: a.client, date: "2026-12-14", start: 480, min: 60 } };
    // Clark fills the morning of the 14th from 8:00 to 9:00 and every other day.
    const days = workDates("2026-12-13", { ...R, nDays: 30 });
    const fx: Fixed[] = [{ date: "2026-12-14", start: 480, end: 540, allDay: false, lat: null, lng: null, client: "Clark", jobNumber: "1" },
      { date: "2026-12-14", start: 540, end: 990, allDay: false, lat: null, lng: null, client: "Clark", jobNumber: "2" },
      ...days.slice(1).map((d) => ({ date: d, start: 0, end: 1440, allDay: true, lat: null, lng: null, client: "Clark", jobNumber: "" }))];
    const p = dzPlan([a, b], ours, fx, TODAY, R);
    expect(p.unplaced.map((u) => u.jobNumber).sort()).toEqual([a.jobNumber, b.jobNumber].sort());
    expect(p.unplaced.find((u) => u.jobNumber === a.jobNumber)!.why).toMatch(/clashes/);
    expect(p.days.flatMap((d) => d.stops)).toHaveLength(0);
  });
  it("plans no day past the last one read from the calendar", () => {
    expect(workDates("2026-12-14", { ...R, until: "2026-12-16" })).toEqual(["2026-12-14", "2026-12-15", "2026-12-16"]);
  });
});
describe("Dunzo scheduler, times", () => {
  it("visits start on the quarter hour", () => {
    const l = lay([job(), job({ lat: 38.70, lng: -121.20 }), job({ lat: 38.66, lng: -121.25 })], [], R)!;
    for (const s of l.order) expect(s.startMin % 15).toBe(0);
  });
});
