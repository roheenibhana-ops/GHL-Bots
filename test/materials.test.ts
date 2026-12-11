import { describe, expect, it } from "vitest";
import {
  MARKER, MAT_SYSTEM, askText, blockEdited, blockIn, blockOf, feetPlus, kindOf, lastOf, matAt, matMode, matSlot, needsAsk, noteImages,
  nothingToBring, parseChecklist, photoKey, samItems, samText, stripBlock, withBlock, type MatRec,
} from "../src/materials";
import type { Env } from "../src/types";

const env = (o: Record<string, string>) => o as unknown as Env;
const f = (v: unknown, src = "clark") => ({ v, src });

const install = (o: Record<string, unknown> = {}) => parseChecklist(JSON.stringify({
  work: f(["replacement"], "quote"), size: f(7, "quote"), profile: f("fascia", "photo"), gutterColour: f("Musket Brown"), gutterFt: f(40),
  downspouts: f(3), stories: f(1), roof: f("shingle", "photo"), fascia: f("good", "photo"), notes: ["haul away debris"], sources: "line item and Clark's note", unsure: null, ...o,
}), "install")!;
const cleanList = (o: Record<string, unknown> = {}) => parseChecklist(JSON.stringify({ guardsOn: f(false, "photo"), downspouts: f(6), stories: f(2), ...o }), "clean")!;

describe("settings", () => {
  it("defaults to preview at 17:00 and checks the time", () => {
    expect(matMode(env({}))).toBe("preview");
    expect(matMode(env({ MATERIALS: "live" }))).toBe("live");
    expect(matMode(env({ MATERIALS: "nonsense" }))).toBe("preview");
    expect(matAt(env({}))).toBe(17 * 60);
    expect(matAt(env({ MATERIALS_AT: "18:30" }))).toBe(18 * 60 + 30);
    expect(matAt(env({ MATERIALS_AT: "21:00" }))).toBe(17 * 60);
  });
  it("reads on minutes ending in 9 only, clear of Tinsel's 5 and 7", () => {
    expect([9, 19, 29, 59].every(matSlot)).toBe(true);
    expect([0, 1, 3, 5, 7, 8, 10, 15, 17].some(matSlot)).toBe(false);
  });
  it("has a system prompt long enough to cache", () => { expect(MAT_SYSTEM.length).toBeGreaterThanOrEqual(2400); });
});

describe("which checklist", () => {
  it("installs, guards, downspouts and repairs get the install form", () => {
    expect(kindOf(['7" Seamless Gutter Installation: Musket Brown color'])).toBe("install");
    expect(kindOf(["Gutter Guard - LeafBlaster Pro Micro-Mesh"])).toBe("install");
    expect(kindOf(["2x3 Downspout : 5 downspouts"])).toBe("install");
    expect(kindOf(["Gutter rehang"])).toBe("install");
    expect(kindOf(["Gutter Cleaning - One time", "Seamless gutter installation"])).toBe("install");
  });
  it("cleans stay cleans with small parts and filters", () => {
    expect(kindOf(["Gutter Cleaning - One time"])).toBe("clean");
    expect(kindOf(["One-Time Gutter Cleaning", "Miter Resealing", "Clog Hog Downspout Filter"])).toBe("clean");
    expect(kindOf(["Annual Gutter Maintenance Plan"])).toBe("clean");
    expect(kindOf([], "Gutter cleaning")).toBe("clean");
  });
  it("other work has no checklist", () => {
    expect(kindOf(["Roof Soft Wash Cleaning"])).toBeNull();
    expect(kindOf(["One-Time Solar Panel Cleaning"])).toBeNull();
    expect(kindOf(["Exterior Window Cleaning (Glass, Screens, and Sills)"])).toBeNull();
  });
});

