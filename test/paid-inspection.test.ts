import { describe, expect, it } from "vitest";
import { isPaidInspection } from "../src/cardauto";

describe("isPaidInspection", () => {
  it("a charged inspection line is a paid inspection", () => {
    expect(isPaidInspection({ title: "In-person gutter inspection ", total: 149, lineItems: [{ name: "In-person gutter inspection", totalPrice: 149 }] })).toBe(true);
  });
  it("a free inspection line is not", () => {
    expect(isPaidInspection({ title: "Estimate", total: 0, lineItems: [{ name: "Free inspection", totalPrice: 0 }] })).toBe(false);
  });
  it("a cleaning job is not", () => {
    expect(isPaidInspection({ title: "Gutter Cleaning", total: 249, lineItems: [{ name: "Gutter Cleaning - One time", totalPrice: 249 }] })).toBe(false);
  });
  it("a charged job titled as an inspection counts when the lines say nothing", () => {
    expect(isPaidInspection({ title: "Gutter inspection", total: 149, lineItems: [] })).toBe(true);
  });
  it("no job is not", () => expect(isPaidInspection(null)).toBe(false));
});
