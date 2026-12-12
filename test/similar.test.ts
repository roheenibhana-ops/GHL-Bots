import { describe, expect, it, vi } from "vitest";

// Pure functions only: the database is faked so nothing leaves the test.
vi.mock("../src/db", () => ({ sb: async () => [], sbAll: async () => [] }));

import {
  addPage, agree, emptyStore, fieldsForFacts, fieldsForList, histFromLines, histFromRecs, histOf, histStats, loadWithSimilar, mergeHist, normStreet, pool,
  probeOfFacts, probeOfList, simChecks, simOf, simHints, simMode, simSlot, splitAddress, stick, suggest, withSimilar, zipOf, SIM_MIN,
  type HarvestJob, type HistJob, type Probe, type SimFields, type Sugg,
} from "../src/similar";
import { blockCore, blockOf, jobberBlock, needsAsk, parseChecklist, samItems, withDefaults, type Checklist, type MatRec } from "../src/materials";
import { loadLine, tylerParts, type Load, type LlRec } from "../src/lightsload";
import { dzCard, dzTotals, hasLoose, llCard, llTotals } from "../src/loadboard";
import { matCardHtml, tagWords } from "../src/matcard";
import { MIN_JOBS, type JlRec } from "../src/joblearn";
import { buildDraft, draftEmail, teamNote, type QbLead } from "../src/quotebot";
import type { Env } from "../src/types";

const TODAY = "2026-12-12";
const f = (v: unknown, src = "clark") => ({ v, src });
const clean = (o: Record<string, unknown> = {}) => withDefaults(parseChecklist(JSON.stringify({ guardsOn: f(false, "customer"), stories: f(2, "quote"), sources: "y", unsure: null, ...o }), "clean")!);
const install = (o: Record<string, unknown> = {}) => withDefaults(parseChecklist(JSON.stringify({
  work: f(["replacement"], "quote"), size: f(5, "quote"), gutterColour: f("White"), stories: f(1, "quote"), homeSqft: f(1800, "quote"), sources: "x", unsure: null, ...o,
}), "install")!);
const hj = (o: Partial<HistJob> = {}): HistJob => ({
  id: "j" + Math.random().toString(36).slice(2), n: 1, co: "dunzo", kind: "clean", done: "2026-06-01T00:00:00Z", street: "haack way", zip: "95758", city: "elk grove",
  stories: 2, sqft: 2400, guardsOn: false, downspouts: 6, filters: 6, gutterFt: null, guardFt: null, roofFt: null, permFt: null, src: { downspouts: "line" }, ...o,
});
const probe = (o: Partial<Probe> = {}): Probe => ({ co: "dunzo", kind: "clean", jobId: "me", street: "4011 Haack Way", zip: "95758", city: "Elk Grove", stories: 2, sqft: 2400, gutterFt: null, guardsOn: false, ...o });
const sugg = (v: number, o: Partial<Sugg> = {}): Sugg => ({ v, n: 4, lo: v - 1, hi: v + 1, tier: "zip", at: TODAY, ...o });

describe("addresses", () => {
  it("normalises the street: no house number, no unit, one suffix spelling", () => {
    expect(normStreet("4007 Haack Way, Unit 2")).toBe("haack way");
    expect(normStreet("12 Oak Street")).toBe(normStreet("98 oak st."));
    expect(normStreet("55 Main Avenue #4")).toBe("main ave");
  });
  it("reads 5 digit ZIPs and splits a full address", () => {
    expect(zipOf("95758-1234")).toBe("95758");
    expect(zipOf("no zip")).toBe("");
    expect(splitAddress("4007 Haack Way, Unit 2, Elk Grove, CA 95758")).toEqual({ street: "haack way", city: "elk grove", zip: "95758" });
  });
});

