import { describe, it, expect } from "vitest";
import { dueWhy, pickDue, checkText, signed, stablePrompt, threadWhy, toCand, jobWords, custKey, ciSlot, ciMode, type Cand } from "../src/checkin";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-11T20:00:00Z"); // Friday noon Pacific
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const ahead = (d: number) => new Date(NOW + d * DAY).toISOString();
let n = 0;
const cand = (o: Partial<Cand> = {}): Cand => { n++; return { account: "dunzo", jobId: "J" + n, jobNumber: String(500 + n), clientId: "C" + n, client: "Pat Lee", first: "Pat", phone: "+19165550100", smsStopped: false, title: "Gutter cleaning", items: ["Gutter cleaning"], approvedAt: ago(10), next: null, ...o }; };

describe("Kip: who is due a check in", () => {
  it("the first one a week after approval, when the visit is not booked or more than a week away", () => {
    expect(dueWhy(cand({ approvedAt: ago(3) }), undefined, NOW)).toMatchObject({ due: false, why: expect.stringMatching(/less than 7 days/) });
    expect(dueWhy(cand({ approvedAt: ago(8) }), undefined, NOW)).toEqual({ due: true, reason: "waiting" });
    expect(dueWhy(cand({ approvedAt: ago(8), next: ahead(10) }), undefined, NOW)).toEqual({ due: true, reason: "waiting" });
    expect(dueWhy(cand({ approvedAt: ago(8), next: ahead(5) }), undefined, NOW)).toMatchObject({ due: false, why: expect.stringMatching(/within a week/) });
    expect(dueWhy(cand({ approvedAt: ago(20), next: ahead(1) }), undefined, NOW)).toMatchObject({ due: false, why: expect.stringMatching(/two days/) });
  });
  it("at most once every 7 days", () => {
    expect(dueWhy(cand({ approvedAt: ago(20) }), { at: ago(6.9) }, NOW).due).toBe(false);
    expect(dueWhy(cand({ approvedAt: ago(20) }), { at: ago(7) }, NOW).due).toBe(true);
    // Even a push waits for the 7 days.
    expect(dueWhy(cand({ approvedAt: ago(20), pushed: { at: ago(1), from: "2026-12-12", days: 5 } }), { at: ago(3) }, NOW).due).toBe(false);
  });
  it("straight after a push of 3 days or more, even inside the first week", () => {
    expect(dueWhy(cand({ approvedAt: ago(2), next: ahead(6), pushed: { at: ago(0.1), from: "2026-12-14", days: 3 } }), undefined, NOW)).toEqual({ due: true, reason: "pushed" });
    expect(dueWhy(cand({ approvedAt: ago(2), next: ahead(6), pushed: { at: ago(0.1), from: "2026-12-14", days: 2 } }), undefined, NOW).due).toBe(false);
    // A push they were already told about (a check in after it) does not count again.
    expect(dueWhy(cand({ approvedAt: ago(30), next: ahead(4), pushed: { at: ago(20), from: "2026-11-30", days: 4 } }), { at: ago(10) }, NOW).due).toBe(false);
  });
  it("picks one text per customer, pushed first, and leaves anyone skipped today", () => {
    const a = cand({ clientId: "X", approvedAt: ago(30) }), a2 = cand({ clientId: "X", approvedAt: ago(30) });
    const p = cand({ approvedAt: ago(2), next: ahead(9), pushed: { at: ago(0.1), from: "2026-12-14", days: 4 } });
    const sk = cand({ approvedAt: ago(40) });
    const s = { sent: {}, previewSent: {}, skips: { [custKey(sk)]: { at: ago(0.2), why: "opted out" } } };
    const got = pickDue([a, a2, p, sk], s, "live", NOW, 5);
    expect(got.map((x) => x.jobId)).toEqual([p.jobId, a.jobId]);
    // Preview keeps its own record, so a preview text never counts as a real one.
    const s2 = { sent: {}, previewSent: { [custKey(a)]: { at: ago(1), mode: "preview" as const, jobNumber: a.jobNumber, text: "x", status: "would send" } }, skips: {} };
    expect(pickDue([a], s2, "preview", NOW, 5)).toHaveLength(0);
    expect(pickDue([a], s2, "live", NOW, 5)).toHaveLength(1);
  });
});

