import { expect, it } from "vitest";
import { staleTags } from "../src/flowlive";
import { classify } from "../src/segments";

it("keeps one tag for where a lead is up to", () => {
  expect(staleTags("dunzo", "quote sent")).toEqual(["dunzo lost"]);
  expect(staleTags("lights", "quote approved")).toEqual(["quote sent", "lights lost"]);
  expect(staleTags("dunzo", "job scheduled")).toEqual(["quote sent", "quote approved", "job unscheduled", "dunzo lost"]);
  expect(staleTags("dunzo", "job unscheduled")).toContain("job scheduled");
  expect(staleTags("lights", "lights lost")).toEqual(["quote sent", "quote approved", "job scheduled", "job unscheduled"]);
  expect(staleTags("dunzo", "website lead")).toEqual([]);
});
it("never takes off the tag it is adding, and a tidied contact is still kept away from the promo", () => {
  for (const t of ["quote sent", "quote approved", "job scheduled", "job unscheduled", "dunzo lost"]) expect(staleTags("dunzo", t)).not.toContain(t);
  expect(classify(["job unscheduled"], "dunzo")).toBe("excluded");
  expect(classify(["job scheduled"], "dunzo")).toBe("excluded");
  expect(classify(["job unscheduled"], "lights")).toBe("customer");
  expect(classify(["lights lost"], "lights")).toBe("lost");
});
