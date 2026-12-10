import { describe, it, expect } from "vitest";
import { byArea, retime, okDay, cutDays, recut, insertStop, stateOf, isInstallJob, installThisSeason, workdays, ENDMIN, type Stop, type Plan } from "../src/tdadjust";

const st = (id: string, lat: number, lng: number, min: number, extra: Partial<Stop> = {}): Stop =>
  ({ jobs: [1], clientId: "c" + id, propertyId: id, client: "C" + id, street: id + " St", city: "Folsom", zip: "95630", lat, lng, startMin: 420, min, area: "Folsom", ...extra });
const none = new Set<string>();

describe("evening recut", () => {
  it("times a day from 7am with lunch after 11:30", () => {
    const t = retime([st("a", 38.67, -121.17, 120), st("b", 38.68, -121.16, 120), st("c", 38.69, -121.15, 60), st("d", 38.70, -121.15, 60)]);
    expect(t.stops[0].startMin).toBe(420);
    expect(t.stops.filter((s) => s.lunchBefore).length).toBe(1);
    expect(t.end).toBeGreaterThan(420 + 300);
  });
  it("never works Sundays, days off, or before an area opens", () => {
    expect(okDay(st("a", 0, 0, 1), "2027-01-03", none)).toBe(false); // Sunday
    expect(okDay(st("a", 0, 0, 1), "2027-01-04", new Set(["2027-01-04"]))).toBe(false);
    expect(okDay(st("a", 0, 0, 1, { notBefore: "2027-01-20" }), "2027-01-19", none)).toBe(false);
    expect(okDay(st("a", 0, 0, 1, { days: ["Tue"] }), "2027-01-04", none)).toBe(false);
    expect(workdays("2027-01-02", none, 2)).toEqual(["2027-01-02", "2027-01-04"]);
  });
  it("fills each day until 4pm and keeps the order", () => {
    const seq = Array.from({ length: 12 }, (_, i) => st("h" + i, 38.67 + i * 0.001, -121.17, 90));
    const days = cutDays(seq, "2027-01-04", none);
    expect(days.length).toBeGreaterThan(1);
    for (const d of days) expect(d.homeMin!).toBeLessThanOrEqual(ENDMIN);
    expect(days.flatMap((d) => d.stops.map((s) => s.propertyId)).sort()).toEqual(seq.map((s) => s.propertyId).sort());
    expect(days[0].stops.map((s) => s.propertyId)).toContain("h0");
    // Each day holds the next homes in order: no home on a day comes before one on the day before.
    const idx = (id: string) => Number(id.slice(1));
    for (let i = 1; i < days.length; i++) expect(Math.min(...days[i].stops.map((s) => idx(s.propertyId)))).toBeGreaterThan(Math.max(...days[i - 1].stops.map((s) => idx(s.propertyId))));
  });
  const plan: Plan = { days: [
    { date: "2027-01-04", stops: [st("a", 38.67, -121.17, 120), st("b", 38.68, -121.16, 120)] },
    { date: "2027-01-05", stops: [st("c", 38.69, -121.15, 120), st("d", 38.70, -121.15, 120)] },
    { date: "2027-01-06", stops: [st("e", 38.71, -121.15, 120)] },
  ] };
  it("leaves the plan alone when the day went to plan", () => {
    const r = recut(plan, new Set(["a", "b"]), none, "2027-01-04", none);
    expect(r.changed).toBe(false);
    expect(r.days.map((d) => d.date)).toEqual(["2027-01-05", "2027-01-06"]);
  });
  it("puts what was left over first the next day", () => {
    const r = recut(plan, new Set(["a"]), none, "2027-01-04", none);
    expect(r.changed).toBe(true);
    expect(r.days[0].date).toBe("2027-01-05");
    expect(r.days[0].stops.map((s) => s.propertyId)).toContain("b");
    expect(r.days.flatMap((d) => d.stops).length).toBe(4);
  });
  it("moves everything up when more was done", () => {
    const r = recut(plan, new Set(["a", "b", "c", "d"]), none, "2027-01-04", none);
    expect(r.days.map((d) => d.date)).toEqual(["2027-01-05"]);
    expect(r.days[0].stops.map((s) => s.propertyId)).toEqual(["e"]);
  });
  it("moves everything back on a rain day", () => {
    const r = recut(plan, new Set(["a", "b"]), none, "2027-01-04", new Set(["2027-01-05"]));
    expect(r.days[0].date).toBe("2027-01-06");
  });
  it("adds a new install once, even when the evening is run again", () => {
    const n = st("n", 38.70, -121.15, 30);
    const once = recut(plan, new Set(["a", "b"]), none, "2027-01-04", none, [n]);
    expect(once.days.flatMap((d) => d.stops).filter((s) => s.propertyId === "n").length).toBe(1);
    const again = recut({ days: once.days }, new Set(), none, "2027-01-04", none, [n]);
    expect(again.days.flatMap((d) => d.stops).filter((s) => s.propertyId === "n").length).toBe(1);
    expect(again.changed).toBe(true);
  });
  it("flags a home pushed past its date", () => {
    const p: Plan = { days: [{ date: "2027-01-04", stops: [st("a", 38.67, -121.17, 400), st("b", 38.68, -121.16, 30, { by: "2027-01-04" })] }] };
    expect(recut(p, new Set(["a"]), none, "2027-01-04", none).late.map((x) => x.client)).toEqual(["Cb"]);
  });
  it("keeps an area's homes together", () => {
    const seq = [st("a", 1, 1, 1), st("b", 1, 1, 1, { area: "Roseville" }), st("c", 1, 1, 1)];
    expect(byArea(seq).map((s) => s.propertyId)).toEqual(["a", "c", "b"]);
  });
  it("puts a new home after the last one of its area", () => {
    const seq = [st("a", 1, 1, 1), st("b", 1, 1, 1, { area: "Roseville" }), st("c", 1, 1, 1)];
    expect(insertStop(seq, st("n", 1, 1, 1)).map((s) => s.propertyId)).toEqual(["a", "b", "c", "n"]);
    expect(insertStop(seq, st("n", 1, 1, 1, { area: "Roseville" })).map((s) => s.propertyId)).toEqual(["a", "b", "n", "c"]);
  });
});

