import { describe, expect, it } from "vitest";
import {
  MAT_SYSTEM, notePics, notesChanged, notesSig, parseChecklist, pickJobs, sourcesText, teamBy, withDefaults, writtenFacts, writtenOf,
  type Cand, type JJob, type MatRec,
} from "../src/materials";
import { matCardHtml, tagWords } from "../src/matcard";

// Team updates (owner, 2026-12-11): "If it needs extra info he can just type it in Jobber or take a pic of a piece of
// paper you read and update the form ... they can voice or snap pic if need be."
const f = (v: unknown, src = "clark") => ({ v, src });
const MADE = "2026-12-11T23:05:00Z";
const sam = { __typename: "User", name: { first: "Sam" } };
const job = (notes: unknown[], o: Record<string, unknown> = {}) => ({
  id: "j", jobNumber: 320, title: "Gutter Replacement", instructions: "Clark: 7 inch, 2x3 downspouts", jobStatus: "upcoming", total: 1, createdAt: "2026-12-01T00:00:00Z",
  client: { id: "c", name: "Pat Smith", firstName: "Pat", phones: [], notes: { nodes: [] } }, property: { address: { street1: "1 Elm Street", city: "Sacramento", postalCode: "95811" } },
  lineItems: { nodes: [{ name: "7\" Seamless Gutter Replacement W/ Gutter Removal", description: null, quantity: 1 }] },
  notes: { totalCount: notes.length, nodes: notes }, noteAttachments: { totalCount: 0 },
  quote: null, visits: { nodes: [] }, ...o,
}) as unknown as JJob;
const install = (o: Record<string, unknown> = {}, w = {}) => parseChecklist(JSON.stringify({
  work: f(["replacement"], "quote"), size: f(7, "quote"), profile: f("fascia", "photo"), gutterColour: f("Musket Brown", "photo"), gutterFt: f(160, "estimate"),
  downspouts: f(3, "quote"), stories: f(1, "photo"), roof: f("shingle", "photo"), fascia: f("good", "photo"), notes: [], sources: "x", unsure: null, ...o,
}), "install", w)!;

describe("who wrote a note", () => {
  it("a team member's note after the checklist was made is a team update, with their first name", () => {
    expect(teamBy({ message: "x", createdAt: "2026-12-12T18:00:00Z", createdBy: sam }, MADE)).toBe("Sam");
    expect(teamBy({ message: "x", createdAt: "2026-12-12T18:00:00Z", createdBy: { __typename: "User", name: null } }, MADE)).toBe("");
    // No writer known, or a client or request note: never a team update (our own flows write client notes).
    expect(teamBy({ message: "x", createdAt: "2026-12-12T18:00:00Z", createdBy: null }, MADE)).toBeNull();
    expect(teamBy({ message: "Marked lost in GoHighLevel", createdAt: "2026-12-12T18:00:00Z" }, MADE)).toBeNull();
    expect(teamBy({ __typename: "ClientNote", message: "x", createdAt: "2026-12-12T18:00:00Z", createdBy: sam } as never, MADE)).toBeNull();
    // Before the checklist was made, by an app, by the customer, or with no checklist yet: not one.
    expect(teamBy({ message: "x", createdAt: "2026-12-10T18:00:00Z", createdBy: sam }, MADE)).toBeNull();
    expect(teamBy({ message: "x", createdAt: "2026-12-12T18:00:00Z", createdBy: { __typename: "Application" } }, MADE)).toBeNull();
    expect(teamBy({ message: "x", createdAt: "2026-12-12T18:00:00Z", createdBy: { __typename: "Client" } }, MADE)).toBeNull();
    expect(teamBy({ message: "x", createdAt: "2026-12-12T18:00:00Z", createdBy: sam }, null)).toBeNull();
    expect(teamBy({ message: "How the price book priced it", createdAt: "2026-12-12T18:00:00Z", createdBy: sam }, MADE)).toBeNull();
  });
});

