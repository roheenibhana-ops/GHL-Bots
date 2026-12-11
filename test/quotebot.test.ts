import { describe, expect, it } from "vitest";
import {
  actionedWhy, buildDraft, cardFromFacts, decideNext, depositRate, doneText, filterCount, fiveMinutesUp, leadSource, mergeFacts, needKey,
  nextAsk, nextStatus, parseObj, photosNeeded, pickDue, pingText, qbActs, qbBlocksReminder, qbMode, qbOwns, qbTakesLead, qbTextProblems,
  qbMayStep, qbAnswers, mergeInbound, leadOpp, qbSlot, holdText,
  quoteAttributes, quoteTitle, stillNeeded, teamNote, viewablePhoto, type QbFacts, type QbLead, type QbRow,
} from "../src/quotebot";
import { priceCard } from "../src/pricebook";
import type { Env } from "../src/types";

const P = (name: string, i: number) => ({ id: "p" + i, name, description: null });
const PRODUCTS = ["Gutter Cleaning - One time", "Gutter Guard - LeafBlaster Pro Micro-Mesh", "Gutter Guard - Heavy-Duty Lock-On", '5" Seamless Gutter Replacement', '7" Seamless Gutter Replacement', "2x3 Square Downspout", "3x4 Square Downspout", "Downspout Filter", "One-Time Solar Panel Cleaning", "Roof Soft Wash Cleaning", "Driveway Cleaning", "Walkway & Sidewalk Cleaning", "Patio Cleaning", "One-Time Exterior House Wash", "Fascia Board Replacement"].map(P);
const T0 = Date.parse("2026-12-11T18:00:00Z");
const lead = (p: Partial<QbLead> = {}): QbLead => ({ source: "web", contactId: "c1", phone: "+19165550100", name: "Ann Lee", leadAt: new Date(T0).toISOString(), status: "waiting", facts: {}, photos: [], missing: [], asks: 0, log: [], ...p });

describe("modes and gates", () => {
  it("defaults to preview and only acts in approve or live", () => {
    expect(qbMode({} as Env)).toBe("preview");
    expect(qbMode({ QUOTE_BOT: "live" } as unknown as Env)).toBe("live");
    expect(qbMode({ QUOTE_BOT: "banana" } as unknown as Env)).toBe("preview");
    expect(qbActs("preview")).toBe(false);
    expect(qbActs("approve")).toBe(true);
  });
  it("owns a lead only while it is gathering, and only in approve or live", () => {
    expect(qbOwns("live", "gathering")).toBe(true);
    expect(qbOwns("approve", "waiting")).toBe(true);
    expect(qbOwns("preview", "gathering")).toBe(false);
    expect(qbOwns("off", "gathering")).toBe(false);
    expect(qbOwns("live", "drafted")).toBe(false);
    expect(qbOwns("live", "team")).toBe(false);
  });
  it("the photo agent stands back only for Dunzo leads in approve or live", () => {
    expect(qbTakesLead("live", "dunzo", ["website"], false)).toBe(true);
    expect(qbTakesLead("approve", "dunzo", [], false)).toBe(true);
    expect(qbTakesLead("preview", "dunzo", [], false)).toBe(false);
    expect(qbTakesLead("off", "dunzo", [], false)).toBe(false);
    expect(qbTakesLead("live", "lights", [], false)).toBe(false);
    expect(qbTakesLead("live", "dunzo", [], true)).toBe(false);
    expect(qbTakesLead("live", "dunzo", ["AI-Visualizer"], false)).toBe(false);
  });
  it("photo reminders skip Dunzo leads the quote builder is gathering for, stop once drafted, and nothing changes in preview", () => {
    expect(qbBlocksReminder("live", "dunzo", "gathering")).toBe("skip");
    expect(qbBlocksReminder("approve", "dunzo", "waiting")).toBe("skip");
    expect(qbBlocksReminder("approve", "dunzo", "drafted")).toBe("stop");
    expect(qbBlocksReminder("live", "dunzo", "skipped")).toBeNull();
    expect(qbBlocksReminder("live", "dunzo", null)).toBeNull();
    expect(qbBlocksReminder("preview", "dunzo", "gathering")).toBeNull();
    expect(qbBlocksReminder("live", "lights", "gathering")).toBeNull();
  });
  it("a lead the team took over or that was handed to them is reminded as usual", () => {
    expect(qbBlocksReminder("live", "dunzo", "team")).toBeNull();
    expect(qbBlocksReminder("live", "dunzo", "handed")).toBeNull();
  });
  it("a lead worked in preview is never carried into approve or live, and preview leaves live leads alone", () => {
    const worked = lead({ status: "gathering", asks: 2, ranAs: "preview", texts: [{ at: "", segment: "qb:ask", text: "x", status: "would send" }] });
    expect(qbMayStep("live", worked)).toBe(false);
    expect(qbMayStep("approve", lead({ status: "gathering", draftDue: true, ranAs: "preview" }))).toBe(false);
    expect(qbMayStep("preview", worked)).toBe(true);
    // Found in preview but never worked: fine to take on.
    expect(qbMayStep("live", lead({ ranAs: "preview" }))).toBe(true);
    expect(qbMayStep("live", lead())).toBe(true);
    const live = lead({ status: "gathering", asks: 1, ranAs: "live" });
    expect(qbMayStep("preview", live)).toBe(false);
    expect(qbMayStep("approve", live)).toBe(true);
  });
  it("answers a customer itself only while gathering, in approve or live, and not while backing off after an error", () => {
    const g = lead({ status: "gathering", asks: 1, ranAs: "live" });
    expect(qbAnswers("live", g, T0)).toBe(true);
    expect(qbAnswers("preview", g, T0)).toBe(false);
    expect(qbAnswers("live", lead({ status: "waiting" }), T0)).toBe(false);
    expect(qbAnswers("live", { ...g, lastErrorAt: new Date(T0 - 5 * 60_000).toISOString() }, T0)).toBe(false);
    expect(qbAnswers("live", { ...g, lastErrorAt: new Date(T0 - 20 * 60_000).toISOString() }, T0)).toBe(true);
    expect(qbAnswers("live", lead({ status: "gathering", asks: 1, ranAs: "preview" }), T0)).toBe(false);
  });
});

