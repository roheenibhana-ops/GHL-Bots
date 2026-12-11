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

import { mayChange, schedAt, blockWhy, pacific, CUTOFF_MIN } from "../src/dzsched";

describe("Dunzo scheduler, the 4:30pm cut off for tomorrow (Pacific)", () => {
  it("is 4:30pm Pacific in winter (PST, UTC-8)", () => {
    expect(CUTOFF_MIN).toBe(16 * 60 + 30);
    // Friday 2026-12-11, 4:29pm PST = 00:29Z on the 12th.
    expect(mayChange("2026-12-12", Date.parse("2026-12-12T00:29:00Z"))).toBe(true);
    expect(mayChange("2026-12-12", Date.parse("2026-12-12T00:30:00Z"))).toBe(false);
    expect(mayChange("2026-12-12", Date.parse("2026-12-12T06:00:00Z"))).toBe(false); // 10pm
    // The day after tomorrow stays open; today never is.
    expect(mayChange("2026-12-13", Date.parse("2026-12-12T00:30:00Z"))).toBe(true);
    expect(mayChange("2026-12-11", Date.parse("2026-12-11T17:00:00Z"))).toBe(false);
    expect(mayChange("2026-12-12", Date.parse("2026-12-11T17:00:00Z"))).toBe(true); // 9am: tomorrow still open
  });
  it("is 4:30pm Pacific in summer (PDT, UTC-7), on the day the clocks go forward", () => {
    // Sunday 2026-03-08: clocks go forward at 2am. 4:30pm PDT = 23:30Z the same day.
    expect(pacific(Date.parse("2026-03-08T23:29:00Z"))).toEqual({ date: "2026-03-08", min: 16 * 60 + 29 });
    expect(mayChange("2026-03-09", Date.parse("2026-03-08T23:29:00Z"))).toBe(true);
    expect(mayChange("2026-03-09", Date.parse("2026-03-08T23:30:00Z"))).toBe(false);
    // The evening before (still PST): 4:30pm = 00:30Z on the 8th.
    expect(mayChange("2026-03-08", Date.parse("2026-03-08T00:29:00Z"))).toBe(true);
    expect(mayChange("2026-03-08", Date.parse("2026-03-08T00:30:00Z"))).toBe(false);
  });
  it("is 4:30pm Pacific on the day the clocks go back", () => {
    // Sunday 2026-11-01: clocks go back at 2am. 4:30pm PST = 00:30Z on the 2nd.
    expect(mayChange("2026-11-02", Date.parse("2026-11-02T00:29:00Z"))).toBe(true);
    expect(mayChange("2026-11-02", Date.parse("2026-11-02T00:30:00Z"))).toBe(false);
    // The evening before (still PDT): 4:30pm = 23:30Z on Oct 31.
    expect(mayChange("2026-11-01", Date.parse("2026-10-31T23:29:00Z"))).toBe(true);
    expect(mayChange("2026-11-01", Date.parse("2026-10-31T23:30:00Z"))).toBe(false);
  });
  it("the start time is DZ_SCHED_AT between 15:00 and 16:25, else 16:05", () => {
    expect(schedAt({} as never)).toBe(16 * 60 + 5);
    expect(schedAt({ DZ_SCHED_AT: "15:30" } as never)).toBe(15 * 60 + 30);
    expect(schedAt({ DZ_SCHED_AT: "16:25" } as never)).toBe(16 * 60 + 25);
    expect(schedAt({ DZ_SCHED_AT: "16:30" } as never)).toBe(16 * 60 + 5);
    expect(schedAt({ DZ_SCHED_AT: "14:59" } as never)).toBe(16 * 60 + 5);
    expect(schedAt({ TAKEDOWN_ADJUST_AT: "16:40" } as never)).toBe(16 * 60 + 5);
  });
  it("never changes a visit that is complete, gone or changed by someone else, or tomorrow after the cut off", () => {
    const before = Date.parse("2026-12-15T00:00:00Z"); // Mon Dec 14, 4:00pm PST
    const after = Date.parse("2026-12-15T00:31:00Z"); // 4:31pm PST
    const o = { visitId: "V", jobNumber: "1", client: "C", date: "2026-12-15", start: 480, min: 60 };
    const v = { id: "V", startAt: "2026-12-15T16:00:00Z", isComplete: false }; // 8am PST on the 15th
    expect(blockWhy({ kind: "move" }, "2026-12-17", o, v, before)).toBeNull(); // off tomorrow, before the cut off
    expect(blockWhy({ kind: "move" }, "2026-12-17", o, v, after)).toMatch(/tomorrow is locked/); // off tomorrow, after
    expect(blockWhy({ kind: "new" }, "2026-12-15", undefined, { ...v, startAt: null }, after)).toMatch(/tomorrow is locked/); // onto tomorrow, after
    expect(blockWhy({ kind: "new" }, "2026-12-15", undefined, { ...v, startAt: null }, before)).toBeNull();
    expect(blockWhy({ kind: "move" }, "2026-12-17", o, { ...v, isComplete: true }, before)).toMatch(/complete/);
    expect(blockWhy({ kind: "move" }, "2026-12-17", o, { ...v, startAt: "2026-12-15T18:00:00Z" }, before)).toMatch(/someone changed/);
    expect(blockWhy({ kind: "move" }, "2026-12-17", o, null, before)).toMatch(/gone/);
    expect(blockWhy({ kind: "move" }, "2026-12-17", o, undefined, before)).toMatch(/could not read/);
    expect(blockWhy({ kind: "new" }, "2026-12-16", undefined, v, before)).toMatch(/already/);
    // Today is locked, except today's unfinished app visit rolling over (and only to a day that may change).
    const today = { ...o, date: "2026-12-14" }, tv = { ...v, startAt: "2026-12-14T16:00:00Z" };
    expect(blockWhy({ kind: "move" }, "2026-12-16", today, tv, before)).toMatch(/today is locked/);
    expect(blockWhy({ kind: "roll" }, "2026-12-15", today, tv, before)).toBeNull();
    expect(blockWhy({ kind: "roll" }, "2026-12-15", today, tv, after)).toMatch(/tomorrow is locked/);
    expect(blockWhy({ kind: "roll" }, "2026-12-16", today, tv, after)).toBeNull();
    expect(blockWhy({ kind: "roll" }, "2026-12-14", today, tv, before)).toMatch(/today is locked/);
  });
});