describe("the owner's rules", () => {
  it("shows gutter feet as measured plus 20, never a summed number", () => {
    expect(feetPlus(40)).toBe("Gutter 40 ft + 20");
    expect(feetPlus(150, "estimate")).toBe("Gutter approx 150 ft + 20 (estimate, Clark to check)");
    expect(feetPlus(null)).toBe("Gutter ? ft");
    expect(blockOf(install())).toContain("Gutter 40 ft + 20");
    expect(blockOf(install())).not.toContain("60 ft");
  });
  it("feet read off a photo are an estimate", () => {
    const c = install({ gutterFt: f(160, "photo") });
    expect(c.gutterFt).toEqual({ v: 160, src: "estimate" });
    expect(blockOf(c)).toContain("Gutter approx 160 ft + 20 (estimate, Clark to check)");
  });
  it("defaults downspouts by gutter size and colour by the gutters", () => {
    const seven = install();
    expect(seven.downspoutSize).toEqual({ v: "3x4", src: "default" });
    expect(seven.downspoutColour).toEqual({ v: "Musket Brown", src: "default" });
    expect(install({ size: f(5, "quote") }).downspoutSize.v).toBe("2x3");
    expect(install({ size: f(6, "quote") }).downspoutSize.v).toBeNull();
    expect(install({ downspoutSize: f("2 inch round") }).downspoutSize).toEqual({ v: '2" round', src: "clark" });
    expect(install({ downspoutColour: f("Eggshell") }).downspoutColour.v).toBe("Eggshell");
  });
  it("never estimates end caps or miters", () => {
    const c = install({ endCapsLeft: f(2, "estimate"), mitersInside: f(3, "photo") });
    expect(c.endCapsLeft.v).toBeNull();
    expect(c.mitersInside).toEqual({ v: 3, src: "photo" });
    expect(blockOf(c)).toContain("End caps L ? R ?, miters in 3 (photo, check) out ?");
  });
  it("cleans are standard by default, with one filter per downspout when there are no guards", () => {
    const c = cleanList();
    expect(c.clean).toEqual({ v: "standard", src: "default" });
    expect(c.filters).toEqual({ v: 6, src: "default" });
    expect(cleanList({ guardsOn: f(true) }).filters.v).toBe(0);
    expect(cleanList({ filters: f(4, "quote") }).filters).toEqual({ v: 4, src: "quote" });
    expect(cleanList({ clean: f("thorough", "quote") }).clean.v).toBe("thorough");
  });
});

describe("the block", () => {
  it("starts with the fixed line and has one short line per field", () => {
    const b = blockOf(install())!;
    const ls = b.split("\n");
    expect(ls[0]).toBe(MARKER);
    expect(b).toContain('Size 7" Fascia (photo, check), Musket Brown');
    expect(b).toContain("Downspouts 3 x 3x4 (default) Musket Brown (default)");
    expect(b).toContain("Stories 1, shingle roof (photo, check), fascia good (photo, check)");
    expect(b).toContain("Notes: haul away debris");
    expect(ls.every((l) => l.trim().length > 0)).toBe(true);
    expect(b).not.toMatch(/[–—]/);
  });
  it("writes a clean's checklist", () => {
    const b = blockOf(cleanList({ extras: ["patio cover"], mitersReseal: f(3, "quote") }))!;
    expect(b).toContain("Clean standard (default)");
    expect(b).toContain("Guards on no (photo, check)");
    expect(b).toContain("Filters to bring 6 (default)");
    expect(b).toContain("Miters to reseal 3");
    expect(b).toContain("Extras: patio cover");
  });
  it("knows a clean with nothing to bring", () => {
    expect(nothingToBring(cleanList({ guardsOn: f(true) }))).toBe(true);
    expect(nothingToBring(cleanList())).toBe(false);
    expect(nothingToBring(install())).toBe(false);
    // Guards off or not known, downspouts not known: filters may be needed, so it is listed for Sam.
    expect(nothingToBring(cleanList({ downspouts: f(null, "unknown"), filters: f(null, "unknown") }))).toBe(false);
    expect(nothingToBring(cleanList({ guardsOn: f(null, "unknown"), downspouts: f(null, "unknown"), filters: f(null, "unknown") }))).toBe(false);
    expect(nothingToBring(cleanList({ guardsOn: f(true), filters: f(0) }))).toBe(true);
  });
  it("is null for an answer that is not JSON", () => { expect(parseChecklist("sorry", "clean")).toBeNull(); });
});

