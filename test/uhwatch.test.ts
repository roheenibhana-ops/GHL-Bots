import { describe, it, expect } from "vitest";
import {
  uwGate, uwKey, pickQueue, textLike, clampCursor, emailKeys, STALE_MS, matchCk, planFound, emailKey, emailDue, uwEmail, uwRecipients, assignDefault, watchOn, harvestItems, watchBlock, replyLine, autoNew, uwSlot,
  type UwItem,
} from "../src/uhwatch";
import { byCustomer, type Finding } from "../src/complaints";
import { validSetting } from "../src/settings";
import type { Env } from "../src/types";

const env = (o: Record<string, string> = {}) => o as unknown as Env;
const item = (key: string, at: string, status: UwItem["status"] = "queued"): UwItem => ({ key, source: "ghl", account: "dunzo", contactId: "c1", text: "x", at, status });

describe("live complaint watch: the check in code", () => {
  it("passes trouble and drops STOP, bare ok or thanks, tapbacks and pictures", () => {
    expect(uwGate("You guys left a mess all over my driveway and nobody called back")).toBe(true);
    expect(uwGate("The gutter is still leaking after you came out")).toBe(true);
    expect(uwGate("STOP")).toBe(false);
    expect(uwGate("ok")).toBe(false);
    expect(uwGate("Thanks!")).toBe(false);
    expect(uwGate("Liked “Sorry about the mess”")).toBe(false);
    expect(uwGate("[sent a photo or attachment]")).toBe(false);
    expect(uwGate("See you Tuesday at 10")).toBe(false);
    expect(uwGate("")).toBe(false);
    expect(uwGate(undefined)).toBe(false);
  });
  it("keys a GoHighLevel text by contact, words and day, a Quo text or call by its id", () => {
    expect(uwKey("ghl", "dunzo", "c1", "Still Leaking ", "2026-12-12")).toBe(uwKey("ghl", "dunzo", "c1", "still leaking", "2026-12-12"));
    expect(uwKey("ghl", "dunzo", "c1", "still leaking", "2026-12-12")).not.toBe(uwKey("ghl", "dunzo", "c1", "still leaking", "2026-12-13"));
    expect(uwKey("calls", "dunzo", "9165550001", "AC123", "")).toBe("calls:dunzo:9165550001:AC123");
  });
  it("on minutes ending 2 only", () => {
    expect([2, 12, 52].every(uwSlot)).toBe(true);
    expect([0, 4, 8, 9, 11].some(uwSlot)).toBe(false);
  });
});

