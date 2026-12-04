import { expect, it } from "vitest";
import { callStatus, cleanMarks, letter, returnedCall, scoreCall } from "../src/callgrade";
import { PLAYBOOK } from "../src/callplaybook";
import type { QuoCall } from "../src/quo";

const perfect = (n: number) => cleanMarks({ basics: { name: true, address: true, phone: true }, asked: Array(n).fill(true), listen: { rating: "hit" }, recommend: { rating: "hit" }, offer: { rating: "hit" }, difference: true, never: { broken: false }, finish: { important: true, when: true, nextStep: true } });

it("a call that does everything on the card scores 100, on every card", () => {
  for (const c of PLAYBOOK) { const s = scoreCall(c, perfect(c.ask.length)); expect(s.score).toBe(100); expect(s.grade).toBe("A"); }
});

it("a call that does nothing scores low and a missing answer counts as not done", () => {
  const s = scoreCall(PLAYBOOK[0], cleanMarks({}));
  expect(s.score).toBe(10); // only "no bad promises" holds
  expect(s.grade).toBe("F");
});

it("marks part credit, and leaves a part out when it does not apply", () => {
  const m = perfect(5); m.asked = [true, true, true, false, false]; m.listen = { rating: "na" };
  const s = scoreCall(PLAYBOOK[0], m);
  const ask = s.steps.find((x) => x.key === "ask")!;
  expect(ask.label).toBe("Questions 3/5"); expect(ask.result).toBe("partial"); expect(ask.points).toBe(18);
  expect(s.steps.find((x) => x.key === "listen")!.of).toBe(0);
  expect(s.score).toBe(Math.round((78 / 90) * 100));
  // A card with nothing to always offer has no such step, and loses nothing for it.
  expect(scoreCall(PLAYBOOK[2], perfect(4)).steps.find((x) => x.key === "offer")).toBeUndefined();
});

it("a broken promise costs its ten points", () => {
  const m = perfect(5); m.never = { broken: true, what: "said the pipes would be cleared" };
  expect(scoreCall(PLAYBOOK[0], m).score).toBe(90);
  expect(letter(89)).toBe("B"); expect(letter(59)).toBe("F");
});

const call = (o: Partial<QuoCall>): QuoCall => ({ id: "c", direction: "incoming", status: "completed", duration: 0, createdAt: "2026-12-04T18:00:00Z", ...o });
it("tells a talked call from a missed one", () => {
  expect(callStatus(call({ duration: 240, answeredAt: "2026-12-04T18:00:05Z" }))).toBe("talked");
  expect(callStatus(call({ status: "missed" }))).toBe("missed");
  expect(callStatus(call({ status: "completed", duration: 20, voicemail: { status: "completed", transcript: "call me back" } }))).toBe("voicemail");
  expect(callStatus(call({ direction: "outgoing", status: "no-answer" }))).toBe("noanswer");
  expect(callStatus(call({ direction: "outgoing", duration: 300 }))).toBe("talked");
  expect(callStatus(call({ duration: 20, answeredAt: "2026-12-04T18:00:05Z" }))).toBe("short");
});

it("finds the call back for a missed call", () => {
  const missed = { at: "2026-12-04T18:00:00Z", phone: "+19165550101" };
  const later = [
    { at: "2026-12-04T17:00:00Z", phone: "+19165550101", direction: "outgoing", status: "talked", who: "Sam" }, // before: does not count
    { at: "2026-12-04T18:40:00Z", phone: "(916) 555-0101", direction: "outgoing", status: "talked", who: "Sam" },
    { at: "2026-12-04T19:00:00Z", phone: "+19165550199", direction: "outgoing", status: "talked", who: "Sam" },
  ];
  expect(returnedCall(missed, later)).toEqual({ at: "2026-12-04T18:40:00Z", minutes: 40, how: "Team rang back", who: "Sam" });
  expect(returnedCall(missed, later.slice(0, 1))).toBeNull();
});

it("a Santa's Lights call is marked only on the steps every call shares", async () => {
  const { LIGHTS_GENERAL } = await import("../src/callplaybook");
  const s2 = scoreCall(LIGHTS_GENERAL, perfect(0));
  expect(s2.steps.map((x) => x.key)).toEqual(["basics", "recommend", "finish"]);
  expect(s2.score).toBe(100);
});

it("sorts a call to its company by what was discussed, else by the line", async () => {
  const { companyOf } = await import("../src/callgrade");
  expect(companyOf({ about: "lights", line: "Primary +19165716644" })).toBe("lights");
  expect(companyOf({ about: null, line: "Primary +19165716644" })).toBe("dunzo");
  expect(companyOf({ about: "unknown", line: "Primary +19163654842" })).toBe("lights");
  expect(companyOf({ about: null, line: "Primary" })).toBe("unknown");
});