describe("history from finished Jobber jobs' final lines", () => {
  const job = (lines: { name: string; quantity?: number; description?: string }[], o: Partial<HarvestJob> = {}): HarvestJob => ({
    id: "J1", jobNumber: 100, title: "Gutter cleaning", completedAt: "2026-05-01T20:00:00Z", client: { name: "Ann Lee" }, property: { address: { street1: "1 Oak St", city: "Folsom", postalCode: "95630" } },
    lineItems: { nodes: lines.map((l) => ({ description: null, quantity: 1, ...l })) }, ...o,
  });
  it("gives stories and size from the cleaning line, and downspouts from Clog Hog filters with no guards", () => {
    const h = histFromLines(job([{ name: "Gutter cleaning, 2 story", quantity: 2400 }, { name: "Clog Hog downspout filter", quantity: 6 }]), "dunzo")!;
    expect(h).toMatchObject({ kind: "clean", stories: 2, sqft: 2400, filters: 6, downspouts: 6, street: "oak st", zip: "95630", city: "folsom" });
    expect(h.src).toMatchObject({ stories: "line", sqft: "line", downspouts: "line" });
  });
  it("does not take filters as the downspout count when a guard line is on the job", () => {
    const h = histFromLines(job([{ name: "Gutter cleaning, 1 story", quantity: 1500 }, { name: "Gutter Guard - LeafBlaster Pro Micro-Mesh", quantity: 120 }, { name: "Clog Hog downspout filter", quantity: 4 }], { title: "Guards" }), "dunzo")!;
    expect(h.downspouts).toBeNull();
    expect(h.guardFt).toBe(120);
  });
  it("leaves out test jobs, unfinished jobs and other work", () => {
    expect(histFromLines(job([{ name: "Gutter cleaning, 2 story", quantity: 2400 }], { client: { name: "Vic Testing 1234" } }), "dunzo")).toBeNull();
    expect(histFromLines(job([{ name: "Gutter cleaning, 2 story", quantity: 2400 }], { completedAt: null }), "dunzo")).toBeNull();
    expect(histFromLines(job([{ name: "Roof Soft Wash Cleaning", quantity: 1 }], { title: "Roof wash" }), "dunzo")).toBeNull();
  });
  it("reads Lights footage from a footage line, and leaves takedowns out", () => {
    const h = histFromLines(job([{ name: "Roofline lights warm white (linear ft)", quantity: 140 }], { title: "Christmas lights install", total: 900 }), "lights")!;
    expect(h).toMatchObject({ kind: "seasonal", roofFt: 140 });
    const n = histFromLines(job([{ name: "Lights", quantity: 1 }, { name: "Front roofline 120 ft warm white", quantity: 1 }], { title: "Holiday lights", total: 700 }), "lights")!;
    expect(n.roofFt).toBe(120);
    expect(histFromLines(job([{ name: "Take down", quantity: 1 }], { title: "Christmas light takedown", total: 0 }), "lights")).toBeNull();
  });
  it("does not keep a job with no facts (the harvest moves by window and cursor, so it is never fetched again anyway)", () => {
    const s = emptyStore("dunzo");
    expect(addPage(s, [job([{ name: "Gutter cleaning", quantity: 1 }], { id: "J9" })], "dunzo")).toBe(0);
    expect("J9" in s.lines).toBe(false);
    expect(histOf(s)).toEqual([]);
  });
  it("never takes a $0 filter placeholder or a lone filter as the downspout count", () => {
    const zero = histFromLines(job([{ name: "Gutter cleaning, 2 story", quantity: 2400 }, { name: "Clog Hog downspout filter", quantity: 1, unitPrice: 0 } as never]), "dunzo")!;
    expect(zero.downspouts).toBeNull();
    expect(zero.filters).toBeNull();
    const one = histFromLines(job([{ name: "Gutter cleaning, 2 story", quantity: 2400 }, { name: "Clog Hog downspout filter", quantity: 1, unitPrice: 60 } as never]), "dunzo")!;
    expect(one.downspouts).toBeNull();
    expect(one.filters).toBe(1);
    const real = histFromLines(job([{ name: "Gutter cleaning, 2 story", quantity: 2400 }, { name: "Clog Hog downspout filter", quantity: 5, unitPrice: 60 } as never]), "dunzo")!;
    expect(real.downspouts).toBe(5);
  });
  it("leaves pathway, stake, fence and window runs out of Lights roofline footage", () => {
    const h = histFromLines(job([{ name: "Roofline lights warm white (linear ft)", quantity: 140 }, { name: "Pathway stake lights (ft)", quantity: 60 }, { name: "Fence line lights ft", quantity: 50 }, { name: "Window outline feet", quantity: 40 }], { title: "Christmas lights install", total: 900 }), "lights")!;
    expect(h.roofFt).toBe(140);
  });
});