describe("Kip: the text checks", () => {
  const ok = "Hi Pat, just checking in on your gutter clean. You are on our list and we have not forgotten you. We will let you know the day before we come, and you can reply here with any questions.\nThe Dunzo Gutters team";
  it("a friendly text signed by the team passes", () => {
    expect(checkText(ok, "dunzo")).toEqual([]);
  });
  it("refuses dates, days, times, numbers, prices, dashes, links, a person, and no sign off", () => {
    const bad = (t: string) => checkText(t.replace("questions.", "questions.") , "dunzo");
    expect(bad(ok.replace("just checking in", "on the 18th, checking in")).join()).toMatch(/number/);
    expect(bad(ok.replace("just checking in", "we will see you Tuesday")).join()).toMatch(/day, a month/);
    expect(bad(ok.replace("just checking in", "we should be there next week")).join()).toMatch(/day, a month|date/);
    expect(bad(ok.replace("just checking in", "about 2pm")).join()).toMatch(/number/);
    expect(bad(ok.replace("just checking in", "the price stays the same")).join()).toMatch(/price/);
    expect(bad(ok.replace("just checking in", "a quick check-in")).join()).toMatch(/dash|hyphen/);
    expect(bad(ok.replace("just checking in", "it is — coming")).join()).toMatch(/dash|hyphen/);
    expect(bad(ok.replace("questions.", "questions. https://dunzogutters.com")).join()).toMatch(/link/);
    expect(bad(ok.replace("just checking in", "I'm checking in")).join()).toMatch(/one person/);
    expect(checkText(ok.replace("\nThe Dunzo Gutters team", ""), "dunzo").join()).toMatch(/not signed/);
    expect(checkText(ok, "lights").join()).toMatch(/not signed The Santa's Lights team/);
    expect(checkText("x".repeat(400) + "\nThe Dunzo Gutters team", "dunzo").join()).toMatch(/too long/);
  });
  it("signs as the team, replacing a sign off the writer added", () => {
    expect(signed("Hi Pat, you are on our list. Cheers, the Dunzo team", "dunzo")).toBe("Hi Pat, you are on our list.\nThe Dunzo Gutters team");
    expect(signed("\"Hi Sam, all good on our side.\"", "lights")).toBe("Hi Sam, all good on our side.\nThe Santa's Lights team");
    expect(signed("Hi Pat — you are on the list", "dunzo")).not.toMatch(/—/);
  });
  it("the cached part of the prompt is long enough to cache and has no sample lines", () => {
    for (const a of ["dunzo", "lights"] as const) {
      const p = stablePrompt(a);
      expect(p.length).toBeGreaterThanOrEqual(2400);
      expect(p).toBe(stablePrompt(a)); // stable
      expect(p).toMatch(/Never give or hint at a date/);
      expect(p).not.toMatch(/e\.g\.|for example: "/i);
    }
  });
});

describe("Kip: the conversation and the job list", () => {
  const msg = (direction: string, body: string, d: number) => ({ direction, body, dateAdded: ago(d) });
  it("leaves alone anyone who texted with anyone in the last 5 days, or has our question open", () => {
    expect(threadWhy([msg("inbound", "thanks!", 2)], NOW)).toMatch(/5 days/);
    expect(threadWhy([msg("outbound", "On our way", 4.5)], NOW)).toMatch(/5 days/);
    expect(threadWhy([msg("outbound", "Do you have gutter guards on?", 8)], NOW)).toMatch(/question/);
    expect(threadWhy([msg("outbound", "Do you have gutter guards on?", 9), msg("inbound", "no", 8)], NOW)).toBeNull();
    expect(threadWhy([{ direction: "outbound", body: "call", dateAdded: ago(1), messageType: "TYPE_ACTIVITY_CONTACT" }], NOW)).toBeNull();
  });
  const gj = (o: Record<string, unknown> = {}) => ({ id: "J1", jobNumber: 1201, title: "Gutter cleaning", jobStatus: "upcoming", createdAt: ago(12), quote: { transitionedAt: ago(10) },
    client: { id: "C1", firstName: "Pat", name: "Pat Lee", phones: [{ number: "(916) 555 0100", primary: true }] }, lineItems: { nodes: [{ name: "Gutter cleaning" }] },
    visits: { nodes: [{ id: "V2", startAt: ahead(12), isComplete: false }, { id: "V1", startAt: ahead(9), isComplete: false }] }, ...o });
  it("a waiting job becomes a candidate with its next visit; done, started, test and takedown jobs do not", () => {
    const c = toCand("dunzo", gj() as never, NOW)!;
    expect(c).toMatchObject({ jobNumber: "1201", first: "Pat", next: ahead(9), approvedAt: ago(10), phone: "+19165550100" });
    expect(toCand("dunzo", gj({ visits: { nodes: [{ id: "V", startAt: null, isComplete: false }] } }) as never, NOW)!.next).toBeNull();
    expect(toCand("dunzo", gj({ visits: { nodes: [{ id: "V", startAt: ago(1), isComplete: true }, { id: "W", startAt: ahead(3), isComplete: false }] } }) as never, NOW)).toBeNull();
    expect(toCand("dunzo", gj({ jobStatus: "archived" }) as never, NOW)).toBeNull();
    expect(toCand("dunzo", gj({ title: "Vic Testing 1234" }) as never, NOW)).toBeNull();
    expect(toCand("lights", gj({ title: "Takedown 2027" }) as never, NOW)).toBeNull();
    expect(toCand("dunzo", gj({ quote: { transitionedAt: ago(120) } }) as never, NOW)).toBeNull();
  });
  it("names the job in plain words", () => {
    expect(jobWords("dunzo", "Gutter cleaning", [])).toBe("the gutter clean");
    expect(jobWords("dunzo", "Repair", ["Reseal corners"])).toBe("the gutter repair");
    expect(jobWords("dunzo", "Seamless gutter install", [])).toBe("their new gutters");
    expect(jobWords("lights", "Permanent lighting", [])).toBe("their permanent lights");
    expect(jobWords("lights", "Christmas lights", [])).toBe("their Christmas lights install");
  });
  it("runs on minutes ending 6, and is preview unless set", () => {
    expect([6, 16, 46].every(ciSlot)).toBe(true);
    expect([5, 7, 9, 10].some(ciSlot)).toBe(false);
    expect(ciMode({} as never)).toBe("preview");
    expect(ciMode({ CHECKIN: "live" } as never)).toBe("live");
    expect(ciMode({ CHECKIN: "nonsense" } as never)).toBe("preview");
  });
});
