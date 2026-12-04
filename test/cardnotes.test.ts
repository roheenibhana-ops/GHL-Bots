import { expect, it } from "vitest";
import { approvePage, enoughForNotes, notesId, notesLines, parseNotesCard } from "../src/cardnotes";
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