describe("Dunzo scheduler, tomorrow open and rollover", () => {
  const MON = "2026-12-14", TUE = "2026-12-15", WED = "2026-12-16";
  const at = (p: ReturnType<typeof dzPlan>) => p.days.flatMap((d) => d.stops.map((s) => ({ ...s, date: d.date })));
  it("before the cut off, tomorrow is open for the app's own visits", () => {
    const a = job();
    const ours: Ours = { [a.id]: { visitId: a.visitId, jobNumber: a.jobNumber, client: a.client, date: TUE, start: 480, min: 60 } };
    const p = dzPlan([a, job()], ours, [], MON, R, { tomorrowOpen: true });
    expect(p.firstDate).toBe(TUE);
    expect(p.tomorrowOpen).toBe(true);
    expect(at(p).find((s) => s.jobId === a.id)).toMatchObject({ date: TUE, kind: "stay" });
    expect(p.counts.locked).toBe(0);
    // Locked again without it.
    const q = dzPlan([a, job()], ours, [], MON, R);
    expect(at(q).find((s) => s.jobId === a.id)).toMatchObject({ date: TUE, kind: "locked" });
  });
  it("today's unfinished app visit rolls over to tomorrow first, and pushes a later app visit on", () => {
    const r = job({ approvedAt: "2026-12-01T18:00:00Z" }), b = job(), c = job();
    const ours: Ours = {
      [r.id]: { visitId: r.visitId, jobNumber: r.jobNumber, client: r.client, date: MON, start: 600, min: 240 },
      [b.id]: { visitId: b.visitId, jobNumber: b.jobNumber, client: b.client, date: TUE, start: 480, min: 240 },
      [c.id]: { visitId: c.visitId, jobNumber: c.jobNumber, client: c.client, date: TUE, start: 750, min: 240 },
    };
    const p = dzPlan([r, { ...b, min: 240 }, { ...c, min: 240 }], ours, [], MON, R, { tomorrowOpen: true, rollover: true });
    const s = at(p);
    expect(s.find((x) => x.jobId === r.id)).toMatchObject({ date: TUE, kind: "roll", visitId: r.visitId, was: `${MON} 10:00am` });
    expect(p.rolled).toEqual([{ jobId: r.id, jobNumber: r.jobNumber, client: r.client, from: MON, to: TUE, days: 1 }]);
    // Only one of the two booked for tomorrow still fits; the other is pushed to a later day.
    expect(s.filter((x) => x.date === TUE)).toHaveLength(2);
    expect(p.pushed).toHaveLength(1);
    expect(p.pushed![0].from).toBe(TUE);
    expect(p.pushed![0].days).toBeGreaterThanOrEqual(1);
    expect(p.counts.roll).toBe(1);
    expect(p.counts.pushed).toBe(1);
    // The same visit, never a second one.
    expect(s.filter((x) => x.jobId === r.id)).toHaveLength(1);
  });
  it("after the cut off it rolls over to the day after tomorrow, and tomorrow stays as it is", () => {
    const r = job(), b = job();
    const ours: Ours = {
      [r.id]: { visitId: r.visitId, jobNumber: r.jobNumber, client: r.client, date: MON, start: 600, min: 60 },
      [b.id]: { visitId: b.visitId, jobNumber: b.jobNumber, client: b.client, date: TUE, start: 480, min: 60 },
    };
    const p = dzPlan([r, b], ours, [], MON, R, { tomorrowOpen: false, rollover: true });
    expect(at(p).find((x) => x.jobId === r.id)).toMatchObject({ date: WED, kind: "roll" });
    expect(at(p).find((x) => x.jobId === b.id)).toMatchObject({ date: TUE, kind: "locked", startMin: 480 });
  });
  it("without rollover (during the day) today's app visit stays put", () => {
    const r = job();
    const ours: Ours = { [r.id]: { visitId: r.visitId, jobNumber: r.jobNumber, client: r.client, date: MON, start: 600, min: 60 } };
    const p = dzPlan([r], ours, [], MON, R, { tomorrowOpen: true });
    expect(at(p).find((x) => x.jobId === r.id)).toMatchObject({ date: MON, kind: "locked" });
  });
  it("yesterday's app visit still not complete always rolls over", () => {
    const r = job();
    const ours: Ours = { [r.id]: { visitId: r.visitId, jobNumber: r.jobNumber, client: r.client, date: "2026-12-11", start: 600, min: 60 } };
    const p = dzPlan([r], ours, [], MON, R, { tomorrowOpen: true });
    expect(at(p).find((x) => x.jobId === r.id)).toMatchObject({ date: TUE, kind: "roll" });
  });
  it("Clark's visits never move: a roll over steps round them and never takes his day", () => {
    const r = job(), b = job();
    const ours: Ours = { [r.id]: { visitId: r.visitId, jobNumber: r.jobNumber, client: r.client, date: MON, start: 600, min: 60 } };
    const clark: Fixed[] = [{ date: TUE, start: 0, end: 1440, allDay: true, lat: 38.68, lng: -121.17, client: "Clark own", jobNumber: "77" },
      { date: WED, start: 480, end: 600, allDay: false, lat: 38.68, lng: -121.17, client: "Clark morning", jobNumber: "78" }];
    const p = dzPlan([r, b], ours, clark, MON, R, { tomorrowOpen: true, rollover: true });
    const s = at(p);
    expect(s.find((x) => x.jobId === r.id)).toMatchObject({ date: WED, kind: "roll" });
    expect(s.find((x) => x.jobId === r.id)!.startMin).toBeGreaterThanOrEqual(600);
    // Clark's visits are only ever shown, never planned as stops.
    expect(s.some((x) => x.jobNumber === "77" || x.jobNumber === "78")).toBe(false);
    expect(p.days.find((d) => d.date === WED)!.fixed.map((f) => f.jobNumber)).toEqual(["78"]);
    expect(s.every((x) => x.date !== TUE)).toBe(true);
  });
  it("a rolled over job with no room anywhere is left for Clark", () => {
    const r = job();
    const ours: Ours = { [r.id]: { visitId: r.visitId, jobNumber: r.jobNumber, client: r.client, date: MON, start: 600, min: 60 } };
    const full: Fixed[] = workDates(TUE, { ...R, nDays: 30 }).map((d) => ({ date: d, start: 0, end: 1440, allDay: true, lat: null, lng: null, client: "Clark", jobNumber: "" }));
    const p = dzPlan([r], ours, full, MON, R, { tomorrowOpen: true, rollover: true });
    expect(p.unplaced.find((u) => u.jobNumber === r.jobNumber)!.why).toMatch(/not finished/);
  });
});
