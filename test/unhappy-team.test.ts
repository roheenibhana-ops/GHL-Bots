import { describe, it, expect } from "vitest";
import {
  ASSIGNEES, LOG_MAX, NOTE_MAX, applyAssign, applyMark, applyNote, byCustomer, cleanWho, complaintDay, convLatest, filterCounts,
  contactByPhone, ghlIdFor, inFilter, isResolved, newestFirst, UH_BUDGET, UH_MAX, pickLatest, pickRefresh, refreshCost, relDay, summarize, uhSlot, type ConvMsg, type Finding,
} from "../src/complaints";

const base: Finding = { key: "k", company: "dunzo", grade: "C", what: "x", how: "y", open: true, fix: [], source: "texts", at: "2026-12-11T10:00:00Z" };
const NOW = "2026-12-12T20:00:00Z";

describe("unhappy customers: newest first", () => {
  it("sorts by the complaint's own date, newest at the top, undated last", () => {
    const list = newestFirst(byCustomer([
      { ...base, phone: "+19165550001", when: "2026-11-02", grade: "F" },
      { ...base, phone: "+19165550002", when: "2026-12-10", grade: "A" },
      { ...base, phone: "+19165550003", grade: "D" },
      { ...base, phone: "+19165550004", when: "2026-12-01" },
      { ...base, phone: "+19165550004", when: "2026-12-11" },
    ]));
    expect(list.map((x) => x.phone)).toEqual(["+19165550004", "+19165550002", "+19165550001", "+19165550003"]);
    expect(complaintDay(list[0])).toBe("2026-12-11");
  });
  it("breaks a tie on the same day by when it was written down, then the worse grade", () => {
    const list = newestFirst([
      { ...base, ck: "a", when: "2026-12-10", at: "2026-12-11T01:00:00Z", grade: "A" as const },
      { ...base, ck: "b", when: "2026-12-10", at: "2026-12-11T05:00:00Z", grade: "A" as const },
      { ...base, ck: "c", when: "2026-12-10", at: "2026-12-11T05:00:00Z", grade: "F" as const },
    ]);
    expect(list.map((x) => x.ck)).toEqual(["c", "b", "a"]);
  });
  it("says the date plainly", () => {
    expect(relDay("2026-12-12", "2026-12-12")).toBe("Today");
    expect(relDay("2026-12-11", "2026-12-12")).toBe("Yesterday");
    expect(relDay("2026-12-09", "2026-12-12")).toBe("3 days ago");
    expect(relDay("2026-12-04", "2026-12-12")).toBe("Dec 4");
    expect(relDay("2025-12-04", "2026-12-12")).toBe("Dec 4, 2025");
    expect(relDay(undefined, "2026-12-12")).toBe("");
  });
});

describe("unhappy customers: resolved", () => {
  it("reads old marks: fixed counts as resolved, and with no mark a closed finding is resolved", () => {
    expect(isResolved(undefined, true)).toBe(false);
    expect(isResolved(undefined, false)).toBe(true);
    expect(isResolved({ fixed: true }, true)).toBe(true);
    expect(isResolved({ fixed: false }, false)).toBe(false);
    expect(isResolved({ called: true }, false)).toBe(true);
    expect(isResolved({ fixed: true, resolved: false }, true)).toBe(false);
  });
  it("resolving stamps who and when, and opening again clears it", () => {
    const m = applyMark({ called: true }, "resolved", true, "Vic", NOW);
    expect(m).toMatchObject({ called: true, resolved: true, fixed: true, resolvedAt: NOW, resolvedBy: "Vic" });
    expect(m.log?.[0]).toMatchObject({ text: "Marked resolved", who: "Vic", auto: true });
    const back = applyMark(m, "resolved", false, "Team", NOW);
    expect(isResolved(back, false)).toBe(false);
    expect(back.resolvedAt).toBeUndefined();
    expect(applyMark(undefined, "fixed", true, "Team", NOW).resolved).toBe(true);
    expect(() => applyMark(undefined, "nope", true, "Team", NOW)).toThrow();
  });
  it("only stamps names of the team", () => {
    expect(cleanWho("kristina")).toBe("Kristina");
    expect(cleanWho("Bob")).toBe("Team");
    expect(cleanWho(undefined)).toBe("Team");
  });
});

