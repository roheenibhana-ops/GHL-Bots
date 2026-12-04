import { expect, it } from "vitest";
import { boughtLines, compareQuote, lessons, nextToLearn } from "../src/quotelearn";

const draft = [
  { name: "Downspout Filter", quantity: 6, unitPrice: 60, recommended: false },
  { name: "Roof Soft Wash Cleaning", quantity: 1, unitPrice: 500, recommended: false },
  { name: "Driveway Cleaning", quantity: 1, unitPrice: 0, recommended: false },
];
const sent = [
  { name: "Downspout Filter", quantity: 6, unitPrice: 60, totalPrice: 360, optional: true, recommended: true },
  { name: "Roof Soft Wash Cleaning", quantity: 1, unitPrice: 700, totalPrice: 700, optional: true, recommended: false },
  { name: "Driveway Cleaning", quantity: 1, unitPrice: 300, totalPrice: 300, optional: true, recommended: false },
  { name: "Roof tile replacement x 1", quantity: 1, unitPrice: 100, totalPrice: 100, optional: true, recommended: true },
];

it("notes every change a person made to the draft", () => {
  expect(compareQuote(draft, sent)).toEqual([
    { kind: "ticked", line: "Downspout Filter" },
    { kind: "price", line: "Roof Soft Wash Cleaning", from: 500, to: 700 },
    { kind: "price", line: "Driveway Cleaning", from: 0, to: 300 },
    { kind: "added", line: "Roof tile replacement x 1", to: 100 },
    { kind: "ticked", line: "Roof tile replacement x 1" },
  ]);
  expect(compareQuote(draft, sent.slice(1))[0]).toEqual({ kind: "removed", line: "Downspout Filter", from: 60 });
  expect(compareQuote(draft, draft)).toEqual([]);
});

it("works out what the customer bought from the subtotal, and says nothing when it cannot tell", () => {
  expect(boughtLines(sent, 460)).toEqual(["Downspout Filter", "Roof tile replacement x 1"]);
  expect(boughtLines(sent, 400)).toEqual(["Driveway Cleaning", "Roof tile replacement x 1"]);
  expect(boughtLines(sent, 55)).toBeNull();
  const twins = [{ name: "A", quantity: 1, unitPrice: 300, optional: true }, { name: "B", quantity: 1, unitPrice: 300, optional: true }];
  expect(boughtLines(twins, 300)).toBeNull();
});

it("adds the notes up by line", () => {
  const l = lessons([{ status: "approved", checkedAt: 1, changes: compareQuote(draft, sent), lines: sent.map((s) => s.name), bought: boughtLines(sent, 460) }]);
  const filter = l.find((x) => x.line === "Downspout Filter")!;
  expect(filter).toMatchObject({ sent: 1, ticked: 1, bought: 1, boughtWhenTicked: 1 });
  expect(l.find((x) => x.line === "Roof Soft Wash Cleaning")!.prices).toEqual([{ from: 500, to: 700 }]);
  expect(l.find((x) => x.line === "Roof tile replacement x 1")!.added).toEqual([100]);
});

it("looks at open quotes in turn and leaves finished ones alone", () => {
  const now = Date.parse("2026-12-05T00:00:00Z"), h = 3600_000;
  const cards = [{ id: "a", quote: { at: "2026-12-03T00:00:00Z" } }, { id: "b", quote: { at: "2026-12-03T00:00:00Z" } }, { id: "c", quote: { at: "2026-12-03T00:00:00Z" } }, { id: "old", quote: { at: "2026-10-01T00:00:00Z" } }];
  const learned = { a: { status: "approved", checkedAt: now - 9 * h, final: true }, b: { status: "awaiting_response", checkedAt: now - 5 * h }, c: { status: "draft", checkedAt: now - h } };
  expect(nextToLearn(cards, learned, now)).toBe("b");
  expect(nextToLearn(cards, { ...learned, b: { status: "draft", checkedAt: now } }, now)).toBeNull();
  expect(nextToLearn([{ id: "new", quote: { at: "2026-12-04T20:00:00Z" } }], {}, now)).toBe("new");
});
