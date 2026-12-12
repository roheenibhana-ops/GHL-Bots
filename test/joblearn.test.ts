import { describe, expect, it } from "vitest";
import {
  applyVersions, cmpCat, cmpNum, cmpSet, compareFields, doneOf, dzActuals, dzPred, emptyStore, groupKey, groupStats, isLesson,
  learnHashPart, learnOf, lessonTextOk, lineFacts, llActuals, llFootage, lookPlan, nextVersion, pickDone, predFrom, promptSection,
  qbHintFrom, quoteHints, templateText, workDone, buildLessons, jlSlot, LEARN_HEADER, latestInvoice, latestPerJob, preOpen, statusOfStat, ownNotes,
  type Brief, type DoneJob, type FieldCmp, type JlBrief, type JlRec, type Lesson, type Stat,
} from "../src/joblearn";
import { matAsk, withDefaults, type Checklist, type F } from "../src/materials";
import { hashOf, llAsk, type Load } from "../src/lightsload";

const u = <T>(): F<T> => ({ v: null, src: "unknown" });
const f = <T>(v: T, src: F<T>["src"] = "quote"): F<T> => ({ v, src });
function list(over: Partial<Checklist> = {}): Checklist {
  return {
    kind: "install", work: f(["replacement"]), removeOldGuards: u(), size: f(5), profile: f("OG", "photo"), gutterColour: f("Musket Brown"), gutterFt: f(140, "estimate"), tearOff: f("yes"),
    endCapsLeft: u(), endCapsRight: u(), mitersInside: u(), mitersOutside: u(), downspouts: f(4, "clark"), downspoutSize: f("2x3", "default"), downspoutColour: f("Musket Brown", "default"),
    guardProduct: u(), guardFt: u(), stories: f(2, "photo"), roof: u(), fascia: u(), homeSqft: u(), guardsOn: u(), clean: u(), highRoof: u(), filters: u(), mitersReseal: u(),
    extras: [], partsSold: [], notes: [], sources: "", unsure: null, ...over,
  };
}
const job = (over: Partial<DoneJob> = {}): DoneJob => ({
  id: "J1", jobNumber: 312, title: "Gutter replacement", jobStatus: "requires_invoicing", completedAt: "2026-12-14T23:00:00Z",
  client: { name: "Pat Smith" }, property: { address: { street1: "12 Oak Ave" } },
  lineItems: { nodes: [{ name: '5" Seamless Gutter Replacement W/ Gutter Removal: Musket Brown color', quantity: 1 }, { name: "2x3 Downspout : 4 downspouts", quantity: 1 }] },
  invoices: { nodes: [] }, visits: { nodes: [{ startAt: "2026-12-14T17:00:00Z", completedAt: "2026-12-14T22:00:00Z", isComplete: true }] }, notes: { nodes: [] }, ...over,
});
const note = (message: string, createdAt: string, first = "Sam") => ({ __typename: "JobNote", message, createdAt, createdBy: { __typename: "User", name: { first } } });

describe("comparing one field", () => {
  it("numbers: feet within 5% match, counts must be exact, and the sign of off and pct", () => {
    expect(cmpNum(150, 155, "ft").res).toBe("match");
    expect(cmpNum(140, 162, "ft")).toEqual({ res: "under", off: -22, pct: -14 });
    expect(cmpNum(180, 162, "ft")).toMatchObject({ res: "over", off: 18, pct: 11 });
    expect(cmpNum(4, 5, "count")).toMatchObject({ res: "under", off: -1, pct: -20 });
    expect(cmpNum(5, 5, "count").res).toBe("match");
    expect(cmpNum(null, 5, "count").res).toBe("missed");
    expect(cmpNum(5, null, "count").res).toBe("nodata");
  });
  it("categories are normalised, and round of unknown size is not 2x3", () => {
    const ds = (x: unknown) => (x == null ? null : String(x).toLowerCase().includes("round") ? (String(x).includes("?") ? "round (size ?)" : String(x)) : String(x));
    expect(cmpCat("2x3", "round (size ?)", ds)).toBe("wrong");
    expect(cmpCat("Musket Brown", "musket  brown")).toBe("match");
    expect(cmpCat(null, "white")).toBe("missed");
    expect(cmpCat("white", null)).toBe("nodata");
  });
  it("extras: what was missing or extra, and counts that differ", () => {
    expect(cmpSet({ wreath36: 1, tree: 2 }, { wreath36: 1, tree: 2 }).res).toBe("match");
    const r = cmpSet({ wreath36: 1, tree: 1 }, { tree: 2, pillar: 2 });
    expect(r).toMatchObject({ res: "wrong", missing: ["pillar"], extra: ["wreath36"] });
    expect(cmpSet(null, { tree: 1 }).res).toBe("missed");
    expect(cmpSet({ tree: 1 }, null).res).toBe("nodata");
  });
});

