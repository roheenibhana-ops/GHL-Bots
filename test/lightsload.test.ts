import { describe, it, expect } from "vitest";
import { rooflineBoughtOf, appLineOf, appLineEdited, sourcesText, visitOnDay, llSlot, type JJob, normColour, parseLoad, loadLine, withLoadLine, stripAppLine, tylerText, withExtra, tomorrowOf, askText, needsAsk, isLightsInstall, seasonStart, plural, pickJobs, hashOf, llAt, llExtra, llMode, LL_SYSTEM, MARKER, type Load, type Cand, type LlRec } from "../src/lightsload";
import { SHEET_ACCOUNTS } from "../src/crewsheet";
import { validSetting } from "../src/settings";
import type { Env } from "../src/types";

const L = (o: Partial<Load> = {}): Load => ({ kind: "seasonal", rooflineFt: null, rooflineColour: null, items: [], trackColour: null, permanentFt: null, sources: "", changed: "", unsure: null, ...o });

describe("Lights load", () => {
  it("colours are normalised to codes, and nothing is guessed", () => {
    expect(normColour("Warm White")).toBe("WW");
    expect(normColour("ww")).toBe("WW");
    expect(normColour("Candy Cane")).toBe("CC");
    expect(normColour("red and white")).toBe("CC");
    expect(normColour("Red & White")).toBe("CC");
    expect(normColour("multicolor")).toBe("MC");
    expect(normColour("Multi colour")).toBe("MC");
    expect(normColour("brown")).toBe("Brown");
    expect(normColour("Not specified")).toBeNull();
    expect(normColour("")).toBeNull();
    expect(normColour(null)).toBeNull();
  });

  it("the model's answer is checked: numbers in range, colours as codes", () => {
    const l = parseLoad('Here: {"kind":"seasonal","rooflineFt":"105","rooflineColour":"candy cane","items":[{"what":"36\\" wreath w/red bow","count":1,"colour":"warm white"},{"what":"pillar","count":2.5,"colour":null}],"trackColour":"x","permanentFt":9999,"sources":"quote note","changed":"","unsure":null}')!;
    expect(l.rooflineFt).toBe(105);
    expect(l.rooflineColour).toBe("CC");
    expect(l.items[0]).toEqual({ what: '36" wreath w/red bow', count: 1, colour: "WW" });
    expect(l.items[1].count).toBeNull();
    expect(l.trackColour).toBeNull();
    expect(parseLoad("no json here")).toBeNull();
    expect(parseLoad('{"rooflineFt": 99999}')!.rooflineFt).toBeNull();
    const p = parseLoad('{"kind":"seasonal","permanentFt":120,"trackColour":"brown"}', "permanent")!;
    expect(p.kind).toBe("permanent");
    expect(p.permanentFt).toBe(120);
    expect(p.trackColour).toBe("Brown");
  });

  it("builds the line in Clark's style", () => {
    expect(loadLine(L({ rooflineFt: 105, rooflineColour: "CC", items: [{ what: '36" wreath w/red bow', count: 1, colour: "WW" }, { what: "pillar", count: 2, colour: "WW" }] })))
      .toBe('Load (app): Roofline approx 105 ft = CC / 1 36" wreath w/red bow = WW / 2 pillars = WW');
    expect(loadLine(L({ kind: "permanent", permanentFt: 120, trackColour: "Brown" }))).toBe("Load (app): Permanent approx 120 ft, Brown track");
    expect(loadLine(L({ rooflineFt: 90 }))).toBe("Load (app): Roofline approx 90 ft (colour not known yet)");
    expect(loadLine(L())).toBeNull();
    expect(loadLine(null)).toBeNull();
    expect(plural('36" wreath w/red bow')).toBe('36" wreaths w/red bow');
    expect(plural("bush")).toBe("bushes");
    expect(plural("ground lighting C9")).toBe("ground lighting C9");
  });

  it("adds or replaces the app's line and never touches Clark's text", () => {
    const clark = 'Roofline + 1 tree trunk (approx. 10\' height) + railings + 1 36" wreath w/red bow = WW';
    const one = withLoadLine(clark, "Load (app): Roofline approx 90 ft = WW");
    expect(one).toBe(clark + "\nLoad (app): Roofline approx 90 ft = WW");
    const two = withLoadLine(one, "Load (app): Roofline approx 95 ft = WW");
    expect(two).toBe(clark + "\nLoad (app): Roofline approx 95 ft = WW");
    expect(two.startsWith(clark)).toBe(true);
    expect(stripAppLine(two)).toBe(clark);
    expect(withLoadLine(two, "Load (app): Roofline approx 95 ft = WW")).toBe(two); // same line: nothing changes, so nothing is written
    expect(withLoadLine("", "Load (app): Roofline = CC")).toBe("Load (app): Roofline = CC");
    expect(withLoadLine(null, "Load (app): Roofline = CC")).toBe("Load (app): Roofline = CC");
    expect(withLoadLine(clark, null)).toBe(clark); // nothing known: left alone, never deleted
    const multi = "Roofline = CC / 1 36\" wreath w/red bow /  2pillars WW\nGate code 1234";
    expect(stripAppLine(withLoadLine(multi, "Load (app): x"))).toBe(multi);
    expect(MARKER).toBe("Load (app): ");
  });

  it("wiggle room is added and rounded up to the next 10 ft", () => {
    expect(withExtra(1000, 10)).toBe(1100);
    expect(withExtra(1050, 10)).toBe(1160);
    expect(withExtra(605, 10)).toBe(670);
    expect(withExtra(600, 0)).toBe(600);
    expect(withExtra(601, 0)).toBe(610);
  });

  it("Tyler's text: footage per colour, extras, permanent jobs and what to check", () => {
    const t = tylerText("Tyler Pepper", "Sat Dec 12", [
      { jobNumber: 1001, first: "Ann", load: L({ rooflineFt: 600, rooflineColour: "WW", items: [{ what: '36" wreath w/red bow', count: 2, colour: null }] }) },
      { jobNumber: 1002, first: "Bo", load: L({ rooflineFt: 450, rooflineColour: "WW", items: [{ what: '36" wreath', count: 1, colour: null }, { what: "pillar", count: 2, colour: "WW" }] }) },
      { jobNumber: 1003, first: "Cy", load: L({ rooflineFt: 605, rooflineColour: "CC" }) },
      { jobNumber: 1310, first: "Di", load: L({ kind: "permanent", permanentFt: 120, trackColour: "Brown" }) },
      { jobNumber: 1061, first: "Mary", load: L({ rooflineFt: 90 }) },
      { jobNumber: 1062, first: "Ed", load: null },
    ], 10)!;
    expect(t).toBe("Tyler, load for tomorrow Sat Dec 12 (6 jobs): 1,160 ft warm white, 670 ft candy cane, 3 wreaths 36in, 2 pillars warm white. Permanent: job 1310 approx 120 ft, Brown track. Check: Mary, job 1061 (no colour yet, approx 90 ft); Ed, job 1062 (not read yet). Includes 10% extra.");
    expect(t).not.toMatch(/sq ft/);
    expect(tylerText("Tyler Pepper", "Sat Dec 12", [], 10)).toBeNull();
  });

  it("a permanent job with no track colour is listed to check", () => {
    const t = tylerText("Tyler Pepper", "Mon Dec 14", [{ jobNumber: 7, first: "", load: L({ kind: "permanent", permanentFt: 80 }) }], 10)!;
    expect(t).toContain("Permanent: job 7 approx 80 ft, track colour not known.");
    expect(t).toContain("Check: job 7 (no track colour yet).");
    expect(t).not.toContain("Includes");
  });

  it("tomorrow is the Pacific date, even when it is already the next day in UTC", () => {
    // 2026-12-11 at 7pm Pacific is 2026-12-12 03:00 UTC: tomorrow is still Saturday Dec 12.
    expect(tomorrowOf(Date.parse("2026-12-12T03:00:00Z"))).toEqual({ date: "2026-12-12", label: "Sat Dec 12" });
    expect(tomorrowOf(Date.parse("2026-12-31T20:00:00Z"))).toEqual({ date: "2027-01-01", label: "Fri Jan 1" });
  });

  it("the customer question has no hyphen or dash, no date, and is signed as the team", () => {
    for (const k of ["seasonal", "permanent"] as const) for (const f of ["Ann", ""]) {
      const q = askText(k, f);
      expect(q).not.toMatch(/[-–—]/);
      expect(q.endsWith("The Santa's Lights team")).toBe(true);
      expect(q).not.toMatch(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today|dec|jan)\b/i);
    }
    expect(askText("seasonal", "Ann")).toMatch(/warm white or candy cane/);
  });

  it("asks only when the colour is not known and a roofline was bought", () => {
    expect(needsAsk(L({ rooflineFt: 90 }), true)).toBe(true);
    expect(needsAsk(L({ rooflineFt: 90 }), false)).toBe(false);
    expect(needsAsk(L({ rooflineColour: "WW" }), true)).toBe(false);
    expect(needsAsk(L({ kind: "permanent", permanentFt: 100 }), false)).toBe(true);
    expect(needsAsk(L({ kind: "permanent", trackColour: "Brown" }), false)).toBe(false);
    expect(needsAsk(null, true)).toBe(false);
  });

  it("only install jobs, never takedowns, removals or service calls", () => {
    expect(isLightsInstall("Christmas Light Package", 900)).toBe(true);
    expect(isLightsInstall("Permanent Lighting - Minleon - Purchase", 5000)).toBe(true);
    expect(isLightsInstall("Removal", 0)).toBe(false);
    expect(isLightsInstall("Christmas Light Package take down", 0)).toBe(false);
    expect(isLightsInstall("Service call: lights out", 0)).toBe(false);
    expect(isLightsInstall("Gutter cleaning", 300)).toBe(false);
    expect(seasonStart("2026-12-11")).toBe("2026-09-01");
    expect(seasonStart("2027-01-05")).toBe("2026-09-01");
    expect(seasonStart("2027-09-05")).toBe("2027-09-01");
  });

  it("new jobs first, then tomorrow's, then the longest unchecked; recent ones wait", () => {
    const now = Date.parse("2026-12-11T20:00:00Z");
    const c = (id: string, dates: string[] = []): Cand => ({ id, n: Number(id.slice(1)), client: "", title: "Christmas Light Package", dates, unscheduled: !dates.length });
    const rec = (h: number): LlRec => ({ jobId: "", jobNumber: 0, client: "", first: "", phone: null, checkedAt: new Date(now - h * 3_600_000).toISOString() });
    const recs = new Map<string, LlRec>([["j2", rec(2.5)], ["j3", rec(5)], ["j4", rec(1)], ["j5", rec(4)]]);
    const out = pickJobs([c("j2", ["2026-12-12"]), c("j3"), c("j4", ["2026-12-12"]), c("j5"), c("j1")], recs, now, 4).map((x) => x.id);
    expect(out).toEqual(["j1", "j2", "j3", "j5"]);
  });

  it("the same sources hash the same, a change hashes differently", () => {
    expect(hashOf("a b c")).toBe(hashOf("a b c"));
    expect(hashOf("a b c")).not.toBe(hashOf("a b d"));
  });

  it("settings: defaults, ranges and validators", () => {
    const env = (o: Record<string, string>) => o as unknown as Env;
    expect(llMode(env({}))).toBe("preview");
    expect(llMode(env({ LIGHTS_LOAD: "live" }))).toBe("live");
    expect(llAt(env({}))).toBe(17 * 60);
    expect(llAt(env({ LIGHTS_LOAD_AT: "18:30" }))).toBe(18 * 60 + 30);
    expect(llAt(env({ LIGHTS_LOAD_AT: "21:00" }))).toBe(17 * 60);
    expect(llExtra(env({}))).toBe(10);
    expect(llExtra(env({ LIGHTS_LOAD_EXTRA: "0" }))).toBe(0);
    expect(llExtra(env({ LIGHTS_LOAD_EXTRA: "80" }))).toBe(10);
    expect(validSetting("LIGHTS_LOAD", "approve")).toBeNull();
    expect(validSetting("LIGHTS_LOAD", "on")).not.toBeNull();
    expect(validSetting("LIGHTS_LOAD_AT", "17:00")).toBeNull();
    expect(validSetting("LIGHTS_LOAD_AT", "21:00")).not.toBeNull();
    expect(validSetting("LIGHTS_LOAD_EXTRA", "10")).toBeNull();
    expect(validSetting("LIGHTS_LOAD_EXTRA", "51")).not.toBeNull();
  });

  it("the reader's prompt is long enough to cache, and the Lights crew sheet is gone", () => {
    expect(LL_SYSTEM.length).toBeGreaterThanOrEqual(2400);
    expect(SHEET_ACCOUNTS).toEqual(["dunzo"]);
  });

  it("a colour that was turned down does not count, and two colours are not guessed", () => {
    expect(normColour("customer chose candy cane lights, not warm white")).toBe("CC");
    expect(normColour("not warm white, candy cane")).toBe("CC");
    expect(normColour("warm white instead of candy cane")).toBe("WW");
    expect(normColour("warm white or candy cane")).toBeNull();
    expect(normColour("not warm white")).toBeNull();
  });

  it("roofline bought: roofline or full display, or a package that is not only extras", () => {
    expect(rooflineBoughtOf([{ name: "ROOFLINE + 2 trees", description: null }])).toBe(true);
    expect(rooflineBoughtOf([{ name: "FULL DISPLAY", description: "ground lighting" }])).toBe(true);
    expect(rooflineBoughtOf([{ name: "Christmas Light Package", description: null }])).toBe(true);
    expect(rooflineBoughtOf([])).toBe(true);
    expect(rooflineBoughtOf([{ name: "2 trees", description: null }, { name: '36" wreath', description: null }])).toBe(false);
  });

  it("a job that bought only extras is not listed as missing footage", () => {
    const t = tylerText("Tyler", "Sat Dec 12", [{ jobNumber: 5, first: "Ann", load: L({ items: [{ what: "tree", count: 2, colour: "WW" }] }), rooflineBought: false }], 10)!;
    expect(t).not.toContain("Check");
    expect(t).toContain("2 trees warm white");
  });

  it("Clark's change to the app's line is noticed and kept as his", () => {
    const line = "Load (app): Roofline approx 105 ft = CC";
    expect(appLineOf("Roofline = WW\n" + line)).toBe(line);
    expect(appLineOf("Roofline = WW")).toBeNull();
    expect(appLineEdited([line], "Clark\n" + line, [line, null, "x"])).toBeNull();
    expect(appLineEdited([], "Clark", [])).toBeNull();
    expect(appLineEdited([line], "Clark\nLoad (app): Roofline approx 105 ft = WW", [])).toContain("changed on the job");
    expect(appLineEdited([line], "Clark", [])).toContain("taken off");
    expect(appLineEdited([line], line, ["Load (app): Roofline = MC"])).toContain("on a visit");
    // an older line of the app's own on a visit that has not been rewritten yet is not Clark's
    expect(appLineEdited(["Load (app): Roofline approx 90 ft = CC", line], line, ["Load (app): Roofline approx 90 ft = CC"])).toBeNull();
    const j = { jobNumber: 1, title: "Christmas Light Package", instructions: "Roofline = WW\nLoad (app): Roofline approx 105 ft = WW", lineItems: { nodes: [] }, notes: { nodes: [] }, quote: null, client: null, visits: { nodes: [] } } as unknown as JJob;
    expect(sourcesText(j, [], "", "")).not.toContain("Load (app)");
    expect(sourcesText(j, [], "", "", true)).toContain("Load (app): Roofline approx 105 ft = WW");
  });

  it("a visit is on tomorrow when it starts or runs into it (Pacific)", () => {
    expect(visitOnDay({ startAt: "2026-12-12T16:00:00Z", endAt: "2026-12-12T18:00:00Z" }, "2026-12-12")).toBe(true);
    expect(visitOnDay({ startAt: "2026-12-11T16:00:00Z", endAt: "2026-12-12T22:00:00Z" }, "2026-12-12")).toBe(true);
    expect(visitOnDay({ startAt: "2026-12-13T07:30:00Z", endAt: null }, "2026-12-12")).toBe(true); // 11:30pm Pacific on the 12th
    expect(visitOnDay({ startAt: "2026-12-13T09:00:00Z", endAt: null }, "2026-12-12")).toBe(false);
    expect(visitOnDay({ startAt: null, endAt: null }, "2026-12-12")).toBe(false);
  });

  it("reads on odd minutes clear of the 1, 3 and 4 runs", () => {
    const on = Array.from({ length: 60 }, (_, m) => m).filter(llSlot);
    expect(on.length).toBe(12);
    for (const m of on) { expect(m % 2).toBe(1); expect([1, 3, 4]).not.toContain(m % 5); }
  });
});
