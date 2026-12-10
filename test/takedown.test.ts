import { describe, expect, it } from "vitest";
import { threeYearLine, bistroNotBefore, isTakedown, nextSeasonQuote, parseBistro, planTakedowns, repeatLines, requoteEmailHtml, requoteMessage, requoteText, seasonJob, seasonOf, takedownPhotos, type SeasonJob, type TdEvent } from "../src/takedown";

const WORDS = ["take down", "takedown", "removal"];
const client = { id: "c1", firstName: "Mary", lastName: "Kuhl", phones: [{ number: "9165550101", primary: true }], emails: [{ address: "m@example.com", primary: true }] };
const ev = (over: Partial<TdEvent>): TdEvent => ({ id: "t1", kind: "task", title: "Lights take down", at: "2027-01-04T19:00:00Z", client, address: { street1: "1 Elm St" }, ...over });

describe("takedowns", () => {
  it("knows a takedown by its title", () => {
    expect(isTakedown("Mary Kuhl - Removal", WORDS)).toBe(true);
    expect(isTakedown("Removal Mary Kuhl - Removal", WORDS)).toBe(true);
    expect(isTakedown("Christmas lights  Take Down", WORDS)).toBe(true);
    expect(isTakedown("Fix permanent lighting track", WORDS)).toBe(false);
    expect(isTakedown(null, WORDS)).toBe(false);
  });
  it("counts January as last season", () => {
    expect(seasonOf("2027-01-04T19:00:00Z")).toBe(2026);
    expect(seasonOf("2026-12-28T19:00:00Z")).toBe(2026);
  });
  it("plans a repeat quote and a bistro look once per customer per season, and nothing before the first day", () => {
    const plans = planTakedowns([ev({}), ev({ id: "t2", kind: "visit", title: "Removal Mary Kuhl - Removal" }), ev({ id: "t3", title: "Fix track" }), ev({ id: "t4", at: "2026-12-30T19:00:00Z" }), ev({ id: "t5", client: null })], "2027-01-02", WORDS);
    expect(plans.map((p) => p.key)).toEqual(["ag_requote:lights:c1:2026", "td_bistro:lights:c1:2026", "ag_requote:lights:c1:2026", "td_bistro:lights:c1:2026"]);
    expect(plans[0].account).toBe("lights");
    expect((plans[0].data as { person: { phone: string } }).person.phone).toBe("9165550101");
  });
});

const job = (over: Partial<SeasonJob>): SeasonJob => ({ id: "j1", jobNumber: 900, title: "Christmas Light Package", createdAt: "2026-10-02T00:00:00Z", total: 1700, jobStatus: "archived", property: { id: "p1" }, lineItems: { nodes: [{ name: "ROOFLINE: Seasonal Christmas Lights", description: "All inclusive", quantity: 1, unitPrice: 1700 }, { name: "EVERY CHRISTMAS PACKAGE INCLUDES", description: null, quantity: 1, unitPrice: 0 }] }, ...over });
describe("the repeat quote", () => {
  it("repeats this season's priced Christmas job, never permanent lighting or the removal job", () => {
    expect(seasonJob([job({})], 2026)?.jobNumber).toBe(900);
    expect(seasonJob([job({ title: "Permanent Lighting - Minleon - Purchase", lineItems: { nodes: [{ name: "PURCHASE: Minleon Permanent Lighting", description: null, quantity: 1, unitPrice: 4000 }] } })], 2026)).toBeNull();
    expect(seasonJob([job({ title: "Removal" })], 2026)).toBeNull();
    expect(seasonJob([job({ total: 0 })], 2026)).toBeNull();
    expect(seasonJob([job({ createdAt: "2025-10-02T00:00:00Z" })], 2026)).toBeNull();
    expect(seasonJob([job({}), job({ jobNumber: 950, createdAt: "2026-11-20T00:00:00Z" })], 2026)?.jobNumber).toBe(950);
  });
  it("copies the lines at the same prices", () => {
    expect(repeatLines(job({}))).toEqual([{ name: "ROOFLINE: Seasonal Christmas Lights", description: "All inclusive", quantity: 1, unitPrice: 1700, saveToProductsAndServices: false }, { name: "EVERY CHRISTMAS PACKAGE INCLUDES", description: "", quantity: 1, unitPrice: 0, saveToProductsAndServices: false }]);
  });
  it("sees a quote for next season that is already there", () => {
    const q = (over: object) => ({ id: "q", quoteNumber: "2200", title: "Christmas Light Package", quoteStatus: "awaiting_response", createdAt: "2027-01-03T00:00:00Z", ...over });
    expect(nextSeasonQuote([q({})], 2026)?.quoteNumber).toBe("2200");
    expect(nextSeasonQuote([q({ createdAt: "2026-10-01T00:00:00Z" })], 2026)).toBeNull();
    expect(nextSeasonQuote([q({ quoteStatus: "archived" })], 2026)).toBeNull();
    expect(nextSeasonQuote([q({ title: "Bistro Lighting" })], 2026)).toBeNull();
  });
  it("writes to the customer in house style: no dashes or hyphens, signed by the team, the deposit and the year", () => {
    const link = "https://clienthub.getjobber.com/client_hubs/ab-cd/quotes/1";
    const t = requoteText("Mary", 2026, link);
    expect(t).toContain("Hi Mary,");
    expect(t).toContain("$100 deposit");
    expect(t).toContain("Christmas 2027");
    expect(t).toContain(link);
    expect(t).toContain("any changes");
    expect(t.endsWith("The Santa's Lights team")).toBe(true);
    for (const x of [t.replace(link, ""), requoteMessage(2026), requoteEmailHtml("Mary", 2026, "").replace(/<[^>]+>/g, " ")]) expect(x).not.toMatch(/[–—-]/);
    expect(requoteText(null, 2026, link).startsWith("Thank you")).toBe(true);
  });
});