describe("a team note beats what the app worked out and the quote", () => {
  const notes = [
    { message: "Gutter replacement booked", createdAt: "2026-12-05T00:00:00Z", createdBy: { __typename: "User", name: { first: "Clark" } } },
    { message: "measured it, 140 ft of gutter, 6 downspouts 3x4, two story at the back. 5 inch gutters not 7", createdAt: "2026-12-12T18:00:00Z", createdBy: sam },
  ];
  const j = job(notes);
  it("is read last and marked as a team update, with who and when", () => {
    const { texts } = writtenOf(j, [], false, MADE);
    expect(texts.map((t) => t.src)).toEqual(["clark", "quote", "clark", "team"]);
    expect(texts[3]).toMatchObject({ by: "Sam", at: "2026-12-12T18:00:00Z" });
    // No checklist made yet: every note is Clark's as before.
    expect(writtenOf(j, [], false, null).texts.map((t) => t.src)).toEqual(["clark", "clark", "quote", "clark"]);
    expect(sourcesText(j, "install", [], "", "", 0, false, MADE)).toContain("(job note, TEAM UPDATE by Sam after the checklist was made): measured it");
  });
  it("wins over the photo, the estimate, the default, the quote and Clark's instructions", () => {
    const { texts, lines } = writtenOf(j, [], false, MADE);
    const w = writtenFacts(texts, lines);
    const c = install({}, w);
    const team = { src: "team", by: "Sam", at: "2026-12-12T18:00:00Z" };
    expect(c.gutterFt).toEqual({ v: 140, ...team });
    expect(c.downspouts).toEqual({ v: 6, ...team });
    expect(c.downspoutSize).toEqual({ v: "3x4", ...team });
    expect(c.size).toEqual({ v: 5, ...team });
    expect(c.stories).toEqual({ v: 2, ...team });
    // Applied again on the next check it stays the same.
    expect(withDefaults(c, w)).toEqual(c);
    const html = matCardHtml({ jobId: "j", jobNumber: 320, client: "Pat Smith", last: "Smith", first: "Pat", phone: null, street: "1 Elm Street", list: c, open: true, madeAt: MADE });
    expect(html).toContain('<b class="ft">140 + 20 ft</b> <span class="tag t-team">from Sam&#39;s note, Dec 12</span>');
    expect(html).toContain("Updated from Sam&#39;s note, Dec 12.");
    expect(html).not.toContain("approx 160");
  });
  it("beats Clark's form only when written after the form was read", () => {
    const { texts } = writtenOf(j, [], false, MADE);
    const form = { gutterFt: 120, size: 7 };
    const before = install({}, { ...writtenFacts(texts), form, formAt: "2026-12-13T00:00:00Z" });
    expect(before.gutterFt).toEqual({ v: 120, src: "clark_form" });
    const after = install({}, { ...writtenFacts(texts), form, formAt: "2026-12-12T00:00:00Z" });
    expect(after.gutterFt.v).toBe(140);
    expect(after.size.v).toBe(5);
  });
  it("a later team note beats an earlier one; a model value from a team note gets who and when", () => {
    const w = writtenFacts([
      { text: "4 downspouts", src: "team", by: "Sam", at: "2026-12-12T18:00:00Z" },
      { text: "actually 5 downspouts", src: "team", by: "Clark", at: "2026-12-13T18:00:00Z" },
    ]);
    expect(install({}, w).downspouts).toMatchObject({ v: 5, by: "Clark" });
    expect(install({}, writtenFacts([{ text: "Gutter 95 + 20", src: "team", by: "Sam", at: "2026-12-12T18:00:00Z" }])).gutterFt.v).toBe(95);
    // Guard feet are not gutter feet.
    expect(install({}, writtenFacts([{ text: "guards 120 ft", src: "team", by: "Sam", at: "2026-12-12T18:00:00Z" }])).gutterFt).toEqual({ v: 160, src: "estimate" });
    const m = install({ roof: f("tile", "team update") }, w);
    expect(m.roof).toEqual({ v: "tile", src: "team", by: "Clark", at: "2026-12-13T18:00:00Z" });
  });
  it("a clean: no guards and the downspout count from a team note set the filters", () => {
    const w = writtenFacts([{ text: "no guards on this one, 7 downspouts", src: "team", by: "Sam", at: "2026-12-12T18:00:00Z" }]);
    const c = parseChecklist(JSON.stringify({ guardsOn: f(true, "photo"), downspouts: f(4, "photo") }), "clean", w)!;
    expect(c.guardsOn).toMatchObject({ v: false, src: "team" });
    expect(c.filters).toEqual({ v: 7, src: "default" });
  });
  it("the prompt says team updates win, from a note or a photo of paper", () => {
    expect(MAT_SYSTEM).toContain("13. TEAM UPDATES WIN");
    expect(MAT_SYSTEM).toMatch(/piece of paper/);
    expect(MAT_SYSTEM).toContain("\"team\" (a TEAM UPDATE note");
    expect(tagWords({ src: "team", by: "", at: "2026-12-12T18:00:00Z" })).toBe("from a team note, Dec 12");
    expect(tagWords({ src: "quote" })).toBe("");
  });
});

