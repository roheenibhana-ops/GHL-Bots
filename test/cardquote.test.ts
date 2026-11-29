import { expect, it } from "vitest";
import { quoteLines, quoteMessage, spreadExtras } from "../src/cardquote";
import { priceCard } from "../src/pricebook";
import { cleanCard } from "../src/reportcard";

const card = cleanCard({ grades: { gutters: "A", downspouts: "A", roofCleaning: "F", solarPanels: "C" }, recommendations: [
  { area: "Gutters", actions: ["Guards"], feet: 100, why: "Micro mesh guards. Lots of trees" },
  { area: "Downspouts", actions: ["Filters"], count: 8 },
  { area: "Roof Cleaning", actions: ["Full roof"], why: "Moss everywhere" },
  { area: "Pressure Washing", actions: ["Driveway"] },
] });

it("makes one optional line per part of the home, recommended when graded C, D or F", () => {
  const priced = priceCard(card, { stories: 1, roofSqft: 2400 });
  const lines = quoteLines(priced, card.grades);
  expect(lines.map((l) => [l.name, l.unitPrice, l.recommended, l.optional])).toEqual([["Gutter guards", 1300, false, true], ["Downspouts", 480, false, true], ["Roof care", 1200, true, true]]);
  expect(lines.every((l) => !/[‒-―]|\w-\w/.test(l.description))).toBe(true);
  expect(priced.management[0]).toMatch(/Pressure washing/);
});

it("builds complex access and travel into the line prices, to the cent", () => {
  const priced = priceCard(card, { stories: 1, roofSqft: 2400, complexAccess: true, extraTravelHours: 1 });
  const lines = spreadExtras(quoteLines(priced, card.grades), priced);
  expect(Math.round(lines.reduce((t, l) => t + l.unitPrice, 0) * 100) / 100).toBe(priced.total);
  expect(priced.total).toBe(2980 * 1.3 + 200);
});

it("keeps the link exactly as it is in the quote message", () => {
  const m = quoteMessage("November 25", "https://ghl-bots.example-site.dev/c/abc");
  expect(m).toContain("https://ghl-bots.example-site.dev/c/abc");
  expect(m.replace(/https:\S+/, "")).not.toMatch(/[\u2012-\u2015]|\w-\w/);
});
