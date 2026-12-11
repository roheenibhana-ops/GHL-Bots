import { describe, it, expect } from "vitest";
import { dueNow, etaMin, otwText, type OVisit } from "../src/otw";

const T = "2026-12-14"; // Pacific
let n = 0;
const v = (startPac: string, o: Partial<OVisit> & { crew?: string[]; lat?: number; lng?: number; name?: string } = {}): OVisit => {
  n++;
  const start = new Date(`${T}T${startPac}:00-08:00`).toISOString();
  return { id: "V" + n, startAt: start, endAt: new Date(Date.parse(start) + 3600_000).toISOString(), allDay: false, isComplete: false, completedAt: null,
    assignedUsers: { nodes: (o.crew ?? ["sam"]).map((id) => ({ id })) }, client: { id: "C" + n, firstName: o.name ?? "Pat", name: (o.name ?? "Pat") + " Lee", phones: [{ number: "(916) 555-0101", primary: true }] },
    property: { address: { street1: "1 A St", coordinates: { latitude: o.lat ?? 38.68, longitude: o.lng ?? -121.17 } } }, ...o };
};
const at = (pac: string) => Date.parse(`${T}T${pac}:00-08:00`);

describe("on our way", () => {
  it("the next customer is due once the visit before is marked done", () => {
    const a = v("08:00", { isComplete: true, completedAt: new Date(at("09:05")).toISOString() }), b = v("10:00", { name: "Bo" }), c = v("12:00");
    const d = dueNow([c, b, a], T, at("09:06"), new Set());
    expect(d.map((x) => x.visitId)).toEqual([b.id]);
    expect(d[0].first).toBe("Bo");
    expect(d[0].why).toMatch(/marked .* done at 9:05/);
  });
  it("nothing when the visit before is not done, or was done over an hour ago, or they were told", () => {
    const a = v("08:00"), b = v("10:00");
    expect(dueNow([a, b], T, at("09:30"), new Set([a.id]))).toEqual([]);
    const a2 = v("08:00", { isComplete: true, completedAt: new Date(at("09:00")).toISOString() }), b2 = v("10:00");
    expect(dueNow([a2, b2], T, at("10:30"), new Set())).toEqual([]);
    expect(dueNow([a2, b2], T, at("09:10"), new Set([b2.id]))).toEqual([]);
  });
  it("the first visit is due from when the crew should leave the shop", () => {
    const a = v("10:00", { lat: 38.68, lng: -121.17 }); // Folsom, about 15 min from the shop
    expect(dueNow([a], T, at("09:20"), new Set())).toEqual([]);
    const d = dueNow([a], T, at("09:50"), new Set());
    expect(d).toHaveLength(1);
    expect(d[0].why).toMatch(/first visit/);
    expect(dueNow([a], T, at("11:30"), new Set())).toEqual([]);
  });
  it("crews are followed separately, and visits with nobody on them are left alone", () => {
    const a = v("08:00", { crew: ["sam"], isComplete: true, completedAt: new Date(at("09:00")).toISOString() });
    const b = v("10:00", { crew: ["tyler"] }), c = v("11:00", { crew: ["sam"] }), d = v("12:00", { crew: [] });
    const due = dueNow([a, b, c, d], T, at("09:01"), new Set());
    expect(due.map((x) => x.visitId).sort()).toEqual([c.id]);
  });
  it("all day and other day visits are skipped", () => {
    const a = v("08:00", { allDay: true });
    const b = { ...v("08:00"), startAt: "2026-12-15T16:00:00Z", endAt: "2026-12-15T17:00:00Z" };
    expect(dueNow([a, b], T, at("09:00"), new Set())).toEqual([]);
  });
  it("eta is rounded, at least 10 and at most 60 minutes", () => {
    expect(etaMin({ lat: 38.68, lng: -121.17 }, { lat: 38.681, lng: -121.171 })).toBe(10);
    expect(etaMin({ lat: 38.59, lng: -121.26 }, { lat: 38.89, lng: -121.29 })).toBeLessThanOrEqual(60);
    expect(etaMin(null, { lat: 1, lng: 1 })).toBeNull();
  });
  it("the text has no hyphens or dashes, signs as the team and promises no exact time", () => {
    for (const t of [otwText("dunzo", "Pat", 25), otwText("lights", "", null)]) {
      expect(t).not.toMatch(/[—–-]/);
      expect(t).toMatch(/team$/);
      expect(t).not.toMatch(/\d{1,2}:\d{2}|\b(am|pm)\b/);
    }
    expect(otwText("dunzo", "Pat", 25)).toBe("Hi Pat, the Dunzo Gutters crew is on the way to you now and should be with you in about 25 minutes. The Dunzo Gutters team");
  });
});