describe("the 5 minute check", () => {
  const base = { leadAt: T0, quotes: [], outbound: [], quoOut: [], stage: "New Lead" };
  it("waits the full 5 minutes", () => {
    expect(fiveMinutesUp(new Date(T0).toISOString(), T0 + 4 * 60_000)).toBe(false);
    expect(fiveMinutesUp(new Date(T0).toISOString(), T0 + 5 * 60_000)).toBe(true);
  });
  it("nothing actioned", () => {
    expect(actionedWhy(base)).toBeNull();
    expect(actionedWhy({ ...base, stage: "photos received" })).toBeNull();
    expect(actionedWhy({ ...base, quotes: ["2026-12-01T00:00:00Z"], outbound: [T0 - 1000] })).toBeNull();
  });
  it("a quote made after the lead, drafts included", () => {
    expect(actionedWhy({ ...base, quotes: [new Date(T0 + 60_000).toISOString()] })).toMatch(/quote/);
  });
  it("a text from the team, or from Quo", () => {
    expect(actionedWhy({ ...base, outbound: [T0 + 1000] })).toMatch(/in touch/);
    expect(actionedWhy({ ...base, quoOut: [T0 + 1000] })).toMatch(/Quo/);
  });
  it("the lead moved on", () => {
    expect(actionedWhy({ ...base, stage: "Appointment Set" })).toMatch(/moved on/);
  });
  it("a phone call with them since the lead, a new Jobber job or a later request", () => {
    expect(actionedWhy({ ...base, calls: [T0 + 120_000] })).toMatch(/phone/);
    expect(actionedWhy({ ...base, calls: [T0 - 120_000] })).toBeNull();
    expect(actionedWhy({ ...base, jobs: [new Date(T0 + 60_000).toISOString()] })).toMatch(/job/);
    // A request the web form made with the lead is not the team acting; one made later is.
    expect(actionedWhy({ ...base, requests: [new Date(T0 + 30_000).toISOString()] })).toBeNull();
    expect(actionedWhy({ ...base, requests: [new Date(T0 + 10 * 60_000).toISOString()] })).toMatch(/request/);
  });
  it("a lead marked lost or won counts, even in New Lead", () => {
    expect(actionedWhy({ ...base, oppStatus: "lost" })).toMatch(/lost/);
    expect(actionedWhy({ ...base, oppStatus: "open" })).toBeNull();
  });
  it("only the lead's own opportunity is looked at, never an old one still open", () => {
    const opps = [{ id: "old", pipelineId: "P", createdAt: "2025-03-01T00:00:00Z" }, { id: "new", pipelineId: "P", createdAt: new Date(T0 + 60_000).toISOString() }];
    expect(leadOpp(opps, "old", T0, "P")?.id).toBe("old");
    expect(leadOpp(opps, null, T0, "P")?.id).toBe("new");
    expect(leadOpp([opps[0]], null, T0, "P")).toBeNull();
    expect(leadOpp(opps, "gone", T0, "P")).toBeNull();
  });
});

