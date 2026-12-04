import { describe, expect, it } from "vitest";
import { offLimits } from "../src/links";

describe("customer report address", () => {
  it("serves report pages only", () => {
    expect(offLimits("report.dunzogutters.com", "/c/abc123abc123")).toBe(false);
    expect(offLimits("report.dunzogutters.com", "/r/abc123abc123")).toBe(false);
    expect(offLimits("report.dunzogutters.com", "/dashboard")).toBe(true);
    expect(offLimits("report.dunzogutters.com", "/admin/dash/cards")).toBe(true);
    expect(offLimits("report.dunzogutters.com", "/")).toBe(true);
  });
  it("leaves the app address alone", () => {
    expect(offLimits("ghl-bots.roheeni-bhana.workers.dev", "/dashboard")).toBe(false);
  });
});