describe("history from the app's own records, and which source wins", () => {
  const mat = (o: Partial<MatRec>): MatRec => ({ jobId: "M1", jobNumber: 5, client: "Bo Ray", last: "Ray", first: "Bo", phone: null, street: "3 Elm St", address: "3 Elm St, Folsom, CA 95630", open: false, pre: { at: "2026-11-01T00:00:00Z", list: install() }, ...o });
  it("takes Clark's form and team values from finished checklists, never photo, estimate or default values", () => {
    const list: Checklist = { ...install({ gutterFt: f(160, "estimate"), guardFt: f(90, "photo") }), downspouts: { v: 5, src: "clark_form" } };
    const [h] = histFromRecs([mat({ list })], [], []);
    expect(h).toMatchObject({ downspouts: 5, gutterFt: null, guardFt: null, stories: 1, sqft: 1800, zip: "95630", city: "folsom", street: "elm st" });
    expect(h.src.downspouts).toBe("form");
    // An open job is not history.
    expect(histFromRecs([mat({ list, open: true })], [], [])).toEqual([]);
    // A test job never is.
    expect(histFromRecs([mat({ list, client: "Test Client" })], [], [])).toEqual([]);
    // Off the open list with no snapshot (archived, cancelled, or dropped before any visit came) is not a finished job.
    expect(histFromRecs([mat({ list, pre: undefined })], [], [])).toEqual([]);
  });
  it("takes joblearn actuals over everything (rank), and keeps the other company apart", () => {
    const jl: JlRec = { company: "dunzo", jobId: "M1", jobNumber: 5, client: "Bo Ray", kind: "install", ctx: { stories: 1 }, status: "compared", checkedAt: "2026-11-01T00:00:00Z", final: true, looks: 1, sources: [], v: 1,
      fields: [{ field: "downspouts", type: "num", unit: "count", pred: 5, predSrc: "clark_form", actual: 7, actSrc: "line", res: "given" }] };
    const [h] = histFromRecs([mat({ list: install({ downspouts: f(5, "clark") }) })], [jl], []);
    expect(h.downspouts).toBe(7);
    expect(h.src.downspouts).toBe("jl");
    const ll: LlRec = { jobId: "L1", jobNumber: 9, client: "Cy Ho", first: "Cy", phone: null, street: "3 Elm St", zip: "95630", city: "Folsom", open: false,
      pre: { at: "2026-11-20T00:00:00Z", load: { kind: "seasonal", rooflineFt: 150, rooflineColour: "WW", items: [], trackColour: null, permanentFt: null, sources: "", changed: "", unsure: null } },
      load: { kind: "seasonal", rooflineFt: 150, rooflineColour: "WW", items: [], trackColour: null, permanentFt: null, sources: "written in a note, 2 story home", changed: "", unsure: null } };
    const hs = histFromRecs([], [], [ll]);
    expect(hs).toHaveLength(1);
    expect(hs[0]).toMatchObject({ co: "lights", roofFt: 150, stories: 2 });
    expect(hs[0].src.stories).toBe("line");
    expect(histFromRecs([], [], [{ ...ll, load: { ...ll.load!, rooflineEst: true } }])).toEqual([]);
  });
  it("takes joblearn stories only when the crew's side had them, never the prediction's", () => {
    const base: JlRec = { company: "dunzo", jobId: "M1", jobNumber: 5, client: "Bo Ray", kind: "install", ctx: { stories: 2 }, status: "compared", checkedAt: "2026-11-01T00:00:00Z", final: true, looks: 1, sources: [], v: 1,
      fields: [{ field: "downspouts", type: "num", unit: "count", pred: 5, predSrc: "photo", actual: 7, actSrc: "line", res: "under" }] };
    const m = mat({ list: install({ stories: f(null, "unknown") }) });
    expect(histFromRecs([m], [base], [])[0].stories).toBeNull();
    const [h] = histFromRecs([m], [{ ...base, ctx: { stories: 2, storiesAct: true } }], []);
    expect(h).toMatchObject({ stories: 2 });
    expect(h.src.stories).toBe("jl");
  });
  it("mergeHist: the stronger source wins per field; a field only one has is kept", () => {
    const a = hj({ id: "X", downspouts: 4, src: { downspouts: "line" }, gutterFt: null });
    const b = hj({ id: "X", downspouts: 6, src: { downspouts: "team", gutterFt: "line" }, gutterFt: 120 });
    const m = mergeHist(a, b);
    expect(m.downspouts).toBe(6);
    expect(m.src.downspouts).toBe("team");
    expect(m.gutterFt).toBe(120);
    expect(mergeHist(b, a).downspouts).toBe(6);
  });
});