describe("live complaint watch: the queue", () => {
  const now = Date.parse("2026-12-12T20:00:00Z");
  it("picks the oldest first, at most n, and sets aside duplicates and stale ones", () => {
    const rows = [
      { id: 3, body: item("b", "2026-12-12T19:50:00Z") },
      { id: 1, body: item("a", "2026-12-12T19:40:00Z") },
      { id: 2, body: item("a", "2026-12-12T19:41:00Z") },
      { id: 4, body: item("old", "2026-12-08T19:00:00Z") },
      { id: 5, body: item("c", "2026-12-12T19:55:00Z") },
      { id: 6, body: item("d", "2026-12-12T19:30:00Z", "done") },
    ];
    const q = pickQueue(rows, now, 2);
    expect(q.picks.map((r) => r.id)).toEqual([1, 3]);
    expect(q.dups.map((r) => r.id)).toEqual([2]);
    expect(q.stale.map((r) => r.id)).toEqual([4]);
  });
  it("leaves a message another run is reading, retries one a stopped run left once, then sets it aside", () => {
    const reading = (key: string, claimedAt: string, tries: number) => ({ ...item(key, "2026-12-12T19:00:00Z", "reading"), claimedAt, tries });
    const q = pickQueue([
      { id: 1, body: reading("a", "2026-12-12T19:55:00Z", 1) },
      { id: 2, body: item("a", "2026-12-12T19:56:00Z") },
      { id: 3, body: reading("b", "2026-12-12T19:00:00Z", 1) },
      { id: 4, body: reading("c", "2026-12-12T19:00:00Z", 2) },
    ], now, 5);
    expect(q.picks.map((r) => r.id)).toEqual([3]);
    expect(q.dups.map((r) => r.id)).toEqual([2]);
    expect(q.stuck.map((r) => r.id)).toEqual([4]);
  });
  it("never harvests from more than 3 days back", () => {
    expect(clampCursor(undefined, now, "2026-12-12T19:30:00.000Z")).toBe("2026-12-12T19:30:00.000Z");
    expect(clampCursor("2026-12-12T10:00:00Z", now, "x")).toBe("2026-12-12T10:00:00Z");
    expect(clampCursor("2026-11-01T00:00:00Z", now, "x")).toBe(new Date(now - STALE_MS).toISOString());
  });
  it("takes texts from the webhook, never an email, a call or an activity", () => {
    expect(textLike({})).toBe(true);
    expect(textLike({ messageType: "SMS" })).toBe(true);
    expect(textLike({ message: { type: 2 } })).toBe(true);
    expect(textLike({ messageType: "Email" })).toBe(false);
    expect(textLike({ type: "TYPE_EMAIL" })).toBe(false);
    expect(textLike({ message: { type: 3 } })).toBe(false);
    expect(textLike({ messageType: "TYPE_CALL" })).toBe(false);
    expect(textLike({ messageType: "TYPE_ACTIVITY_CONTACT" })).toBe(false);
  });
  it("finds Quo texts and calls that sound like trouble, never the team's own numbers", () => {
    const texts = [
      { account: "dunzo", created_at: "2026-12-12T19:00:00Z", plan: { data: { id: "M1", text: "Your crew broke my downspout", other: "+19165550001", createdAt: "2026-12-12T18:59:00Z" } } },
      { account: "dunzo", created_at: "2026-12-12T19:01:00Z", plan: { data: { id: "M2", text: "Thanks!", other: "+19165550002" } } },
      { account: "lights", created_at: "2026-12-12T19:02:00Z", plan: { data: { id: "M3", text: "The lights are broken again", other: "+19165559999" } } },
    ];
    const calls = [
      { id: "C1", at: "2026-12-12T18:00:00Z", phone: "+19165550003", line: null, about: "lights", direction: "incoming", body: { voicemail: "Half the house is dark and nobody came back" } },
      { id: "C2", at: "2026-12-12T18:10:00Z", phone: "+19165550004", line: null, about: "dunzo", direction: "incoming", body: { quoSummary: "Customer booked a clean for next week" } },
      // The team calling out to say sorry about a leak is not the customer complaining.
      { id: "C3", at: "2026-12-12T18:20:00Z", phone: "+19165550005", line: null, about: "dunzo", direction: "outgoing", body: { quoSummary: "Clark called to say sorry about the leak and arrange a fix" } },
    ];
    const got = harvestItems(texts, calls, ["+19165559999"], (c) => (c.about === "dunzo" || c.about === "lights" ? c.about : "unknown"));
    expect(got.map((g) => [g.source, g.account, g.key])).toEqual([["texts", "dunzo", "texts:dunzo:9165550001:M1"], ["calls", "lights", "calls:lights:9165550003:C1"]]);
    expect(got[1].text).toContain("Voicemail");
  });
});

