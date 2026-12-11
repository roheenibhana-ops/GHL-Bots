import { describe, expect, it } from "vitest";
import { alreadyBought, boughtKind, stripBought, stripLabels, kindsNamed } from "../src/cardquote";
import { priceCard } from "../src/pricebook";
import type { CardData } from "../src/reportcard";

const card = (recs: CardData["recommendations"]): CardData => ({ date: "2026-12-11", tech: null, servicedToday: [], bucketsRemoved: null, grades: {}, nextVisit: null, recommendations: recs, photoOfBothSidesTaken: true, unclear: [], home: { stories: 1, homeSqft: 1800, roofSqft: null } });

describe("what counts as bought", () => {
  it("guard products, filters and whole gutter replacements", () => {
    expect(boughtKind("Gutter Guard - LeafBlaster Pro Micro-Mesh")).toBe("guards");
    expect(boughtKind("Gutter Guard - Heavy-Duty Lock-On")).toBe("guards");
    expect(boughtKind("Clog Hog Downspout Filter")).toBe("filters");
    expect(boughtKind('5" Seamless Gutter Replacement')).toBe("gutters");
  });
  it("lines that only mention the work are not buying it", () => {
    for (const n of ["Remove old guards", "Guard removal", "Gutter Guard cleaning", "Gutter cleaning with guards", "Clean filters", "Replace gutter section", "Seamless gutter repair", "Underground downspout flush", "Repair 2x3 downspout", "Fascia board repair", "Gutter Cleaning - One time", "Gutter Repair"])
      expect(boughtKind(n), n).toBeNull();
  });
  it("downspouts and fascia are never taken off: they can be bought again", () => {
    expect(alreadyBought("2x3 Square Downspout", ["2x3 Square Downspout"])).toBe(false);
    expect(alreadyBought("Fascia Board Replacement", ["Fascia Board Replacement"])).toBe(false);
  });
  it("any guard counts for any guard, and guards do not stop filters", () => {
    expect(alreadyBought("Gutter Guard - LeafBlaster Pro Micro-Mesh", ["Gutter Guard - Heavy-Duty Lock-On"])).toBe(true);
    expect(alreadyBought("Downspout Filter", ["Gutter Guard - LeafBlaster Pro Micro-Mesh"])).toBe(false);
  });
});

describe("stripBought", () => {
  it("Armando (#1166): guards bought, a card ticking only guards has nothing left", () => {
    const s = stripBought(card([{ area: "Gutters", actions: ["Guards"], feet: 120 }]), ["Gutter Guard - LeafBlaster Pro Micro-Mesh"]);
    expect(s.had).toEqual(["gutter guards"]);
    expect(s.card.recommendations[0].actions).toEqual([]);
    expect(priceCard(s.card, {}).groups.length).toBe(0);
  });
  it("guards and a clean ticked: the clean is charged again once the guards come off", () => {
    const c = card([{ area: "Gutters", actions: ["Guards", "Clean"], feet: 120 }]);
    expect(priceCard(c, {}).groups.map((g) => g.group).join()).not.toMatch(/clean/i);
    const s = stripBought(c, ["Gutter Guard - LeafBlaster Pro Micro-Mesh"]);
    expect(s.card.recommendations[0].actions).toEqual(["Clean"]);
    expect(priceCard(s.card, {}).groups.length).toBeGreaterThan(0);
  });
  it("nothing bought leaves the card as it is", () => {
    const c = card([{ area: "Gutters", actions: ["Guards"], feet: 120 }]);
    expect(stripBought(c, ["Gutter Cleaning - One time"]).card).toBe(c);
  });
  it("the saved labels rebuild the same card", () => {
    const c = card([{ area: "Gutters", actions: ["Guards", "Clean"] }, { area: "Downspouts", actions: ["Filters"], count: 4 }]);
    const s = stripBought(c, ["Clog Hog Downspout Filter"]);
    expect(stripLabels(c, s.had)).toEqual(s.card);
  });
  it("names the once only work in a list of lines", () => {
    expect(kindsNamed(["Gutter Cleaning - One time", "Gutter Guard - Heavy-Duty Lock-On", "Clog Hog Downspout Filter"])).toEqual(["gutter guards", "downspout filters"]);
  });
});
