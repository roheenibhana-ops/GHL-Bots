import { describe, expect, it } from "vitest";
import {
  BACKFILL_LIST_MAX, ROUND_ANY, blockOf, bookedBeforeLive, downspoutStyleIn, keyFields, kindOf, needsAsk, normDownspout, nothingToBring,
  parseChecklist, samBackfillText, samFirst, samMessage, samPlan, statusOf, withDefaults, writtenFacts, writtenOf, type JJob, type MatRec, type WText,
} from "../src/materials";

const f = (v: unknown, src = "clark") => ({ v, src });
const raw = (o: Record<string, unknown>) => JSON.stringify(o);

describe("a written value beats a default (owner, 2026-12-11)", () => {
  it("job 320: a note saying round downspouts is never shown as 2x3 (default)", () => {
    const w = writtenFacts([{ text: "Two story, 135 ft. 4 round downspouts, remove existing gutters and haul away", src: "clark" }]);
    expect(w.downspoutSize).toEqual({ v: ROUND_ANY, src: "clark" });
    // The model missed it (null): the written style wins over the 2x3 default for 5" gutters.
    const c = parseChecklist(raw({ work: f(["replacement", "downspouts"], "quote"), size: f(5, "quote"), downspouts: f(4), gutterColour: f("tan", "photo") }), "install", w)!;
    expect(c.downspoutSize).toEqual({ v: ROUND_ANY, src: "clark" });
    expect(blockOf(c)).toContain("Downspouts 4 x round (size ?)");
    expect(blockOf(c)).not.toContain("2x3");
    expect(keyFields(c)).toContain("4 x round (size ?)");
  });
  it("keeps a written round size, and reads 2 or 3 inch round", () => {
    expect(downspoutStyleIn("Customer wants 2-inch round downspouts quantity 11")).toBe('2" round');
    expect(downspoutStyleIn('3" round downspouts in white')).toBe('3" round');
    expect(downspoutStyleIn("3 round downspouts")).toBe(ROUND_ANY);
    expect(downspoutStyleIn("2x3 Downspout : 5 downspouts")).toBe("2x3");
    expect(downspoutStyleIn("8 downspouts, 5 on second floor")).toBeNull();
    expect(normDownspout("round")).toBe(ROUND_ANY);
    expect(normDownspout("2 inch round")).toBe('2" round');
  });
  it("puts right a list saved with the default before (re-applied on every check)", () => {
    const old = parseChecklist(raw({ work: f(["replacement"], "quote"), size: f(5, "quote"), downspouts: f(4) }), "install")!;
    expect(old.downspoutSize).toEqual({ v: "2x3", src: "default" });
    const fixed = withDefaults(old, writtenFacts([{ text: "4 round downspouts", src: "clark" }]));
    expect(fixed.downspoutSize).toEqual({ v: ROUND_ANY, src: "clark" });
    // And again is the same.
    expect(withDefaults(fixed, writtenFacts([{ text: "4 round downspouts", src: "clark" }]))).toEqual(fixed);
  });
  it("a value the model read from writing is kept", () => {
    const c = parseChecklist(raw({ work: f(["replacement"], "quote"), size: f(5, "quote"), downspoutSize: f("3x4", "clark") }), "install", writtenFacts([{ text: "round downspouts", src: "customer" }]))!;
    expect(c.downspoutSize).toEqual({ v: "3x4", src: "clark" });
  });
  it("downspout colour written beats the gutter colour default; a written gutter colour beats a photo read", () => {
    const w = writtenFacts([{ text: '7" fascia / gutter = beaver brown / downspouts = Eggshell', src: "clark" }]);
    expect(w.downspoutColour).toEqual({ v: "Eggshell", src: "clark" });
    expect(w.gutterColour).toEqual({ v: "Beaver Brown", src: "clark" });
    const c = parseChecklist(raw({ work: f(["replacement"], "quote"), size: f(7, "quote"), gutterColour: f("brown", "photo") }), "install", w)!;
    expect(c.gutterColour).toEqual({ v: "Beaver Brown", src: "clark" });
    expect(c.downspoutColour).toEqual({ v: "Eggshell", src: "clark" });
    expect(writtenFacts([{ text: "Customer wants white downspouts", src: "customer" }]).downspoutColour?.v).toBe("White");
    expect(writtenFacts([{ text: '7" Seamless Gutter Installation: Musket Brown color', src: "quote" }]).gutterColour).toEqual({ v: "Musket Brown", src: "quote" });
    expect(writtenFacts([{ text: "Standard gutter clean", src: "quote" }]).gutterColour).toBeUndefined();
  });
  it("tear off written beats the replacement default", () => {
    expect(writtenFacts([{ text: "No tear off, keep the existing gutters on the back", src: "clark" }]).tearOff?.v).toBe("no");
    expect(writtenFacts([{ text: "Partial tear off: one side only", src: "clark" }]).tearOff?.v).toBe("partial");
    expect(writtenFacts([{ text: "7\" Seamless Gutter Replacement W/ Gutter Removal", src: "quote" }]).tearOff).toEqual({ v: "yes", src: "quote" });
    const c = parseChecklist(raw({ work: f(["replacement"], "quote"), size: f(5, "quote") }), "install", writtenFacts([{ text: "no tear off needed", src: "clark" }]))!;
    expect(c.tearOff).toEqual({ v: "no", src: "clark" });
    expect(parseChecklist(raw({ work: f(["replacement"], "quote") }), "install")!.tearOff).toEqual({ v: "yes", src: "default" });
  });
  it("gutter size written fills the size, and the downspout default follows it", () => {
    const w = writtenFacts([{ text: "Single-story home, 140 ft of OG gutters, 5 in.", src: "clark" }]);
    expect(w.size).toEqual({ v: 5, src: "clark" });
    const c = parseChecklist(raw({ work: f(["new install"], "quote") }), "install", w)!;
    expect(c.size).toEqual({ v: 5, src: "clark" });
    expect(c.downspoutSize).toEqual({ v: "2x3", src: "default" });
    expect(writtenFacts([{ text: '7" Seamless Gutter Installation', src: "quote" }]).size?.v).toBe(7);
  });
  it("a thorough clean written by Clark or bought beats the standard default, an option offered does not", () => {
    expect(parseChecklist(raw({}), "clean", writtenFacts([{ text: "Thorough hand clean", src: "quote" }]))!.clean).toEqual({ v: "thorough", src: "quote" });
    expect(parseChecklist(raw({}), "clean", writtenFacts([{ text: "Thorough hand clean offered as an option, not bought", src: "clark" }]))!.clean).toEqual({ v: "standard", src: "default" });
    expect(parseChecklist(raw({}), "clean", writtenFacts([{ text: "can you do a thorough clean?", src: "customer" }]))!.clean.v).toBe("standard");
    expect(parseChecklist(raw({ clean: f("standard", "estimate") }), "clean")!.clean.v).toBe("standard");
  });
  it("reads only the right writing from a job, later and more authoritative last", () => {
    const j = {
      id: "j", jobNumber: 320, title: "Gutter Installation", instructions: "Downspouts 3x4\n\nMaterials (app):\nDownspouts 4 x 2x3 (default)", jobStatus: "upcoming", total: 1, createdAt: "2026-11-01T00:00:00Z",
      client: { id: "c", name: "A B", firstName: "A", phones: [], notes: { nodes: [] } }, property: null,
      lineItems: { nodes: [{ name: "5\" Seamless Gutter Replacement W/ Gutter Removal", description: "3x4 round boilerplate", quantity: 1 }] },
      notes: { nodes: [{ message: "4 round downspouts", createdAt: "2026-11-02T00:00:00Z" }, { message: "How the price book priced it: 2x3 downspouts", createdAt: "2026-11-03T00:00:00Z" }] },
      quote: { id: "q", quoteNumber: "1", title: null, transitionedAt: null, lineItems: { nodes: [{ name: "3x4 Downspout option", description: null, quantity: 1 }] }, notes: { nodes: [] } },
      visits: { nodes: [] },
    } as unknown as JJob;
    const { texts } = writtenOf(j, ["2026-11-01 CUSTOMER: we have white downspouts", "2026-11-01 US: thanks"]);
    expect(texts.map((t: WText) => t.src)).toEqual(["customer", "clark", "quote", "clark"]);
    expect(texts.some((t) => /price book|Materials \(app\)|boilerplate|option/.test(t.text))).toBe(false);
    // Clark's job instructions come last and win: 3x4.
    expect(writtenFacts(texts).downspoutSize).toEqual({ v: "3x4", src: "clark" });
  });
});

