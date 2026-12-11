import { describe, expect, it } from "vitest";
import { answeredSince } from "../src/agentlive";
import { ghlOutboundLabel } from "../src/inboxthread";

const m = (dir: string, iso: string, body = "x", type = "TYPE_SMS") => ({ direction: dir, dateAdded: iso, body, messageType: type });

describe("answeredSince (Jericho, 2026-12-10)", () => {
  const made = Date.parse("2026-12-10T21:00:46.904Z");
  it("a reply 8 seconds after their message, written just before our answer, counts", () => {
    expect(answeredSince([m("inbound", "2026-12-10T21:00:38.497Z"), m("outbound", "2026-12-10T21:00:46.751Z")], made)).toBe(true);
  });
  it("nothing sent since their message: answer goes", () => {
    expect(answeredSince([m("outbound", "2026-12-10T18:32:59Z"), m("inbound", "2026-12-10T21:00:38.497Z")], made)).toBe(false);
  });
  it("activity lines and empty bodies do not count", () => {
    expect(answeredSince([m("inbound", "2026-12-10T21:00:38Z"), m("outbound", "2026-12-10T21:01:00Z", "Opportunity updated", "TYPE_ACTIVITY_OPPORTUNITY"), m("outbound", "2026-12-10T21:01:10Z", " ")], made)).toBe(false);
  });
  it("a reply after our answer was written still counts", () => {
    expect(answeredSince([m("inbound", "2026-12-10T21:00:38Z"), m("outbound", "2026-12-10T21:03:00Z")], made)).toBe(true);
  });
});

describe("ghlOutboundLabel", () => {
  it("a person is the team; no person through GoHighLevel's app is its AI", () => {
    expect(ghlOutboundLabel({ source: "app", userId: "u1" })).toBe("Team");
    expect(ghlOutboundLabel({ source: "app" })).toBe("GoHighLevel AI");
  });
});