describe("what it needs", () => {
  it("plain cleaning: no photos, asks the square footage and stories, then the nice to knows", () => {
    const n = stillNeeded({ services: ["cleaning"], street1: "1 Main St", zip: "95630" }, 0);
    expect(n.required).not.toContain("photos");
    expect(n.required).toEqual(expect.arrayContaining(["stories", "homeSqft"]));
    expect(n.helpful).toEqual(["guardsOn", "trees", "lastClean"]);
    const done = stillNeeded({ services: ["cleaning"], street1: "1 Main St", zip: "95630", stories: 1, homeSqft: 1800, guardsOn: "no", trees: false, lastClean: "last fall" }, 0);
    expect(done.required).toEqual([]);
    expect(done.helpful).toEqual([]);
  });
  it("a nice to know is asked once only", () => {
    const n = stillNeeded({ services: ["cleaning"], street1: "1 Main St", zip: "95630", stories: 1, homeSqft: 1800, askedKeys: ["guardsOn", "trees", "lastClean"] }, 0);
    expect(n.helpful).toEqual([]);
  });
  it("solar: the panel count and the stories", () => {
    const n = stillNeeded({ services: ["solar"], street1: "1 Main St", zip: "95630" }, 0);
    expect(n.required).toEqual(expect.arrayContaining(["panels", "stories"]));
    expect(n.required).not.toContain("photos");
    expect(stillNeeded({ services: ["solar"], street1: "1 Main St", zip: "95630", panels: 20, stories: 1 }, 0).required).toEqual([]);
  });
  it("guards need photos and the gutter length", () => {
    const n = stillNeeded({ services: ["guards"], street1: "1 Main St", zip: "95630", stories: 1 }, 0);
    expect(n.required).toEqual(expect.arrayContaining(["photos", "lf"]));
  });
  it("photos alone never clear the price needs", () => {
    const n = stillNeeded({ services: ["guards"], street1: "1 Main St", zip: "95630", stories: 1 }, 3);
    expect(n.required).not.toContain("photos");
    expect(n.required).toContain("lf");
    expect(decideNext({ required: n.required, helpful: n.helpful, asks: 1, wantsCall: false, wantsInPerson: false, upset: false, notInterested: false, outside: false, videoOffered: false })).toBe("ask");
  });
  it("new gutters also need 5 or 7 inch", () => {
    expect(stillNeeded({ services: ["install"], street1: "1 Main St", zip: "95630", stories: 2, lf: 140 }, 2).required).toEqual(["gutterSize"]);
  });
  it("they do not know the length but sent photos: the team measures, Clark is told", () => {
    const n = stillNeeded({ services: ["guards"], street1: "1 Main St", zip: "95630", stories: 1, lfUnknown: true }, 4);
    expect(n.required).not.toContain("lf");
    expect(n.clark.join(" ")).toMatch(/measure/);
  });
  it("no service known: asks what they need", () => {
    expect(stillNeeded({}, 0).required).toEqual(["service", "address"]);
  });
  it("damage means photos even on a clean", () => {
    expect(photosNeeded(["cleaning"], "the gutter is pulling away at the corner")).toBe(true);
    expect(photosNeeded(["cleaning"], "overflowing when it rains")).toBe(false);
    expect(photosNeeded(["solar"])).toBe(false);
    expect(photosNeeded(["repair"])).toBe(true);
  });
  it("downspout replacements ask how many need replacing, and a count of all of them is not priced as replacements", () => {
    const base: QbFacts = { services: ["downspouts"], street1: "1 Main St", zip: "95630", stories: 1, downspouts: 6 };
    const n = stillNeeded(base, 2);
    expect(n.required).toContain("downspoutReplace");
    expect(n.required).not.toContain("downspouts");
    expect(stillNeeded({ ...base, downspoutJob: { kind: "replace", count: 2 } }, 2).required).toEqual([]);
    expect(needKey("How many downspouts to replace (the card gives one number for filters and replacements).")).toBe("downspoutReplace");
    expect(needKey("How many downspout filters.")).toBe("downspouts");
    // Cleaning with trees and 6 downspouts, a replacement asked for with no number: 6 filters, no 6 replacements.
    const { card, facts } = cardFromFacts({ services: ["cleaning", "downspouts"], stories: 1, homeSqft: 1600, trees: true, downspouts: 6 });
    const p = priceCard(card, facts);
    expect(p.groups.flatMap((g) => g.lines).some((l) => /Replace/.test(l.item))).toBe(false);
    expect(p.groups.flatMap((g) => g.lines).find((l) => /filter/i.test(l.item))?.qty).toBe(6);
    expect(p.needs.join(" ")).toMatch(/downspouts to replace/);
  });
  it("price book needs map to plain questions", () => {
    expect(needKey("Home square footage for gutter cleaning.")).toBe("homeSqft");
    expect(needKey("Gutter length in feet for the guards.")).toBe("lf");
    expect(needKey("How many solar panels.")).toBe("panels");
    expect(needKey("How many stories the house is (prices below assume 1 story until set).")).toBe("stories");
    expect(needKey("Roof square footage for roof care.")).toBe("roofSqft");
  });
  it("asks one or two things at a time, photos on their own", () => {
    expect(nextAsk({ required: ["stories", "homeSqft", "lf"], helpful: [] })).toEqual(["stories", "homeSqft"]);
    expect(nextAsk({ required: ["photos", "lf"], helpful: [] })).toEqual(["photos"]);
    expect(nextAsk({ required: ["address", "photos"], helpful: [] })).toEqual(["address", "photos"]);
    expect(nextAsk({ required: [], helpful: ["guardsOn", "trees", "lastClean"] })).toEqual(["guardsOn", "trees"]);
  });
});

