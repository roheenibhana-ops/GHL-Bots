import { expect, it } from "vitest";
import { COST, liveSet } from "../src/flowlive";
import { LIVE_FLOWS, planQuote } from "../src/flows";

it("only Zap flows can go live, and every one has a cost", () => {
  expect(liveSet({ FLOWS_LIVE: "all" } as never).size).toBe(LIVE_FLOWS.length);
  expect([...liveSet({ FLOWS_LIVE: "quo_out, ag_photos, nonsense" } as never)]).toEqual(["quo_out"]);
  expect(liveSet({} as never).size).toBe(0);
  for (const k of LIVE_FLOWS) expect(COST[k], k).toBeGreaterThan(0);
});

it("a plan carries the event, so the live flow can act on it later", () => {
  const p = planQuote("dunzo", { id: "q1", quoteNumber: "1080", quoteStatus: "awaiting_response", sentAt: "2026-11-30T00:00:00Z", updatedAt: "2026-11-30T00:00:00Z", items: [], person: { name: "Pat Lee", phone: "+19165550100" } }, "2026-11-29T00:00:00Z");
  const sent = p.find((x) => x.flow === "quote_sent");
  expect((sent?.data as { quoteNumber: string }).quoteNumber).toBe("1080");
});
