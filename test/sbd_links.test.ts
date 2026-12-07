import { expect, it } from "vitest";
import { LINK_VIEWS, linkAllows, sameKey } from "../src/sbd/links";

it("lets a share link reach only its own screen's calls", () => {
  expect(linkAllows("tv", "GET", "ops", "warehouse")).toBe(true);
  expect(linkAllows("tv", "POST", "ops", "warehouse")).toBe(false);
  expect(linkAllows("tv", "GET", "sales", "team")).toBe(false);
  expect(linkAllows("slips", "POST", "ops", "slips")).toBe(true);
  expect(linkAllows("slips", "POST", "ops", "slipIngest")).toBe(false);
  expect(linkAllows("sales", "GET", "sales", "rep")).toBe(true);
  expect(linkAllows("sales", "POST", "sales", "comp")).toBe(false);
  expect(linkAllows("marketing", "POST", "marketing", "spend")).toBe(false);
  expect(linkAllows("nothing", "GET", "ops", "warehouse")).toBe(false);
  // No link can change settings, pay, or reach the links themselves.
  for (const v of Object.values(LINK_VIEWS)) for (const a of v.allow) expect(a).not.toMatch(/plan\/|links\/|sales\/(comp|pay|split|team)|ops\/(upkeep|reconcile|lock|entry)/);
});

it("only accepts the exact key", () => {
  expect(sameKey("abc123", "abc123")).toBe(true);
  expect(sameKey("abc124", "abc123")).toBe(false);
  expect(sameKey("abc12", "abc123")).toBe(false);
  expect(sameKey("", "")).toBe(false);
});