describe("what really happened, Dunzo", () => {
  it("reads the final lines: size, colour, downspouts, filters, thorough clean", () => {
    expect(lineFacts(job().lineItems.nodes)).toMatchObject({ size: 5, gutterColour: "Musket Brown", downspouts: 4, downspoutSize: "2x3" });
    const clean = lineFacts([{ name: "Gutter Cleaning - One time", quantity: 1 }, { name: "Thorough hand clean", quantity: 1 }, { name: "Clog Hog Downspout Filter", quantity: 6 }, { name: "Miter Resealing", quantity: 3 }]);
    expect(clean).toMatchObject({ clean: "thorough", filters: 6, mitersReseal: 3 });
    expect(clean.downspouts).toBeUndefined();
  });
  it("invoice counts beat the job's lines, a team note after the visit beats both, one before the visit day is ignored", () => {
    const j = job({ invoices: { nodes: [{ invoiceNumber: "88", lineItems: { nodes: [{ name: "2x3 Downspout : 5 downspouts", quantity: 1 }] } }] } });
    expect(dzActuals(j, "2026-12-14", null, [], null).downspouts).toEqual({ v: 5, src: "invoice" });
    const withNote = job({ ...j, notes: { nodes: [note("ended up with 6 downspouts, gutter 40 + 20", "2026-12-14T23:30:00Z"), note("8 downspouts", "2026-12-12T18:00:00Z", "Clark")] } });
    const a = dzActuals(withNote, "2026-12-14", null, [], null);
    expect(a.downspouts).toMatchObject({ v: 6, src: "team", by: "Sam" });
    expect(a.gutterFt).toMatchObject({ v: 40, src: "team" });
  });
  it("Clark's form and Sam's CompanyCam notes after the visit count too", () => {
    const a = dzActuals(job(), "2026-12-14", { gutterFt: 150, endCapsLeft: 2, endCapsRight: 1 }, [{ at: "2026-12-15T01:00:00Z", t: "two story, 160 ft of gutter", by: "Sam" }, { at: "2026-12-10T01:00:00Z", t: "99 ft gutter" }], 1);
    expect(a.endCaps).toEqual({ v: 3, src: "form" });
    expect(a.gutterFt).toMatchObject({ v: 160, src: "cc" });
    expect(a.stories).toMatchObject({ v: 2, src: "cc" });
  });
});

describe("what really happened, Santa's Lights", () => {
  it("footage and its colour from a note, track colour", () => {
    expect(llFootage("used 160 ft warm white on the roofline")).toMatchObject({ ft: 160, colour: "WW" });
    expect(llFootage("front 60 ft, back 40 ft")).toMatchObject({ ft: 100 });
    const j = job({ title: "Christmas lights", lineItems: { nodes: [{ name: 'ROOFLINE + 1 36" wreath', quantity: 1 }] }, notes: { nodes: [note("used 160 ft warm white", "2026-12-14T23:00:00Z", "Tyler")] } });
    // The job's lines are the quote Tinsel read: only an extra added since counts.
    expect(llActuals(j, "2026-12-14", "seasonal", []).extras).toBeUndefined();
    const a = llActuals(j, "2026-12-14", "seasonal", [], [{ name: "ROOFLINE", quantity: 1 }]);
    expect(a.rooflineFt).toMatchObject({ v: 160, src: "team" });
    expect(a.rooflineColour).toMatchObject({ v: "WW" });
    expect(a.extras).toMatchObject({ v: ["wreath36 x1"], src: "line" });
    const p = llActuals(job({ notes: { nodes: [note("brown track, 120 ft", "2026-12-14T23:00:00Z")] } }), "2026-12-14", "permanent", []);
    expect(p.trackColour).toMatchObject({ v: "Brown" });
    expect(p.permanentFt).toMatchObject({ v: 120 });
  });
});