describe("live complaint watch: joining the list", () => {
  const base: Finding = { key: "k", company: "dunzo", grade: "D", what: "Left a mess", how: "Open", open: true, fix: [], source: "ghl", at: "2026-12-01T00:00:00Z", when: "2026-12-01" };
  it("joins the customer by phone, else by GoHighLevel contact, else makes a new line", () => {
    const list = byCustomer([{ ...base, phone: "+1 916 555 0001" }, { ...base, ghlId: "G77" }]);
    expect(matchCk(list, { phone: "(916) 555-0001", ghlId: "X" })).toEqual({ ck: "p9165550001", exists: true });
    expect(matchCk(list, { phone: "+19165550999", ghlId: "G77" })).toEqual({ ck: "gG77", exists: true });
    expect(matchCk(list, { phone: "+19165550999" })).toEqual({ ck: "p9165550999", exists: false });
  });
  it("a finding carrying a ck joins that line even with another phone", () => {
    const list = byCustomer([{ ...base, ghlId: "G77" }, { ...base, ck: "gG77", phone: "+19165550123", auto: true, when: "2026-12-12" }]);
    expect(list.length).toBe(1);
    expect(list[0].ck).toBe("gG77");
    expect(list[0].issues.length).toBe(2);
    expect(autoNew(list[0], Date.parse("2026-12-02T00:00:00Z"))).toBe(true);
    expect(autoNew(list[0], Date.parse("2026-12-04T00:00:00Z"))).toBe(false);
  });
  const now = "2026-12-12T20:00:00.000Z";
  it("a new customer is found automatically and given to Kristina", () => {
    const r = planFound(undefined, { exists: false, open: true, source: "ghl", day: "2026-12-12", assignTo: "Kristina", now });
    expect(r.kind).toBe("new");
    expect(r.mark.assignee).toBe("Kristina");
    expect(r.mark.log?.map((e) => e.text)).toEqual(["Assigned to Kristina", "Found automatically from a GoHighLevel text on Dec 12"]);
  });
  it("keeps whoever already has the customer", () => {
    const r = planFound({ assignee: "Vic", assignedAt: "2026-12-01T00:00:00Z" }, { exists: true, open: true, source: "calls", day: "2026-12-12", assignTo: "Kristina", now });
    expect(r.kind).toBe("again");
    expect(r.mark.assignee).toBe("Vic");
    expect(r.mark.assignedAt).toBe("2026-12-01T00:00:00Z");
    expect(r.mark.log?.[0].text).toContain("Wrote again upset");
  });
  it("reopens a resolved customer with a new complaint", () => {
    const r = planFound({ resolved: true, fixed: true, resolvedAt: "2026-12-05T00:00:00Z", resolvedBy: "Vic", assignee: "Vic" }, { exists: true, open: true, source: "texts", day: "2026-12-12", assignTo: "Kristina", now });
    expect(r.kind).toBe("reopened");
    expect(r.mark.resolved).toBe(false);
    expect(r.mark.fixed).toBe(false);
    expect(r.mark.resolvedAt).toBeUndefined();
    expect(r.mark.assignee).toBe("Vic");
    expect(r.mark.log?.map((e) => e.text)).toEqual(["Found automatically from a Quo text on Dec 12", "Reopened: new complaint on Dec 12"]);
    // With no mark, a scan finding already put right counts as resolved too.
    expect(planFound(undefined, { exists: true, open: false, source: "ghl", day: "2026-12-12", assignTo: "Vic", now }).kind).toBe("reopened");
  });
  it("reopens a resolved customer even when their line is gone from the list (a rescan running or not finding them)", () => {
    const r = planFound({ resolved: true, resolvedAt: "2026-12-05T00:00:00Z", assignee: "Vic" }, { exists: false, open: true, source: "ghl", day: "2026-12-12", assignTo: "Kristina", now });
    expect(r.kind).toBe("reopened");
    expect(r.mark.resolved).toBe(false);
    expect(planFound({ fixed: true }, { exists: false, open: true, source: "ghl", day: "2026-12-12", assignTo: "Kristina", now }).kind).toBe("reopened");
    // Reopened once: the next upset text the same day is "again", not reopened a second time.
    expect(planFound(r.mark, { exists: true, open: true, source: "ghl", day: "2026-12-12", assignTo: "Kristina", now }).kind).toBe("again");
    // A mark that was never resolved, with the line gone: a new finding.
    expect(planFound({ assignee: "Vic" }, { exists: false, open: true, source: "ghl", day: "2026-12-12", assignTo: "Kristina", now }).kind).toBe("new");
  });
  it("UNHAPPY_ASSIGN picks one of the team, Kristina by default", () => {
    expect(assignDefault(env())).toBe("Kristina");
    expect(assignDefault(env({ UNHAPPY_ASSIGN: "vic" }))).toBe("Vic");
    expect(assignDefault(env({ UNHAPPY_ASSIGN: "Bob" }))).toBe("Kristina");
    expect(watchOn(env())).toBe(true);
    expect(watchOn(env({ UNHAPPY_WATCH: "off" }))).toBe(false);
  });
});