describe("the next move", () => {
  const d = { required: [] as never[], helpful: [] as never[], asks: 0, wantsCall: false, wantsInPerson: false, upset: false, notInterested: false, outside: false, videoOffered: false };
  it("drafts once nothing is needed", () => expect(decideNext(d)).toBe("draft"));
  it("keeps asking while the price book needs something", () => expect(decideNext({ ...d, required: ["homeSqft"] })).toBe("ask"));
  it("drafts after 5 asks with what it has", () => expect(decideNext({ ...d, required: ["homeSqft"], asks: 5 })).toBe("draft"));
  it("hands over after 5 asks if it still does not know the job", () => expect(decideNext({ ...d, required: ["service"], asks: 5 })).toBe("handoff"));
  it("a video call with Clark when asked, never an in person visit", () => {
    expect(decideNext({ ...d, required: ["lf"], wantsCall: true })).toBe("video");
    expect(decideNext({ ...d, required: ["lf"], wantsInPerson: true })).toBe("handoff");
  });
  it("the video call is offered once, and the 5 ask limit still holds", () => {
    expect(decideNext({ ...d, required: ["lf"], wantsCall: true, videoOffered: true })).toBe("ask");
    expect(decideNext({ ...d, required: ["homeSqft"], wantsCall: true, videoOffered: true, asks: 5 })).toBe("draft");
    expect(decideNext({ ...d, required: ["homeSqft"], wantsCall: true, asks: 5 })).toBe("draft");
  });
  it("offers the video call once when only the length is unknown and no photos came", () => {
    expect(decideNext({ ...d, required: ["lf"] }, true)).toBe("video");
    expect(decideNext({ ...d, required: ["lf"], videoOffered: true }, true)).toBe("ask");
  });
  it("hands over when upset, outside the area, or not interested", () => {
    expect(decideNext({ ...d, upset: true })).toBe("handoff");
    expect(decideNext({ ...d, outside: true })).toBe("handoff");
    expect(decideNext({ ...d, notInterested: true })).toBe("handoff");
  });
});

describe("lead status", () => {
  it("moves on from waiting and gathering only", () => {
    expect(nextStatus("waiting", "asked")).toBe("gathering");
    expect(nextStatus("gathering", "actioned")).toBe("team");
    expect(nextStatus("gathering", "drafted")).toBe("drafted");
    expect(nextStatus("waiting", "noreply")).toBe("stopped");
    expect(nextStatus("waiting", "notours")).toBe("skipped");
    expect(nextStatus("gathering", "handoff")).toBe("handed");
  });
  it("a done lead never moves again", () => {
    expect(nextStatus("team", "asked")).toBe("team");
    expect(nextStatus("drafted", "asked")).toBe("drafted");
    expect(nextStatus("handed", "drafted")).toBe("handed");
  });
  it("picks a customer waiting on an answer first, then a draft, then a first text, then a quiet one", () => {
    const now = T0 + 2 * 86_400_000;
    const rows: QbRow[] = [
      { id: 1, created_at: "", body: lead({ status: "gathering", lastAskAt: new Date(now - 26 * 3_600_000).toISOString(), lastStepAt: new Date(now - 26 * 3_600_000).toISOString(), leadAt: new Date(now - 30 * 3_600_000).toISOString() }) },
      { id: 2, created_at: "", body: lead({ status: "waiting", leadAt: new Date(now - 6 * 60_000).toISOString() }) },
      { id: 3, created_at: "", body: lead({ status: "gathering", draftDue: true, leadAt: new Date(now - 3_600_000).toISOString(), lastStepAt: new Date(now - 120_000).toISOString() }) },
      { id: 4, created_at: "", body: lead({ status: "gathering", leadAt: new Date(now - 3_600_000).toISOString(), lastAskAt: new Date(now - 3_000_000).toISOString(), lastStepAt: new Date(now - 3_000_000).toISOString(), lastInboundAt: new Date(now - 60_000).toISOString() }) },
    ];
    expect(pickDue(rows, now)).toEqual({ id: 4, why: "reply" });
    expect(pickDue(rows.filter((r) => r.id !== 4), now)).toEqual({ id: 3, why: "draft" });
    expect(pickDue(rows.filter((r) => r.id === 1 || r.id === 2), now)).toEqual({ id: 2, why: "first" });
    expect(pickDue(rows.filter((r) => r.id === 1), now)).toEqual({ id: 1, why: "timeout" });
    // Not before the 5 minutes are up.
    expect(pickDue([{ id: 5, created_at: "", body: lead({ leadAt: new Date(now - 60_000).toISOString() }) }], now)).toBeNull();
    // A week with no reply: stopped.
    expect(pickDue([{ id: 6, created_at: "", body: lead({ status: "gathering", leadAt: new Date(now - 9 * 86_400_000).toISOString(), lastAskAt: new Date(now - 8 * 86_400_000).toISOString() }) }], now)).toEqual({ id: 6, why: "stale" });
  });
});