describe("unhappy customers: assigned and updates", () => {
  it("assigns to one of the team, or nobody", () => {
    expect(ASSIGNEES).toContain("Vic");
    const m = applyAssign(undefined, "kristina", "Vic", NOW);
    expect(m.assignee).toBe("Kristina");
    expect(m.assignedAt).toBe(NOW);
    expect(m.log?.[0].text).toBe("Assigned to Kristina");
    const off = applyAssign(m, "", "Vic", NOW);
    expect(off.assignee).toBeUndefined();
    expect(applyAssign(m, "Kristina", "Vic", NOW)).toEqual(m);
  });
  it("keeps updates newest first, capped in number and length", () => {
    let m = applyNote(undefined, "  Vic called,\n offered a free clean ", "Vic", "2026-12-12T01:00:00Z");
    expect(m.log?.[0]).toEqual({ at: "2026-12-12T01:00:00Z", who: "Vic", text: "Vic called, offered a free clean" });
    for (let i = 0; i < LOG_MAX + 5; i++) m = applyNote(m, "note " + i, "Team", NOW);
    expect(m.log?.length).toBe(LOG_MAX);
    expect(m.log?.[0].text).toBe(`note ${LOG_MAX + 4}`);
    expect(applyNote(undefined, "x".repeat(900), "Team", NOW).log?.[0].text.length).toBe(NOTE_MAX);
    expect(() => applyNote(undefined, "   ", "Team", NOW)).toThrow();
  });
});

describe("unhappy customers: filters", () => {
  const rows = [
    { resolved: false, assignee: "Vic", grade: "D" as const, newMsg: { at: NOW } },
    { resolved: false, assignee: null, grade: "A" as const, newMsg: null },
    { resolved: false, assignee: "Kristina", grade: "F" as const },
    { resolved: true, assignee: "Vic", grade: "F" as const },
  ];
  it("counts each tab, open only except Resolved and All", () => {
    expect(filterCounts(rows)).toEqual({ open: 3, new: 1, "a:Vic": 1, "a:Kristina": 1, unassigned: 1, bad: 2, resolved: 1, all: 4 });
    expect(inFilter(rows[3], "a:Vic")).toBe(false);
    expect(inFilter(rows[3], "resolved")).toBe(true);
  });
});

describe("unhappy customers: latest happening", () => {
  const msg = (at: string, dir: "in" | "out", text: string): ConvMsg => ({ at, dir, who: dir === "in" ? "Jo" : "Team", via: "Quo text", text });
  it("cuts a message to one plain line", () => {
    const s = summarize(msg(NOW, "in", "Look   here https://x.co/abc\n" + "word ".repeat(60)));
    expect(s.text.startsWith("Look here [link] word")).toBe(true);
    expect(s.text.length).toBeLessThanOrEqual(160);
    expect(s.text.endsWith("…")).toBe(true);
  });
  it("takes the newest message since the complaint and flags new trouble nobody answered", () => {
    const msgs = [
      msg("2026-12-01T18:00:00Z", "in", "You broke my downspout"),
      msg("2026-12-05T18:00:00Z", "out", "So sorry, Clark will call"),
      msg("2026-12-10T18:00:00Z", "in", "Still waiting, nobody called"),
    ];
    const r = convLatest(msgs, "2026-12-01");
    expect(r.last?.text).toBe("Still waiting, nobody called");
    expect(r.newMsg?.at).toBe("2026-12-10T18:00:00Z");
    expect(r.since).toBe(3);
    // Answered after: no flag. The complaint day itself is not "new". A friendly message is not trouble.
    expect(convLatest([...msgs, msg("2026-12-11T18:00:00Z", "out", "Clark is on his way")], "2026-12-01").newMsg).toBeUndefined();
    expect(convLatest([msgs[0]], "2026-12-01").newMsg).toBeUndefined();
    expect(convLatest([msg("2026-12-10T18:00:00Z", "in", "Thanks so much, all good")], "2026-12-01").newMsg).toBeUndefined();
    // A bot's acknowledgement (Automated) is not an answer: the flag stays. A person's reply clears it.
    const bot = { ...msg("2026-12-10T18:03:00Z", "out", "Thanks, we got your message"), who: "Automated" };
    expect(convLatest([...msgs, bot], "2026-12-01").newMsg?.at).toBe("2026-12-10T18:00:00Z");
    expect(convLatest([...msgs, bot, { ...msg("2026-12-11T18:00:00Z", "out", "Calling you now"), who: "Vic" }], "2026-12-01").newMsg).toBeUndefined();
    // Nothing since the complaint: nothing to show.
    expect(convLatest([msg("2026-11-01T18:00:00Z", "in", "hi")], "2026-12-01").last).toBeUndefined();
  });
  it("shows the newest of a team update and the latest message", () => {
    const conv = { ck: "p1", refreshedAt: NOW, last: msg("2026-12-10T18:00:00Z", "in", "Still waiting") };
    expect(pickLatest([{ at: "2026-12-11T00:00:00Z", who: "Vic", text: "Called her" }], conv)).toMatchObject({ kind: "note", who: "Vic" });
    expect(pickLatest([{ at: "2026-12-09T00:00:00Z", who: "Vic", text: "Called her" }], conv)).toMatchObject({ kind: "message", dir: "in", text: "Still waiting" });
    expect(pickLatest([{ at: "2026-12-12T00:00:00Z", who: "Vic", text: "Marked resolved", auto: true }], conv)?.kind).toBe("message");
    expect(pickLatest(undefined, undefined)).toBeNull();
  });
});

