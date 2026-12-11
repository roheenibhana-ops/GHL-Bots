import { describe, it, expect } from "vitest";
import { addressOf, nicePhone, buildSheet, chunk, crewNotes, forLead, mapsLinks, pacOffset, type SVisit } from "../src/crewsheet";

const v = (o: Partial<SVisit> & { at: string; who?: string[]; name?: string; id?: string }): SVisit => ({
  startAt: o.at, endAt: new Date(Date.parse(o.at) + 60 * 60000).toISOString(), allDay: false, isComplete: o.isComplete ?? false, title: "x", instructions: o.instructions ?? "",
  assignedUsers: { nodes: (o.who ?? ["Samuel Wooten"]).map((n) => ({ name: { full: n } })) }, client: { id: o.id ?? "c1", name: o.name ?? "Mark Groen", phones: [{ number: "(916) 555-0101", primary: true }] },
  property: { address: { street1: "1624 42nd Street", city: "Sacramento", postalCode: "95819" } }, job: { jobNumber: 347, title: "Gutter cleaning", instructions: o.job?.instructions ?? null },
  lineItems: { nodes: [{ name: "HOW TO KNOW YOU'RE GETTING A FAIR DEAL" }, { name: "Gutter Cleaning - One time" }] },
});

describe("crew sheet", () => {
  it("Pacific offset follows daylight saving", () => {
    expect(pacOffset("2026-12-14")).toBe("-08:00");
    expect(pacOffset("2027-07-01")).toBe("-07:00");
  });
  it("takes the lead's visits and unassigned ones, in time order, for that Pacific day only", () => {
    const s = buildSheet("dunzo", "2026-12-14", "Samuel Wooten", [
      v({ at: "2026-12-14T19:00:00Z", name: "Later" }),
      v({ at: "2026-12-14T16:00:00Z", name: "First", who: [] }),
      v({ at: "2026-12-14T17:00:00Z", name: "Tyler's", who: ["Tyler Pepper"] }),
      v({ at: "2026-12-15T07:30:00Z", name: "Evening of the 14th" }), // 11:30pm Pacific on the 14th
      v({ at: "2026-12-15T16:00:00Z", name: "Next day" }),
      v({ at: "2026-12-14T18:00:00Z", name: "Done", isComplete: true }),
    ], {});
    expect(s.stops.map((x) => x.client)).toEqual(["First", "Later", "Evening of the 14th"]);
    expect(s.stops[0].time).toBe("8:00am");
    expect(s.other).toBe(1);
    expect(s.stops[0].work).toBe("Gutter cleaning");
  });
  it("forLead ignores spacing and case", () => {
    expect(forLead({ assignedUsers: { nodes: [{ name: { full: " samuel  wooten" } }] } }, "Samuel Wooten")).toBe(true);
  });
  it("notes: instructions, the app's scheduling notes, and only crew relevant client notes", () => {
    const n = crewNotes({ instructions: "Blow off roof = Main house + shed", job: { jobNumber: 1, title: "", instructions: null } },
      ["Scheduling notes (read from texts and calls by the app):\n- Gate code 4471\n- Big dog in the back yard", "Paid deposit by card, wants invoice emailed", "Fragile clay tiles on the porch roof"]);
    expect(n).toEqual(["Blow off roof = Main house + shed", "Gate code 4471", "Big dog in the back yard", "Fragile clay tiles on the porch roof"]);
  });
  it("one maps link from the shop and back for up to 9 stops, two for more", () => {
    const one = mapsLinks(["1 A St, Folsom", "2 B St, Folsom"]);
    expect(one).toHaveLength(1);
    expect(one[0]).toBe("https://www.google.com/maps/dir/11440+Sunrise+Gold+Cir,+Rancho+Cordova,+CA/1+A+St,+Folsom/2+B+St,+Folsom/11440+Sunrise+Gold+Cir,+Rancho+Cordova,+CA");
    expect(mapsLinks(Array.from({ length: 12 }, (_, i) => `${i} St`))).toHaveLength(2);
  });
  it("texts are split between stops, never inside one", () => {
    const parts = ["head", ...Array.from({ length: 10 }, (_, i) => `${i}. ` + "x".repeat(300))];
    const c = chunk(parts);
    expect(c.length).toBeGreaterThan(1);
    for (const t of c) expect(t.length).toBeLessThanOrEqual(1200);
    expect(c.join("\n\n")).toBe(parts.join("\n\n"));
  });
  it("the text has a greeting, the route and each stop, with no marketing lines", () => {
    const s = buildSheet("dunzo", "2026-12-14", "Samuel Wooten", [v({ at: "2026-12-14T16:00:00Z" })], { c1: ["Gate code 12"] });
    const t = s.text.join("\n");
    expect(t).toMatch(/^Morning Samuel, Dunzo Gutters for Mon, Dec 14: 1 stop, first at 8:00am/);
    expect(t).toContain("google.com/maps/dir");
    expect(t).toContain("Notes: Gate code 12");
    expect(t).not.toMatch(/FAIR DEAL/);
  });
  it("no stops, no text", () => {
    expect(buildSheet("lights", "2026-12-14", "Tyler Pepper", [], {}).text).toEqual([]);
  });
});

describe("crew sheet tidy", () => {
  it("addresses do not repeat the city or zip, phones read the same way", () => {
    expect(addressOf("9501 Baypoint Way, Elk Grove, CA 95758", "Elk Grove", "95624")).toBe("9501 Baypoint Way, Elk Grove, CA 95758, 95624");
    expect(addressOf("557 Ramos Dr", "Folsom", "95630")).toBe("557 Ramos Dr, Folsom, 95630");
    expect(nicePhone("+19165480282")).toBe("(916) 548-0282");
    expect(nicePhone("(916) 670-4444")).toBe("(916) 670-4444");
  });
  it("a visit over several days shows no length", () => {
    const s = buildSheet("dunzo", "2026-12-14", "Samuel Wooten", [{ ...v({ at: "2026-12-14T16:00:00Z" }), endAt: "2026-12-15T05:30:00Z" }], {});
    expect(s.stops[0].min).toBe(0);
  });
});

describe("crew sheet review fixes", () => {
  it("a visit that started yesterday and runs into today is on today's sheet", () => {
    const s = buildSheet("lights", "2026-12-15", "Samuel Wooten", [{ ...v({ at: "2026-12-14T16:00:00Z" }), endAt: "2026-12-16T00:00:00Z" }], {});
    expect(s.stops).toHaveLength(1);
    expect(s.stops[0].time).toBe("Carries on");
  });
  it("never more than 6 texts, and the route link is never cut", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ ...v({ at: new Date(Date.parse("2026-12-14T16:00:00Z") + i * 60000).toISOString(), id: "c" + i, name: "Customer " + i }), property: { address: { street1: `${100 + i} Long Street Name Avenue`, city: "Sacramento", postalCode: "95819" } } }));
    const s = buildSheet("dunzo", "2026-12-14", "Samuel Wooten", many, {});
    expect(s.text.length).toBeLessThanOrEqual(6);
    expect(s.text[s.text.length - 1]).toMatch(/^And \d+ more stops/);
    for (const m of s.maps) expect(s.text.join("\n")).toContain(m);
  });
});
