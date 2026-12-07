import { expect, it } from "vitest";
import { nearName } from "../src/cardquote";

it("takes a spelling slip in the surname as the same person, and nothing looser", () => {
  expect(nearName("Dan McCarty", "Dan Mcarty")).toBe(true);
  expect(nearName("Dan McCarty", "Don Mcarty")).toBe(false);
  expect(nearName("Dan McCarty", "Dan Martin")).toBe(false);
  expect(nearName("Dan Lee", "Dan Lea")).toBe(false);
  expect(nearName("McCarty", "Mcarty")).toBe(false);
});