describe("pricing from the price book", () => {
  it("a clean is priced by priceCard, the same as a report card", () => {
    const f: QbFacts = { services: ["cleaning"], stories: 2, homeSqft: 2500 };
    const { card, facts } = cardFromFacts(f);
    const priced = priceCard(card, facts);
    expect(priced.needs).toEqual([]);
    const d = buildDraft(f, PRODUCTS, { pastJobs: 0, photos: 0 });
    expect(d.total).toBe(priced.total);
    expect(d.title).toBe("Gutter cleaning two story");
    expect(d.lines[0].name).toBe("Gutter Cleaning - One time");
    expect(d.lines[0].recommended).toBe(true);
    expect(d.lines.every((l) => l.optional)).toBe(true);
  });
  it("a maintenance plan option priced as recurring", () => {
    const f: QbFacts = { services: ["cleaning"], stories: 2, homeSqft: 2500 };
    const d = buildDraft(f, PRODUCTS, { pastJobs: 0, photos: 0 });
    const plan = d.lines.find((l) => l.name === "Maintenance plan");
    expect(plan).toBeTruthy();
    expect(plan!.recommended).toBe(false);
    const { card, facts } = cardFromFacts(f);
    expect(plan!.unitPrice).toBe(priceCard(card, { ...facts, recurring: true }).total);
    expect(d.options).toBe(plan!.unitPrice);
  });
  it("downspout filters are an option when trees came up and the downspouts are counted", () => {
    const f: QbFacts = { services: ["cleaning"], stories: 1, homeSqft: 1600, trees: true, downspouts: 4 };
    expect(filterCount(f)).toBe(4);
    const d = buildDraft(f, PRODUCTS, { pastJobs: 0, photos: 0 });
    const fl = d.lines.find((l) => l.name === "Downspout Filter");
    expect(fl).toBeTruthy();
    expect(fl!.recommended).toBe(false);
    expect(filterCount({ ...f, trees: false })).toBe(0);
    expect(filterCount({ ...f, downspouts: null })).toBe(0);
  });
  it("solar is priced per panel, with the solar only minimum", () => {
    const d = buildDraft({ services: ["solar"], stories: 1, panels: 10 }, PRODUCTS, { pastJobs: 0, photos: 0 });
    expect(d.title).toBe("Solar panel cleaning");
    expect(d.total).toBe(200);
    const d2 = buildDraft({ services: ["solar"], stories: 1, panels: 30 }, PRODUCTS, { pastJobs: 0, photos: 0 });
    expect(d2.total).toBe(360);
  });
  it("pressure washing goes on at $0 for Clark to price", () => {
    const d = buildDraft({ services: ["cleaning", "pressure"], stories: 1, homeSqft: 1500, pressureAreas: ["Driveway"] }, PRODUCTS, { pastJobs: 0, photos: 0 });
    const pw = d.lines.find((l) => l.name === "Driveway Cleaning");
    expect(pw?.unitPrice).toBe(0);
    expect(d.clark.join(" ")).toMatch(/Pressure washing/);
  });
  it("nest removal has no product: a plain $0 line", () => {
    const d = buildDraft({ services: ["solar"], stories: 1, panels: 20, nests: true }, PRODUCTS, { pastJobs: 0, photos: 0 });
    expect(d.lines.find((l) => /nest/i.test(l.name))?.unitPrice).toBe(0);
  });
  it("a length nobody knew goes on at $0 and is named for Clark", () => {
    const d = buildDraft({ services: ["guards"], stories: 1 }, PRODUCTS, { pastJobs: 0, photos: 2 });
    const g = d.lines.find((l) => /LeafBlaster/.test(l.name));
    expect(g?.unitPrice).toBe(0);
    expect(d.missing.length).toBeGreaterThan(0);
  });
  it("guards with a length nobody knew and photos in: the guards are still on the draft, at $0 for Clark", () => {
    const d = buildDraft({ services: ["guards"], stories: 1, lfUnknown: true, street1: "1 Main St", zip: "95630" }, PRODUCTS, { pastJobs: 0, photos: 3 });
    expect(d.lines.length).toBeGreaterThan(0);
    expect(d.lines.find((l) => /LeafBlaster/.test(l.name))?.unitPrice).toBe(0);
    expect(d.clark.join(" ")).toMatch(/measure/);
    const d2 = buildDraft({ services: ["cleaning", "guards"], stories: 1, homeSqft: 1500, lfUnknown: true, street1: "1 Main St", zip: "95630" }, PRODUCTS, { pastJobs: 0, photos: 3 });
    expect(d2.lines.some((l) => /LeafBlaster/.test(l.name))).toBe(true);
    // The price book includes the clean with guards, so the guards line is the work.
    expect(d2.clark.join(" ")).toMatch(/included with the guards/);
  });
  it("50% deposit for a new client, none for a past customer", () => {
    expect(depositRate(0)).toBe(50);
    expect(depositRate(3)).toBe(0);
    const f: QbFacts = { services: ["cleaning"], stories: 1, homeSqft: 1500 };
    expect(quoteAttributes("c", "p", buildDraft(f, PRODUCTS, { pastJobs: 0, photos: 0 }), "n", [])).toMatchObject({ deposit: { rate: 50, type: "Percent" } });
    expect(quoteAttributes("c", "p", buildDraft(f, PRODUCTS, { pastJobs: 2, photos: 0 }), "n", [])).not.toHaveProperty("deposit");
  });
  it("three stories are priced as two plus complex access, flagged", () => {
    const { facts, notes } = cardFromFacts({ services: ["cleaning"], stories: 3, homeSqft: 3000 });
    expect(facts.stories).toBe(2);
    expect(facts.complexAccess).toBe(true);
    expect(notes.join(" ")).toMatch(/Clark/);
  });
  it("titles in Clark's style", () => {
    expect(quoteTitle({ services: ["cleaning"], stories: 1 })).toBe("Gutter cleaning single story");
    expect(quoteTitle({ services: ["install"] })).toBe("Gutter installation");
    expect(quoteTitle({ services: ["repair", "cleaning"] })).toBe("Gutter repair");
  });
});

