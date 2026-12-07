import { describe, expect, it } from "vitest";
import { hasCardAlready, approvePage, enoughForNotes, notesId, notesLines, parseNotesCard } from "../src/cardnotes";
import { cardFlags, cleanCard } from "../src/reportcard";

it("a card from photo notes keeps its mark, is flagged as held, and lists what it says", () => {
  const card = cleanCard({ date: "2026-12-04", fromNotes: true, grades: { gutters: "D" }, recommendations: [{ area: "Gutters", actions: ["Repair"], why: "A corner joint is coming apart." }, { area: "Sheds", actions: ["Paint"] }] });
  expect(card.fromNotes).toBe(true);
  expect(card.recommendations).toHaveLength(1);
  expect(cardFlags(card, false, false)[0]).toMatch(/not sent this report unless a person sends it/);
  expect(notesLines(card)).toEqual(["- Gutters (grade D): Repair. A corner joint is coming apart."]);
  expect(cleanCard({ date: "2026-12-04" }).fromNotes).toBeUndefined();
});

it("reads the agent's answer and knows when there is too little to go on", () => {
  expect(parseNotesCard('Here it is: {"grades":{"gutters":"C"},"recommendations":[]} done')).toEqual({ grades: { gutters: "C" }, recommendations: [] });
  expect(parseNotesCard("no json")).toBeNull();
  expect(enoughForNotes(1, 0)).toBe(false);
  expect(enoughForNotes(1, 1)).toBe(true);
  expect(enoughForNotes(4, 0)).toBe(true);
  expect(notesId("120162437")).toBe("120162437-notes");
});

it("the approval page has one button, and none once it is done", () => {
  expect(approvePage("Lawrence Gonzi", "1509 17th St", ["- Gutters: Repair"])).toMatch(/<form method="post"><button>Send this report to the customer/);
  const done = approvePage("Lawrence Gonzi", null, [], "Approved.");
  expect(done).not.toMatch(/<button/);
  expect(done).toMatch(/Approved\./);
});

describe("a job that already had its report card", () => {
  const now = Date.parse("2026-12-07T20:00:00Z");
  const real = { id: "119477754-1-2", status: "checked", quote: { quoteNumber: "1" }, created_at: "2026-12-03T20:00:00Z" };
  it("gets no stand in when the crew comes back days later", () => {
    expect(hasCardAlready([real], "119477754-notes", now)).toBe(true);
    expect(hasCardAlready([{ ...real, status: "draft", quote: { quoteNumber: "1" } }], "119477754-notes", now)).toBe(true);
  });
  it("still gets one when there is no earlier card, only an old unread draft, or only its own stand in", () => {
    expect(hasCardAlready([], "119477754-notes", now)).toBe(false);
    expect(hasCardAlready([{ ...real, status: "draft", quote: null }], "119477754-notes", now)).toBe(false);
    expect(hasCardAlready([{ ...real, id: "119477754-notes" }], "119477754-notes", now)).toBe(false);
    expect(hasCardAlready([{ ...real, created_at: "2026-06-01T20:00:00Z" }], "119477754-notes", now)).toBe(false);
  });
  it("still stands back when the real card came in within 18 hours", () => {
    expect(hasCardAlready([{ ...real, status: "draft", quote: null, created_at: "2026-12-07T10:00:00Z" }], "119477754-notes", now)).toBe(true);
  });
});
