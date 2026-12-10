import { describe, it, expect } from "vitest";
import { thanksgiving, resendTouch, currentTouch, resendCandidate, resendCheck } from "../src/agentlive";

const q = (o = {}) => ({ id: "q1", quoteNumber: "10", title: "Front roofline and trees", quoteStatus: "awaiting_response", createdAt: "2027-01-05T10:00:00Z", clientHubUri: "https://x", lineItems: { nodes: [{ name: "Christmas Lights Roofline" }] }, ...o });
const job = (title: string, createdAt: string, total = 900, names: string[] = []) => ({ title, createdAt, total, lineItems: { nodes: names.map((name) => ({ name })) } });
const lastSeason = job("Front of house", "2026-10-10T00:00:00Z", 900, ["Christmas Lights C9"]);

describe("August resend of the January quotes", () => {
  it("knows Thanksgiving", () => {
    expect(thanksgiving(2027)).toBe("2027-11-25");
    expect(thanksgiving(2026)).toBe("2026-11-26");
    expect(thanksgiving(2028)).toBe("2028-11-23");
  });
  it("sends only the newest touch that has come round, once, and nothing on or after Thanksgiving", () => {
    expect(resendTouch("2027-08-01", [])).toBeNull();
    expect(resendTouch("2027-08-02", [])).toBe(0);
    expect(resendTouch("2027-08-10", [0])).toBeNull();
    expect(resendTouch("2027-08-23", [0])).toBe(1);
    expect(resendTouch("2027-09-20", [])).toBe(2); // a missed one is not sent late
    expect(resendTouch("2027-11-20", [0, 1, 2, 3, 4])).toBe(5);
    expect(currentTouch("2027-11-24")).toBe(5);
    expect(currentTouch("2027-11-25")).toBeNull();
  });
  it("finds this year's waiting Christmas quotes by title or line items", () => {
    expect(resendCandidate(q(), 2027)).toBe(true);
    expect(resendCandidate(q({ lineItems: { nodes: [{ name: "Bistro lights" }] } }), 2027)).toBe(false);
    expect(resendCandidate(q({ createdAt: "2026-12-20T00:00:00Z" }), 2027)).toBe(false);
    expect(resendCandidate(q({ createdAt: "2027-08-03T00:00:00Z" }), 2027)).toBe(false);
    expect(resendCandidate(q({ quoteStatus: "approved" }), 2027)).toBe(false);
  });
  it("only repeat customers who have not booked another way", () => {
    expect(resendCheck(q(), [lastSeason], [], 2027)).toBeNull();
    expect(resendCheck(q(), [], [], 2027)).toMatch(/repeat customer/); // a new lead never hears "same as last year"
    expect(resendCheck(q(), [job("Christmas lights", "2026-10-10T00:00:00Z", 0)], [], 2027)).toMatch(/repeat customer/);
    expect(resendCheck(q(), [lastSeason, job("Christmas Lights - Removal", "2027-01-08T00:00:00Z")], [], 2027)).toBeNull();
    expect(resendCheck(q(), [lastSeason, job("Install", "2027-06-01T00:00:00Z", 900, ["Christmas Lights C9"])], [], 2027)).toMatch(/booked/);
    expect(resendCheck(q(), [lastSeason], [{ quoteNumber: "11", title: "Lights 2027", quoteStatus: "approved", createdAt: "2027-03-01" }], 2027)).toMatch(/another quote/);
  });
});
