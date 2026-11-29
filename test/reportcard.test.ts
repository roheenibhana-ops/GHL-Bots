import { expect, it } from "vitest";
import { cardFlags, cleanCard, parseCards } from "../src/reportcard";

const raw = JSON.stringify({ cards: [
  { front: 2, back: 1, date: "2026-11-25", tech: "Clark", servicedToday: ["Gutter cleaning", "Made up"], bucketsRemoved: "1", grades: { gutters: "A", downspouts: "A", roofCleaning: "F", woodFascia: "A", solarPanels: "C", pressureWashing: "N/A" }, nextVisit: null,
    recommendations: [{ area: "Gutters", actions: ["Guards", "Bogus"], feet: 100, why: "Micro mesh guards. Lots of trees" }, { area: "Roof Cleaning", actions: ["Full roof"], why: "Moss everywhere" }, { area: "Nowhere", actions: ["Clean"] }],
    photoOfBothSidesTaken: true, unclear: ["House box has a stray mark"] },
  { front: 9, back: null, grades: {} },
] });

it("reads cards, keeping only real fields and photo numbers", () => {
  const cards = parseCards("Here you go " + raw, 3);
  expect(cards.length).toBe(1);
  const c = cards[0].card;
  expect(cards[0].front).toBe(2);
  expect(c.servicedToday).toEqual(["Gutter cleaning"]);
  expect(c.bucketsRemoved).toBe(1);
  expect(c.grades.pressureWashing).toBe("NA");
  expect(c.recommendations).toEqual([{ area: "Gutters", actions: ["Guards"], feet: 100, count: null, why: "Micro mesh guards. Lots of trees" }, { area: "Roof Cleaning", actions: ["Full roof"], feet: null, count: null, why: "Moss everywhere" }]);
  expect(parseCards("no json", 3)).toEqual([]);
});

it("flags grades and recommendations that disagree, and gaps", () => {
  const c = parseCards(raw, 3)[0].card;
  const f = cardFlags(c, true, true);
  expect(f).toContain("Gutters graded A but guards recommended.");
  expect(f).toContain("Solar Panels graded C but nothing recommended for it.");
  expect(f).toContain("No next visit ticked.");
  expect(f).toContain("House box has a stray mark");
  expect(f.some((x) => x.startsWith("Roof Cleaning"))).toBe(false);
  expect(cardFlags(cleanCard({}), false, true)[0]).toMatch(/No photo of the front/);
});
