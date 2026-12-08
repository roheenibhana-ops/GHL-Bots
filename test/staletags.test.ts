import { expect, it } from "vitest";
import { staleTags } from "../src/flowlive";
import { classify } from "../src/segments";

it("keeps one tag for where a lead is up to", () => {
  expect(staleTags("dunzo", "quote sent")).toEqual(["dunzo lost", "dunzo-lost"]);
  expect(staleTags("lights", "quote approved")).toEqual(["quote sent", "lights lost", "lost"]);
  expect(staleTags("dunzo", "job scheduled")).toEqual(["quote sent", "quote approved", "job unscheduled", "dunzo lost", "dunzo-lost"]);
  expect(staleTags("dunzo", "job unscheduled")).toContain("job scheduled");
  expect(staleTags("lights", "lights lost")).toEqual(["quote sent", "quote approved", "job scheduled", "job unscheduled"]);
  expect(staleTags("dunzo", "website lead")).toEqual([]);
});
it("never takes off the tag it is adding, and a tidied contact is still kept away from the promo", () => {
  for (const t of ["quote sent", "quote approved", "job scheduled", "job unscheduled", "dunzo lost", "dunzo-lost"]) expect(staleTags("dunzo", t)).not.toContain(t);
  expect(classify(["job unscheduled"], "dunzo")).toBe("excluded");
  expect(classify(["job scheduled"], "dunzo")).toBe("excluded");
  expect(classify(["job unscheduled"], "lights")).toBe("customer");
  expect(classify(["lights lost"], "lights")).toBe("lost");
});

it("finishes a customer only when their last job closes", async () => {
  const { openJobs, CLOSED_OFF } = await import("../src/flowlive");
  const jobs = [{ id: "a", jobStatus: "requires_invoicing", completedAt: "2026-12-01" }, { id: "b", jobStatus: "upcoming", completedAt: null }, { id: "c", jobStatus: "archived", completedAt: null }];
  expect(openJobs(jobs, "a")).toBe(1);
  expect(openJobs(jobs.slice(0, 1), "a")).toBe(0);
  expect(openJobs([jobs[0], jobs[2]], "a")).toBe(0);
  expect(CLOSED_OFF("lights")).toContain("job scheduled");
  expect(CLOSED_OFF("lights")).not.toContain("lights won");
  expect(CLOSED_OFF("dunzo")).not.toContain("job closed");
});

it("archives a lost lead's open quotes only when nothing is live for them", async () => {
  const { lostDecision } = await import("../src/flowlive");
  const { planLost } = await import("../src/flows");
  const q = (n: string, s: string) => ({ id: n, quoteNumber: n, quoteStatus: s });
  expect(lostDecision([q("1", "awaiting_response"), q("2", "draft"), q("3", "archived"), q("4", "converted")], []).archive.map((x) => x.quoteNumber)).toEqual(["1", "2"]);
  expect(lostDecision([q("1", "awaiting_response"), q("5", "approved")], []).live).toBe("quote 5 is approved");
  expect(lostDecision([q("1", "awaiting_response")], [{ id: "j", jobStatus: "upcoming", completedAt: null }])).toEqual({ live: "1 job still to be done", archive: [] });
  expect(lostDecision([q("1", "awaiting_response")], [{ id: "j", jobStatus: "archived", completedAt: null }, { id: "k", jobStatus: "requires_invoicing", completedAt: "2026-11-01" }]).live).toBeNull();
  const plans = planLost("lights", [{ id: "o1", contactId: "c1", lastStageChangeAt: "2026-12-08T10:00:00Z", contact: { name: "Pat" } }, { id: "o2", contactId: "c2", lastStageChangeAt: "2026-12-01T10:00:00Z" }], "2026-12-08T09:00:00Z");
  expect(plans.map((p) => p.key)).toEqual(["lead_lost:lights:o1"]);
});