describe("reading Jobber", () => {
  it("knows done, open and removed", () => {
    expect(stateOf(null)).toBe("gone");
    expect(stateOf({ jobStatus: "archived", visits: { nodes: [] } })).toBe("done");
    expect(stateOf({ jobStatus: "upcoming", completedAt: "2027-01-04T20:00:00Z", visits: { nodes: [{ completedAt: null }] } })).toBe("done");
    expect(stateOf({ jobStatus: "today", visits: { nodes: [{ completedAt: null }] } })).toBe("open");
    expect(stateOf({ jobStatus: "today", visits: { nodes: [{ completedAt: "x" }] } })).toBe("done");
    expect(stateOf({ jobStatus: "today", visits: { nodes: [] } })).toBe("gone");
  });
  it("tells a Christmas install from permanent lighting and takedowns", () => {
    expect(isInstallJob("Christmas lights", ["Roofline seasonal lights"])).toBe(true);
    expect(isInstallJob("Removal", ["Roofline seasonal lights"])).toBe(false);
    expect(isInstallJob("Permanent lighting", ["Minleon permanent lights", "Recouping existing Christmas lights"])).toBe(false);
    expect(isInstallJob("Bistro", ["Bistro lighting"])).toBe(false);
    expect(isInstallJob("Take-down", ["Roofline seasonal lights"])).toBe(false);
    expect(isInstallJob("Gutter repair", ["Best gutter guard brand"])).toBe(false);
    expect(isInstallJob("Christmas Light Package", ["Better"])).toBe(true);
  });
  it("only counts an install from this season", () => {
    expect(installThisSeason([], "2027-01-02")).toBe("wait");
    expect(installThisSeason([{ startAt: "2026-12-12T16:00:00Z", completedAt: null }], "2027-01-02")).toBe("yes");
    expect(installThisSeason([{ startAt: "2027-11-02T16:00:00Z", completedAt: null }], "2027-01-02")).toBe("no");
    expect(installThisSeason([{ startAt: null, completedAt: null }], "2027-01-02")).toBe("wait");
  });
});

import { adjustAt } from "../src/tdadjust";
describe("evening start time", () => {
  it("starts at 4:40pm unless set", () => {
    expect(adjustAt({} as never)).toBe(16 * 60 + 40);
    expect(adjustAt({ TAKEDOWN_ADJUST_AT: "16:30" } as never)).toBe(16 * 60 + 30);
    expect(adjustAt({ TAKEDOWN_ADJUST_AT: "3:00" } as never)).toBe(16 * 60 + 40);
  });
});
