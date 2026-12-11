import { describe, expect, it } from "vitest";
import { productLines } from "../src/cardquote";

const products = [
  { id: "p1", name: "Gutter Guard - LeafBlaster Pro Micro-Mesh", description: null },
  { id: "p2", name: "Gutter Cleaning - One time", description: null },
  { id: "p3", name: "Downspout Filter", description: null },
];
const empty = { groups: [], total: 0, needs: ["Gutter length in feet for the guards."], management: [], notes: [] } as never;

describe("productLines with a number missing", () => {
  it("recommended guards go on at $0 when the price book could not price them", () => {
    const r = productLines(empty, { recommendations: [{ area: "Gutters", actions: ["Guards"], why: "debris", feet: null, count: null }] } as never, products);
    expect(r.lines.map((l) => [l.name, l.unitPrice])).toEqual([["Gutter Guard - LeafBlaster Pro Micro-Mesh", 0]]);
    expect(r.unpriced).toContain("Gutter Guard - LeafBlaster Pro Micro-Mesh");
  });
  it("work with no product on the list still goes on, named plainly with no hyphens", () => {
    const r = productLines(empty, { recommendations: [{ area: "Downspouts", actions: ["Repair"], why: "loose", feet: null, count: null }] } as never, products);
    expect(r.lines[0].unitPrice).toBe(0);
    expect(r.lines[0].name).not.toMatch(/-/);
  });
  it("nothing recommended means nothing to quote", () => {
    expect(productLines(empty, { recommendations: [] } as never, products).lines).toEqual([]);
  });
});
