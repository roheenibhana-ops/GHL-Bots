import { describe, expect, it } from "vitest";
import { pacificSummer } from "../src/settings";

describe("summer and winter texting hours", () => {
  it("follows the Pacific clocks", () => {
    expect(pacificSummer(new Date("2026-12-09T20:00:00Z"))).toBe(false);
    expect(pacificSummer(new Date("2027-01-15T20:00:00Z"))).toBe(false);
    expect(pacificSummer(new Date("2027-07-04T20:00:00Z"))).toBe(true);
    expect(pacificSummer(new Date("2027-03-15T20:00:00Z"))).toBe(true);
  });
});
