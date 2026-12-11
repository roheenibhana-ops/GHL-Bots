import { describe, expect, it } from "vitest";
import { draftEdited } from "../src/cardauto";

const made = [{ name: "Gutter Guard - LeafBlaster Pro Micro-Mesh", quantity: 1, unitPrice: 0 }];
describe("draftEdited", () => {
  it("the same lines, in any order, are not an edit", () => {
    expect(draftEdited([...made, { name: "Downspout Filter", quantity: 4, unitPrice: 60 }], [{ name: "Downspout Filter", quantity: 4, unitPrice: 60.0 }, ...made])).toBe(false);
  });
  it("a price filled in is an edit", () => expect(draftEdited(made, [{ ...made[0], unitPrice: 2400 }])).toBe(true));
  it("a line added or taken off is an edit", () => {
    expect(draftEdited(made, [...made, { name: "Gutter Cleaning - One time", quantity: 1, unitPrice: 249 }])).toBe(true);
    expect(draftEdited(made, [])).toBe(true);
  });
  it("no record of what the app wrote counts as edited, so it keeps out", () => expect(draftEdited(undefined, made)).toBe(true));
});