describe("a new note or note picture means a prompt re-read", () => {
  it("note pictures come newest first and know which team update they came with", () => {
    const j = job([
      { message: "old", createdAt: "2026-12-02T00:00:00Z", createdBy: sam, fileAttachments: { nodes: [{ url: "https://s3/old.jpg?s=1", contentType: "image/jpeg" }] } },
      { message: "paper", createdAt: "2026-12-12T18:00:00Z", createdBy: sam, fileAttachments: { nodes: [{ url: "https://s3/paper.jpg?s=1", contentType: "image/jpeg" }] } },
    ]);
    expect(notePics(j, MADE)).toEqual([{ url: "https://s3/paper.jpg?s=1", at: "2026-12-12T18:00:00Z", by: "Sam" }, { url: "https://s3/old.jpg?s=1", at: "2026-12-02T00:00:00Z", by: null }]);
  });
  it("the notes signature changes with a new note or a new picture", () => {
    expect(notesSig({ notes: { totalCount: 2 }, noteAttachments: { totalCount: 1 } })).toBe("2:1");
    expect(notesSig({ notes: { totalCount: 3 }, noteAttachments: { totalCount: 1 } })).not.toBe("2:1");
    expect(notesSig({ notes: { totalCount: 2 }, noteAttachments: { totalCount: 2 } })).not.toBe("2:1");
    expect(notesSig({})).toBeUndefined();
  });
  it("a job whose notes changed since its last read is picked first, even when read minutes ago", () => {
    const now = Date.parse("2026-12-12T20:00:00Z");
    const c = (id: string, n: number, ns: string, dates: string[] = []): Cand => ({ id, n, client: "", title: "", kind: "install", dates, unscheduled: !dates.length, createdAt: "2026-12-01T00:00:00Z", ns });
    const r = (checked: string, ns: string): MatRec => ({ jobId: "", jobNumber: 0, client: "", last: "", first: "", phone: null, checkedAt: checked, ns });
    const recs = new Map<string, MatRec>([
      ["noted", r("2026-12-12T19:50:00Z", "1:0")], // read ten minutes ago, a note added since
      ["old", r("2026-12-12T10:00:00Z", "1:0")], // due by age, no change
      ["same", r("2026-12-12T19:40:00Z", "2:1")],
    ]);
    const cands = [c("old", 1, "1:0", ["2026-12-13"]), c("fresh", 2, "0:0", ["2026-12-13"]), c("noted", 3, "2:0"), c("same", 4, "2:1")];
    const scannedAt = "2026-12-12T19:55:00Z";
    expect(pickJobs(cands, recs, now, 2, scannedAt).map((x) => x.id)).toEqual(["noted", "fresh"]);
    expect(notesChanged(cands[2], recs.get("noted"), scannedAt)).toBe(true);
    // A read after the scan already saw the new note: no second read.
    expect(notesChanged(cands[2], { ...recs.get("noted")!, checkedAt: "2026-12-12T19:58:00Z" }, scannedAt)).toBe(false);
    // Without the change it waits for its age as before.
    expect(pickJobs([c("same", 4, "2:1")], recs, now, 2, scannedAt)).toEqual([]);
    // Records read before the signature existed are not all read at once.
    expect(notesChanged(c("x", 5, "1:0"), r("2026-12-12T19:50:00Z", undefined as unknown as string), scannedAt)).toBe(false);
  });
});

