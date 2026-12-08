import { describe, expect, it } from "vitest";
import { addressCheck, agentModes, photoRequestText, reminderDue, REMINDER_DAYS } from "../src/agentlive";
import { AGENT_TEXT } from "../src/flows";

describe("the agents brought across from GoHighLevel", () => {
  it("reads each agent's switch, and anything unknown or unlisted is off", () => {
    expect(agentModes("ag_approved:approve, ag_photos:auto")).toEqual({ ag_approved: "approve", ag_photos: "auto" });
    expect(agentModes("ag_photos:on,new_lead:auto,ag_followup:off")).toEqual({});
    expect(agentModes(undefined)).toEqual({});
  });

  it("only calls an address outside the area when it clearly is", () => {
    expect(addressCheck({ address1: "1 Oak St", state: "CA", postalCode: "95818" })).toBe("ok");
    expect(addressCheck({ address1: "1 Oak St", postalCode: "95747-1234" })).toBe("ok");
    expect(addressCheck({ address1: "1 Oak St", state: "TX", postalCode: "75001" })).toBe("outside");
    expect(addressCheck({ address1: "1 Oak St", state: "CA", postalCode: "90210" })).toBe("outside");
    expect(addressCheck({})).toBe("missing");
    expect(addressCheck({ address1: "1 Oak St" })).toBe("ok");
  });

  it("reminds next morning, then on the set days, and stops after week 3", () => {
    expect(reminderDue(0, 0)).toBe("wait");
    expect(reminderDue(0, 1)).toBe("due");
    expect(reminderDue(1, 1)).toBe("wait");
    expect(reminderDue(2, 4)).toBe("due");
    expect(reminderDue(6, 16)).toBe("wait");
    expect(reminderDue(REMINDER_DAYS.length, 40)).toBe("finished");
  });

  it("writes customer texts with no dashes or hyphens, signed as the team", () => {
    const texts = [photoRequestText("dunzo", "Sam", false), photoRequestText("lights", "", true), AGENT_TEXT.dunzo.outOfArea, AGENT_TEXT.lights.outOfArea, AGENT_TEXT.dunzo.approved("Sam"), AGENT_TEXT.lights.approved("")];
    for (const t of texts) expect(t).not.toMatch(/[–—-]/);
    expect(photoRequestText("dunzo", "Sam", false)).toMatch(/^Hi Sam, thanks for requesting a quote\..*The Dunzo Gutters team$/);
    expect(photoRequestText("lights", "", true)).toContain("full address");
    expect(photoRequestText("lights", "", true)).toMatch(/The Santa's Lights team$/);
  });
});

import { cleanOf, leftUpgrades, quietSince } from "../src/agentlive";
describe("aftercare", () => {
  const L = (name: string, totalPrice: number) => ({ name, quantity: 1, unitPrice: totalPrice, totalPrice, optional: true });
  it("finds the upgrades a customer left on an approved quote", () => {
    const elise = [L("Downspout Filter", 360), L("Roof Soft Wash Cleaning", 700), L("Driveway Cleaning", 300), L("Walkway & Sidewalk Cleaning", 301), L("Roof tile replacement x 1", 100)];
    expect(leftUpgrades(elise, 460)).toEqual(["Roof Soft Wash Cleaning", "Driveway Cleaning", "Walkway & Sidewalk Cleaning"]);
    expect(leftUpgrades([L("Downspout Filter", 420), L("Roof Soft Wash Cleaning", 600)], 1020)).toEqual([]);
    expect(leftUpgrades([L("A", 300), L("B", 300)], 300)).toBeNull();
  });
  it("knows a clean from other work", () => {
    expect(cleanOf(["Downspout Filter", "Gutter Cleaning - One time"])).toBe("Gutter Cleaning");
    expect(cleanOf(["Roof Soft Wash Cleaning"])).toBe("Roof Soft Wash Cleaning");
    expect(cleanOf(["Downspout Filter", "Gutter Repair"])).toBeNull();
  });
  it("only reminds when nothing has happened since the clean", () => {
    const job = { jobNumber: 5, jobType: "ONE_OFF", createdAt: "2026-05-20T00:00:00Z", completedAt: "2026-06-01T00:00:00Z" };
    expect(quietSince(job, [job, { jobNumber: 2, createdAt: "2025-01-01T00:00:00Z", completedAt: "2025-01-05T00:00:00Z" }])).toBe(true);
    expect(quietSince(job, [job, { jobNumber: 9, createdAt: "2026-09-01T00:00:00Z", completedAt: "2026-09-03T00:00:00Z" }])).toBe(false);
    expect(quietSince(job, [job, { jobNumber: 9, createdAt: "2026-11-01T00:00:00Z", completedAt: null }])).toBe(false);
    expect(quietSince({ ...job, jobType: "RECURRING" }, [job])).toBe(false);
    expect(quietSince(job, [job, { jobNumber: 3, jobType: "RECURRING", createdAt: "2025-01-01T00:00:00Z", completedAt: null }])).toBe(false);
  });
});
