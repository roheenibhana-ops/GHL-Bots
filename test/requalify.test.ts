import { expect, it } from "vitest";
import { requalify, lightsLine, LIGHTS_PROMO } from "../src/requalify";

const now = new Date("2026-11-28T18:00:00Z");
const c = (o: object) => [{ id: "1", name: "Pat", phones: [{ number: "+19165550100" }], quotes: { nodes: [] }, jobs: { totalCount: 0, nodes: [] }, ...o }];

it("keeps past customers and recent quotes, and parks everyone else", () => {
  expect(requalify(c({ jobs: { totalCount: 1, nodes: [{ jobStatus: "archived", completedAt: "2026-05-10T00:00:00Z" }] } }), "+19165550100", now)).toEqual({ keep: true, kind: "customer", line: "We were out at your place back in May." });
  expect(requalify(c({ jobs: { totalCount: 1, nodes: [{ jobStatus: "archived", completedAt: "2024-09-10T00:00:00Z" }] } }), "+19165550100", now).line).toBe("We were out at your place back in September 2024.");
  expect(requalify(c({ quotes: { nodes: [{ quoteStatus: "archived", createdAt: "2026-03-02T00:00:00Z" }] } }), "+19165550100", now).kind).toBe("recent_quote");
  expect(requalify(c({ quotes: { nodes: [{ quoteStatus: "archived", createdAt: "2025-01-02T00:00:00Z" }] } }), "+19165550100", now).keep).toBe(false);
  expect(requalify([], "+19165550100", now).keep).toBe(false);
});

it("words the Lights list by what they did with Santa's Lights", () => {
  expect(lightsLine(c({ jobs: { totalCount: 1, nodes: [{ jobStatus: "upcoming", completedAt: null }] } }), "+19165550100", now)).toEqual({ kind: "customer", line: "Thanks for choosing us for your Christmas lights." });
  expect(lightsLine(c({ quotes: { nodes: [{ quoteStatus: "awaiting_response", sentAt: "2026-10-02T00:00:00Z" }] } }), "+19165550100", now).line).toBe("You asked us about Christmas lights back in October.");
  expect(lightsLine(c({ quotes: { nodes: [{ quoteStatus: "archived", createdAt: "2025-09-02T00:00:00Z" }] } }), "+19165550100", now).line).toBe("You asked us about Christmas lights back in September 2025.");
  expect(lightsLine(c({}), "+19165550100", now).kind).toBe("none");
  expect(LIGHTS_PROMO).not.toMatch(/[–—-]/);
});

import { promoSources, sourceOf } from "../src/dash";
it("sorts promo texts by the database they came from", () => {
  expect(sourceOf("dunzo", "lost")).toBe("Dunzo GoHighLevel list");
  expect(sourceOf("lights", "lights-quoted")).toBe("Santa's Lights Jobber, already in GoHighLevel");
  expect(sourceOf("dunzo", "import-dunzo-customer")).toBe("Dunzo Jobber, added to GoHighLevel");
  expect(sourceOf("lights", "import-lights-quoted")).toBe("Santa's Lights Jobber, added to GoHighLevel");
  const s = promoSources([{ status: "sent", account: "dunzo", segment: "lost", contact_id: "a" }, { status: "sent", account: "dunzo", segment: "lost", contact_id: "b" }, { status: "approved", account: "lights", segment: "lights-customer", contact_id: "c" }], new Set(["a", "b"]), new Set(["b"]));
  expect(s[0]).toEqual({ source: "Dunzo GoHighLevel list", sent: 2, toSend: 0, held: 0, replied: 1, optedOut: 1 });
  expect(s[1].toSend).toBe(1);
});