describe("bistro lighting", () => {
  it("only a clear yes with a place counts", () => {
    expect(parseBistro('Here: {"opportunity": true, "where": "back patio with a pergola", "why": "Open seating area."}').opportunity).toBe(true);
    expect(parseBistro('{"opportunity": true, "where": "", "why": "x"}').opportunity).toBe(false);
    expect(parseBistro('{"opportunity": "yes", "where": "patio"}').opportunity).toBe(false);
    expect(parseBistro("no idea").opportunity).toBe(false);
  });
  it("uses the photos from around the takedown, and holds the draft until March", () => {
    const photos = [{ captured_at: "2027-01-04T18:00:00Z" }, { captured_at: "2026-11-01T18:00:00Z" }, { captured_at: 1830621600 }];
    expect(takedownPhotos(photos, "2027-01-04T19:00:00Z")).toHaveLength(2);
    expect(bistroNotBefore(2026)).toBe("2027-03-01");
  });
});

import { hhmm, removalJob, pacificStamp, visitSchedule } from "../src/takedown";
describe("moving booked takedowns", () => {
  it("reads Jobber times in Pacific and asks for the new time in Pacific", () => {
    expect(pacificStamp("2027-01-02T15:42:00Z")).toBe("2027-01-02 07:42");
    const v = visitSchedule({ client: "A", clientId: "c", propertyId: "p", startMin: 428, min: 40 }, "2027-01-15");
    expect(v.startAt).toEqual({ date: "2027-01-15", time: "07:08:00", timezone: "America/Los_Angeles" });
    expect(v.endAt.time).toBe("07:48:00");
  });
});

describe("booking the takedown plan", () => {
  it("makes a Removal job on the planned day and time, team not notified", () => {
    expect(hhmm(462)).toBe("07:42:00");
    const j = removalJob({ client: "A", clientId: "c", propertyId: "p", startMin: 462, min: 45 }, "2027-01-02");
    expect(j).toMatchObject({ propertyId: "p", title: "Removal", timeframe: { startAt: "2027-01-02" }, scheduling: { createVisits: true, notifyTeam: false, startTime: "07:42:00", endTime: "08:27:00" } });
    expect(j.lineItems[0]).toMatchObject({ name: "Removal", unitPrice: 0 });
  });
});

describe("3 year agreements", () => {
  const j = (names: string[]) => ({ id: "j", jobNumber: 1, title: "Christmas Light Package", createdAt: "2026-10-01T00:00:00Z", total: 1700, jobStatus: "archived", property: null, lineItems: { nodes: names.map((name) => ({ name, description: null, quantity: 1, unitPrice: 0 })) } }) as SeasonJob;
  it("finds the loyalty and price protection lines", () => {
    expect(threeYearLine(j(["ROOFLINE: Seasonal Christmas Lights", "3-YEAR LOYALTY SAVINGS"]))).toBe("3-YEAR LOYALTY SAVINGS");
    expect(threeYearLine(j(["3-YEAR PRICE PROTECTION PLAN"]))).toBe("3-YEAR PRICE PROTECTION PLAN");
    expect(threeYearLine(j(["3 Year Loyalty Savings"]))).toBe("3 Year Loyalty Savings");
  });
  it("leaves ordinary jobs and leases alone", () => {
    expect(threeYearLine(j(["ROOFLINE: Seasonal Christmas Lights", "EVERY CHRISTMAS PACKAGE INCLUDES"]))).toBeNull();
    expect(threeYearLine(j(["3-YEAR LEASE: Minleon Permanent Lighting"]))).toBeNull();
  });
});