describe("the draft is always a draft", () => {
  it("no attributes ever mark it sent, and the code never asks Jobber to", async () => {
    // Read the source as text (the test types have no Node modules, so the import is by name).
    const fsName = "node:fs";
    const { readFileSync } = (await import(/* @vite-ignore */ fsName)) as { readFileSync: (p: string, e: string) => string };
    const a = quoteAttributes("c", "p", buildDraft({ services: ["cleaning"], stories: 1, homeSqft: 1500 }, PRODUCTS, { pastJobs: 0, photos: 0 }), "note", ["https://links.dunzogutters.com/a.jpg"]);
    expect(Object.keys(a)).not.toContain("transitionQuoteTo");
    expect(JSON.stringify(a)).not.toMatch(/AWAITING|transition/i);
    expect(readFileSync("src/quotebot.ts", "utf8")).not.toMatch(/transitionQuoteTo|AWAITING_RESPONSE/);
  });
  it("up to 10 photos ride on the pinned note", () => {
    const urls = Array.from({ length: 14 }, (_, i) => `https://links.dunzogutters.com/p${i}.jpg`);
    const a = quoteAttributes("c", "p", buildDraft({ services: ["cleaning"], stories: 1, homeSqft: 1500 }, PRODUCTS, { pastJobs: 0, photos: 0 }), "note", urls) as { notes: { pinned: boolean; attachments: unknown[] }[] };
    expect(a.notes[0].pinned).toBe(true);
    expect(a.notes[0].attachments).toHaveLength(10);
  });
  it("the team note names what is missing and what Clark prices", () => {
    const l = lead({ facts: { services: ["guards"], stories: 1, street1: "1 Main St", zip: "95630" }, photos: ["x"] });
    const d = buildDraft(l.facts, PRODUCTS, { pastJobs: 0, photos: 1 });
    const n = teamNote(l, d, ["The back gutter overflows"]);
    expect(n).toMatch(/From the quote builder/);
    expect(n).toMatch(/Still missing/);
    expect(n).toMatch(/The back gutter overflows/);
  });
  it("the ping to Clark is short", () => {
    const t = pingText("Ann Lee", { quoteNumber: "1234", total: 359, options: 120, missing: ["roughly how many square feet the home is"] });
    expect(t).toMatch(/^Draft quote #1234 ready for Ann Lee, \$359/);
    expect(t.length).toBeLessThanOrEqual(320);
    expect(pingText("X".repeat(400), { quoteNumber: "1", total: 1, options: 0, missing: [] }).length).toBeLessThanOrEqual(320);
  });
});

describe("customer texts", () => {
  it("rejects prices, dates, hyphens and in person visits", () => {
    expect(qbTextProblems("It would be $259 for a single story.")).toContain("it states a price");
    expect(qbTextProblems("We can be there Tuesday morning to clean them.").join(" ")).toMatch(/date/);
    expect(qbTextProblems("Is it a two-story home?")).toContain("it has a dash or hyphen");
    expect(qbTextProblems("Is it a two story home — roughly?")).toContain("it has a dash or hyphen");
    expect(qbTextProblems("We can come out and take a look.")).toContain("it offers an in person visit");
    expect(qbTextProblems("Hi Ann, how many stories is the home, and roughly how many square feet? Once we have that we will put your quote together. The Dunzo Gutters team")).toEqual([]);
  });
  it("the booking link is allowed, with its hyphens", () => {
    expect(qbTextProblems("A quick video call with Clark is easiest, pick a time here: https://api.leadconnectorhq.com/widget/bookings/dunzo-gutters-appointment")).toEqual([]);
  });
  it("the closing text has no price or time and passes the checks", () => {
    expect(qbTextProblems(doneText("Ann", true))).toEqual([]);
    expect(qbTextProblems(doneText(null, false))).toEqual([]);
    expect(doneText("Ann", true)).toMatch(/The Dunzo Gutters team$/);
  });
});

describe("reading", () => {
  it("videos and other files are never sent to the model as pictures", () => {
    expect(viewablePhoto("https://links.dunzogutters.com/conversations-assets/location/abc/ME1.mp4")).toBe(false);
    expect(viewablePhoto("https://links.dunzogutters.com/conversations-assets/location/abc/ME1.pdf")).toBe(false);
    expect(viewablePhoto("https://links.dunzogutters.com/conversations-assets/location/abc/ME1.PNG")).toBe(true);
  });
  it("only GoHighLevel and CompanyCam photos are looked at", () => {
    expect(viewablePhoto("https://links.dunzogutters.com/conversations-assets/location/abc/ME1.jpeg")).toBe(true);
    expect(viewablePhoto("https://img.companycam.com/x.jpg")).toBe(true);
    expect(viewablePhoto("https://share.quo.com/abc")).toBe(false);
    expect(viewablePhoto("http://links.dunzogutters.com/conversations-assets/x.jpg")).toBe(false);
  });
  it("lead source from tags and source", () => {
    expect(leadSource(["internal lead"], null)).toBe("internal");
    expect(leadSource([], "FORM")).toBe("web");
    expect(leadSource([], null)).toBe("lead");
  });
  it("merges only clean facts, never wiping what is known", () => {
    const f = mergeFacts({ stories: 1, homeSqft: 1800, services: ["cleaning"] }, { services: ["solar", "banana"], stories: null, homeSqft: "2,000", panels: "24", zip: "95630-1234", gutterSize: 6, lf: 99999, trees: true });
    expect(f.services).toEqual(["cleaning", "solar"]);
    expect(f.stories).toBe(1);
    expect(f.homeSqft).toBe(1800);
    expect(f.panels).toBe(24);
    expect(f.zip).toBe("95630");
    expect(f.gutterSize).toBeUndefined();
    expect(f.lf).toBeUndefined();
    expect(f.trees).toBe(true);
  });
  it("a message from the webhook is laid over the lead, newest wins, an older one changes nothing", () => {
    const rows: QbRow[] = [{ id: 1, created_at: "", body: lead({ status: "gathering", lastInboundAt: new Date(T0).toISOString() }) }, { id: 2, created_at: "", body: lead({ contactId: "c2" }) }];
    const out = mergeInbound(rows, [
      { body: { contactId: "c1", at: new Date(T0 + 60_000).toISOString(), text: "two story" } },
      { body: { contactId: "c1", at: new Date(T0 + 120_000).toISOString(), text: "about 2000 sq ft" } },
      { body: { contactId: "c2", at: new Date(T0 - 60_000).toISOString(), text: "hi" } },
    ]);
    expect(out[0].body.lastInboundAt).toBe(new Date(T0 + 120_000).toISOString());
    expect(out[0].body.lastInboundBody).toBe("about 2000 sq ft");
    expect(out[1].body.lastInboundAt).toBe(new Date(T0 - 60_000).toISOString());
    expect(mergeInbound(rows, [{ body: { contactId: "c1", at: new Date(T0 - 1).toISOString(), text: "old" } }])[0].body.lastInboundBody).toBeUndefined();
  });
  it("the holding reply passes the text checks, even with a hyphenated name", () => {
    expect(qbTextProblems(holdText("Mary-Ann"))).toEqual([]);
    expect(qbTextProblems(holdText(null))).toEqual([]);
    expect(holdText(null)).toMatch(/The Dunzo Gutters team$/);
  });
  it("the minute slots never take the runs further down the chain", () => {
    for (let m = 0; m < 60; m++) {
      const s = qbSlot(m);
      if (m % 5 === 1 || m % 15 === 10 || m % 10 === 8) expect(s).toBeNull();
      if (s === "find") expect(m % 2).toBe(0);
      if (s === "step") expect(m % 2).toBe(1);
    }
    // A lead is looked for at least every 8 minutes.
    const finds = Array.from({ length: 60 }, (_, m) => m).filter((m) => qbSlot(m) === "find");
    const gaps = finds.map((m, i) => ((finds[(i + 1) % finds.length] - m + 60) % 60));
    expect(Math.max(...gaps)).toBeLessThanOrEqual(8);
  });
  it("reads JSON with words around it", () => {
    expect(parseObj('Here you go: {"a": 1} done')).toEqual({ a: 1 });
    expect(parseObj("nothing")).toBeNull();
  });
});

// ---------- The photo agent's gate, end to end against a fake GoHighLevel and Supabase ----------
import { afterEach, vi } from "vitest";
import { runAgentFlow } from "../src/agentlive";
import { STAGES } from "../src/flows";

function fakeWorld() {
  const posts: { url: string; body: unknown }[] = [];
  const j = (x: unknown) => new Response(JSON.stringify(x), { status: 200, headers: { "content-type": "application/json" } });
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const method = init?.method ?? "GET";
    if (method !== "GET") posts.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (url.includes("/opportunities/pipelines")) return j({ pipelines: [{ id: STAGES.dunzo.pipeline, stages: [{ id: "s-new", name: "New Lead" }, { id: "s-ph", name: "Photos Received" }] }] });
    if (url.includes("/opportunities/search")) return j({ opportunities: [{ id: "o1", pipelineId: STAGES.dunzo.pipeline, pipelineStageId: "s-new", status: "open" }] });
    if (url.includes("/contacts/c1/notes")) return j({ notes: [] });
    if (url.includes("/contacts/c1")) return j({ contact: { id: "c1", firstName: "Ann", phone: "+19165550100", tags: [], locationId: "LOCD", address1: "1 Main St", state: "CA", postalCode: "95630" } });
    if (url.includes("/conversations/search")) return j({ conversations: [{ id: "cv1" }] });
    if (url.includes("/conversations/cv1/messages")) return j({ messages: { messages: [] } });
    if (url.includes("/rest/v1/")) return method === "GET" ? j([]) : new Response("", { status: 201 });
    return j({});
  });
  return posts;
}
const env = (qb: string) => ({ QUOTE_BOT: qb, AGENTS_MODE: "ag_photos:auto", GHL_TOKEN_DUNZO: "t", GHL_LOCATION_DUNZO: "LOCD", GHL_TOKEN_LIGHTS: "t", GHL_LOCATION_LIGHTS: "LOCL", SUPABASE_URL: "https://sb.example", SUPABASE_SERVICE_KEY: "k", BOT_START_HOUR: "8", BOT_END_HOUR: "20" }) as unknown as Env;
const run = { id: 1, flow: "ag_photos", account: "dunzo" as const, subject: "Ann", plan: { data: { id: "o1", contactId: "c1" }, at: "2026-12-11T19:00:00Z" } };

