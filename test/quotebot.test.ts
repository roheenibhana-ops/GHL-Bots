import { describe, expect, it } from "vitest";
import {
  actionedWhy, buildDraft, cardFromFacts, decideNext, depositRate, doneText, filterCount, fiveMinutesUp, leadSource, mergeFacts, needKey,
  nextAsk, nextStatus, parseObj, photosNeeded, pickDue, pingText, qbActs, qbBlocksReminder, qbMode, qbOwns, qbTakesLead, qbTextProblems,
  qbMayStep, qbAnswers, mergeInbound, leadOpp, qbSlot, holdText,
  draftEmails, emailDue, emailNames, takeoverEmail, draftEmail, leadVerdict, gradeVerdict, textCandidates, isOptOut, PLACEHOLDER_NAMES, CALL_READER, TEXT_READER, DRAFT_EMAILS_DEFAULT,
  quoteAttributes, quoteTitle, bigWork, maxAsks, MAX_ASKS, MAX_ASKS_BIG, QUESTION, stillNeeded, teamNote, viewablePhoto, type QbFacts, type QbLead, type QbRow,
  filtersByDefault, guardsQuestion, filterWords, staleFilterPrice, extraWords, vagueText, vagueLine, measureProblems, ownLineName, pricedLines,
} from "../src/quotebot";
import { PRICE_BOOK } from "../src/pricebook";
import { ALLOWED_PRICES, BUSINESS_KNOWLEDGE } from "../src/knowledge";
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
  it("photo reminders skip Dunzo leads Quote draft is gathering for, stop once drafted, and nothing changes in preview", () => {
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
  it("plain cleaning: no photos, asks the square footage and stories, whether guards are on, then the nice to knows", () => {
    const n = stillNeeded({ services: ["cleaning"], street1: "1 Main St", zip: "95630" }, 0);
    expect(n.required).not.toContain("photos");
    expect(n.required).toEqual(["stories", "homeSqft", "guardsOn", "downspouts"]);
    expect(n.helpful).toEqual(["trees", "lastClean"]);
    const done = stillNeeded({ services: ["cleaning"], street1: "1 Main St", zip: "95630", stories: 1, homeSqft: 1800, guardsOn: "no", downspouts: 5, trees: false, lastClean: "last fall" }, 0);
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
  it("guards need photos, and the customer is never asked for the gutter length", () => {
    const n = stillNeeded({ services: ["guards"], street1: "1 Main St", zip: "95630", stories: 1 }, 0);
    expect(n.required).toEqual(["photos"]);
    expect([...n.required, ...n.helpful]).not.toContain("lf");
  });
  it("photos alone never clear the questions: the length goes to Clark and the crew questions follow", () => {
    const n = stillNeeded({ services: ["guards"], street1: "1 Main St", zip: "95630", stories: 1 }, 3);
    expect(n.required).not.toContain("photos");
    expect(n.required).not.toContain("lf");
    expect(n.clark.join(" ")).toMatch(/Gutter length: measure it from the photos/);
    expect(n.helpful.length).toBeGreaterThan(0);
    expect(decideNext({ required: n.required, helpful: n.helpful, asks: 1, max: 8, wantsCall: false, wantsInPerson: false, upset: false, notInterested: false, outside: false, videoOffered: false })).toBe("ask");
  });
  it("new gutters: 5 or 7 inch is never demanded, asked softly once and otherwise read from the photos", () => {
    const n = stillNeeded({ services: ["install"], street1: "1 Main St", zip: "95630", stories: 2, lf: 140 }, 2);
    expect(n.required).toEqual([]);
    expect(n.helpful).toContain("gutterSize");
    expect(n.clark.join(" ")).toMatch(/Gutter size \(5 or 7 inch\): not said, read it from the photos/);
    expect(QUESTION.gutterSize).toMatch(/no worries if they are not sure/);
    expect(stillNeeded({ services: ["install"], street1: "1 Main St", zip: "95630", stories: 2, lf: 140, askedKeys: ["gutterSize"] }, 2).helpful).not.toContain("gutterSize");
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

describe("bigger work: the crew questions after the photos (owner, 2026-12-11)", () => {
  const home = { street1: "1 Main St", zip: "95630" };
  const no = { wantsCall: false, wantsInPerson: false, upset: false, notInterested: false, outside: false, videoOffered: false };
  it("which work is bigger work, and its higher ask cap", () => {
    for (const s of ["install", "repair", "guards", "downspouts", "fascia"] as const) { expect(bigWork({ services: [s] })).toBe(true); expect(maxAsks({ services: [s] })).toBe(MAX_ASKS_BIG); }
    for (const s of ["cleaning", "solar", "roof", "pressure"] as const) { expect(bigWork({ services: [s] })).toBe(false); expect(maxAsks({ services: [s] })).toBe(MAX_ASKS); }
    expect(MAX_ASKS_BIG).toBe(8);
  });
  it("a replacement: photos first, then the crew facts in order, one per text", () => {
    const f: QbFacts = { services: ["install"], ...home };
    const n0 = stillNeeded(f, 0);
    expect(n0.required).toEqual(["photos", "stories"]);
    expect(nextAsk(n0, true)).toEqual(["photos"]);
    const n = stillNeeded(f, 3);
    expect(n.required).toEqual(["stories"]);
    expect(n.helpful).toEqual(["scope", "guardsOn", "downspouts", "colour", "gutterSize", "access", "crewNotes"]);
    expect(nextAsk(n, true)).toEqual(["stories"]);
    expect(nextAsk({ required: [], helpful: n.helpful }, true)).toEqual(["scope"]);
  });
  it("a repair asks where the trouble is, unless they already said", () => {
    const n = stillNeeded({ services: ["repair"], ...home, stories: 1 }, 2);
    expect(n.helpful).toEqual(["trouble", "guardsOn", "access", "crewNotes"]);
    expect(stillNeeded({ services: ["repair"], ...home, stories: 1, condition: "sagging over the garage" }, 2).helpful).not.toContain("trouble");
  });
  it("each crew question is asked once, and a known fact is never asked", () => {
    const f: QbFacts = { services: ["guards"], ...home, stories: 2, guardsOn: "no", downspouts: 6, scope: "whole house", askedKeys: ["access"] };
    expect(stillNeeded(f, 2).helpful).toEqual(["crewNotes"]);
    expect(stillNeeded({ ...f, askedKeys: ["access", "crewNotes"] }, 2).helpful).toEqual([]);
  });
  it("keeps asking past 5 on bigger work, stops at 8, and drafts as soon as nothing useful is left", () => {
    const d = { required: [] as never[], helpful: ["access"] as ("access")[], ...no };
    expect(decideNext({ ...d, asks: 5, max: MAX_ASKS_BIG })).toBe("ask");
    expect(decideNext({ ...d, asks: 7, max: MAX_ASKS_BIG })).toBe("ask");
    expect(decideNext({ ...d, asks: 8, max: MAX_ASKS_BIG })).toBe("draft");
    expect(decideNext({ ...d, helpful: [], asks: 2, max: MAX_ASKS_BIG })).toBe("draft");
    // A clean is unchanged: 5 asks, and the nice to knows give way at the fourth.
    expect(decideNext({ ...d, asks: 4 })).toBe("draft");
    expect(decideNext({ ...d, required: ["homeSqft"] as never[], asks: 5 })).toBe("draft");
  });
  it("cleans keep their flow: two at a time, no crew questions", () => {
    const n = stillNeeded({ services: ["cleaning"], ...home }, 0);
    expect(n.helpful).not.toContain("access");
    expect(nextAsk(n)).toEqual(["stories", "homeSqft"]);
  });
  it("photos asked twice and none came: the questions carry on and Clark is told", () => {
    const n = stillNeeded({ services: ["install"], ...home, stories: 1, askedRequired: { photos: 2 } }, 0);
    expect(n.required).not.toContain("photos");
    expect(n.clark.join(" ")).toMatch(/No photos came after two asks: Clark to see the job and measure the gutter length/);
    expect(n.helpful[0]).toBe("scope");
  });
  it("a text asking for the gutter length in feet is refused", () => {
    expect(qbTextProblems("Thanks Ann! How many linear feet of gutter do you have? The Dunzo Gutters team")).toContain("it asks for the gutter length");
    expect(qbTextProblems("Thanks Ann! Roughly how many feet of gutter is it? The Dunzo Gutters team")).toContain("it asks for the gutter length");
    expect(qbTextProblems("Thanks Ann! Is it the whole house or just the back? The Dunzo Gutters team")).not.toContain("it asks for the gutter length");
  });
  it("the crew facts are read from the conversation and go in the team note", () => {
    const f = mergeFacts({ services: ["install"] }, { scope: "front and back", colour: "match the white trim", access: "gate code 1234", crewNotes: "dog in the yard", profile: "K style", trouble: "" });
    expect(f).toMatchObject({ scope: "front and back", colour: "match the white trim", access: "gate code 1234", crewNotes: "dog in the yard", profile: "K style" });
    expect(f.trouble).toBeUndefined();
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
    expect(d.title).toBe("Gutter cleaning");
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
    // Options: the plan and the thorough hand clean (+$200).
    expect(d.options).toBe(plan!.unitPrice + 200);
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
    expect(quoteTitle({ services: ["cleaning"], stories: 1 })).toBe("Gutter cleaning");
    expect(quoteTitle({ services: ["cleaning"], stories: 2 })).toBe("Gutter cleaning");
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
    // Every quote it makes is a draft Kristina sends herself (owner, 2026-12-11): no send mutation, no customer link.
    expect(readFileSync("src/quotebot.ts", "utf8")).not.toMatch(/quoteSend|sendQuote|clientHubUri|quoteMarkSent/i);
  });
  it("up to 10 photos ride on the pinned note", () => {
    const urls = Array.from({ length: 14 }, (_, i) => `https://links.dunzogutters.com/p${i}.jpg`);
    const a = quoteAttributes("c", "p", buildDraft({ services: ["cleaning"], stories: 1, homeSqft: 1500 }, PRODUCTS, { pastJobs: 0, photos: 0 }), "note", urls) as { notes: { pinned: boolean; attachments: unknown[] }[] };
    expect(a.notes[0].pinned).toBe(true);
    expect(a.notes[0].attachments).toHaveLength(10);
  });
  it("the team note names what is missing and what Clark prices", () => {
    const l = lead({ facts: { services: ["guards"], street1: "1 Main St", zip: "95630" }, photos: ["x"] });
    const d = buildDraft(l.facts, PRODUCTS, { pastJobs: 0, photos: 1 });
    const n = teamNote(l, d, ["The back gutter overflows"]);
    expect(n).toMatch(/^Made by Quote draft in The Nest app/);
    expect(n).not.toMatch(/quote builder/i);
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
      if (m % 5 === 1 || m % 15 === 10 || m % 10 === 8 || m % 10 === 9) expect(s).toBeNull();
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

describe("the photo agent and Quote draft", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  it("in live, the photo agent sends no photo request for a Dunzo lead", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-11T20:00:00Z")); // noon Pacific
    const posts = fakeWorld();
    const note = await runAgentFlow(env("live"), run);
    expect(note).toMatch(/Quote draft has this lead/);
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

describe("a customer writes in to a lead Quote draft has", () => {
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
  it("live: Quote draft answers, the usual answer is not written", async () => {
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
  it("never for Santa's Lights, a finished lead, or with Quote draft off", async () => {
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

describe("Kristina is told by email", () => {
  it("goes to QUOTE_DRAFT_EMAILS, Kristina by default and when no address is good", () => {
    expect(draftEmails({} as Env)).toEqual([DRAFT_EMAILS_DEFAULT]);
    expect(draftEmails({ QUOTE_DRAFT_EMAILS: " a@b.com, nope ,c@d.org,a@b.com" } as unknown as Env)).toEqual(["a@b.com", "c@d.org"]);
    expect(draftEmails({ QUOTE_DRAFT_EMAILS: "nope" } as unknown as Env)).toEqual([DRAFT_EMAILS_DEFAULT]);
    expect(emailNames([DRAFT_EMAILS_DEFAULT])).toBe("Kristina");
  });
  it("the take over email says who, where from and the phone", () => {
    const m = takeoverEmail({ name: "Ann Lee", source: "web", phone: "+19165550100", callNote: null });
    expect(m.lines[0]).toBe("On it: Ann Lee (web form, +19165550100) had no action on a quote in 5 minutes. Quote draft is getting the details.");
    expect(takeoverEmail({ name: "Bo", source: "text", phone: null, callNote: "wants a clean" }).lines.join(" ")).toMatch(/a text to the Dunzo line, no phone.*wants a clean/);
  });
  it("the draft email has the number, total, Jobber link and what Clark still has to check or price", () => {
    const m = draftEmail("Ann Lee", { quoteNumber: "812", total: 359, options: 120, link: "https://secure.getjobber.com/quotes/1" }, { missing: ["how many stories the home is"], clark: ["Pressure washing: Clark to price."], notes: [] });
    expect(m.subject).toBe("Draft quote #812 ready for Ann Lee, $359: check and send from Jobber");
    const all = m.lines.join("\n");
    expect(all).toMatch(/Open it in Jobber: https:\/\/secure\.getjobber\.com\/quotes\/1/);
    expect(all).toMatch(/What Clark still needs to check or price:\n- Pressure washing: Clark to price\.\n- Not answered by the customer: how many stories/);
    expect(draftEmail("A", { quoteNumber: "N", total: 1, options: 0, link: null }, { missing: [], clark: [], notes: [] }).lines.join(" ")).toMatch(/Nothing left for Clark/);
  });
  it("never twice for the same moment; a preview record does not stop the real email in approve or live", () => {
    expect(emailDue({}, "takeover", true)).toBe(true);
    const sent = { emails: [{ moment: "takeover" as const, at: "", to: ["k@x.com"], subject: "s", lines: [], status: "k@x.com: sent" }] };
    expect(emailDue(sent, "takeover", true)).toBe(false);
    expect(emailDue(sent, "draft", true)).toBe(true);
    const failed = { emails: [{ ...sent.emails[0], status: "k@x.com: failed (x)" }] };
    expect(emailDue(failed, "takeover", true)).toBe(false);
    const would = { emails: [{ ...sent.emails[0], status: "would email" }] };
    expect(emailDue(would, "takeover", false)).toBe(false);
    expect(emailDue(would, "takeover", true)).toBe(true);
  });
  it("the setting takes only good addresses", async () => {
    const { validSetting, effectiveValues } = await import("../src/settings");
    expect(validSetting("QUOTE_DRAFT_EMAILS", "Kristina@thepartridgestandard.com")).toBeNull();
    expect(validSetting("QUOTE_DRAFT_EMAILS", "a@b.com, c@d.org")).toBeNull();
    expect(validSetting("QUOTE_DRAFT_EMAILS", "a@b.com, nope")).not.toBeNull();
    expect(validSetting("QUOTE_DRAFT_EMAILS", "")).not.toBeNull();
    expect(effectiveValues({} as Env, {}).QUOTE_DRAFT_EMAILS).toBe("Kristina@thepartridgestandard.com");
  });
});

describe("any lead, whatever was said", () => {
  it("the readers ask whether they want work quoted, never what our side promised", () => {
    for (const r of [CALL_READER, TEXT_READER]) {
      expect(r).not.toMatch(/whether our side promised|send us some pics/);
      expect(r).toMatch(/does not matter what our side said/);
      expect(r).toMatch(/suppliers or vendors/);
    }
  });
  it("the verdict: a lead only when they want Dunzo work quoted", () => {
    expect(leadVerdict({ lead: true, about: "dunzo" }).yes).toBe(true);
    expect(leadVerdict({ lead: true, about: "lights" })).toEqual({ yes: false, why: "about Santa's Lights" });
    expect(leadVerdict({ lead: false, about: "dunzo", kind: "supplier" }).yes).toBe(false);
    expect(leadVerdict({ promised: true, about: "dunzo" }).yes).toBe(false);
    expect(leadVerdict({}).yes).toBe(false);
  });
  it("a call grade decides only a clear yes, a not interested or Santa's Lights; anything else is read", () => {
    expect(gradeVerdict("dunzo", "Quote to send")?.yes).toBe(true);
    expect(gradeVerdict("dunzo", "Photos requested")?.yes).toBe(true);
    expect(gradeVerdict("dunzo", "Not interested")?.yes).toBe(false);
    expect(gradeVerdict("lights", "Quote to send")?.yes).toBe(false);
    expect(gradeVerdict("dunzo", "No clear next step")).toBeNull();
    expect(gradeVerdict("dunzo", "Booked")).toBeNull();
    expect(gradeVerdict(null, "Other")).toBeNull();
  });
  it("brand new numbers texting the Dunzo line are found, grouped by number, newest first, once", () => {
    const m = (id: string, from: string, text: string, at: string, o: Partial<{ direction: string; phoneNumberId: string }> = {}) => ({ id, from, text, createdAt: at, direction: "incoming", phoneNumberId: "PND", ...o });
    const msgs = [
      m("1", "(916) 555-0101", "Hi, can I get a quote", "2026-12-11T18:00:00Z"),
      m("2", "+19165550101", "for gutter cleaning, 2 story", "2026-12-11T18:01:00Z"),
      m("3", "+19165550102", "Do you do solar panels?", "2026-12-11T18:05:00Z"),
      m("4", "+19165550103", "hello", "2026-12-11T18:06:00Z", { phoneNumberId: "PNL" }),
      m("5", "+19165550104", "we are on our way", "2026-12-11T18:07:00Z", { direction: "outgoing" }),
      m("6", "+19165550999", "team test", "2026-12-11T18:08:00Z"),
      m("7", "+19165550105", "known", "2026-12-11T18:09:00Z"),
    ];
    const o = { line: "PND", team: ["+19165550999"], known: new Set(["+19165550105"]), judged: new Set<string>() };
    const got = textCandidates(msgs, o);
    expect(got.map((g) => g.phone)).toEqual(["+19165550102", "+19165550101"]);
    expect(got[1].texts).toEqual(["Hi, can I get a quote", "for gutter cleaning, 2 story"]);
    expect(textCandidates(msgs, { ...o, judged: new Set(["3"]) }).map((g) => g.phone)).toEqual(["+19165550101"]);
    // A new message from a number judged before is looked at again, with all their texts.
    expect(textCandidates(msgs, { ...o, judged: new Set(["1", "3"]) })[0].ids).toEqual(["1", "2"]);
  });
  it("a texter the team is already answering from the Dunzo line is not taken over, and a lead starts at their first text", () => {
    const m = (id: string, from: string, text: string, at: string, o: Partial<{ direction: string; phoneNumberId: string; to: string[] }> = {}) => ({ id, from, text, createdAt: at, direction: "incoming", phoneNumberId: "PND", ...o });
    const o = { line: "PND", team: [], known: new Set<string>(), judged: new Set(["1"]) };
    const msgs = [
      m("1", "+19165550101", "Hi, is this Dunzo?", "2026-12-11T18:00:00Z"),
      m("2", "+19165550199", "Yes, how can we help?", "2026-12-11T18:01:00Z", { direction: "outgoing", to: ["(916) 555-0101"] }),
      m("3", "+19165550101", "Need my gutters cleaned, 2 story", "2026-12-11T18:03:00Z"),
    ];
    expect(textCandidates(msgs, o)).toEqual([]);
    // A reply from another line, or to another number, does not count.
    const other = msgs.map((x) => (x.id === "2" ? { ...x, phoneNumberId: "PNL" } : x));
    const g = textCandidates(other, o)[0];
    expect(g.ids).toEqual(["1", "3"]);
    expect(g.first).toBe("2026-12-11T18:00:00Z");
    expect(g.last).toBe("2026-12-11T18:03:00Z");
    expect(textCandidates(msgs.map((x) => (x.id === "2" ? { ...x, to: ["+19165550102"] } : x)), o)[0].phone).toBe("+19165550101");
    // A team text from before their first text in the window does not hide them.
    expect(textCandidates(msgs.map((x) => (x.id === "2" ? { ...x, createdAt: "2026-12-11T17:50:00Z" } : x)), o)[0].ids).toEqual(["1", "3"]);
  });
  it("the placeholder names are never used as a customer's name", () => {
    expect(PLACEHOLDER_NAMES).toEqual(expect.arrayContaining(["New caller", "New texter"]));
  });
  it("an opt out is never a lead", () => {
    expect(isOptOut("STOP")).toBe(true);
    expect(isOptOut("stop texting me please")).toBe(false);
    expect(isOptOut("Can you stop by and quote the gutters")).toBe(false);
  });
});

describe("the take over email in a step", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  const world = () => {
    const calls: { method: string; url: string; body: unknown }[] = [];
    const j = (x: unknown) => new Response(JSON.stringify(x), { status: 200, headers: { "content-type": "application/json" } });
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      const method = init?.method ?? "GET";
      calls.push({ method, url, body: init?.body ? (() => { try { return JSON.parse(String(init.body)); } catch { return String(init.body); } })() : null });
      if (url.includes("/rest/v1/integrations")) return j([{ provider: "jobber:dunzo", access_token: "t", refresh_token: "r", expires_at: "2030-01-01T00:00:00Z" }]);
      if (url.includes("getjobber.com")) return j({ data: { c0: { nodes: [] } } });
      if (url.includes("/rest/v1/")) return method === "PATCH" ? j([{ id: 7 }]) : method === "GET" ? j([]) : new Response("", { status: 201 });
      if (url.includes("/contacts/upsert")) return j({ contact: { id: "kc" } });
      if (url.includes("/conversations/messages") && method === "POST") return j({ messageId: "m1" });
      if (url.includes("/opportunities/pipelines")) return j({ pipelines: [] });
      if (url.includes("/opportunities/search")) return j({ opportunities: [] });
      if (url.includes("/contacts/c1/notes")) return j({ notes: [] });
      if (url.includes("/contacts/c1")) return j({ contact: { id: "c1", firstName: "Ann", phone: "+19165550100", tags: [], locationId: "LOCD" } });
      if (url.includes("/conversations/search")) return j({ conversations: [] });
      if (url.includes("anthropic")) return new Response("{}", { status: 500 });
      return j({});
    });
    return calls;
  };
  const row = (): QbRow => ({ id: 7, created_at: "", body: lead({ status: "waiting", leadAt: "2026-12-11T19:50:00Z" }) });
  const at = Date.parse("2026-12-11T20:00:00Z"); // noon Pacific
  const emailsSent = (calls: { method: string; url: string; body: unknown }[]) => calls.filter((c) => c.method === "POST" && c.url.includes("/conversations/messages") && (c.body as { type?: string })?.type === "Email");
  it("preview: written down as Would email Kristina, nothing emailed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(at));
    const calls = world();
    const { stepLead } = await import("../src/quotebot");
    await stepLead(env("preview"), row(), "preview", "first", at);
    expect(emailsSent(calls)).toHaveLength(0);
    const saved = calls.filter((c) => c.method === "PATCH" && c.url.includes("library?id=eq.7")).map((c) => (c.body as { body: QbLead }).body).pop()!;
    expect(saved.emails?.[0]).toMatchObject({ moment: "takeover", status: "would email", to: ["Kristina@thepartridgestandard.com"] });
    expect(saved.emails?.[0].lines[0]).toMatch(/^On it: Ann Lee \(web form, \+19165550100\) had no action on a quote in 5 minutes\. Quote draft is getting the details\.$/);
    expect(saved.log.some((x) => /^Would email Kristina: On it: Ann Lee/.test(x.what))).toBe(true);
  });
  it("live: emailed once through GoHighLevel, and not again on the next step", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(at));
    const calls = world();
    const { stepLead } = await import("../src/quotebot");
    await stepLead(env("live"), row(), "live", "first", at);
    const sent = emailsSent(calls);
    expect(sent).toHaveLength(1);
    expect((sent[0].body as { subject: string }).subject).toMatch(/^On it: Ann Lee/);
    expect(calls.some((c) => c.url.includes("/contacts/upsert") && (c.body as { email?: string })?.email === "Kristina@thepartridgestandard.com")).toBe(true);
    const saved = calls.filter((c) => c.method === "PATCH" && c.url.includes("library?id=eq.7")).map((c) => (c.body as { body: QbLead }).body).pop()!;
    expect(saved.emails).toHaveLength(1);
    expect(saved.emails?.[0].status).toMatch(/sent/);
    // The next step on the same lead (it is still waiting after the problem) emails nothing more.
    const again = world();
    await stepLead(env("live"), { id: 7, created_at: "", body: { ...saved, lastStepAt: null, lastErrorAt: null } }, "live", "first", at + 20 * 60_000);
    expect(emailsSent(again)).toHaveLength(0);
  });
  it("live: a brand new texter with no name is added to GoHighLevel with no name, as a Quo text", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(at));
    const calls = world();
    const { stepLead } = await import("../src/quotebot");
    const r: QbRow = { id: 7, created_at: "", body: lead({ status: "waiting", leadAt: "2026-12-11T19:50:00Z", source: "text", contactId: null, name: "New texter", phone: "+19165550177" }) };
    await stepLead(env("live"), r, "live", "first", at);
    const up = calls.filter((c) => c.url.includes("/contacts/upsert") && (c.body as { phone?: string })?.phone === "+19165550177");
    expect(up).toHaveLength(1);
    expect(up[0].body).toMatchObject({ source: "Quo Text" });
    expect(up[0].body).not.toHaveProperty("firstName");
    expect(up[0].body).not.toHaveProperty("lastName");
  });
});

describe("guards, filters and the thorough clean (owner, 2026-12-11)", () => {
  const base: QbFacts = { services: ["cleaning"], street1: "1 Main St", zip: "95630", stories: 1, homeSqft: 1800 };
  it("whether guards are on is a must have on any clean, and with none on so is the downspout count", () => {
    expect(guardsQuestion(base)).toBe(true);
    expect(stillNeeded(base, 0).required).toEqual(["guardsOn", "downspouts"]);
    expect(stillNeeded({ ...base, guardsOn: "no" }, 0).required).toEqual(["downspouts"]);
    expect(stillNeeded({ ...base, guardsOn: "yes" }, 0).required).toEqual([]);
    expect(stillNeeded({ ...base, guardsOn: "no", downspouts: 6 }, 0).required).toEqual([]);
    // Buying guards or new gutters: not asked.
    expect(guardsQuestion({ ...base, services: ["cleaning", "guards"] })).toBe(false);
    expect(stillNeeded({ ...base, services: ["solar"], panels: 10 }, 0).required).not.toContain("guardsOn");
  });
  it("the must haves are asked before the nice to knows, within the 5 asks", () => {
    const n = stillNeeded({ services: ["cleaning"] }, 0);
    expect(n.required.slice(-2)).toEqual(["guardsOn", "downspouts"]);
    expect(n.helpful).not.toContain("guardsOn");
    // Required ones are asked two at a time; nice to knows only once nothing is required.
    expect(nextAsk({ required: ["guardsOn", "downspouts"], helpful: ["trees", "lastClean"] })).toEqual(["guardsOn", "downspouts"]);
    expect(decideNext({ required: ["guardsOn"], helpful: [], asks: 4, wantsCall: false, wantsInPerson: false, upset: false, notInterested: false, outside: false, videoOffered: false })).toBe("ask");
    expect(decideNext({ required: ["guardsOn"], helpful: [], asks: 5, wantsCall: false, wantsInPerson: false, upset: false, notInterested: false, outside: false, videoOffered: false })).toBe("draft");
  });
  it("no guards: one filter per downspout, ticked, whatever was said about trees", () => {
    const f: QbFacts = { ...base, guardsOn: "no", downspouts: 5, trees: false };
    expect(filtersByDefault(f)).toBe(true);
    expect(filterCount(f)).toBe(5);
    const d = buildDraft(f, PRODUCTS, { pastJobs: 0, photos: 0 });
    const fl = d.lines.find((l) => l.name === "Downspout Filter")!;
    expect(fl.recommended).toBe(true);
    expect(fl.quantity * fl.unitPrice).toBe(5 * 60);
    expect(d.clark.join(" ")).toMatch(/one per downspout/);
  });
  it("guards on: today's rule, filters only as an unticked option when trees or clogging came up", () => {
    expect(filterCount({ ...base, guardsOn: "yes", downspouts: 5 })).toBe(0);
    expect(filterCount({ ...base, guardsOn: "yes", downspouts: 5, trees: true })).toBe(5);
    const d = buildDraft({ ...base, guardsOn: "yes", downspouts: 5, trees: true }, PRODUCTS, { pastJobs: 0, photos: 0 });
    expect(d.lines.find((l) => l.name === "Downspout Filter")!.recommended).toBe(false);
  });
  it("no guards and the count never came: the filter goes on at $0 and Clark is told", () => {
    const d = buildDraft({ ...base, guardsOn: "no" }, PRODUCTS, { pastJobs: 0, photos: 0 });
    const fl = d.lines.find((l) => l.name === "Downspout Filter")!;
    expect(fl.unitPrice).toBe(0);
    expect(fl.recommended).toBe(true);
    expect(fl.description).not.toMatch(/clark|not known/i);
    expect(d.clark.join(" ")).toMatch(/number of downspouts is not known/);
  });
  it("the cleaning product's own filter words show $60, and no optional add on when filters are ticked", () => {
    const desc = "One time gutter cleaning.\n\nAsk about our Downspout filters!\n- Optional add-on: Downspout filter installation. ($70 per downspout)\n\nImportant note:\n- Underground drainage checked.";
    const prods = PRODUCTS.map((p) => (p.name === "Gutter Cleaning - One time" ? { ...p, description: desc } : p.name === "Downspout Filter" ? { ...p, defaultUnitCost: 70 } : p));
    const d = buildDraft({ ...base, guardsOn: "no", downspouts: 6 }, prods, { pastJobs: 0, photos: 0 });
    const cl = d.lines.find((l) => /cleaning/i.test(l.name))!;
    expect(cl.recommended).toBe(true);
    expect(cl.description).not.toMatch(/\$70|optional add|ask about our downspout/i);
    expect(cl.description).toMatch(/Underground drainage/);
    expect(d.clark.join(" ")).toMatch(/Jobber products list: the filter price there is not \$60/);
    // Guards on: the cleaning line stays ticked (its description mentions filters) and the price reads $60.
    const g = buildDraft({ ...base, guardsOn: "yes", downspouts: 6 }, prods, { pastJobs: 0, photos: 0 });
    const gl = g.lines.find((l) => /cleaning/i.test(l.name))!;
    expect(gl.recommended).toBe(true);
    expect(gl.description).not.toMatch(/\$70/);
    expect(filterWords("($70 per downspout)", false)).toBe("($60 per downspout)");
    expect(staleFilterPrice("($70 per downspout)")).toBe(true);
    expect(staleFilterPrice("($60 per downspout)")).toBe(false);
  });
  it("nothing they asked for is dropped: own $0 lines, or named for Clark", () => {
    const d = buildDraft({ ...base, guardsOn: "no", downspouts: 6, extras: ["roof wash", "tree trim", "downspout extension", "vent cleaning", "bird proofing on 3 vents"] }, PRODUCTS, { pastJobs: 0, photos: 0 });
    const all = [...d.lines.map((l) => l.name), ...d.clark].join(" | ").toLowerCase();
    for (const w of ["roof wash", "tree trim", "downspout extension", "vent", "bird proofing"]) expect(all).toContain(w);
    expect(d.lines.some((l) => /extension/i.test(l.name))).toBe(true);
    expect(extraWords("vent cleaning")).toEqual(["vent"]);
  });
  it("a must have the customer does not know is asked twice at most, then left for Clark", () => {
    const f: QbFacts = { ...base, guardsOn: "no" };
    expect(stillNeeded(f, 0).required).toContain("downspouts");
    expect(stillNeeded({ ...f, askedRequired: { downspouts: 1 } }, 0).required).toContain("downspouts");
    const n = stillNeeded({ ...f, askedRequired: { downspouts: 2 } }, 0);
    expect(n.required).not.toContain("downspouts");
    expect(n.clark.join(" ")).toMatch(/Number of downspouts: asked twice/);
    // The $0 filter line still goes on for Clark to set.
    const d = buildDraft({ ...f, askedRequired: { downspouts: 2 } }, PRODUCTS, { pastJobs: 0, photos: 0 });
    expect(d.lines.find((l) => l.name === "Downspout Filter")!.unitPrice).toBe(0);
    const g = stillNeeded({ ...base, askedRequired: { guardsOn: 2, downspouts: 2 } }, 0);
    expect(g.required).not.toContain("guardsOn");
    expect(g.clark.join(" ")).toMatch(/Whether guards are on now: asked twice/);
  });
  it("filters are $60 each, everywhere", () => {
    expect(PRICE_BOOK.filter).toBe(60);
    expect(ALLOWED_PRICES).toContain(60);
    expect(ALLOWED_PRICES).not.toContain(59);
    expect(BUSINESS_KNOWLEDGE).toMatch(/Downspout filters: \$60 each/);
    expect(BUSINESS_KNOWLEDGE).not.toMatch(/\$59\b/);
  });
  it("a clean gets the thorough hand clean as an unticked option at $200, ticked when they asked", () => {
    const d = buildDraft({ ...base, guardsOn: "yes" }, PRODUCTS, { pastJobs: 0, photos: 0 });
    const t = d.lines.find((l) => l.name === "Thorough hand clean")!;
    expect(t.unitPrice).toBe(200);
    expect(t.recommended).toBe(false);
    expect(t.description).toMatch(/by hand/);
    expect(t.description).not.toMatch(/[\u2013\u2014-]/);
    expect(PRICE_BOOK.thoroughClean).toBe(200);
    expect(ALLOWED_PRICES).toContain(200);
    expect(BUSINESS_KNOWLEDGE).toMatch(/Thorough hand clean/);
    const asked = buildDraft({ ...base, guardsOn: "yes", thorough: true }, PRODUCTS, { pastJobs: 0, photos: 0 });
    expect(asked.lines.find((l) => l.name === "Thorough hand clean")!.recommended).toBe(true);
    expect(asked.total).toBe(d.total + 200);
    // No clean charged (guards include it, or solar only): no thorough line.
    expect(buildDraft({ services: ["solar"], stories: 1, panels: 10 }, PRODUCTS, { pastJobs: 0, photos: 0 }).lines.some((l) => /thorough/i.test(l.name))).toBe(false);
    expect(mergeFacts({}, { thorough: true }).thorough).toBe(true);
    expect(mergeFacts({}, { thorough: "yes" }).thorough).toBeUndefined();
  });
});

describe("vague quotes (owner, 2026-12-11)", () => {
  it("vagueText takes the measurements out and keeps the words", () => {
    expect(vagueText("Gutter cleaning, 1 story")).toBe("Gutter cleaning");
    expect(vagueText("LeafBlaster Pro Micro Mesh, 2 story, normal cleaning and prep included")).toBe("LeafBlaster Pro Micro Mesh, normal cleaning and prep included");
    expect(vagueText("Quantity 150.\nPrice includes the guard minimum.")).toBe("Price includes the guard minimum.");
    expect(vagueText("1800 sq ft.")).toBe("");
    expect(vagueText("Cleaning for a 2,400 sq ft two story home")).toBe("Cleaning for a");
    expect(vagueText("About 140 ft + 20 of gutter")).toBe("of gutter");
    expect(vagueText("Clean 20 panels")).toBe("Clean");
    expect(vagueText("Add 6 downspouts and 6 filters")).toBe("Add and");
    expect(vagueText("Clog Hog downspout filter, 1 free (buy 10 get 1 free)")).toBe("Clog Hog downspout filter");
    // The product they buy is not a measurement of their home.
    expect(vagueText('7" Seamless Gutter Replacement')).toBe('7" Seamless Gutter Replacement');
    expect(vagueText("2x3 Square Downspout")).toBe("2x3 Square Downspout");
    expect(vagueText("Gutter Cleaning - One time")).toBe("Gutter Cleaning - One time");
  });
  it("a per foot line becomes one price; filters and downspouts keep the quantity that makes the price", () => {
    const l = vagueLine({ name: "Gutter Guard - LeafBlaster Pro Micro-Mesh", description: "150 LF.", quantity: 150, unitPrice: 13, saveToProductsAndServices: false, optional: true, recommended: true, productOrServiceId: "p1" });
    expect(l.quantity).toBe(1);
    expect(l.unitPrice).toBe(1950);
    expect(l.description).toBe("");
    const fl = vagueLine({ name: "Downspout Filter", description: "", quantity: 5, unitPrice: 60, saveToProductsAndServices: false, optional: true, recommended: true, productOrServiceId: "p7" });
    expect(fl.quantity).toBe(5);
  });
  it("nothing the customer reads on any draft holds a measurement, and the numbers stay with the team", () => {
    const cases: QbFacts[] = [
      { services: ["cleaning"], stories: 2, homeSqft: 2400, guardsOn: "no", downspouts: 7 },
      { services: ["guards"], stories: 2, lf: 160 },
      { services: ["install"], stories: 1, lf: 140, gutterSize: 7 },
      { services: ["solar"], stories: 1, panels: 24 },
      { services: ["solar"], stories: 1, panels: 24, nests: true },
      { services: ["roof"], stories: 1, roofSqft: 2200, condition: "moss on the north side" },
      { services: ["downspouts"], stories: 2, downspoutJob: { kind: "replace", count: 3 }, downspoutSize: "3x4" },
      { services: ["cleaning"], stories: 3, homeSqft: 3200, guardsOn: "no", downspouts: 12, trees: true },
      { services: ["guards"], stories: 1 },
    ];
    for (const f of cases) {
      const d = buildDraft(f, PRODUCTS, { pastJobs: 0, photos: 1 });
      const said = [d.title, ...d.lines.flatMap((l) => [l.name, l.description])].join("\n");
      expect(measureProblems(said), JSON.stringify(f) + "\n" + said).toEqual([]);
      for (const l of d.lines) if (!/filter|downspout/i.test(l.name)) expect(l.quantity).toBe(1);
      // The numbers are kept for the team (a guard job with no length has nothing priced yet).
      if (f.lf || f.homeSqft || f.panels || f.roofSqft || f.downspoutJob) expect(d.priced.length).toBeGreaterThan(0);
    }
    const f: QbFacts = { services: ["guards"], stories: 2, lf: 160 };
    const d = buildDraft(f, PRODUCTS, { pastJobs: 0, photos: 1 });
    expect(d.priced.join(" ")).toMatch(/160 LF/);
    const note = teamNote(lead({ facts: f }), d, []);
    expect(note).toMatch(/160 LF/);
    expect(note).toMatch(/Gutters: 160 ft/);
    const mail = draftEmail("Ann Lee", { quoteNumber: "9", total: d.total, options: d.options, link: null }, d);
    expect(mail.lines.join("\n")).toMatch(/160 LF/);
    expect(pricedLines({ groups: [], total: 0, needs: [], management: [], notes: [] })).toEqual([]);
  });
});

describe("work nothing covers (owner, 2026-12-11)", () => {
  it("our own short vague line at $0, flagged for Clark", () => {
    const d = buildDraft({ services: ["cleaning"], stories: 1, homeSqft: 1500, guardsOn: "yes", extras: ["bird proofing on 3 vents", "patio cover clean"] }, PRODUCTS, { pastJobs: 0, photos: 0 });
    const b = d.lines.find((l) => /bird proofing/i.test(l.name))!;
    expect(b.name).toBe("Bird proofing on vents");
    expect(b.unitPrice).toBe(0);
    expect(b.recommended).toBe(true);
    expect(b.description).toBe("");
    expect(d.lines.some((l) => l.name === "Patio cover clean")).toBe(true);
    expect(d.clark.join(" ")).toMatch(/Bird proofing on vents: they asked for it.*Clark to price/);
    expect(d.clark.join(" ")).toMatch(/bird proofing on 3 vents/);
  });
  it("an extra the draft already covers is not doubled", () => {
    const d = buildDraft({ services: ["cleaning"], stories: 1, homeSqft: 1500, guardsOn: "no", downspouts: 4, extras: ["downspout filters", "deep clean"] }, PRODUCTS, { pastJobs: 0, photos: 0 });
    expect(d.lines.filter((l) => /filter/i.test(l.name))).toHaveLength(1);
    expect(d.lines.find((l) => l.name === "Thorough hand clean")!.recommended).toBe(true);
    expect(ownLineName("  re-hang the sagging run, 20 ft. ")).toBe("Re hang the sagging run");
  });
  it("a $0 line for something nobody knew carries no internal words", () => {
    const d = buildDraft({ services: ["guards"], stories: 1 }, PRODUCTS, { pastJobs: 0, photos: 2 });
    for (const l of d.lines) expect(l.description).not.toMatch(/clark|not known|was not/i);
    const n = buildDraft({ services: ["solar"], stories: 1, panels: 20, nests: true }, PRODUCTS, { pastJobs: 0, photos: 0 }).lines.find((l) => /nest/i.test(l.name))!;
    expect(n.description).not.toMatch(/clark/i);
  });
});