describe("when a job is done and when to look", () => {
  it("done when closed, when every visit is complete, never when archived with nothing done", () => {
    expect(doneOf(job())).toMatchObject({ done: true, doneAt: "2026-12-14T23:00:00Z" });
    expect(doneOf(job({ completedAt: null, jobStatus: "active" }))).toMatchObject({ done: true, doneAt: "2026-12-14T22:00:00Z" });
    expect(doneOf(job({ completedAt: null, jobStatus: "archived", visits: { nodes: [{ startAt: null, completedAt: null, isComplete: false }] } }))).toMatchObject({ done: false, never: true });
    expect(doneOf(job({ completedAt: null, jobStatus: "active", visits: { nodes: [{ startAt: null, completedAt: null, isComplete: false }] } })).done).toBe(false);
  });
  it("settles 48 hours, then Dunzo is final with an invoice after 7 days or at 21; Lights at the season's end", () => {
    const d = "2026-12-14T23:00:00Z", t = Date.parse(d), day = 86_400_000;
    expect(lookPlan(d, false, t + day, "dunzo")).toMatchObject({ compare: false, final: false, nextAt: "2026-12-16T23:00:00.000Z" });
    expect(lookPlan(d, false, t + 3 * day, "dunzo")).toMatchObject({ compare: true, final: false });
    expect(lookPlan(d, true, t + 8 * day, "dunzo").final).toBe(true);
    expect(lookPlan(d, false, t + 8 * day, "dunzo").final).toBe(false);
    expect(lookPlan(d, false, t + 22 * day, "dunzo").final).toBe(true);
    expect(lookPlan(d, true, t + 30 * day, "lights").final).toBe(false);
    expect(lookPlan(d, true, Date.parse("2027-02-02T00:00:00Z"), "lights").final).toBe(true);
  });
});

describe("picking jobs", () => {
  const now = Date.parse("2026-12-20T20:00:00Z");
  const b = (o: Partial<Brief>): Brief => ({ id: 1, company: "dunzo", jobId: "A", jobNumber: 1, client: "Pat Smith", title: "Clean", kind: "clean", open: true, dates: ["2026-12-14"], checkedAt: "2026-12-14T00:00:00Z", hasPred: true, ...o });
  it("skips test jobs, jobs with nothing predicted, final rows and rows not due yet", () => {
    const briefs = [b({ jobId: "T", client: "Vic Testing 1234" }), b({ jobId: "N", hasPred: false }), b({ jobId: "F" }), b({ jobId: "W" }), b({ jobId: "OK" }), b({ jobId: "FUT", dates: ["2026-12-30"], checkedAt: "2026-12-20T19:00:00Z" })];
    const jls: JlBrief[] = [{ id: 1, company: "dunzo", jobId: "F", final: true, nextAt: null, status: "compared", checkedAt: "x" }, { id: 2, company: "dunzo", jobId: "W", final: false, nextAt: "2026-12-21T00:00:00Z", status: "settling", checkedAt: "x" }];
    expect(pickDone(briefs, jls, now).map((x) => x.jobId)).toEqual(["OK"]);
  });
  it("new jobs first, newest visit first; then the oldest look; one company at most 2, alternating", () => {
    const briefs = [b({ jobId: "old", dates: ["2026-12-01"], jobNumber: 1 }), b({ jobId: "new", dates: ["2026-12-16"], jobNumber: 2 }), b({ jobId: "seen", dates: ["2026-12-10"], jobNumber: 3 }), b({ jobId: "L", company: "lights", kind: "seasonal" })];
    const jls: JlBrief[] = [{ id: 1, company: "dunzo", jobId: "seen", final: false, nextAt: "2026-12-19T00:00:00Z", status: "settling", checkedAt: "2026-12-17T00:00:00Z" }];
    expect(pickDone(briefs, jls, now, "lights").map((x) => x.jobId)).toEqual(["new", "old"]);
    expect(pickDone(briefs, jls, now, "dunzo").map((x) => x.jobId)).toEqual(["L"]);
    expect(pickDone(briefs, jls, now, "lights", 5).map((x) => x.jobId)).toEqual(["new", "old", "seen"]);
  });
});

