import { describe, expect, it } from "vitest";
import { parseAsked, theirWords } from "../src/agentlive";

describe("theirWords", () => {
  it("keeps what they wrote in chat and texts, not the contact card or system lines", () => {
    const th = [
      { direction: "inbound", messageType: "TYPE_LIVE_CHAT", body: "Contact Information: Name: Pamela Phone: +1 916 947 5934" },
      { direction: "inbound", messageType: "TYPE_LIVE_CHAT", body: "Can we still drive around and look at the lights?" },
      { direction: "outbound", messageType: "TYPE_LIVE_CHAT", body: "Yes you can" },
      { direction: "inbound", messageType: "TYPE_ACTIVITY_OPPORTUNITY", body: "Opportunity created" },
      { direction: "inbound", messageType: "TYPE_SMS", body: "  " },
    ];
    expect(theirWords(th)).toEqual(["Can we still drive around and look at the lights?"]);
  });
  it("nothing written means an empty list", () => expect(theirWords([{ direction: "outbound", body: "Hi" }])).toEqual([]));
});

describe("parseAsked", () => {
  it("reads a plain answer", () => expect(parseAsked('{"lead": false, "why": "asked where to see lights"}')).toEqual({ lead: false, why: "asked where to see lights" }));
  it("reads an answer with words around it", () => expect(parseAsked('Here: {"lead": true, "why": "wants a quote"} done')).toEqual({ lead: true, why: "wants a quote" }));
  it("no answer is null, so nothing is sent", () => {
    expect(parseAsked("")).toBeNull();
    expect(parseAsked('{"lead": "maybe"}')).toBeNull();
    expect(parseAsked("{not json}")).toBeNull();
  });
});
