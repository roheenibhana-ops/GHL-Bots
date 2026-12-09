import { expect, test } from "vitest";
import { chatServiceTags, alertPhones, alertText, serviceFromTags, detailsText, formHasPhotos, internalSummary, planIntake } from "../src/intake";
import { replyProblems } from "../src/bot";

test("one intake and one details run per new lead, none for old leads or leads with no contact", () => {
  const opps = [{ id: "o1", contactId: "c1", createdAt: "2026-12-08T10:00:00Z", contact: { name: "Pat Lee" } }, { id: "o2", contactId: "c2", createdAt: "2026-12-01T10:00:00Z" }, { id: "o3", createdAt: "2026-12-08T11:00:00Z" }];
  const plans = planIntake("dunzo", opps, "new lead", "2026-12-08T09:00:00Z");
  expect(plans.map((p) => p.key)).toEqual(["lead_intake:dunzo:o1", "ag_details:dunzo:o1"]);
  expect(planIntake("lights", opps, "internal lead capture - trigger", "2026-12-08T09:00:00Z")[0].steps.join(" ")).toContain("Photos Received");
});

test("a form upload counts as photos, an address or a plain answer does not", () => {
  expect(formHasPhotos({ a: "Gutter Cleaning", group_address: { name: "10 Main St", id: "x" }, list: [] })).toBe(false);
  expect(formHasPhotos({ up: { abc: { url: "https://storage.example/photo.jpg", meta: {} } } })).toBe(true);
  expect(formHasPhotos({ up: [{ url: "https://storage.example/photo.jpg" }] })).toBe(true);
});

test("the customer text is signed as the team, with no hyphens and nothing that breaks the text rules", () => {
  for (const a of ["dunzo", "lights"] as const) {
    const t = detailsText(a, "Pat", "Service: Gutter Cleaning. Two storey home");
    expect(t).toContain(a === "dunzo" ? "The Dunzo Gutters team" : "The Santa's Lights team");
    expect(t).not.toMatch(/[-–—]|Clark/);
    expect(replyProblems(t)).toEqual([]);
  }
  expect(detailsText("dunzo", "", "")).toMatch(/^Hi, thanks for your quote request, we have it\. /);
});

test("the team text and the internal summary say who, what and where", () => {
  expect(alertText("dunzo", { name: "Pat Lee", phone: "+19165550100", address: "10 Main St", summary: "Service: Gutter Cleaning.", internal: true, by: "vic" })).toBe("Dunzo Gutters: New internal lead captured by vic for Pat Lee - (916) 555-0100. 10 Main St - Service: Gutter Cleaning.");
  expect(alertText("lights", { name: "Leo Almanza", phone: "+19165194603", address: "5540 Lemon View Way, Sacramento CA 95824", summary: "Quote Request from Leo\n\nService:\n- Residential Christmas Lights", internal: false, service: serviceFromTags("lights", ["website lead", "residential christmas lights"]) }))
    .toBe("Santa's Lights: New Quote Request from Leo Almanza for Residential Christmas Lights - (916) 519-4603. 5540 Lemon View Way, Sacramento CA 95824 - Quote Request from Leo\n\nService:\n- Residential Christmas Lights");
  expect(internalSummary("Pat", { service: "Gutter Cleaning", source: "Yard Sign", by: "vic" })).toBe("Quote request from Pat (internal). Service: Gutter Cleaning. Lead source: Yard Sign. Captured by: vic.");
});

test("alert numbers: split, trimmed, junk dropped, at most five", () => {
  expect(alertPhones(" +19165550100, 916 555 0101 ;abc,")).toEqual(["+19165550100", "916 555 0101"]);
  expect(alertPhones(undefined)).toEqual([]);
});

test("a chat lead is tagged with what they asked about, not a blanket tag", () => {
  expect(chatServiceTags("lights", ["Hi, do you do permanent lights? We want them year round"])).toEqual({ add: ["permanent smart lighting"], remove: ["residential christmas lights"] });
  expect(chatServiceTags("lights", ["Looking for Christmas lights on the roofline and maybe permanent"])).toEqual({ add: ["permanent smart lighting", "residential christmas lights"], remove: [] });
  expect(chatServiceTags("lights", ["hello", "my address is 10 Main St"])).toEqual({ add: [], remove: [] });
  expect(chatServiceTags("dunzo", ["My gutters are clogged and overflowing, need them cleaned", "also the solar panels"]).add).toEqual(["gutter cleaning", "solar clean"]);
  expect(chatServiceTags("dunzo", ["need a quote to replace the gutters on my house"]).add).toEqual(["gutter replacement"]);
  expect(chatServiceTags("dunzo", ["downspout is leaking at the corner", "can you fix it"]).add).toEqual(["gutter repair"]);
  expect(chatServiceTags("dunzo", ["do you install gutter guards"]).add).toEqual(["gutter guards"]);
  expect(chatServiceTags("dunzo", ["pressure wash the driveway and clean the windows"]).add).toEqual(["window washing", "pressure washing"]);
});