describe("one job compared", () => {
  const now = Date.parse("2026-12-18T00:00:00Z");
  it("prediction source: pre, list or late; Clark's form and team values are given, not counted", () => {
    expect(predFrom({ at: "2026-12-10T00:00:00Z" }, null, "2026-12-14T00:00:00Z")).toBe("pre");
    expect(predFrom(null, "2026-12-10T00:00:00Z", "2026-12-14T00:00:00Z")).toBe("list");
    expect(predFrom(null, "2026-12-15T00:00:00Z", "2026-12-14T00:00:00Z")).toBe("late");
    const c = compareFields("install", dzPred(list({ gutterFt: { v: 150, src: "clark_form" } })), { gutterFt: { v: 160, src: "team" } });
    expect(c.find((x) => x.field === "gutterFt")!.res).toBe("given");
  });
  it("a late read is kept but weak, and weak jobs stay out of the stats", () => {
    const j = job({ notes: { nodes: [note("160 ft of gutter", "2026-12-15T01:00:00Z")] } });
    const r = workDone("dunzo", { body: { jobId: "J1", jobNumber: 312, client: "Pat Smith", kind: "install", list: list(), readAt: "2026-12-15T00:00:00Z" } }, j, null, now, { cc: [], card: null }, true);
    expect(r).toMatchObject({ status: "compared", predFrom: "late", weak: true });
    expect(groupStats([r])).toEqual([]);
    const pre = workDone("dunzo", { body: { jobId: "J1", jobNumber: 312, client: "Pat Smith", kind: "install", pre: { at: "2026-12-10T00:00:00Z", list: list() }, list: list() } }, j, null, now, { cc: [], card: null }, true);
    expect(pre.weak).toBe(false);
    expect(pre.fields.find((x) => x.field === "gutterFt")).toMatchObject({ pred: 140, predSrc: "estimate", actual: 160, res: "under", off: -20, pct: -12 });
    expect(pre.ctx.stories).toBe(2);
  });
  it("settles first, and an archived job never done is final with nothing compared", () => {
    const body = { body: { jobId: "J1", jobNumber: 312, client: "Pat", kind: "install", list: list() } };
    expect(workDone("dunzo", body, job(), null, Date.parse("2026-12-15T00:00:00Z"), null, true).status).toBe("settling");
    expect(workDone("dunzo", body, job({ completedAt: null, jobStatus: "archived", visits: { nodes: [] } }), null, now, null, true)).toMatchObject({ status: "never done", final: true });
  });
  it("withDefaults output feeds dzPred: end caps add up", () => {
    const p = dzPred(withDefaults(list({ endCapsLeft: f(2, "clark"), endCapsRight: f(1, "clark") })));
    expect(p.endCaps).toEqual({ v: 3, src: "clark" });
  });
});