describe("replacing only the app's block", () => {
  const clark = "Gate code 1234\nCall when on the way";
  const b1 = `${MARKER}\nClean standard\nDownspouts 6`;
  const b2 = `${MARKER}\nClean thorough\nDownspouts 6`;
  it("adds the block at the end after a blank line, Clark's words untouched", () => {
    expect(withBlock(clark, b1)).toBe(`${clark}\n\n${b1}`);
    expect(withBlock(null, b1)).toBe(b1);
    expect(withBlock("", b1)).toBe(b1);
  });
  it("replaces its own block and never doubles it", () => {
    const once = withBlock(clark, b1);
    const twice = withBlock(once, b2);
    expect(twice).toBe(`${clark}\n\n${b2}`);
    expect(twice.split(MARKER).length).toBe(2);
    expect(withBlock(twice, b2)).toBe(twice);
  });
  it("keeps text Clark wrote after the block", () => {
    const t = `${clark}\n\n${b1}\n\nBring the long ladder`;
    expect(stripBlock(t)).toBe(`${clark}\n\nBring the long ladder`);
    expect(withBlock(t, b2)).toBe(`${clark}\n\nBring the long ladder\n\n${b2}`);
    // Clark's own spacing stays as it is.
    const spaced = "A\n\n\nB";
    expect(stripBlock(withBlock(spaced, b1))).toBe(spaced);
    expect(withBlock(withBlock(spaced, b1), b1)).toBe(withBlock(spaced, b1));
  });
  it("reads the block in Jobber, with Windows line ends too", () => {
    expect(blockIn(`${clark}\r\n\r\n${b1.replace(/\n/g, "\r\n")}`)?.block).toBe(b1);
    expect(blockIn(clark)).toBeNull();
  });
  it("leaves the job alone when Clark changed or removed the block", () => {
    expect(blockEdited([b1], withBlock(clark, b1), [withBlock("", b1)])).toBeNull();
    expect(blockEdited([b1], withBlock(clark, b1).replace("Downspouts 6", "Downspouts 8"), [])).toMatch(/changed on the job/);
    expect(blockEdited([b1], clark, [])).toMatch(/taken off/);
    expect(blockEdited([b1], withBlock(clark, b1), [withBlock("", b2)])).toMatch(/visit/);
    expect(blockEdited([], clark, [])).toBeNull();
    // A first write that failed: no block on the job yet is not Clark taking it off.
    expect(blockEdited([b1], clark, [], false)).toBeNull();
    expect(blockEdited([b1], withBlock(clark, b1).replace("Downspouts 6", "Downspouts 8"), [], false)).toMatch(/changed on the job/);
  });
});

describe("the customer question", () => {
  it("asks only what a clean is missing", () => {
    expect(needsAsk(cleanList())).toBeNull();
    expect(needsAsk(cleanList({ guardsOn: f(null, "unknown") }))).toEqual({ guards: true, downspouts: false });
    expect(needsAsk(cleanList({ guardsOn: f(null, "unknown"), downspouts: f(null, "unknown") }))).toEqual({ guards: true, downspouts: true });
    expect(needsAsk(cleanList({ downspouts: f(null, "unknown") }))).toEqual({ guards: false, downspouts: true });
    expect(needsAsk(cleanList({ guardsOn: f(true), downspouts: f(null, "unknown") }))).toBeNull();
    expect(needsAsk(cleanList({ downspouts: f(null, "unknown"), filters: f(5, "quote") }))).toBeNull();
    expect(needsAsk(install({ downspouts: f(null, "unknown") }))).toBeNull();
  });
  it("is plain, with no hyphens, dashes or dates, signed as the team", () => {
    for (const need of [{ guards: true, downspouts: true }, { guards: true, downspouts: false }, { guards: false, downspouts: true }]) {
      for (const first of ["Ana", ""]) {
        const t = askText(first, need);
        expect(t).not.toMatch(/[-–—]/);
        expect(t).not.toMatch(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today|jan|feb|dec)\b/i);
        expect(t.endsWith("The Dunzo Gutters team")).toBe(true);
      }
    }
    expect(askText("Ana", { guards: true, downspouts: false })).toMatch(/^Hi Ana, /);
  });
});