describe("live complaint watch: the email", () => {
  it("goes once per new complaint, and once a day for a customer writing again", () => {
    const k1 = emailKey("new", "p9165550001", "ghl:dunzo:c1:abc:2026-12-12", "2026-12-12");
    expect(emailDue([], k1)).toBe(true);
    expect(emailDue([k1], k1)).toBe(false);
    const a1 = emailKey("again", "p9165550001", "m1", "2026-12-12"), a2 = emailKey("again", "p9165550001", "m2", "2026-12-12");
    expect(a1).toBe(a2);
    expect(emailDue([a1], a2)).toBe(false);
    expect(emailDue([a1], emailKey("again", "p9165550001", "m3", "2026-12-13"))).toBe(true);
  });
  it("a complaint sent as several texts is one email: a new one also covers writing again that day", () => {
    const keys = emailKeys("new", "p9165550001", "ghl:dunzo:c1:abc:2026-12-12", "2026-12-12");
    expect(keys).toEqual(["new:ghl:dunzo:c1:abc:2026-12-12", "again:p9165550001:2026-12-12"]);
    expect(emailDue(keys, emailKeys("again", "p9165550001", "ghl:dunzo:c1:def:2026-12-12", "2026-12-12")[0])).toBe(false);
    expect(emailDue(keys, emailKeys("again", "p9165550001", "x", "2026-12-13")[0])).toBe(true);
    expect(emailKeys("reopened", "gG1", "m", "2026-12-12")).toContain("again:gG1:2026-12-12");
  });
  it("goes to UNHAPPY_EMAILS, else the Quote draft addresses, else Kristina", () => {
    expect(uwRecipients(env())).toEqual(["Kristina@thepartridgestandard.com"]);
    expect(uwRecipients(env({ QUOTE_DRAFT_EMAILS: "k@x.com" }))).toEqual(["k@x.com"]);
    expect(uwRecipients(env({ UNHAPPY_EMAILS: "a@b.com, nope, a@b.com", QUOTE_DRAFT_EMAILS: "k@x.com" }))).toEqual(["a@b.com"]);
    expect(validSetting("UNHAPPY_EMAILS", "")).toBeNull();
    expect(validSetting("UNHAPPY_EMAILS", "a@b.com,c@d.org")).toBeNull();
    expect(validSetting("UNHAPPY_EMAILS", "not an email")).not.toBeNull();
    expect(validSetting("UNHAPPY_WATCH", "off")).toBeNull();
    expect(validSetting("UNHAPPY_ASSIGN", "Vic")).toBeNull();
  });
  it("says who, what, their words, the reply, ideas and the page", () => {
    const m = uwEmail({ kind: "new", name: "James Smith", company: "dunzo", phone: "+19165550001", grade: "D", what: "Gutters overflowing two days after the clean", how: "Bot said the team would call", quote: "they are overflowing again", text: "x", source: "ghl", day: "2026-12-12", assignee: "Kristina", fix: ["Clark calls today", "Redo the clean free"], reply: 'A bot already replied (GoHighLevel): "Sorry James"', origin: "https://w.example" });
    expect(m.subject).toBe("New unhappy customer: James Smith (Dunzo Gutters)");
    const body = m.lines.join("\n");
    for (const s of ["(916) 555 0001", "Grade D", "they are overflowing again", "A bot already replied", "Assigned to Kristina", "- Redo the clean free", "https://w.example/dashboard#unhappy", "For the team only"]) expect(body).toContain(s);
    expect(uwEmail({ kind: "again", company: "lights", phone: "+19165550001", grade: "C", what: "w", text: "t", source: "calls", day: "2026-12-12", fix: [], origin: "o" }).subject).toBe("Unhappy customer wrote again: (916) 555 0001 (Santa's Lights)");
  });
  it("has no way to reach a customer: only the team email, to staff addresses", async () => {
    // Read the source as text (the test types have no Node modules, so the import is by name).
    const fsName = "node:fs";
    const { readFileSync } = (await import(/* @vite-ignore */ fsName)) as { readFileSync: (p: string, e: string) => string };
    const src = readFileSync("src/uhwatch.ts", "utf8");
    for (const bad of ["sendSms", "queue(", "/conversations/messages", "upsertByPhone", "sendAgentTexts", "alertTeam("]) expect(src).not.toContain(bad);
    expect(src.match(/emailTeam\(/g)?.length).toBe(1);
    expect(src).toContain("emailTeam(env, mail.subject, mail.lines, uwRecipients(env))");
  });
});

describe("live complaint watch: what the reader sees", () => {
  it("marks the new message and names who answered", () => {
    const msgs = [
      { at: "2026-12-10T18:00:00Z", dir: "out" as const, who: "Team", via: "GoHighLevel" as const, text: "All done today" },
      { at: "2026-12-12T18:00:00Z", dir: "in" as const, who: "James", via: "GoHighLevel" as const, text: "It is overflowing again, not happy" },
      { at: "2026-12-12T18:05:00Z", dir: "out" as const, who: "Automated", via: "GoHighLevel" as const, text: "So sorry James, the team will look at it" },
    ];
    const b = watchBlock(msgs, { text: "It is overflowing again, not happy", at: "2026-12-12T18:00:00Z" }, "dunzo");
    expect(b).toContain("[C1 | DUNZO GUTTERS]");
    expect(b).toContain("NEW 2026-12-12 CUSTOMER [GoHighLevel]: It is overflowing again");
    expect(b).toContain("AUTOMATED [GoHighLevel]: So sorry");
    expect(replyLine(msgs, "2026-12-12T18:00:00Z")).toContain("A bot already replied");
    expect(replyLine([], "2026-12-12T18:00:00Z", { body: "Sorry", status: "pending_approval" })).toContain("waiting on Approvals");
    expect(replyLine([], "2026-12-12T18:00:00Z")).toBeUndefined();
    // A Quo call or text not in the conversation read is added under its own channel, not GoHighLevel.
    expect(watchBlock([], { text: "Voicemail: the gutter is leaking again", at: "2026-12-12T19:00:00Z", via: "Quo call" }, "dunzo")).toContain("NEW 2026-12-12 CUSTOMER [Quo call]: Voicemail");
  });
});

import { saveFinding } from "../src/uhwatch";
describe("saveFinding", () => {
  it("saves new and reopened complaints", () => { expect(saveFinding("new", [], "2026-12-11")).toBe(true); expect(saveFinding("reopened", [{ when: "2026-12-11" }], "2026-12-11")).toBe(true); });
  it("saves a later complaint from a customer still open, not a repeat the same day", () => {
    expect(saveFinding("again", [{ when: "2026-07-29" }], "2026-12-11")).toBe(true);
    expect(saveFinding("again", [{ when: "2026-07-29" }, { when: "2026-12-11" }], "2026-12-11")).toBe(false);
  });
});