describe("review fixes (2026-12-11)", () => {
  it("client notes are never team updates, even by a team member after the checklist was made", () => {
    const j = job([], { client: { id: "c", name: "Pat Smith", firstName: "Pat", phones: [], notes: { nodes: [
      { message: "2 story, 3 downspouts, wants guards", createdAt: "2026-12-12T18:00:00Z", createdBy: { __typename: "Application" } },
      { message: "Front gutter 90 ft", createdAt: "2026-12-12T19:00:00Z", createdBy: sam },
    ] } } });
    const { texts } = writtenOf(j, [], false, MADE);
    expect(texts.some((t) => t.src === "team")).toBe(false);
    expect(sourcesText(j, "install", [], "", "", 0, false, MADE)).not.toContain("TEAM UPDATE");
    const w = writtenFacts(texts);
    expect(w.gutterFt).toBeUndefined();
    expect(w.downspouts).toBeUndefined();
  });
  const team = (text: string) => writtenFacts([{ text, src: "team", by: "Sam", at: "2026-12-12T18:00:00Z" }]);
  it("a team note that lists runs adds them up", () => {
    expect(team("Front gutter 40 ft, back gutter 60 ft").gutterFt?.v).toBe(100);
    expect(team("Front gutter 40 ft. Back gutter 60 ft.").gutterFt?.v).toBe(100);
    expect(team("gutter runs: front 40 ft, back 60 ft, garage 20 ft").gutterFt?.v).toBe(120);
    expect(team("2 downspouts front, 3 downspouts back").downspouts?.v).toBe(5);
    // A total stands; a ladder or guard length is not gutter.
    expect(team("140 ft of gutter total, front 40 ft").gutterFt?.v).toBe(140);
    expect(team("6 downspouts total, 2 at the front").downspouts?.v).toBe(6);
    expect(team("gutter 40 ft, 28 ft ladder needed").gutterFt?.v).toBe(40);
    expect(team("measured it, 140 ft of gutter, 6 downspouts 3x4").gutterFt?.v).toBe(140);
  });
  it("the code's read of a team note never overwrites the model's value from the same note", () => {
    const w = team("Front gutter 40 ft, back gutter 50 ft");
    const c = install({ gutterFt: f(90, "team note") }, w);
    expect(c.gutterFt).toEqual({ v: 90, src: "team", by: "Sam", at: "2026-12-12T18:00:00Z" });
    // A newer team note than the one the model read still wins.
    const newer = writtenFacts([{ text: "Front gutter 40 ft, back gutter 50 ft", src: "team", by: "Sam", at: "2026-12-12T18:00:00Z" }, { text: "remeasured, 120 ft of gutter", src: "team", by: "Clark", at: "2026-12-13T18:00:00Z" }]);
    const c2 = withDefaults({ ...install(), gutterFt: { v: 90, src: "team", by: "Sam", at: "2026-12-12T18:00:00Z" } }, newer);
    expect(c2.gutterFt).toMatchObject({ v: 120, src: "team", by: "Clark" });
  });
});