describe("similar jobs and agreement", () => {
  it("falls back street, then ZIP, then city, needing 3 jobs in a tier, and never company wide", () => {
    const street = [1, 2, 3].map(() => hj());
    expect(pool(street, probe(), "downspouts")!.tier).toBe("street");
    const zip = [1, 2, 3].map(() => hj({ street: "other rd" }));
    expect(pool(zip, probe(), "downspouts")!.tier).toBe("zip");
    const city = [1, 2, 3].map(() => hj({ street: "other rd", zip: "95624" }));
    expect(pool(city, probe(), "downspouts")!.tier).toBe("city");
    expect(pool([1, 2, 3].map(() => hj({ street: "other rd", zip: "95624", city: "sacramento" })), probe(), "downspouts")).toBeNull();
    expect(pool(street.slice(0, 2), probe(), "downspouts")).toBeNull();
    expect(SIM_MIN).toBe(MIN_JOBS);
  });
  it("leaves out the other company, the job itself, other kinds, other stories and sizes off by more than 25 percent", () => {
    const base = [hj(), hj()];
    expect(pool([...base, hj({ co: "lights" })], probe(), "downspouts")).toBeNull();
    expect(pool([...base, hj({ id: "me" })], probe(), "downspouts")).toBeNull();
    expect(pool([...base, hj({ kind: "install" })], probe(), "downspouts")).toBeNull();
    expect(pool([...base, hj({ kind: "parts" })], probe(), "downspouts")).not.toBeNull();
    expect(pool([...base, hj({ stories: 1 })], probe(), "downspouts")).toBeNull();
    expect(pool([...base, hj({ sqft: 3200 })], probe(), "downspouts")).toBeNull();
    expect(pool([...base, hj({ sqft: 2900 })], probe(), "downspouts")).not.toBeNull();
  });
  it("needs 5 jobs for downspouts when this house's stories are not known, and feet only with stories and size", () => {
    const four = [1, 2, 3, 4].map(() => hj());
    expect(pool(four, probe({ stories: null }), "downspouts")).toBeNull();
    expect(pool([...four, hj()], probe({ stories: null }), "downspouts")).not.toBeNull();
    const feet = [1, 2, 3].map(() => hj({ kind: "install", gutterFt: 180 }));
    expect(pool(feet, probe({ kind: "install" }), "gutterFt")).not.toBeNull();
    expect(pool(feet, probe({ kind: "install", stories: null }), "gutterFt")).toBeNull();
    expect(pool(feet, probe({ kind: "install", sqft: null }), "gutterFt")).toBeNull();
  });
  it("agree: a tight set gives the median and spread; a wide spread or too few gives nothing", () => {
    expect(agree([5, 6, 6, 7], "count")).toEqual({ v: 6, lo: 5, hi: 7 });
    expect(agree([170, 180, 190], "ft")).toEqual({ v: 180, lo: 170, hi: 190 });
    expect(agree([3, 6, 9], "count")).toBeNull();
    expect(agree([2, 6, 6, 6, 6], "count")).toBeNull();
    expect(agree([6, 6], "count")).toBeNull();
  });
  it("suggest never gives end caps, miters, colours, size, guards on or stories", () => {
    const h = [1, 2, 3].map(() => hj());
    const s = suggest(h, probe(), ["downspouts", "endCapsLeft", "mitersInside", "gutterColour", "size", "guardsOn", "stories"] as never, TODAY);
    expect(Object.keys(s)).toEqual(["downspouts"]);
    expect(s.downspouts).toMatchObject({ v: 6, n: 3, tier: "street", at: TODAY });
  });
  it("which fields a checklist may get", () => {
    expect(fieldsForList(clean())).toEqual(["downspouts"]);
    expect(fieldsForList(install())).toEqual(["downspouts", "gutterFt"]);
    expect(fieldsForList(install({ work: f(["guards"], "quote") }))).toEqual(["downspouts", "guardFt"]);
  });
  it("the probe takes only written context, never a photo read", () => {
    const p = probeOfList({ jobId: "a", street: "1 Oak St", address: "1 Oak St, Folsom, CA 95630" }, clean({ stories: f(2, "photo") }));
    expect(p).toMatchObject({ stories: null, zip: "95630", city: "folsom", guardsOn: false });
  });
});

