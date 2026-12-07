import { expect, it } from "vitest";
import { repTotals, sourceTotals, weekTotals } from "../src/sbd/board";

it("puts quotes and sales under the lead source of the client they belong to", () => {
  const r = sourceTotals([
    { stage: "lead", client_id: "a", source: "Yard Signs", value: 0 },
    { stage: "lead", client_id: "b", source: null, value: 0 },
    { stage: "quote", client_id: "a", source: null, value: 0 },
    { stage: "sold", client_id: "a", source: null, value: 1500 },
    { stage: "quote", client_id: "z", source: null, value: 0 },
    { stage: "sold", client_id: "z", source: null, value: 900 },
  ]);
  expect(r[0]).toMatchObject({ source: "Yard Signs", leads: 1, quotes: 1, sold: 1, revenue: 1500, closeRate: 1 });
  expect(r.find((x) => x.source.startsWith("Existing"))).toMatchObject({ leads: 0, quotes: 1, sold: 1, revenue: 900 });
  expect(r.find((x) => x.source === "No source")).toMatchObject({ leads: 1, quotes: 0 });
});

it("adds the season up by week, newest first", () => {
  const w = weekTotals([{ date: "2026-11-30", revenue_installed: 100, leads: 2 }, { date: "2026-12-02", revenue_installed: 50, leads: 1 }, { date: "2026-12-07", revenue_installed: 10, leads: 0 }, { date: "2026-06-01", revenue_installed: 999, leads: 9 }], "2026-07-01", "2026-12-07");
  expect(w.map((x) => [x.week, x.done, x.leads])).toEqual([["2026-12-07", 10, 0], ["2026-11-30", 150, 3]]);
});

it("merges a first name into the full name and totals each salesperson", () => {
  const r = repTotals([
    { date: "2026-12-01", salesperson: "Kristina", quotes: 2, jobs_sold: 1, revenue_sold: 1000, jobs_completed: 0, revenue_completed: 0 },
    { date: "2026-12-02", salesperson: "Kristina Stewart", quotes: 2, jobs_sold: 1, revenue_sold: 3000, jobs_completed: 0, revenue_completed: 0 },
    { date: "2026-06-02", salesperson: "Kristina Stewart", quotes: 9, jobs_sold: 9, revenue_sold: 9000, jobs_completed: 0, revenue_completed: 0 },
  ], "2026-07-01", "2026-12-07");
  expect(r).toEqual([expect.objectContaining({ name: "Kristina Stewart", quotes: 4, sold: 2, revenue: 4000, closeRate: 0.5, avgJob: 2000 })]);
});
