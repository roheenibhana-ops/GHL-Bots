import { describe, expect, it } from "vitest";
import { estimate, itemKey, km, learn, planRoutes, type RJob, type RVisit } from "../src/routeplan";

const v = (start: string, minutes: number, lat: number, lng: number, total: number, item: string, crew = ["A", "B"]): RVisit => ({ start, end: null, minutes, allDay: false, lat, lng, total, items: [item], crew });
// Two weeks of a crew starting 7am Pacific (15:00Z), about 4 cleans a day.
const hist: RVisit[] = [];
for (const d of ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-09", "2026-11-10", "2026-11-11"])
  for (let i = 0; i < 4; i++) hist.push(v(`${d}T${15 + i * 2}:00:00Z`, i === 3 ? 120 : 60, 38.6, -121.3, i === 3 ? 500 : 249, i === 3 ? "Gutter repair" : "Gutter Cleaning - One time - Single Story Home"));
const job = (n: string, lat: number, lng: number, total: number, item: string, created = "2026-12-01T00:00:00Z"): RJob => ({ id: n, jobNumber: n, client: "C" + n, street: "", city: "X", lat, lng, total, items: [item], createdAt: created });

describe("route planner", () => {
  it("reads the line item as the kind of work", () => {
    expect(itemKey(["HOW TO KNOW YOU'RE GETTING A FAIR DEAL", "Gutter Cleaning - One time - Two Story Home"])).toBe("gutter cleaning");
  });
  it("learns the crew's day from history", () => {
    const L = learn(hist);
    expect(L.startMin).toBe(7 * 60);
    expect(L.crews).toBe(1);
    expect(L.weekdays).toEqual([1, 2, 3, 4, 5]);
  });
  it("sizes a job from the same kind of job before", () => {
    expect(estimate(job("1", 38.6, -121.3, 259, "Gutter Cleaning - One time - Single Story Home"), hist, 4, 480).minutes).toBe(60);
    expect(estimate(job("2", 38.6, -121.3, 2000, "Seamless install"), hist, 4, 480).why).toMatch(/price/);
  });
  it("puts nearby jobs on the same day and far ones on another", () => {
    const jobs = [job("1", 38.60, -121.30, 249, "Gutter Cleaning"), job("2", 38.61, -121.31, 249, "Gutter Cleaning"), job("3", 38.90, -120.70, 249, "Gutter Cleaning"), job("4", 38.605, -121.305, 249, "Gutter Cleaning")];
    const p = planRoutes("dunzo", jobs, hist, [], { from: "2026-12-14" });
    const first = p.days[0].stops.map((s) => s.jobNumber).sort();
    expect(first).toEqual(["1", "2", "4"]);
    expect(p.days[1].stops.map((s) => s.jobNumber)).toEqual(["3"]);
    expect(p.days[0].stops[0].start).toBe("7:00am");
    expect(km({ lat: 38.6, lng: -121.3 }, { lat: 38.9, lng: -120.7 })).toBeGreaterThan(MAXKM_CHECK);
  });
  it("gives a big job its own day and skips days off", () => {
    const p = planRoutes("dunzo", [job("9", 38.6, -121.3, 9000, "Seamless install")], hist, [], { from: "2026-12-14", blackout: ["2026-12-14"] });
    expect(p.days[0].date).toBe("2026-12-15");
    expect(p.days[0].stops).toHaveLength(1);
  });
});
const MAXKM_CHECK = 30;
describe("order within a day", () => {
  it("does the hardest job first even near the shop, then works back so the last job is closest to the shop", () => {
    // shop is at 38.598, -121.261. A big repair right by the shop, two cleans further out, one clean near the shop.
    const jobs = [
      job("near-small", 38.600, -121.270, 249, "Gutter Cleaning"),
      job("far-small", 38.640, -121.330, 249, "Gutter Cleaning"),
      job("big-near", 38.599, -121.265, 900, "Seamless install"),
      job("mid-small", 38.620, -121.300, 249, "Gutter Cleaning"),
    ];
    const p = planRoutes("dunzo", jobs, hist, [], { from: "2026-12-14" });
    const order = p.days[0].stops.map((s) => s.jobNumber);
    expect(order[0]).toBe("big-near");
    expect(order.slice(1)).toEqual(["far-small", "mid-small", "near-small"]);
    expect(p.days[0].home).toBeTruthy();
    expect(p.shop.address).toMatch(/Rancho Cordova/);
  });
});
