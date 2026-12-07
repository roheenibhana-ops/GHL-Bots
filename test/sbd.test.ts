import { expect, it } from "vitest";
import { repTotals, sourceTotals, weekTotals } from "../src/sbd/board";

it("puts sales under the client's lead source, and returning customers under existing customers", () => {
  const r = sourceTotals(
    [{ client_id: "a", lead_source: "Yard Signs", occurred_at: "2026-10-02T18:00:00Z" }, { client_id: "b", lead_source: null, occurred_at: "2026-10-03T18:00:00Z" }, { client_id: "c", lead_source: "Google", occurred_at: "2026-03-03T18:00:00Z" }],
    [
      { stage: "quote", client_id: "a", value: 0 }, { stage: "sold", client_id: "a", value: 1500 },
      { stage: "quote", client_id: "z", value: 0 }, { stage: "sold", client_id: "z", value: 900, returning_customer: true },
      { stage: "sold", client_id: "c", value: 700, returning_customer: false },
      { stage: "sold", client_id: "b", value: 0 },
    ], "2026-07-01");
  expect(r[0]).toMatchObject({ source: "Yard Signs", leads: 1, quotes: 1, sold: 1, revenue: 1500, closeRate: 1 });
  expect(r.find((x) => x.source === "Existing customers")).toMatchObject({ leads: 0, quotes: 1, sold: 1, revenue: 900 });
  expect(r.find((x) => x.source === "Google")).toMatchObject({ leads: 0, sold: 1, revenue: 700 });
  expect(r.find((x) => x.source === "Not set")).toMatchObject({ leads: 1, sold: 0 });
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

import { quoteRows } from "../src/sbd/sync";
it("counts a quote approved without being emailed as a quote sent, the way Jobber's report does", () => {
  const rows = quoteRows({ quoteNumber: 1501, quoteStatus: "converted", createdAt: "2026-10-20T18:00:00Z", amounts: { total: 4000 }, lastTransitioned: { approvedAt: "2026-10-21T18:00:00Z" } });
  expect(rows.map((r) => r.stage)).toEqual(["quote", "sold"]);
  expect(rows[0].occurred_at.slice(0, 10)).toBe("2026-10-20");
  // A draft that was never sent and never approved is still not a quote sent.
  expect(quoteRows({ quoteNumber: 1502, quoteStatus: "draft", createdAt: "2026-10-20T18:00:00Z", amounts: { total: 900 } })).toEqual([]);
});
it("keeps a quote's total below zero as Jobber has it", () => {
  expect(quoteRows({ quoteNumber: 1812, quoteStatus: "archived", sentAt: "2026-11-01T18:00:00Z", amounts: { total: -189 } })[0].value).toBe(-189);
});
