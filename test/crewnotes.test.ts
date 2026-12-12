import { describe, expect, it } from "vitest";
import { ccNotesText, firstName, notesBy, notesText, photoTime, pickNotes } from "../src/crewnotes";
import { cardFlags, cardTime, cleanCard, fillFacts, lateNotesDue, mergeCrewNotes, notesAround, safeWhy } from "../src/reportcard";
import { notesLayout, enoughForNotes } from "../src/cardnotes";
import { spokenLines } from "../src/cardauto";

const story = "Front gutters were packed full, cleaned them all out, about six buckets. Back left corner is leaking at the seam and the downspout off the garage is crushed, needs replacing. Two story house, maybe 2200 square feet. " .repeat(8);

describe("pickNotes", () => {
  it("keeps a long spoken story whole and trims the rest into what is left", () => {
    expect(story.length).toBeGreaterThan(1500);
    const short = "x".repeat(1200);
    const got = pickNotes([{ text: "Before", by: "Sam Jones" }, { text: story, by: "Samuel Jones" }, { text: short }], 3000, 2600);
    const long = got.find((n) => n.index === 1)!;
    expect(long.text).toBe(story.trim().replace(/\s+/g, " "));
    expect(long.whole).toBe(true);
    expect(long.by).toBe("Samuel");
    expect(got.map((n) => n.index)).toEqual([0, 1, 2]);
    expect(got.reduce((s, n) => s + n.text.length, 0)).toBeLessThanOrEqual(2600);
    expect(got.find((n) => n.index === 2)!.whole).toBe(false);
  });
  it("cuts any one note at the per note cap and drops empty notes and repeats", () => {
    const got = pickNotes([{ text: "a".repeat(5000) }, { text: "  " }, { text: "Downspout crushed" }, { text: "downspout  crushed" }]);
    expect(got).toHaveLength(2);
    expect(got[0].text).toHaveLength(3000);
    expect(pickNotes([])).toEqual([]);
  });
  it("says who spoke and gives the team a trimmed block", () => {
    const got = pickNotes([{ text: "short", by: "tyler" }, { text: story, by: "SAM" }]);
    expect(notesBy(got)).toBe("Sam");
    const t = notesText(got);
    expect(t.length).toBeLessThanOrEqual(1500);
    expect(t.startsWith("Front gutters")).toBe(true);
    expect(t.endsWith("...")).toBe(true);
    expect(firstName("")).toBeNull();
    expect(photoTime(1765500000)).toBe(1765500000000);
    expect(photoTime("2026-12-12T00:00:00Z")).toBe(Date.parse("2026-12-12T00:00:00Z"));
  });
});