describe("unhappy customers: refresh", () => {
  it("reads never read first, then the oldest, open only, not within 6 hours", () => {
    const now = Date.parse(NOW);
    const c = [
      { ck: "a", resolved: false, phone: "+19165550001" },
      { ck: "b", resolved: false, phone: "+19165550002" },
      { ck: "c", resolved: false, ghlId: "G1" },
      { ck: "d", resolved: true, phone: "+19165550004" },
      { ck: "e", resolved: false },
      { ck: "f", resolved: false, phone: "+19165550006" },
    ];
    const latest = { a: { refreshedAt: "2026-12-12T01:00:00Z" }, b: { refreshedAt: "2026-12-12T19:00:00Z" }, f: { refreshedAt: "2026-12-11T01:00:00Z" } };
    expect(pickRefresh(c, latest, now, 4)).toEqual(["c", "f", "a"]);
    expect(pickRefresh(c, latest, now, 1)).toEqual(["c"]);
  });
  it("reads a conversation in the right company and only for the right phone", () => {
    const x = { company: "dunzo" as const, ghlId: "LIGHTS1", issues: [{ company: "lights" as const, ghlId: "LIGHTS1" }, { company: "dunzo" as const }] };
    expect(ghlIdFor(x, "dunzo")).toBeUndefined();
    expect(ghlIdFor(x, "lights")).toBe("LIGHTS1");
    expect(ghlIdFor({ company: "dunzo", ghlId: "D1" }, "dunzo")).toBe("D1");
    // A customer of both companies with only a Lights id: costs the phone lookup in Dunzo.
    expect(refreshCost({ ...x, phone: "+19165550001" })).toBe(8);
    const found = [{ id: "a", phone: "+19165559999" }, { id: "b", phone: "(916) 555-0001" }];
    expect(contactByPhone(found, "+1 916 555 0001")?.id).toBe("b");
    expect(contactByPhone([{ id: "a", phone: "+19165559999" }], "+19165550001")).toBeUndefined();
    expect(contactByPhone(found, "")).toBeUndefined();
  });
  it("stays inside the call limit", () => {
    expect(UH_MAX).toBeLessThanOrEqual(3);
    expect(UH_BUDGET + 5).toBeLessThanOrEqual(25);
  });
  it("runs on minutes ending 4 and knows what a read costs", () => {
    expect(uhSlot(14)).toBe(true);
    expect(uhSlot(15)).toBe(false);
    expect(refreshCost({ company: "dunzo", ghlId: "G", phone: "+19165550001" })).toBe(7);
    expect(refreshCost({ company: "unknown", phone: "+19165550001" })).toBe(13);
  });
});