describe("the photo agent and the quote builder", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  it("in live, the photo agent sends no photo request for a Dunzo lead", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-11T20:00:00Z")); // noon Pacific
    const posts = fakeWorld();
    const note = await runAgentFlow(env("live"), run);
    expect(note).toMatch(/quote builder has this lead/);
    expect(posts.filter((p) => p.url.includes("/rest/v1/messages"))).toHaveLength(0);
  });
  it("in preview nothing changes: the photo request is written as today", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-11T20:00:00Z"));
    const posts = fakeWorld();
    const note = await runAgentFlow(env("preview"), run);
    expect(note).toMatch(/^Photo request written/);
    const m = posts.find((p) => p.url.includes("/rest/v1/messages"));
    expect((m?.body as { segment?: string })?.segment).toBe("photos:request");
  });
});

describe("a customer writes in to a lead the quote builder has", () => {
  afterEach(() => vi.unstubAllGlobals());
  // The message is written as its own qbin row; the lead itself is never written from here (so a running step cannot lose it).
  const world = (status: string, extra: Partial<QbLead> = {}) => {
    const patches: unknown[] = [];
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (init?.method === "PATCH" || init?.method === "POST") { patches.push({ method: init.method, url, body: JSON.parse(String(init.body)) }); return new Response("", { status: 201 }); }
      if (url.includes("library?kind=eq.qb&")) return new Response(JSON.stringify([{ id: 9, created_at: "", body: lead({ status: status as QbLead["status"], asks: 1, ranAs: "live", ...extra }) }]), { status: 200 });
      return new Response("[]", { status: 200 });
    });
    return patches;
  };
  it("live: the quote builder answers, the usual answer is not written", async () => {
    const { qbInbound } = await import("../src/quotebot");
    const patches = world("gathering") as { method: string; body: { kind?: string; body?: { text?: string } } }[];
    expect(await qbInbound(env("live"), "dunzo", "c1", "It is a two story, about 2000 sq ft")).toBe(true);
    expect(patches).toHaveLength(1);
    expect(patches[0].method).toBe("POST");
    expect(patches[0].body.kind).toBe("qbin");
    expect(patches[0].body.body?.text).toMatch(/two story/);
  });
  it("preview: only noted, the usual answer still goes", async () => {
    const { qbInbound } = await import("../src/quotebot");
    const patches = world("gathering", { ranAs: "preview" });
    expect(await qbInbound(env("preview"), "dunzo", "c1", "It is a two story")).toBe(false);
    expect(patches).toHaveLength(1);
  });
  it("live: a lead still waiting on its first text, or one worked in preview, gets the usual answer", async () => {
    const { qbInbound } = await import("../src/quotebot");
    world("waiting", { asks: 0, ranAs: undefined });
    expect(await qbInbound(env("live"), "dunzo", "c1", "Hi, any update?")).toBe(false);
    world("gathering", { ranAs: "preview" });
    expect(await qbInbound(env("live"), "dunzo", "c1", "Hi, any update?")).toBe(false);
  });
  it("never for Santa's Lights, a finished lead, or with the builder off", async () => {
    const { qbInbound } = await import("../src/quotebot");
    world("drafted");
    expect(await qbInbound(env("live"), "dunzo", "c1", "thanks for the quote, one question")).toBe(false);
    world("gathering");
    expect(await qbInbound(env("live"), "lights", "c1", "hello")).toBe(false);
    expect(await qbInbound(env("off"), "dunzo", "c1", "hello")).toBe(false);
  });
  it("a bare ok is not a new message to answer", async () => {
    const { qbInbound } = await import("../src/quotebot");
    const patches = world("gathering");
    expect(await qbInbound(env("live"), "dunzo", "c1", "ok")).toBe(true);
    expect(patches).toHaveLength(0);
  });
});