describe("churn: stick", () => {
  it("keeps the same day's value, keeps a small move, takes a big one", () => {
    const prev: SimFields = { downspouts: sugg(6, { at: "2026-12-11", n: 4 }), gutterFt: sugg(180, { at: "2026-12-11" }) };
    expect(stick({ downspouts: sugg(6) }, { downspouts: sugg(8) }, TODAY).downspouts!.v).toBe(6);
    const next = stick(prev, { downspouts: sugg(6, { n: 9 }), gutterFt: sugg(190) }, TODAY);
    // Same value and a small feet move: the old suggestion stays whole (its count too), so nothing changes.
    expect(next.downspouts).toEqual(prev.downspouts);
    expect(next.gutterFt).toEqual(prev.gutterFt);
    expect(stick(prev, { downspouts: sugg(8), gutterFt: sugg(220) }, TODAY)).toMatchObject({ downspouts: { v: 8 }, gutterFt: { v: 220 } });
    // A count that moves by 1 waits a day: it is taken only when it is still the new value on a later Pacific day.
    const d1 = stick(prev, { downspouts: sugg(7) }, TODAY);
    expect(d1.downspouts).toMatchObject({ v: 6, pend: { v: 7, since: TODAY } });
    expect(stick(d1, { downspouts: sugg(7, { at: TODAY }) }, TODAY).downspouts!.v).toBe(6);
    expect(stick(d1, { downspouts: sugg(7, { at: "2026-12-13" }) }, "2026-12-13").downspouts).toMatchObject({ v: 7, at: "2026-12-13" });
    // Back to the old value: the wait is dropped, so a 6, 7, 6, 7 history never flips it.
    const back = stick(d1, { downspouts: sugg(6, { at: "2026-12-13" }) }, "2026-12-13").downspouts!;
    expect(back.v).toBe(6);
    expect(back.pend).toBeUndefined();
    const again = stick({ downspouts: back }, { downspouts: sugg(7, { at: "2026-12-14" }) }, "2026-12-14").downspouts!;
    expect(again).toMatchObject({ v: 6, pend: { v: 7, since: "2026-12-14" } });
    // No longer qualifying drops it (after its day).
    expect(stick(prev, {}, TODAY)).toEqual({});
  });
});

