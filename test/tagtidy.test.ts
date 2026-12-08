import { expect, test } from "vitest";
import { tagLook } from "../src/tagtidy";

test("finds a second spelling of lost and tags that disagree, and leaves a tidy contact alone", () => {
  expect(tagLook("dunzo", ["Dunzo-Lost", "website lead"])).toEqual({ respell: ["dunzo-lost"], issues: [] });
  expect(tagLook("lights", ["lost", "job scheduled", "dunzo won"]).issues).toEqual(["lost with a job tag", "the other company's won tag"]);
  expect(tagLook("dunzo", ["job scheduled", "job unscheduled"]).issues).toEqual(["job scheduled and job unscheduled together"]);
  expect(tagLook("lights", ["lights won", "quote sent", "job scheduled"])).toEqual({ respell: [], issues: [] });
  expect(tagLook("dunzo", undefined)).toEqual({ respell: [], issues: [] });
});
