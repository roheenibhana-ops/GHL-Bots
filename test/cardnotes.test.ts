import { describe, expect, it } from "vitest";
import { earlierCard, hasCardAlready, approvePage, enoughForNotes, notesId, notesLines, parseNotesCard } from "../src/cardnotes";
import { cardFlags, cleanCard } from "../src/reportcard";

it("a card from photo notes keeps its mark, is flagged as held, and lists what it says", () => {
  const card = cleanCard({ date: "2026-12-04", fromNotes: true, grades: { gutters: "D" }, recommendations: [{ area: "Gutters", actions: ["Repair"], why: "A corner joint is coming apart." }, { area: "Sheds", actions: ["Paint"] }] });
  expect(card.fromNotes).toBe(true);
  expect(card.recommendations).toHaveLength(1);
  expect(cardFlags(card, false, false)[0]).toMatch(/sent this report one hour after the job is closed/);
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

describe("a visit back for work from an earlier report card", () => {
  const at = Date.parse("2026-12-07T19:35:00Z");
  const real = { id: "119477754-1-2", project_id: "119477754", address: "640 Loon Lake Lane, Lincoln, 95648", status: "checked", created_at: "2026-12-03T22:09:00Z", quote: { quoteNumber: "1113", jobberWebUri: "https://x/1" }, card: {} };
  const standIn = { ...real, id: "119477754-notes", created_at: "2026-12-07T19:35:00Z", quote: { quoteNumber: "1141" }, card: { fromNotes: true } };
  it("points at the real card and its quote, never at a stand in", () => {
    expect(earlierCard([standIn, real], "119477754", "640 Loon Lake Lane", at)).toEqual({ day: "Dec 3", quoteNumber: "1113", jobberWebUri: "https://x/1" });
    expect(earlierCard([standIn], "119477754", "640 Loon Lake Lane", at)).toBeNull();
  });
  it("finds it by street when the crew opened a new job", () => {
    expect(earlierCard([real], "999", "640 loon lake lane", at)?.quoteNumber).toBe("1113");
    expect(earlierCard([real], "999", "12 Other St", at)).toBeNull();
  });
  it("is not a visit back when the card is from the same day", () => {
    expect(earlierCard([{ ...real, created_at: "2026-12-07T17:00:00Z" }], "119477754", "", at)).toBeNull();
  });
});

import { notesDue, nextNotes } from "../src/cardauto";
describe("a report made from photos goes out an hour after the job is closed", () => {
  const now = Date.parse("2026-12-08T18:00:00Z");
  const job = (completedAt: string | null) => ({ jobStatus: "archived", startAt: null, completedAt });
  it("waits the hour, then goes, and leaves an old job to a person", () => {
    expect(notesDue([job(null)], now)).toBe(false);
    expect(notesDue([job("2026-12-08T17:30:00Z")], now)).toBe(false);
    expect(notesDue([job("2026-12-08T16:59:00Z")], now)).toBe(true);
    expect(notesDue([job("2026-12-04T16:59:00Z")], now)).toBe(false);
  });
  it("only takes cards under the rule or named by the owner, and not one just looked at", () => {
    const old = { id: "1-notes", created_at: "2026-12-07T20:00:00Z" }, fresh = { id: "2-notes", created_at: "2026-12-08T17:00:00Z" };
    expect(nextNotes([old], [], {}, now)).toBeNull();
    expect(nextNotes([old], ["1-notes"], {}, now)).toBe("1-notes");
    expect(nextNotes([old, fresh], [], {}, now)).toBe("2-notes");
    expect(nextNotes([fresh], [], { "2-notes": now - 60_000 }, now)).toBeNull();
    expect(nextNotes([old, fresh], ["1-notes"], { "2-notes": now - 20 * 60_000 }, now)).toBe("1-notes");
  });
});