describe("the overlay: only unknown fields, tagged", () => {
  const s: SimFields = { downspouts: sugg(4, { n: 5, lo: 3, hi: 5 }), gutterFt: sugg(180), guardFt: sugg(90) };
  it("fills only null fields and never overrides anything known", () => {
    const c = withSimilar(clean(), s)!;
    expect(c.downspouts).toMatchObject({ v: 4, src: "similar", n: 5, lo: 3, hi: 5 });
    for (const src of ["quote", "clark", "customer", "call", "team", "clark_form", "photo", "estimate", "default"]) {
      expect(withSimilar(clean({ downspouts: f(7, src) }), s)!.downspouts).toMatchObject({ v: 7 });
    }
    // A clean never takes gutter or guard feet.
    expect(withSimilar(clean(), s)!.gutterFt.v).toBeNull();
    // End caps and miters stay unknown (owner's rule).
    const i = withSimilar(install(), s)!;
    expect([i.endCapsLeft.v, i.endCapsRight.v, i.mitersInside.v, i.mitersOutside.v]).toEqual([null, null, null, null]);
    expect(i.gutterFt).toMatchObject({ v: 180, src: "similar" });
    expect(i.guardFt.v).toBeNull();
    expect(withSimilar(clean(), undefined)).toEqual(clean());
  });
  it("drops suggestions made for another checklist kind (a clean quoted again as an install)", () => {
    expect(simOf({ sim: s, simKind: "clean", list: install() })).toBeUndefined();
    expect(simOf({ sim: s, simKind: "clean", list: clean() })).toBe(s);
    expect(simOf({ sim: s, list: clean() })).toBe(s);
    expect(simOf(null)).toBeUndefined();
  });
  it("filters to bring follow a suggested count only when guards are known off", () => {
    expect(withSimilar(clean(), s)!.filters).toMatchObject({ v: 4, src: "similar" });
    expect(withSimilar(clean({ guardsOn: f(null, "unknown") }), s)!.filters.v).toBeNull();
    expect(withSimilar(clean({ guardsOn: f(true, "customer") }), s)!.filters.v).toBe(0);
    // "No guards" read off a photo is not known off: filters stay to check.
    expect(withSimilar(clean({ guardsOn: f(false, "photo") }), s)!.filters.src).not.toBe("similar");
  });
  it("keeps the must have question to the customer: needsAsk reads the raw list", () => {
    const raw = clean();
    expect(needsAsk(raw)).toEqual({ guards: false, downspouts: true });
    const shown = withSimilar(raw, s);
    expect(shown!.downspouts.v).toBe(4);
    // The app keeps and asks from the raw list; the overlay is display only.
    expect(needsAsk(raw)).toEqual({ guards: false, downspouts: true });
  });
  it("shows in the block as the owner wants it, and Jobber with a card link is unchanged", () => {
    const b = blockOf(withSimilar(clean(), s), "https://w.example/m/1/k")!;
    expect(b).toContain("Downspouts 4 (similar jobs, check)");
    expect(b).toContain("Filters to bring 4 (similar jobs, check)");
    expect(blockOf(withSimilar(install(), s))!).toContain("Gutter approx 180 ft + 20 (similar jobs, check)");
    expect(jobberBlock(b)).toBe(jobberBlock(blockOf(clean(), "https://w.example/m/1/k")));
    expect(b.split("\n").filter((l) => !l.startsWith("Checklist card:")).join("\n")).not.toMatch(/[–—-]/);
  });
  it("Sam's change key never sees a suggestion", () => {
    const list = clean();
    const r: MatRec = { jobId: "a", jobNumber: 1, client: "Ann Lee", last: "Lee", first: "Ann", phone: null, open: true, list, block: blockOf(list, "https://w.example/m/1/k") };
    const without = samItems([r], {}, "preview").keys;
    const withSim = samItems([{ ...r, sim: s }], {}, "preview").keys;
    expect(withSim).toEqual(without);
    expect(blockCore(r.block)).not.toContain("similar");
  });
  it("tags on the card and the board, with the job count and spread", () => {
    expect(tagWords({ src: "similar", n: 5 })).toBe("similar jobs (5), check");
    const html = matCardHtml({ jobId: "a", jobNumber: 1, client: "Ann Lee", last: "Lee", first: "Ann", phone: null, open: true, list: clean(), sim: s });
    expect(html).toContain("similar jobs (5), check");
    expect(html).toContain('title="Similar finished jobs had 3 to 5"');
    expect(html).toContain("Downspouts: count on site (similar jobs say about 4)");
    expect(html).toContain("t-similar");
    expect(matCardHtml({ jobId: "a", jobNumber: 1, client: "Ann Lee", last: "Lee", first: "Ann", phone: null, open: true, list: clean(), sim: s }, Date.now(), false)).not.toContain("similar jobs");
    const shown = withSimilar(clean(), s)!;
    const card = dzCard(shown)!;
    expect(card.chips.find((b) => /downspouts/.test(b.t))).toMatchObject({ src: "similar", tag: "similar jobs (5), check" });
    expect(card.check).toContain("Downspouts: count on site (similar jobs say about 4)");
    expect(hasLoose(shown)).toBe(true);
    expect(simChecks(shown)).toHaveLength(1);
    const t = dzTotals([withSimilar(install({ downspouts: f(null, "unknown") }), s)]);
    expect(t.gutter[0]).toMatchObject({ ft: 180, sim: true });
    expect(t.downspouts[0]).toMatchObject({ n: 4, sim: true });
  });
});

