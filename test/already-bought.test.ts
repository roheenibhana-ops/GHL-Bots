import { describe, expect, it } from "vitest";
import { alreadyBought } from "../src/cardquote";

describe("alreadyBought", () => {
  it("does not offer guards to a customer whose job put guards on (Armando, #1166)", () => {
    expect(alreadyBought("Gutter Guard - LeafBlaster Pro Micro-Mesh", ["Gutter Guard - LeafBlaster Pro Micro-Mesh"])).toBe(true);
  });
  it("any kind of guard counts as guards", () => {
    expect(alreadyBought("Gutter Guard - LeafBlaster Pro Micro-Mesh", ["Gutter Guard - Heavy-Duty Lock-On"])).toBe(true);
  });
  it("filters, gutters, downspouts and fascia are bought once", () => {
    expect(alreadyBought("Downspout Filter", ["Clog Hog Downspout Filter"])).toBe(true);
    expect(alreadyBought('5" Seamless Gutter Replacement', ['7" Seamless Gutter Replacement'])).toBe(true);
    expect(alreadyBought("2x3 Square Downspout", ["3x4 Square Downspout"])).toBe(true);
    expect(alreadyBought("Wood Fascia Replacement", ["Fascia board repair"])).toBe(true);
  });
  it("guards are still offered to someone who only bought a clean or filters", () => {
    expect(alreadyBought("Gutter Guard - LeafBlaster Pro Micro-Mesh", ["Gutter Cleaning - One time", "Clog Hog Downspout Filter"])).toBe(false);
    expect(alreadyBought("Downspout Filter", ["Gutter Guard - LeafBlaster Pro Micro-Mesh"])).toBe(false);
  });
  it("cleans and repairs can be bought again", () => {
    expect(alreadyBought("Gutter Cleaning - One time", ["Gutter Cleaning - One time"])).toBe(false);
    expect(alreadyBought("Gutter Repair", ["Gutter Repair"])).toBe(false);
    expect(alreadyBought("Roof Soft Wash Cleaning", ["Roof Soft Wash Cleaning"])).toBe(false);
  });
  it("nothing bought, nothing taken off", () => {
    expect(alreadyBought("Gutter Guard - LeafBlaster Pro Micro-Mesh", [])).toBe(false);
  });
});