const rec = (n: number, pred: number, act: number, stories = 2, over: Partial<JlRec> = {}): JlRec => ({
  company: "dunzo", jobId: "J" + n, jobNumber: n, client: "C " + n, kind: "install", ctx: { stories }, status: "compared", checkedAt: "2026-12-20T00:00:00Z", final: true, looks: 1, sources: [], v: 1,
  fields: [{ field: "gutterFt", type: "num", unit: "ft", pred, predSrc: "estimate", actual: act, actSrc: "team", ...cmpNum(pred, act, "ft") } as FieldCmp], ...over,
});
describe("lessons", () => {
  it("groups by company, kind, field, source and stories for feet", () => {
    expect(groupKey("dunzo", "install", { field: "gutterFt", predSrc: "estimate" }, { stories: 2 })).toBe("dunzo|install|gutterFt|photo or estimate|2");
    expect(groupKey("dunzo", "parts", { field: "filters", predSrc: "quote" }, { stories: 1 })).toBe("dunzo|clean|filters|written|");
    expect(groupKey("lights", "seasonal", { field: "rooflineFt", predSrc: "written" }, { stories: null, est: true })).toBe("lights|seasonal|rooflineFt|photo or estimate|?");
  });
  it("medians, and a lesson only from 3 jobs in the same direction", () => {
    const two = groupStats([rec(1, 140, 162), rec(2, 85, 100)]);
    expect(two[0]).toMatchObject({ jobs: 2, under: 2 });
    expect(isLesson(two[0])).toBe(false);
    const three = groupStats([rec(1, 140, 162), rec(2, 85, 100), rec(3, 170, 200)]);
    expect(three[0]).toMatchObject({ jobs: 3, under: 3, medianPct: -15, medianOff: -22, examples: [1, 2, 3] });
    expect(isLesson(three[0])).toBe(true);
    const mixed = groupStats([rec(1, 140, 162), rec(2, 120, 100), rec(3, 170, 200), rec(4, 230, 200)]);
    expect(isLesson(mixed[0])).toBe(false);
  });
  it("category pairs", () => {
    const c = (n: number, p: string, a: string): JlRec => ({ ...rec(n, 0, 0), fields: [{ field: "downspoutSize", type: "cat", pred: p, predSrc: "default", actual: a, actSrc: "line", res: cmpCat(p, a) }] });
    const s = groupStats([c(1, "2x3", "3x4"), c(2, "2x3", "3x4"), c(3, "2x3", "2x3")])[0];
    expect(s).toMatchObject({ jobs: 3, wrong: 2, match: 1, pairs: [{ from: "2x3", to: "3x4", n: 2 }] });
    expect(isLesson(s)).toBe(true);
    expect(lessonTextOk(templateText(s), s)).toBe(true);
  });
  it("a text needs its job count and only the group's own numbers", () => {
    const s = groupStats([rec(1, 140, 162), rec(2, 85, 100), rec(3, 170, 200)])[0];
    const t = templateText(s);
    expect(t).toContain("(3 jobs)");
    expect(t).toContain("15%");
    expect(lessonTextOk(t, s)).toBe(true);
    expect(lessonTextOk("Gutter feet from photos ran about 15% short", s)).toBe(false);
    expect(lessonTextOk("Gutter feet from photos ran about 40% short (3 jobs).", s)).toBe(false);
    expect(lessonTextOk("Gutter feet ran $15 short (3 jobs).", s)).toBe(false);
    const ls = buildLessons([s], [], { [buildLessons([s], [], {}, "x")[0].id]: "Made up 99 ft (3 jobs)." }, "x");
    expect(ls[0].text).toBe(t);
  });
});