describe("spoken notes on a paper card", () => {
  const paper = () => cleanCard({ date: "2026-12-12", grades: { gutters: "C", downspouts: null, roofCleaning: "A" }, recommendations: [{ area: "Gutters", actions: ["Clean"], why: "Full of leaves." }], bucketsRemoved: null });

  it("cleanCard keeps the new fields and drops empty ones", () => {
    const c = cleanCard({ fromCrewNotes: ["2 story home", ""], crewNotes: { by: "Sam", text: "a ".repeat(2000) } });
    expect(c.fromCrewNotes).toEqual(["2 story home"]);
    expect(c.crewNotes?.by).toBe("Sam");
    expect(c.crewNotes!.text.length).toBeLessThanOrEqual(1500);
    const none = cleanCard({ fromCrewNotes: [], crewNotes: { text: " " } });
    expect(none.fromCrewNotes).toBeUndefined();
    expect(none.crewNotes).toBeUndefined();
    // a saved card read back and cleaned again keeps them
    expect(cleanCard(c as unknown as Record<string, unknown>).fromCrewNotes).toEqual(["2 story home"]);
  });

  it("fills only blanks, adds new work, and never overrides the card", () => {
    const card = paper();
    const out = mergeCrewNotes(card, {
      grades: { gutters: "F", downspouts: "D", roofCleaning: "C" },
      recommendations: [
        { area: "Gutters", actions: ["Clean", "Repair"], feet: 40, why: "A seam is leaking." },
        { area: "Downspouts", actions: ["Replace"], count: 1, why: "One downspout is crushed." },
        { area: "Roof Cleaning", actions: ["Full roof"], why: "Moss on the roof." },
      ],
      home: { stories: 2, homeSqft: 2200 },
      bucketsRemoved: 6,
    }, { by: "Sam", text: "the story" });
    expect(out.grades.gutters).toBe("C");
    expect(out.grades.roofCleaning).toBe("A");
    expect(out.grades.downspouts).toBe("D");
    expect(out.recommendations.find((r) => r.area === "Gutters")).toMatchObject({ actions: ["Clean", "Repair"], feet: 40, why: "Full of leaves." });
    expect(out.recommendations.find((r) => r.area === "Downspouts")).toMatchObject({ actions: ["Replace"], count: 1 });
    expect(out.recommendations.some((r) => r.area === "Roof Cleaning")).toBe(false);
    expect(out.home).toEqual({ stories: 2, homeSqft: 2200, roofSqft: null });
    expect(out.bucketsRemoved).toBe(6);
    expect(out.fromCrewNotes).toEqual(expect.arrayContaining(["buckets removed 6", "2 story home", "home 2200 sq ft", "Gutters: Repair added", "Gutters: 40 ft", "Downspouts: Replace added, 1 of them", "Downspouts graded D"]));
    expect(out.crewNotes).toEqual({ by: "Sam", text: "the story" });
    expect(cardFlags(out, true, true).some((f) => /Sam's spoken notes, not the paper card/.test(f))).toBe(true);
    // the card itself was not changed
    expect(card.bucketsRemoved).toBeNull();
    expect(card.fromCrewNotes).toBeUndefined();
  });

  it("with no notes or nothing usable the card is exactly as read", () => {
    const card = paper();
    expect(mergeCrewNotes(card, null, null)).toBe(card);
    expect(mergeCrewNotes(card, { grades: { gutters: "A" }, recommendations: [{ area: "Sheds", actions: ["Paint"] }] }, { by: null, text: "garbled" })).toBe(card);
    expect(cleanCard(card as unknown as Record<string, unknown>)).toEqual(card);
  });

  it("finds the notes on photos taken around the card's visit", () => {
    const at = Date.parse("2026-12-12T20:00:00Z");
    const photos = [
      { captured_at: "2026-12-12T19:00:00Z", creator_name: "Sam Lee", description: { plain_text_content: story } },
      { captured_at: "2026-10-01T19:00:00Z", creator_name: "Clark", description: { plain_text_content: "Old visit note" } },
      { captured_at: "2026-12-12T19:05:00Z", description: { plain_text_content: "" } },
    ];
    const got = notesAround(photos, at)!;
    expect(got.notes).toHaveLength(1);
    expect(got.by).toBe("Sam");
    expect(notesAround([{ captured_at: "2026-12-12T19:05:00Z", description: null }], at)).toBeNull();
  });

  it("Kristina's email says what came from the spoken notes, and nothing when none were used", () => {
    const lines = spokenLines({ fromCrewNotes: ["2 story home"], crewNotes: { by: "Sam", text: "Two story house" } });
    expect(lines[0]).toMatch(/Sam's spoken notes/);
    expect(lines).toContain("- 2 story home");
    expect(lines[lines.length - 1]).toMatch(/Two story house/);
    expect(spokenLines({ fromCrewNotes: ["x"], crewNotes: null })[0]).toMatch(/the crew's spoken notes/);
    expect(spokenLines({ grades: {} })).toEqual([]);
    // a stand in card with short typed captions adds nothing; a long story is shown for checking, in neutral words
    expect(spokenLines({ fromNotes: true, crewNotes: { by: null, text: "hi" } })).toEqual([]);
    expect(spokenLines({ fromNotes: true, crewNotes: { by: "Sam", text: story } })[0]).toBe("The crew's notes on the job photos, for checking:");
  });
});

describe("review fixes", () => {
  const paper = () => cleanCard({ date: "2026-12-12", grades: { gutters: "C" }, recommendations: [{ area: "Gutters", actions: ["Clean"], why: "Full of leaves." }], bucketsRemoved: null });

  it("notes that arrive after the card was read are found and merged before quoting", () => {
    const card = paper();
    const front = { id: "f", captured_at: "2026-12-12T19:00:00Z", description: null };
    // read a minute after the last photo: no notes yet
    expect(notesAround([front], cardTime([front], { id: "f" }, null, card.date))).toBeNull();
    const row = { card, status: "draft", quote: null };
    expect(lateNotesDue(row)).toBe(true);
    // twenty minutes later Sam has spoken the story onto an earlier photo
    const later = [front, { id: "g", captured_at: "2026-12-12T18:50:00Z", creator_name: "Sam Lee", description: { plain_text_content: story } }];
    const said = notesAround(later, cardTime(later, { id: "f" }, null, card.date))!;
    expect(said.by).toBe("Sam");
    const out = mergeCrewNotes(card, { home: { stories: 2 }, bucketsRemoved: 6 }, { by: said.by, text: said.text });
    expect(out.fromCrewNotes).toEqual(expect.arrayContaining(["2 story home", "buckets removed 6"]));
    expect(lateNotesDue({ card: out, status: "draft" })).toBe(false);
    expect(lateNotesDue({ card, status: "checked" })).toBe(false);
    expect(lateNotesDue({ card: { ...card, fromNotes: true }, status: "draft" })).toBe(false);
    expect(lateNotesDue({ card, status: "draft", quote: { quoteNumber: "1" } })).toBe(false);
    expect(fillFacts({ stories: 1, homeSqft: null }, { stories: 2, homeSqft: 2200, roofSqft: null })).toEqual({ stories: 1, homeSqft: 2200 });
  });

  it("with no time for the card, only notes near the newest photo are taken; unix seconds are read", () => {
    const now = Date.parse("2026-12-12T20:00:00Z") / 1000;
    const photos = [
      { id: "a", captured_at: now, description: { plain_text_content: "Today story" } },
      { id: "b", captured_at: now - 60 * 86400, description: { plain_text_content: "Old visit note" } },
    ];
    const got = notesAround(photos, 0)!;
    expect(got.notes.map((n) => n.text)).toEqual(["Today story"]);
    expect(cardTime(photos as never, { id: "a" }, null, null)).toBe(now * 1000);
    expect(notesAround([{ description: { plain_text_content: "no time anywhere" } }], 0)).toBeNull();
  });

  it("a why written from the notes is held to code before it reaches the customer", () => {
    expect(safeWhy("A seam at the back is leaking.")).toBe("A seam at the back is leaking.");
    expect(safeWhy("The tenant blocked the downspout.")).toBeNull();
    expect(safeWhy("Leaking near where Bob parks.")).toBeNull();
    expect(safeWhy("About 40 feet sagging.")).toBeNull();
    expect(safeWhy("Re-hung gutter.")).toBeNull();
    expect(safeWhy("x ".repeat(100))).toBeNull();
    const out = mergeCrewNotes(paper(), { recommendations: [{ area: "Downspouts", actions: ["Replace"], why: "The owner's dog chewed it." }] }, { by: "Sam", text: "s" });
    expect(out.recommendations.find((r) => r.area === "Downspouts")?.why).toBeNull();
  });

  it("a stand in card reads notes on every photo, the ones past the 20 shown as text", () => {
    const has = Array.from({ length: 30 }, (_, i) => i !== 3);
    const picked = pickNotes([...Array(30)].map((_, i) => ({ text: i === 28 ? story : i === 2 ? "front gutter" : "" })));
    const { shown, extra } = notesLayout(has, picked);
    expect(shown).toHaveLength(20);
    expect(shown.some((s) => s.i === 3)).toBe(false);
    expect(shown.find((s) => s.i === 2)?.note).toBe("front gutter");
    expect(extra).toHaveLength(1);
    expect(extra[0].startsWith("Front gutters")).toBe(true);
    expect(enoughForNotes(0, picked.length)).toBe(true);
  });

  it("Sam's checklist keeps the long story whole, newest first", () => {
    const notes = [{ at: "2026-12-12T10:00:00Z", t: "new short" }, ...Array.from({ length: 5 }, (_, i) => ({ at: "2026-12-11T10:00:00Z", t: `mid note ${i} ` + "y".repeat(600) })), { at: "2026-12-10T10:00:00Z", t: story }];
    const out = ccNotesText(notes, (at) => String(at).slice(0, 10));
    expect(out.length).toBeLessThanOrEqual(4000 + 7 * 14);
    expect(out).toContain(story.trim().replace(/\s+/g, " ").slice(0, 2000));
    expect(out.split("\n")[0]).toBe("2026-12-12: new short");
  });
});
