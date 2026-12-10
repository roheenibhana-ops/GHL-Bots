import { describe, it, expect } from "vitest";
import { thanksgiving, resendTouch, resendCheck, resendText } from "../src/agentlive";

const q = (o = {}) => ({ id: "q1", quoteNumber: "10", title: "Christmas Light Package", quoteStatus: "awaiting_response", createdAt: "2027-01-05T10:00:00Z", clientHubUri: "https://x", ...o });
const cl = (o = {}) => ({ id: "c", firstName: "Ann", lastName: "B", phones: [], emails: [], jobs: { nodes: [] as { title: string | null; createdAt: string }[] }, quotes: { nodes: [] as { quoteNumber: string; title: string | null; quoteStatus: string; createdAt: string }[] }, ...o });

describe("August resend of the January quotes", () => {
  it("knows Thanksgiving", () => {
    expect(thanksgiving(2027)).toBe("2027-11-25");
    expect(thanksgiving(2026)).toBe("2026-11-26");
    expect(thanksgiving(2028)).toBe("2028-11-23");
  });
  it("sends only the newest touch that has come round, once", () => {
    expect(resendTouch("2027-08-01", [])).toBeNull();
    expect(resendTouch("2027-08-02", [])).toBe(0);
    expect(resendTouch("2027-08-10", [0])).toBeNull();
    expect(resendTouch("2027-08-23", [0])).toBe(1);
    expect(resendTouch("2027-09-20", [])).toBe(2); // a missed one is not sent late
    expect(resendTouch("2027-11-20", [0, 1, 2, 3, 4])).toBe(5);
    expect(resendTouch("2027-11-26", [0])).toBeNull(); // after Thanksgiving
  });
  it("only picks this year's waiting Christmas quotes from people who have not booked", () => {
    expect(resendCheck(q(), cl(), 2027)).toBeNull();
    expect(resendCheck(q({ quoteStatus: "approved" }), cl(), 2027)).toMatch(/not waiting/);
    expect(resendCheck(q({ title: "Bistro lights" }), cl(), 2027)).toMatch(/Christmas/);
    expect(resendCheck(q({ createdAt: "2026-12-01T00:00:00Z" }), cl(), 2027)).toMatch(/January/);
    expect(resendCheck(q(), cl({ quotes: { nodes: [{ quoteNumber: "11", title: "Christmas lights", quoteStatus: "approved", createdAt: "2027-03-01" }] } }), 2027)).toMatch(/another/);
    expect(resendCheck(q(), cl({ jobs: { nodes: [{ title: "Christmas Lights Install", createdAt: "2027-06-01" }] } }), 2027)).toMatch(/booked/);
    expect(resendCheck(q(), cl({ jobs: { nodes: [{ title: "Christmas Lights - Removal", createdAt: "2027-01-08" }] } }), 2027)).toBeNull();
  });
  it("writes the August text without dashes, signed as the team", () => {
    const t = resendText("Ann", 2027, "https://clienthub.getjobber.com/q/abc");
    expect(t).toContain("https://clienthub.getjobber.com/q/abc");
    expect(t.replace(/https?:\/\/\S+/g, "")).not.toMatch(/[–—]|\w-\w/);
    expect(t).toMatch(/The Santa's Lights team$/);
  });
});
