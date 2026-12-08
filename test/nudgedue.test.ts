import { describe, expect, it } from "vitest";
import { nudgeDue } from "../src/agentlive";

const H = 3600_000, D = 24 * H;
// 2026-12-01 10:00 Pacific
const sent = Date.parse("2026-12-01T18:00:00Z");

describe("when a quote follow up is due", () => {
  it("new work: a check in every day for the first week, never twice in one Pacific day", () => {
    expect(nudgeDue(false, sent, sent + 10 * 60_000, 0, sent + 4 * H)).toBe("wait"); // same day
    expect(nudgeDue(false, sent, sent + 10 * 60_000, 0, sent + D)).toBe("send"); // next morning
    for (let d = 2; d <= 7; d++) expect(nudgeDue(false, sent, sent + (d - 1) * D, d - 1, sent + d * D)).toBe("send");
    expect(nudgeDue(false, sent, sent + 2 * D + 6 * H, 2, sent + 3 * D)).toBe("send"); // sent late yesterday, 18 hours ago
    expect(nudgeDue(false, sent, sent + 2 * D + 12 * H, 2, sent + 3 * D)).toBe("wait"); // only 12 hours ago
  });
  it("new work: slows down after the first week and stops after a month", () => {
    expect(nudgeDue(false, sent, sent + 7 * D, 7, sent + 8 * D)).toBe("wait");
    expect(nudgeDue(false, sent, sent + 7 * D, 7, sent + 10 * D)).toBe("send");
    expect(nudgeDue(false, sent, sent + 13 * D, 9, sent + 16 * D)).toBe("wait");
    expect(nudgeDue(false, sent, sent + 13 * D, 9, sent + 20 * D)).toBe("send");
    expect(nudgeDue(false, sent, sent + 27 * D, 11, sent + 31 * D)).toBe("stop");
  });
  it("a repeat quote for next season: two only, at 3 and then 7 days", () => {
    expect(nudgeDue(true, sent, sent, 0, sent + D)).toBe("wait");
    expect(nudgeDue(true, sent, sent, 0, sent + 3 * D)).toBe("send");
    expect(nudgeDue(true, sent, sent + 3 * D, 1, sent + 9 * D)).toBe("wait");
    expect(nudgeDue(true, sent, sent + 3 * D, 1, sent + 10 * D)).toBe("send");
    expect(nudgeDue(true, sent, sent + 10 * D, 2, sent + 30 * D)).toBe("stop");
  });
});
