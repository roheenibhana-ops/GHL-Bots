import { expect, it } from "vitest";
import { leadSourceFromTags } from "../src/leadsource";

it("gives a new Jobber client the same lead source the scoreboard would", () => {
  expect(leadSourceFromTags(["early bird lights 2026", "facebook funnel leads"])).toBe("Meta Ads");
  expect(leadSourceFromTags(["ride-the-wave", "santas-lights"])).toBe("Ride The Wave (Organic Facebook Groups)");
  expect(leadSourceFromTags(["website lead", "quote request", "permanent smart lighting", "heard: google"])).toBe("Google");
  expect(leadSourceFromTags(["website lead", "homepage quick quote", "heard: yard sign"])).toBe("Yard Signs");
  expect(leadSourceFromTags(["website lead", "chatbot", "residential christmas lights"])).toBe("Website Contact Form");
  expect(leadSourceFromTags(["heard: truck or trailer", "channel: referral"])).toBe("Referral");
  expect(leadSourceFromTags(["residential christmas lights", "internal lead"])).toBeNull();
  expect(leadSourceFromTags([])).toBeNull();
});