describe("job kind (owner, 2026-12-11)", () => {
  it("a roof wash only job is left out, whatever its title", () => {
    expect(kindOf(["Roof Soft Wash Cleaning"], "Gutter Cleaning Service Plans")).toBeNull();
    expect(kindOf(["One-Time Solar Panel Cleaning"], "Gutter cleaning")).toBeNull();
  });
  it("filters or small parts with no gutter clean line make a parts job, not a clean", () => {
    expect(kindOf(["Clog Hog Downspout Filter", "Roof tile replacement"], "Home checkup options")).toBe("parts");
    expect(kindOf(["Downspout Filter x 5"])).toBe("parts");
    expect(kindOf(["Downspout extension", "Elbow"])).toBe("parts");
    expect(kindOf(["One-Time Gutter Cleaning", "Clog Hog Downspout Filter"])).toBe("clean");
    expect(kindOf(["Gutter Cleaning - One time", "Roof Soft Wash Cleaning"])).toBe("clean");
  });
  it("a parts job lists the parts and the filters, asks nothing and is never 'Clean standard'", () => {
    const w = writtenFacts([], [{ name: "Clog Hog Downspout Filter", quantity: 6 }, { name: "Roof tile replacement", quantity: 1 }]);
    expect(w.filters).toEqual({ v: 6, src: "quote" });
    const c = parseChecklist(raw({ stories: f(1) }), "parts", w)!;
    const b = blockOf(c)!;
    expect(b).toContain("Parts job (no gutter clean)");
    expect(b).toContain("Filters to bring 6");
    expect(b).toContain("Parts: Roof tile replacement");
    expect(b).not.toMatch(/Clean standard|Guards on/);
    expect(c.clean.v).toBeNull();
    expect(needsAsk(c)).toBeNull();
    expect(nothingToBring(c)).toBe(false);
    expect(keyFields(c)).toBe("parts: Roof tile replacement, filters 6");
    expect(writtenFacts([], [{ name: "Downspout Filter x 5", quantity: 1 }]).filters?.v).toBe(5);
  });
});

