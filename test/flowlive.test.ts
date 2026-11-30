import { describe, expect, it } from "vitest";
import { COST, formTags, liveSet } from "../src/flowlive";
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

it("reads the lead source and service from the internal lead form", () => {
  const f = { source: "S", service: "V" };
  expect(formTags({ S: "Yard Sign", V: ["Residential Christmas Lighting", "Permanent Lighting"] }, f)).toEqual(["yard sign", "residential christmas lights", "permanent smart lighting"]);
  expect(formTags({ S: "None", V: "Permanent Lighting" }, f)).toEqual(["permanent smart lighting"]);
  expect(formTags({}, f)).toEqual([]);
  expect(formTags({ S: "Yard Sign", B: "Austen Moore" }, { ...f, by: "B" })).toEqual(["yard sign", "captured by austen moore"]);
});

import { parseChatAddress } from "../src/flowlive";
describe("the address a lead typed into the website chat", () => {
  it("reads a street address and leaves out what is not there", () => {
    expect(parseChatAddress('{"street": "12 Oak Drive", "city": "Roseville", "state": "", "zip": "95747"}')).toEqual({ street: "12 Oak Drive", city: "Roseville", state: "CA", zip: "95747" });
    expect(parseChatAddress("NONE")).toBeNull();
    expect(parseChatAddress('{"street": "Oak Drive", "city": "Roseville"}')).toBeNull();
    expect(parseChatAddress("not json {")).toBeNull();
  });
});

import { looksLikeAddress } from "../src/flowlive";
it("only asks the reader about texts that could hold an address", () => {
  expect(looksLikeAddress("1681 Laporte Drive, Roseville 95747 gate code #1010")).toBe(true);
  expect(looksLikeAddress("its 22 Elm St")).toBe(true);
  expect(looksLikeAddress("4410 Granite Peak, Rocklin, CA 95677")).toBe(true);
  expect(looksLikeAddress("I have another quote for $750, but they can't do it until Saturday")).toBe(false);
  expect(looksLikeAddress("call me at 916 335 0689")).toBe(false);
  expect(looksLikeAddress("yes please")).toBe(false);
});

import { parseSpam } from "../src/flowlive";
it("only calls a lead spam when the checker clearly said so", () => {
  expect(parseSpam("SPAM: selling SEO services")).toEqual({ verdict: "spam", why: "selling SEO services" });
  expect(parseSpam("Real: asked about roofline lights")).toEqual({ verdict: "real", why: "asked about roofline lights" });
  expect(parseSpam("unsure")).toEqual({ verdict: "unsure", why: "" });
  expect(parseSpam("I think this might be spam")).toEqual({ verdict: "unsure", why: "" });
  expect(parseSpam("")).toEqual({ verdict: "unsure", why: "" });
});
