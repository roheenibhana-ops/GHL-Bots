import { expect, it } from "vitest";
import { cardFlags, cleanCard, joinSides, pairSides, parseSides } from "../src/reportcard";

const raw = JSON.stringify({ sides: [
  { photo: 1, side: "back", recommendations: [{ area: "Gutters", actions: ["Guards", "Bogus"], feet: 100, why: "Micro mesh guards. Lots of trees" }, { area: "Roof Cleaning", actions: ["Full roof"], why: "Moss everywhere" }, { area: "Nowhere", actions: ["Clean"] }], photoOfBothSidesTaken: true, unclear: ["House box has a stray mark"] },
  { photo: 2, side: "front", date: "2026-11-25", tech: "Clark", servicedToday: ["Gutter cleaning", "Made up"], bucketsRemoved: "1", grades: { gutters: "A", downspouts: "A", roofCleaning: "F", woodFascia: "A", solarPanels: "C", pressureWashing: "N/A" }, nextVisit: null },
  { photo: 9, side: "front" },
  { photo: 3, side: "sideways" },
] });

it("reads each side, keeping only real photos and fields", () => {
  const s = parseSides("Here you go " + raw, 3);
  expect(s.map((x) => [x.photo, x.side])).toEqual([[1, "back"], [2, "front"]]);
  const c = joinSides(s[1], s[0]);
  expect(c.servicedToday).toEqual(["Gutter cleaning"]);
  expect(c.bucketsRemoved).toBe(1);
  expect(c.grades.pressureWashing).toBe("NA");
  expect(c.recommendations).toEqual([{ area: "Gutters", actions: ["Guards"], feet: 100, count: null, why: "Micro mesh guards. Lots of trees" }, { area: "Roof Cleaning", actions: ["Full roof"], feet: null, count: null, why: "Moss everywhere" }]);
  expect(parseSides("no json", 3)).toEqual([]);
});

it("pairs each front with the back taken just after it, and spots a retake", () => {
  // Times in seconds: front A at 0, back A at 5, retake of back A at 10; front B at 120, back B at 125; a lone back at 900.
  const t: Record<number, number> = { 1: 0, 2: 5, 3: 10, 4: 120, 5: 125, 6: 900 };
  const sides = [
    { photo: 5, side: "back" as const, data: {} }, { photo: 1, side: "front" as const, data: {} }, { photo: 3, side: "back" as const, data: {} },
    { photo: 4, side: "front" as const, data: {} }, { photo: 2, side: "back" as const, data: {} }, { photo: 6, side: "back" as const, data: {} },
  ];
  const p = pairSides(sides, (n) => t[n] * 1000);
  expect(p.map((x) => [x.front?.photo ?? null, x.back?.photo ?? null, x.retakes])).toEqual([[1, 2, 1], [4, 5, 0], [null, 6, 0]]);
});

it("flags grades and recommendations that disagree, and gaps, without repeats", () => {
  const s = parseSides(raw, 3);
  const c = joinSides(s[1], s[0]);
  const f = cardFlags(c, true, true);
  expect(f).toContain("Gutters graded A but guards recommended.");
  expect(f).toContain("Solar Panels graded C but nothing recommended for it.");
  expect(f).toContain("No next visit ticked.");
  expect(f).toContain("House box has a stray mark");
  expect(f.some((x) => x.startsWith("Roof Cleaning"))).toBe(false);
  expect(cardFlags({ ...c, unclear: ["Solar Panels graded C but nothing recommended on the back"] }, true, true).filter((x) => x.startsWith("Solar")).length).toBe(1);
  expect(cardFlags(cleanCard({}), false, true)[0]).toMatch(/No photo of the front/);
});

import { choosePhotos, parseTags } from "../src/reportcard";
it("labels job photos and picks the clearest shots of each problem, plus before and after", () => {
  const tags = parseTags(JSON.stringify({ photos: [
    { photo: 1, area: "roofCleaning", kind: "problem", quality: 3, caption: "Thick green moss on the north side" },
    { photo: 2, area: "roofCleaning", kind: "problem", quality: 1, caption: "Blurry roof" },
    { photo: 3, area: "gutters", kind: "before", quality: 3, caption: "Leaves fill the gutter" },
    { photo: 4, area: "gutters", kind: "after", quality: 2, caption: "Clean gutter - all clear" },
    { photo: 5, area: "ladder", kind: "other", quality: 3, caption: "A ladder" },
    { photo: 6, area: "roofCleaning", kind: "problem", quality: 3, caption: "Shingles missing", notice: "Missing roof shingles" },
    { photo: 9, area: "gutters", kind: "problem", quality: 3, caption: "" },
  ] }), 6);
  expect(tags.length).toBe(6);
  expect(tags[5].notice).toBe("Missing roof shingles");
  expect(tags[3].caption).toBe("Clean gutter, all clear");
  expect(tags[4].area).toBe("none");
  const card = cleanCard({ grades: { roofCleaning: "D", gutters: "A" }, recommendations: [{ area: "Roof Cleaning", actions: ["Full roof"] }] });
  const photos = tags.map((t) => ({ id: String(t.photo), thumb: "", full: "", takenAt: null, area: t.area, kind: t.kind, quality: t.quality, caption: t.caption, notice: t.notice }));
  const chosen = choosePhotos(card, photos).filter((p) => p.chosen).map((p) => p.id);
  expect(chosen).toEqual(["1", "3", "4"]);
});

import { cleanHome, cleanCard as cc2, cardFlags as cf2 } from "../src/reportcard";
it("reads the home size the tech wrote on the card, and asks for it when it is missing", () => {
  expect(cleanHome({ stories: 2, homeSqft: "2,400 sq ft", roofSqft: 3100 })).toEqual({ stories: 2, homeSqft: 2400, roofSqft: 3100 });
  expect(cleanHome({ stories: 3, homeSqft: 50 })).toEqual({ stories: null, homeSqft: null, roofSqft: null });
  const withSize = cc2({ home: { stories: 1, homeSqft: 1800 }, date: "2026-12-01", nextVisit: "Spring" });
  expect(withSize.home).toEqual({ stories: 1, homeSqft: 1800, roofSqft: null });
  expect(cf2(withSize, true, true).some((f) => /home size/i.test(f))).toBe(false);
  expect(cf2(cc2({ date: "2026-12-01", nextVisit: "Spring" }), true, true).some((f) => /home size/i.test(f))).toBe(true);
});

it("grades a row A when no grade is circled but All good is ticked on the back", () => {
  const front = { photo: 1, side: "front" as const, data: { grades: { gutters: "C", downspouts: null, pressureWashing: null, woodFascia: null } } };
  const back = { photo: 2, side: "back" as const, data: { allGood: ["Pressure Washing", "Gutters", "Wood Fascia"], recommendations: [{ area: "Wood Fascia", actions: ["Repair"], why: "rot" }] } };
  const c = joinSides(front, back);
  expect(c.grades.pressureWashing).toBe("A"); // blank row, All good ticked
  expect(c.grades.gutters).toBe("C"); // a circled grade is never changed
  expect(c.grades.downspouts).toBeNull(); // All good not ticked
  expect(c.grades.woodFascia).toBeNull(); // work recommended, so a person decides
});