describe("Sam's text", () => {
  it("names the customer and the job number only", () => {
    expect(samText("Sam Wooten", [{ n: 412, last: "Smith", updated: false, bring: true }, { n: 415, last: "Lee", updated: true, bring: true }]))
      .toBe("Sam, materials checklists done today: #412 Smith, #415 Lee (updated). Full list in each job in Jobber.");
  });
  it("counts plain cleans", () => {
    expect(samText("Sam", [{ n: 412, last: "Smith", updated: false, bring: true }, { n: 420, last: "Ng", updated: false, bring: false }, { n: 421, last: "Ito", updated: false, bring: false }]))
      .toBe("Sam, materials checklists done today: #412 Smith. Plus 2 cleans, nothing to bring. Full list in each job in Jobber.");
    expect(samText("Sam", [{ n: 420, last: "Ng", updated: false, bring: false }])).toBe("Sam, materials checklists done today: 1 clean, nothing to bring. Full list in each job in Jobber.");
  });
  it("sends nothing when nothing is new", () => { expect(samText("Sam", [])).toBeNull(); });
  it("lists only checklists Sam has not been told about, written into Jobber when it acts", () => {
    const b = blockOf(install())!;
    const rec = (o: Partial<MatRec>): MatRec => ({ jobId: "j1", jobNumber: 412, client: "Pat Smith", last: "Smith", first: "Pat", phone: null, list: install(), block: b, open: true, ...o });
    expect(samItems([rec({})], {}, "preview").items).toEqual([{ n: 412, last: "Smith", updated: false, bring: true }]);
    expect(samItems([rec({})], {}, "approve").items).toEqual([]);
    const written = rec({ written: { at: "x", block: b, visits: 1 } });
    const first = samItems([written], {}, "approve");
    expect(first.items.length).toBe(1);
    expect(samItems([written], first.keys, "approve").items).toEqual([]);
    expect(samItems([written], { j1: "old" }, "approve").items[0].updated).toBe(true);
    expect(samItems([rec({ handsOff: { at: "x", why: "y" } })], {}, "preview").items).toEqual([]);
    expect(samItems([rec({ open: false })], {}, "preview").items).toEqual([]);
  });
  it("uses the surname", () => {
    expect(lastOf("Pat Smith", "Smith")).toBe("Smith");
    expect(lastOf("Pat van Smith")).toBe("Smith");
    expect(lastOf("Oak Ridge HOA")).toBe("Oak Ridge HOA");
  });
});

describe("photos", () => {
  it("takes only pictures from Jobber notes, and keys a signed link by its path", () => {
    const j = { notes: { nodes: [{ message: "x", fileAttachments: { nodes: [{ url: "https://s3.example/a.jpg?sig=1", contentType: "image/jpeg" }, { url: "https://s3.example/q.pdf?sig=1", contentType: "application/pdf" }] } }] }, quote: { notes: { nodes: [{ fileAttachments: { nodes: [{ url: "https://s3.example/b.heic", contentType: "image/heic" }] } }] } } };
    expect(noteImages(j as never)).toEqual(["https://s3.example/a.jpg?sig=1"]);
    expect(photoKey("https://s3.example/a.jpg?sig=1")).toBe("https://s3.example/a.jpg");
  });
});