describe("Lights: footage from similar jobs", () => {
  const load = (o: Partial<Load> = {}): Load => ({ kind: "seasonal", rooflineFt: null, rooflineColour: "WW", items: [], trackColour: null, permanentFt: null, sources: "", changed: "", unsure: null, ...o });
  const s: SimFields = { rooflineFt: sugg(140, { n: 4, lo: 120, hi: 150 }), permanentFt: sugg(200) };
  it("fills unknown footage only, marked, in the Jobber line with no dashes", () => {
    const l = loadWithSimilar(load(), s)!;
    expect(l).toMatchObject({ rooflineFt: 140, rooflineEst: false, rooflineSim: { n: 4, lo: 120, hi: 150 } });
    const line = loadLine(l)!;
    expect(line).toBe("Load (app): Roofline approx 140 ft (similar jobs, check) = WW");
    expect(line).not.toMatch(/[–—]/);
    expect(loadWithSimilar(load({ rooflineFt: 90, rooflineEst: true }), s)!.rooflineFt).toBe(90);
    expect(loadLine(loadWithSimilar(load({ kind: "permanent", trackColour: "Brown" }), s))).toBe("Load (app): Permanent approx 200 ft (similar jobs, check), Brown track");
  });
  it("counts in Tyler's totals, marked (sim) and listed to check; the board flags it", () => {
    const parts = tylerParts("Tyler Ames", "Sun Dec 13", [{ jobNumber: 7, first: "Ann", load: loadWithSimilar(load(), s) }], 10)!;
    expect(parts.join(" ")).toContain("#7 Ann 140 ft WW (sim)");
    expect(parts.join(" ")).toContain("Check: Ann, job 7 (footage only from similar jobs)");
    const c = llCard(loadWithSimilar(load(), s))!;
    expect(c.sim).toEqual({ n: 4, lo: 120, hi: 150 });
    expect(c.check[0]).toContain("similar jobs say about 140 ft");
    expect(llTotals([{ load: loadWithSimilar(load(), s) }], 10).colours[0]).toMatchObject({ ft: 140, sim: true });
  });
});