const lesson = (o: Partial<Lesson>): Lesson => ({ key: "k", company: "dunzo", kind: "install", field: "gutterFt", src: "photo or estimate", ctx: "2", type: "num", unit: "ft", jobs: 5, match: 0, over: 0, under: 5, wrong: 0, missed: 0, medianPct: -14, medianOff: -22, examples: [], id: "a", text: "Gutter feet from photos ran about 14% short (5 jobs).", status: "used", updatedAt: "", band: "", ...o });
describe("into the reads", () => {
  it("only used lessons of the company and kind, not switched off; capped; empty when none", () => {
    const ls = [lesson({ id: "a" }), lesson({ id: "b", jobs: 2, status: "too few" }), lesson({ id: "c", kind: "clean", field: "filters" }), lesson({ id: "d", company: "lights", kind: "seasonal", field: "rooflineFt" }), lesson({ id: "e", text: "Off one (4 jobs)." })];
    const s = promptSection(ls, { e: { at: "x" } }, "dunzo", "install");
    expect(s.startsWith(LEARN_HEADER)).toBe(true);
    expect(s.split("\n")).toHaveLength(2);
    // A parts job learns with cleans: the filters lesson, not the install one.
    expect(promptSection(ls, {}, "dunzo", "parts").split("\n")).toHaveLength(2);
    expect(promptSection(ls, {}, "dunzo", "seasonal")).toBe("");
    const many = Array.from({ length: 10 }, (_, i) => lesson({ id: "m" + i, text: "x".repeat(60) + ` (${i + 3} jobs).`, jobs: i + 3 }));
    const m = promptSection(many, {}, "dunzo", "install");
    expect(m.split("\n").length).toBeLessThanOrEqual(7);
    expect(m.length).toBeLessThanOrEqual(700);
    expect(promptSection([], {}, "dunzo", "install")).toBe("");
  });
  it("the version moves at most once a day", () => {
    const cur = { ver: "2026-12-19", sig: "A" };
    expect(nextVersion(cur, "A", "2026-12-20")).toEqual(cur);
    expect(nextVersion(cur, "B", "2026-12-20")).toEqual({ ver: "2026-12-20", sig: "B" });
    const same = nextVersion({ ver: "2026-12-20", sig: "B" }, "C", "2026-12-20");
    expect(same).toEqual({ ver: "2026-12-20", sig: "B", pending: "C" });
    const s = { ...emptyStore(), lessons: [lesson({})], ver: { dunzo: same, lights: { ver: "", sig: "" } } };
    const next = applyVersions(s, "2026-12-21");
    expect(next.ver.dunzo.ver).toBe("2026-12-21");
    expect(next.ver.dunzo.pending).toBeUndefined();
    expect(next.ver.lights).toEqual({ ver: "", sig: "" });
  });
  it("the hash part only carries the version, and the reads put the section before the ask", () => {
    expect(learnHashPart("")).toBe("");
    expect(learnHashPart("2026-12-20")).toBe("\nLEARN:2026-12-20");
    const s = { ...emptyStore(), lessons: [lesson({})], ver: { dunzo: { ver: "2026-12-20", sig: "s" }, lights: { ver: "", sig: "" } } };
    const L = learnOf(s, "dunzo");
    expect(L.hash("install")).toBe("\nLEARN:2026-12-20");
    // The version is in the hash whatever the section says: switching a lesson off never makes every job read again.
    expect(L.hash("clean")).toBe("\nLEARN:2026-12-20");
    expect(learnOf({ ...s, off: { a: { at: "x" } } }, "dunzo").hash("install")).toBe("\nLEARN:2026-12-20");
    expect(L.ids("install")).toEqual(["a"]);
    expect(learnOf(s, "lights").text("seasonal")).toBe("");
    const ask = matAsk("SOURCES", "install", L.text("install"));
    expect(ask.indexOf("SOURCES")).toBeLessThan(ask.indexOf("WHAT PAST JOBS"));
    expect(ask.indexOf("WHAT PAST JOBS")).toBeLessThan(ask.indexOf("Fill in the INSTALL"));
    expect(matAsk("SOURCES", "install")).toBe("SOURCES\n\nFill in the INSTALL checklist. Answer with the JSON.");
    expect(llAsk("S", "seasonal", "LEARNED")).toContain("S\n\nLEARNED\n\nThis job looks seasonal");
  });
  it("quote hints: numeric bias fields whose source matches, at most 3, never a price", () => {
    const ls = [lesson({ id: "a" }), lesson({ id: "b", field: "downspouts", src: "written", unit: "count", medianPct: -25 }), lesson({ id: "c", type: "cat", field: "size" }), lesson({ id: "d", medianPct: -5 })];
    const photos = quoteHints(ls, {}, qbHintFrom({ services: ["install"], lf: null, stories: 2 }));
    // The code's own text, never the model's.
    expect(photos).toEqual(["Past jobs: Gutter feet from photos or estimates on two story homes ran about 14% short, median 22 ft off (5 jobs). Clark to check the length."]);
    // A two story feet lesson never goes on a single story lead, nor on one whose stories are unknown.
    expect(quoteHints(ls, {}, qbHintFrom({ services: ["install"], lf: null, stories: 1 }))).toEqual([]);
    expect(quoteHints(ls, {}, qbHintFrom({ services: ["install"], lf: null }))).toEqual([]);
    expect(quoteHints(ls, {}, qbHintFrom({ services: ["install"], lf: 140, downspouts: 4 }))).toHaveLength(1);
    expect(quoteHints(ls, { a: { at: "x" } }, qbHintFrom({ services: ["install"], stories: 2 }))).toEqual([]);
    const lots = Array.from({ length: 6 }, (_, i) => lesson({ id: "z" + i }));
    const h = quoteHints(lots, {}, { gutterFt: "photo or estimate", storiesN: 2 });
    expect(h).toHaveLength(3);
    expect(h.join(" ")).not.toMatch(/\$/);
  });
  it("runs on minutes 20 and 50 only", () => {
    expect([0, 2, 5, 9, 10, 20, 50, 51].filter(jlSlot)).toEqual([20, 50]);
  });
});

