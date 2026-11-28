import { expect, it } from "vitest";
import { requalify } from "../src/requalify";

const now = new Date("2026-11-28T18:00:00Z");
const c = (o: object) => [{ id: "1", name: "Pat", phones: [{ number: "+19165550100" }], quotes: { nodes: [] }, jobs: { totalCount: 0, nodes: [] }, ...o }];

it("keeps past customers and recent quotes, and parks everyone else", () => {
  expect(requalify(c({ jobs: { totalCount: 1, nodes: [{ jobStatus: "archived", completedAt: "2026-05-10T00:00:00Z" }] } }), "+19165550100", now)).toEqual({ keep: true, kind: "customer", line: "We were out at your place back in May." });
  expect(requalify(c({ jobs: { totalCount: 1, nodes: [{ jobStatus: "archived", completedAt: "2024-09-10T00:00:00Z" }] } }), "+19165550100", now).line).toBe("We were out at your place back in September 2024.");
  expect(requalify(c({ quotes: { nodes: [{ quoteStatus: "archived", createdAt: "2026-03-02T00:00:00Z" }] } }), "+19165550100", now).kind).toBe("recent_quote");
  expect(requalify(c({ quotes: { nodes: [{ quoteStatus: "archived", createdAt: "2025-01-02T00:00:00Z" }] } }), "+19165550100", now).keep).toBe(false);
  expect(requalify([], "+19165550100", now).keep).toBe(false);
});