describe("team lines for Quote draft and the card email", () => {
  const h = [1, 2, 3, 4].map((i) => hj({ street: "x rd", downspouts: [5, 6, 6, 7][i - 1], zip: "95630", city: "folsom" }));
  const facts = { services: ["cleaning" as const], street1: "9 Oak St", city: "Folsom", zip: "95630", stories: 2 as const, homeSqft: 2400 };
  it("names the place, the house, the value, the spread and the job count", () => {
    const lines = simHints(h, probeOfFacts(facts), fieldsForFacts(facts), TODAY);
    expect(lines).toEqual(["Similar finished cleans in 95630, 2 story, about 2,400 sq ft: downspouts 6 (5 to 7, 4 jobs). Check."]);
    expect(fieldsForFacts({ ...facts, downspouts: 4 })).toEqual([]);
    // A repair or downspouts only lead is neither a clean nor an install: no similar jobs line.
    expect(fieldsForFacts({ ...facts, services: ["repair"] })).toEqual([]);
    expect(fieldsForFacts({ ...facts, services: ["downspouts"] })).toEqual([]);
  });
  it("goes into the team note and Kristina's email only; the draft's lines and prices are unchanged", () => {
    const products = ["Gutter Cleaning - One time", "Downspout Filter"].map((name, i) => ({ id: "p" + i, name, description: null }));
    const a = buildDraft(facts, products, { pastJobs: 0, photos: 0 });
    const b = buildDraft(facts, products, { pastJobs: 0, photos: 0 });
    b.similar = simHints(h, probeOfFacts(facts), fieldsForFacts(facts), TODAY);
    expect(b.lines).toEqual(a.lines);
    expect(b.total).toBe(a.total);
    const lead: QbLead = { source: "web", contactId: "c1", phone: "+19165550100", name: "Ann Lee", leadAt: new Date().toISOString(), status: "waiting", facts, photos: [], missing: [], asks: 0, log: [] } as unknown as QbLead;
    expect(teamNote(lead, b, [])).toContain("Similar finished jobs (a suggestion, check):\n- Similar finished cleans in 95630");
    expect(teamNote(lead, a, [])).not.toContain("Similar finished");
    expect(draftEmail("Ann Lee", { quoteNumber: "1", total: b.total, options: 0, link: null }, b).lines.join("\n")).toContain("downspouts 6 (5 to 7, 4 jobs)");
    // The customer facts are not touched.
    expect(lead.facts).not.toHaveProperty("downspouts");
  });
});

describe("switch and slot", () => {
  it("SIMILAR_JOBS is on unless set off; the harvest runs on minute 30 only", () => {
    expect(simMode({} as Env)).toBe("on");
    expect(simMode({ SIMILAR_JOBS: "off" } as unknown as Env)).toBe("off");
    expect(simSlot(30)).toBe(true);
    expect(simSlot(20)).toBe(false);
    expect(histStats([hj(), hj({ downspouts: null, src: {} , gutterFt: 100 })])).toMatchObject({ jobs: 2, downspouts: 1, gutterFt: 1 });
  });
});

describe("the SIMILAR_JOBS setting", () => {
  it("is on by default, can be switched off, and only takes on or off", async () => {
    const S = await import("../src/settings");
    expect(S.effectiveValues({} as Env, {}).SIMILAR_JOBS).toBe("on");
    expect((S.mergeSettings({} as Env, { SIMILAR_JOBS: "off" }) as unknown as Record<string, string>).SIMILAR_JOBS).toBe("off");
    expect(S.validSetting("SIMILAR_JOBS", "maybe")).not.toBeNull();
    expect(S.SETTINGS.find((d) => d.key === "SIMILAR_JOBS")).toMatchObject({ type: "select", options: ["on", "off"] });
  });
});
