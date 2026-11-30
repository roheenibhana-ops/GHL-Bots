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