describe("customer questions only after go live (owner, 2026-12-11)", () => {
  const live = "2026-12-12T01:00:00Z";
  it("jobs made before the go live time, or with no go live yet, never get a question", () => {
    expect(bookedBeforeLive("2026-12-01T00:00:00Z", live)).toBe(true);
    expect(bookedBeforeLive("2026-12-13T00:00:00Z", null)).toBe(true);
    expect(bookedBeforeLive("2026-12-13T00:00:00Z", live)).toBe(false);
    expect(bookedBeforeLive(live, live)).toBe(false);
  });
  it("the page says why", () => {
    const list = parseChecklist(raw({ downspouts: f(6) }), "clean")!;
    const r: MatRec = { jobId: "j", jobNumber: 1, client: "A B", last: "B", first: "A", phone: null, list, block: blockOf(list), open: true, noAsk: "booked before go live" };
    expect(statusOf(r, "approve")).toContain("no question: booked before go live");
    expect(statusOf({ ...r, noAsk: null }, "preview")).toContain("missing");
  });
});

describe("Sam's first text after going live (owner, 2026-12-11)", () => {
  const items = (n: number) => Array.from({ length: n }, (_, i) => ({ n: 300 + i, last: `L${i}`, updated: false, bring: true }));
  it("more than 5 on the first day: one line", () => {
    expect(BACKFILL_LIST_MAX).toBe(5);
    expect(samMessage("Samuel Wooten", items(40), true)).toBe("Samuel, material checklists are now on all 40 open Dunzo jobs in Jobber. From tomorrow you will only get the new ones.");
    expect(samBackfillText("Samuel Wooten", 6)).not.toMatch(/[–—-]/);
  });
  it("5 or fewer, or not the first text: the usual list", () => {
    expect(samMessage("Samuel", items(5), true)).toContain("#300 L0");
    expect(samMessage("Samuel", items(40), false)).toContain("and 25 more");
    expect(samMessage("Samuel", [], true)).toBeNull();
  });
  it("the first text is the first one sent in approve or live", () => {
    expect(samFirst({})).toBe(true);
    expect(samFirst({ log: [{ mode: "preview", status: "would text" }, { mode: "approve", status: "failed" }] })).toBe(true);
    expect(samFirst({ log: [{ mode: "approve", status: "sent" }] })).toBe(false);
    expect(samFirst({ told: { j1: "x" } })).toBe(false);
  });
});