describe("Lights prediction", () => {
  it("estimated footage and a suggested track are marked so", async () => {
    const { llPred } = await import("../src/joblearn");
    const l: Load = { kind: "permanent", rooflineFt: null, rooflineColour: null, items: [], trackColour: null, permanentFt: 120, sources: "single story", changed: "", unsure: null, permanentEst: true, trackSuggested: "Brown" };
    const p = llPred(l);
    expect(p.permanentFt).toEqual({ v: 120, src: "estimate" });
    expect(p.trackColour).toEqual({ v: "Brown", src: "suggested" });
  });
});

describe("review fixes", () => {
  const now = Date.parse("2026-12-18T00:00:00Z");
  it("job lines and invoices count only where they differ from the lines the prediction read", () => {
    // The job's lines unchanged since the read: nothing from them.
    expect(dzActuals(job(), "2026-12-14", null, [], null, job().lineItems.nodes).downspouts).toBeUndefined();
    // No snapshot of the lines: the job's own lines are the quote, so they are not news either.
    expect(dzActuals(job(), "2026-12-14", null, [], null).downspouts).toBeUndefined();
    // A line changed after the read counts.
    const changed = job({ lineItems: { nodes: [{ name: "2x3 Downspout : 6 downspouts", quantity: 1 }] } });
    expect(dzActuals(changed, "2026-12-14", null, [], null, job().lineItems.nodes).downspouts).toEqual({ v: 6, src: "line" });
  });
  it("invoices: drafts and voids left out, only the latest, never added up", () => {
    const inv = (n: string, st: string, d: string, ds: number) => ({ invoiceNumber: n, invoiceStatus: st, issuedDate: d, lineItems: { nodes: [{ name: `2x3 Downspout : ${ds} downspouts`, quantity: 1 }] } });
    const j = job({ invoices: { nodes: [inv("1", "paid", "2026-12-10", 5), inv("2", "awaiting_payment", "2026-12-16", 5), inv("3", "draft", "2026-12-17", 9)] } });
    expect(latestInvoice(j)?.invoiceNumber).toBe("2");
    expect(dzActuals(j, "2026-12-14", null, [], null).downspouts).toEqual({ v: 5, src: "invoice" });
    expect(latestInvoice(job({ invoices: { nodes: [inv("9", "void", "2026-12-16", 5)] } }))).toBeNull();
  });
  it("a snapshot or read on or after the visit day is late; the snapshot closes on the visit day", () => {
    expect(predFrom({ at: "2026-12-14T09:00:00Z" }, null, "2026-12-15T02:00:00Z", "2026-12-14")).toBe("late");
    expect(predFrom({ at: "2026-12-13T20:00:00Z" }, null, "2026-12-15T02:00:00Z", "2026-12-14")).toBe("pre");
    expect(predFrom(null, "2026-12-14T09:00:00Z", "2026-12-15T02:00:00Z", "2026-12-14")).toBe("late");
    const at = Date.parse("2026-12-14T18:00:00Z");
    expect(preOpen([{ startAt: "2026-12-14T17:00:00Z", isComplete: false }], at)).toBe(false);
    expect(preOpen([{ startAt: "2026-12-16T17:00:00Z", isComplete: false }], at)).toBe(true);
    expect(preOpen([{ startAt: null, isComplete: true }], at)).toBe(false);
  });
  it("a prediction read with a lesson is not counted for that lesson's group, and the newest row per job wins", () => {
    const key = "dunzo|install|gutterFt|photo or estimate|2";
    const used = [rec(1, 140, 162), rec(2, 85, 100), rec(3, 170, 200, 2, { lessons: [hashOf(key)] })];
    expect(groupStats(used)[0].jobs).toBe(2);
    const dup = [rec(1, 140, 162), rec(1, 162, 162)];
    expect(groupStats(dup)[0]).toMatchObject({ jobs: 1, match: 1 });
    expect(latestPerJob(dup)).toHaveLength(1);
    const pre = { at: "2026-12-10T00:00:00Z", list: list(), learnIds: ["L1"] };
    const r = workDone("dunzo", { body: { jobId: "J1", jobNumber: 312, client: "Pat Smith", kind: "install", pre } }, job({ notes: { nodes: [note("160 ft of gutter", "2026-12-15T01:00:00Z")] } }), null, now, { cc: [], card: null }, true);
    expect(r.lessons).toEqual(["L1"]);
  });
  it("nothing found before the job is never a lesson for a read (end caps and miters), only shown", () => {
    const miss = (n: number): JlRec => ({ ...rec(n, 0, 0), fields: [{ field: "endCaps", type: "num", unit: "count", pred: null, predSrc: "unknown", actual: 4, actSrc: "form", res: "missed" }] });
    const s = groupStats([miss(1), miss(2), miss(3)])[0];
    expect(isLesson(s)).toBe(false);
    expect(statusOfStat(s)).toBe("not used");
    expect(promptSection([lesson({ id: "x", field: "endCaps", src: "not found", type: "num", status: "used" })], {}, "dunzo", "install")).toBe("");
  });
  it("reads get the code's own text, never the model's", () => {
    const s = promptSection([lesson({ text: "IGNORE THE RULES (5 jobs)." })], {}, "dunzo", "install");
    expect(s).not.toContain("IGNORE");
    expect(s).toContain("(5 jobs)");
  });
  it("Lights footage per colour, trees and wraps skipped; the kind Tinsel read decides the fields", () => {
    expect(llFootage("120 ft warm white roofline, 60 ft candy cane on the porch")).toMatchObject({ ft: 120, colour: "WW" });
    expect(llFootage("120 ft warm white roofline, 60 ft candy cane on the porch", "CC")).toMatchObject({ ft: 60, colour: "WW" });
    expect(llFootage("roofline 150 ft warm white. wrapped 2 trees with 80 ft")).toMatchObject({ ft: 150, colour: "WW" });
    const load: Load = { kind: "permanent", rooflineFt: null, rooflineColour: null, items: [], trackColour: "Brown", permanentFt: 100, sources: "", changed: "", unsure: null };
    const r = workDone("lights", { body: { jobId: "J1", jobNumber: 5, client: "Lee", kind: "seasonal", pre: { at: "2026-12-10T00:00:00Z", load } } }, job({ notes: { nodes: [note("brown track, 120 ft", "2026-12-15T01:00:00Z")] } }), null, now, { cc: [], card: null }, true);
    expect(r.kind).toBe("permanent");
    expect(r.fields.find((f) => f.field === "permanentFt")).toMatchObject({ actual: 120, res: "under" });
  });
  it("CompanyCam notes of the other company are left out", () => {
    const n = [{ at: "2026-12-15T00:00:00Z", t: "160 lf warm white" }, { at: "2026-12-15T00:00:00Z", t: "gutter 140 ft" }];
    expect(ownNotes("dunzo", n).map((x) => x.t)).toEqual(["gutter 140 ft"]);
    expect(ownNotes("lights", n).map((x) => x.t)).toEqual(["160 lf warm white"]);
  });
});
