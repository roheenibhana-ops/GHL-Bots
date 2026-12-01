import { describe, expect, it } from "vitest";
import { withPromoNote, isBlackout, pacificMsSinceMidnight, planBatch } from "../src/batch";

const H = 3_600_000;
const base = { cap: 100, sentToday: 0, startHour: 9, endHour: 20, maxPerRun: 8 };

describe("planBatch", () => {
  it("sends nothing outside the window", () => {
    expect(planBatch({ ...base, msSinceMidnight: 8 * H })).toBe(0);
    expect(planBatch({ ...base, msSinceMidnight: 20 * H })).toBe(0);
  });
  it("spreads the cap over the remaining runs", () => {
    expect(planBatch({ ...base, msSinceMidnight: 9 * H })).toBe(2);
  });
  it("stops at the cap and never exceeds the per run max", () => {
    expect(planBatch({ ...base, sentToday: 100, msSinceMidnight: 12 * H })).toBe(0);
    expect(planBatch({ ...base, msSinceMidnight: 19.9 * H })).toBe(8);
  });
  it("sends nothing when cap is zero", () => {
    expect(planBatch({ ...base, cap: 0, msSinceMidnight: 12 * H })).toBe(0);
  });
});

describe("pacificMsSinceMidnight", () => {
  it("handles daylight saving", () => {
    expect(pacificMsSinceMidnight(new Date("2026-07-01T16:30:00Z"))).toBe(9.5 * H);
    expect(pacificMsSinceMidnight(new Date("2026-12-01T17:30:00Z"))).toBe(9.5 * H);
  });
});

describe("days off", () => {
  it("knows a blackout date", () => {
    expect(isBlackout("2026-11-26, 2026-12-25", "2026-11-26")).toBe(true);
    expect(isBlackout("2026-11-26, 2026-12-25", "2026-11-27")).toBe(false);
    expect(isBlackout(undefined, "2026-11-26")).toBe(false);
    expect(isBlackout("", "2026-11-26")).toBe(false);
  });
});

describe("promo note", () => {
  const body = "Hi Al, it's Dunzo Gutters. Cleaning is $219. Reply 1 or 2. Reply STOP to opt out.";
  it("adds the deadline once, before the opt out line", () => {
    const out = withPromoNote(body, "Price good through December 15.");
    expect(out).toBe("Hi Al, it's Dunzo Gutters. Cleaning is $219. Reply 1 or 2. Price good through December 15. Reply STOP to opt out.");
    expect(withPromoNote(out, "Price good through December 15.")).toBe(out);
    expect(withPromoNote(body, undefined)).toBe(body);
  });
});

import { brakeTripped } from "../src/batch";
it("switches sending off when too many people say STOP", () => {
  expect(brakeTripped(57, 11)).toBe(true);
  expect(brakeTripped(60, 2)).toBe(true); // 3.3%, over GoHighLevel's 2% line
  expect(brakeTripped(100, 2)).toBe(false); // exactly 2% is still inside it
  expect(brakeTripped(100, 3)).toBe(true);
  expect(brakeTripped(40, 1)).toBe(false); // a single STOP never pauses the whole promo
  expect(brakeTripped(10, 3)).toBe(false); // too few sent to judge
});

import { brakeSince } from "../src/batch";
it("the opt out brake counts from the list clean up when that is later than 3 days ago", () => {
  const now = new Date("2026-11-30T16:00:00Z");
  expect(brakeSince(now, undefined)).toBe("2026-11-27T16:00:00.000Z");
  expect(brakeSince(now, "2026-11-29T09:00:00Z")).toBe("2026-11-29T09:00:00.000Z");
  expect(brakeSince(now, "2026-11-20T09:00:00Z")).toBe("2026-11-27T16:00:00.000Z");
  expect(brakeSince(now, "2026-12-05T09:00:00Z")).toBe("2026-11-27T16:00:00.000Z");
});
