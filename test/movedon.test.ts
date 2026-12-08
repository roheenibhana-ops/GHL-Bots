import { expect, it } from "vitest";
import { movedOn } from "../src/flowwatch";

it("still sends a lead to Jobber when they left New Lead before the watcher looked", () => {
  const opps = [{ id: "a", createdAt: "2026-12-03T01:46:41Z", contact: { id: "c1", name: "New Person", phone: "+19165550100", tags: ["website lead"] } }, { id: "b", createdAt: "2026-12-01T00:00:00Z", contact: { name: "Old Person" } }];
  const plans = movedOn("lights", opps, "2026-12-03T01:00:00Z");
  expect(plans.map((p) => [p.flow, p.key])).toEqual([["new_lead", "new_lead:lights:a:2026-12-03T01:46:41Z"]]);
});

it("reads Appointment Set as well, for leads who book from the website chat and never sit in New Lead", async () => {
  const { MOVED_ON_STAGES } = await import("../src/flowwatch");
  expect(MOVED_ON_STAGES).toContain("appointment set");
  expect(MOVED_ON_STAGES).toContain("photos received");
});
