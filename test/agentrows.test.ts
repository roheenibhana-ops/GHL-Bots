import { describe, expect, it } from "vitest";
import { pickAgentRows } from "../src/agentlive";

describe("pickAgentRows", () => {
  const now = Date.parse("2026-12-14T20:00:00Z");
  const m = (segment: string, ago = 3_600_000) => ({ segment, created_at: new Date(now - ago).toISOString() });
  it("takes at most one booking text a run, and fills the rest with other texts", () => {
    const rows = pickAgentRows([m("sched:booked"), m("sched:moved"), m("sched:booked"), m("approved"), m("checkin:dunzo")], 3, now);
    expect(rows.map((r) => r.segment)).toEqual(["sched:booked", "approved", "checkin:dunzo"]);
  });
  it("still holds answers until they have waited", () => {
    expect(pickAgentRows([m("followup:answer", 60_000), m("approved")], 3, now).map((r) => r.segment)).toEqual(["approved"]);
  });
});