describe("review fixes (2026-12-11)", () => {
  it("install and repair lines that name a small part stay installs", () => {
    expect(kindOf(["Gutter replacement with new end caps and miters"])).toBe("install");
    expect(kindOf(["Gutter repair - reseal leaking seams"])).toBe("install");
    expect(kindOf(["Downspout installation 2x3 with elbows"])).toBe("install");
    expect(kindOf(["Downspout extension", "Elbow"])).toBe("parts");
  });
  it("negated tear off or thorough, and light colours, are not written values", () => {
    expect(writtenFacts([{ text: "No need to tear off, keep it simple", src: "clark" }]).tearOff?.v).toBe("no");
    expect(writtenFacts([{ text: "Customer declined the thorough clean", src: "clark" }]).clean).toBeUndefined();
    expect(writtenFacts([{ text: "No thorough clean this time", src: "quote" }]).clean).toBeUndefined();
    expect(writtenFacts([{ text: "Thorough hand clean", src: "quote" }]).clean?.v).toBe("thorough");
    expect(writtenFacts([{ text: "warm white color lights on the roofline", src: "customer" }]).gutterColour).toBeUndefined();
    expect(writtenFacts([{ text: "Remove existing gutters and haul away", src: "clark" }]).tearOff?.v).toBe("yes");
  });
  it("filter count is never read from the downspout size in the name", () => {
    expect(writtenFacts([], [{ name: "Clog Hog Downspout Filter 3x4", quantity: 2 }]).filters?.v).toBe(2);
    expect(writtenFacts([], [{ name: "Clog Hog Downspout Filter 3x4", quantity: 2 }, { name: "Clog Hog Downspout Filter 3x4", quantity: 2 }]).filters?.v).toBe(4);
    expect(writtenFacts([], [{ name: "Clog Hog Downspout Filter 2x3", quantity: 1 }]).filters?.v).toBe(1);
    expect(writtenFacts([], [{ name: "Downspout Filter x 5", quantity: 1 }]).filters?.v).toBe(5);
  });
  it("Sam's backfill line counts every job with a checklist, written yet or not, and marks them all told", () => {
    const list = parseChecklist(raw({ downspouts: f(6), guardsOn: f(false), filters: f(6) }), "clean")!;
    const block = blockOf(list)!;
    const rec = (i: number, written: boolean): MatRec => ({ jobId: `j${i}`, jobNumber: 300 + i, client: `A L${i}`, last: `L${i}`, first: "A", phone: null, list, block, open: true,
      ...(written ? { written: { at: "x", block, visits: 1 } } : {}) });
    const recs = Array.from({ length: 40 }, (_, i) => rec(i, i < 6));
    const p = samPlan(recs, {}, "live", true, "Samuel Wooten");
    expect(p.text).toBe("Samuel, material checklists are now on all 40 open Dunzo jobs in Jobber. From tomorrow you will only get the new ones.");
    expect(Object.keys(p.keys)).toHaveLength(40);
    // The next day, the rest written with the same block: nothing new for Sam.
    const later = recs.map((r) => ({ ...r, written: { at: "y", block, visits: 1 } }));
    expect(samPlan(later, p.keys, "live", false, "Samuel").text).toBeNull();
    // Only 3 on the list: the usual list of what is written.
    expect(samPlan(recs.slice(0, 3), {}, "approve", true, "Samuel").text).toContain("Samuel");
  });
});