describe("a step on a lead", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  const world = (patchReturns: unknown[]) => {
    const writes: { method: string; url: string; body: unknown }[] = [];
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      const method = init?.method ?? "GET";
      if (method !== "GET") { writes.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : null }); return new Response(JSON.stringify(patchReturns), { status: 200 }); }
      return new Response("[]", { status: 200 });
    });
    return writes;
  };
  it("live: a lead worked in preview is closed as skipped, with no text and no draft", async () => {
    const { stepLead } = await import("../src/quotebot");
    const writes = world([]);
    const row: QbRow = { id: 7, created_at: "", body: lead({ status: "gathering", asks: 2, lastAskAt: new Date(T0).toISOString(), ranAs: "preview", texts: [{ at: "", segment: "qb:ask", text: "x", status: "would send" }] }) };
    expect(await stepLead(env("live"), row, "live", "timeout", T0 + 86_400_000 + 60_000)).toMatch(/worked in preview/);
    expect(writes).toHaveLength(1);
    expect((writes[0].body as { body: QbLead }).body.status).toBe("skipped");
    expect(writes.some((w) => w.url.includes("/rest/v1/messages"))).toBe(false);
  });
  it("only one run works a lead at a time", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-11T20:00:00Z")); // noon Pacific
    const { stepLead } = await import("../src/quotebot");
    const writes = world([]); // the claim finds the lead already taken
    const row: QbRow = { id: 7, created_at: "", body: lead({ status: "waiting", leadAt: new Date(Date.parse("2026-12-11T19:50:00Z")).toISOString() }) };
    expect(await stepLead(env("live"), row, "live", "first", Date.parse("2026-12-11T20:00:00Z"))).toBe("another run has this lead");
    expect(writes).toHaveLength(1);
    expect(writes[0].url).toMatch(/body-%3E%3ElastStepAt=is\.null|body->>lastStepAt=is\.null/);
  });
});
