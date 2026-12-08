import { describe, expect, it } from "vitest";
import { hasAnother, isBookingCalendar, planBookings, rebookText, waitingList, whenPacific, type CalEvent } from "../src/booking";
import { agentModes } from "../src/agentlive";
import { planPhotos } from "../src/flows";

const now = Date.parse("2026-12-08T20:00:00Z");
const ev = (o: Partial<CalEvent>): CalEvent => ({ id: "e1", calendarId: "c", calendarName: "Clark's Walkthrough", contactId: "k1", title: "Pat Smith", appointmentStatus: "confirmed", startTime: "2026-12-10T11:00:00-08:00", dateAdded: "2026-12-08T19:00:00Z", dateUpdated: "2026-12-08T19:00:00Z", createdBy: { source: "booking_widget" }, ...o });

describe("bookings", () => {
  it("only reads the calendars customers book on", () => {
    expect(isBookingCalendar("Clark's Walkthrough")).toBe(true);
    expect(isBookingCalendar("Dunzo Consultation With Clark")).toBe(true);
    expect(isBookingCalendar("Home Advantage Guest Pod Booking")).toBe(false);
    expect(isBookingCalendar("Brix Brix's Personal Calendar")).toBe(false);
  });
  it("gives the visit time in Sacramento time", () => expect(whenPacific("2026-12-10T19:00:00Z")).toBe("Thu, Dec 10 at 11:00 AM"));
  it("plans a new booking once, and skips old ones, team tasks and events with no contact", () => {
    const plans = planBookings("lights", [ev({}), ev({ id: "old", dateAdded: "2026-12-01T00:00:00Z" }), ev({ id: "task", createdBy: { source: "third_party" } }), ev({ id: "nobody", contactId: undefined }), ev({ id: "gone", deleted: true })], "2026-12-08T18:00:00Z", now);
    expect(plans.map((p) => p.key)).toEqual(["booking_made:lights:e1"]);
    expect(plans[0].summary).toBe("Booked a walkthrough for Thu, Dec 10 at 11:00 AM");
  });
  it("plans the tag and the rebook text for a cancelled or missed booking, only while it is fresh", () => {
    const c = planBookings("dunzo", [ev({ appointmentStatus: "cancelled" })], "2026-12-08T18:00:00Z", now);
    expect(c.map((p) => p.key)).toEqual(["booking_off:dunzo:e1:cancelled", "ag_rebook:dunzo:e1"]);
    const n = planBookings("dunzo", [ev({ appointmentStatus: "noshow", startTime: "2026-12-08T09:00:00-08:00" })], "2026-12-08T18:00:00Z", now);
    expect(n[0].key).toBe("booking_off:dunzo:e1:noshow");
    expect(planBookings("dunzo", [ev({ appointmentStatus: "cancelled", startTime: "2026-12-01T09:00:00-08:00" })], "2026-12-08T18:00:00Z", now)).toEqual([]);
    expect(planBookings("dunzo", [ev({ appointmentStatus: "cancelled", dateUpdated: "2026-12-08T17:00:00Z" })], "2026-12-08T18:00:00Z", now)).toEqual([]);
  });
  it("knows when they simply moved the time", () => {
    const list = [ev({ appointmentStatus: "cancelled" }), ev({ id: "e2", startTime: "2026-12-12T11:00:00-08:00" })];
    expect(hasAnother(list, "k1", "e1", now)).toBe(true);
    expect(hasAnother([list[0]], "k1", "e1", now)).toBe(false);
    expect(hasAnother([list[0], ev({ id: "e3", startTime: "2026-12-01T11:00:00-08:00" })], "k1", "e1", now)).toBe(false);
  });
  it("writes the rebook text as the team, with only the booking link, and no dashes outside it", () => {
    for (const a of ["dunzo", "lights"] as const) for (const how of ["cancelled", "noshow"] as const) {
      const t = rebookText(a, "Pat", how);
      expect(t.startsWith("Hi Pat, ")).toBe(true);
      expect(t).toMatch(/team$/);
      expect(t.replace(/https:\/\/\S+/, "")).not.toMatch(/[-–—]/);
      expect(t.match(/https:\/\/\S+/g)).toHaveLength(1);
      expect(t.length).toBeLessThan(320);
    }
    expect(rebookText("lights", undefined, "noshow").startsWith("Hi, sorry we missed you for the walkthrough.")).toBe(true);
  });
  it("lists who is waiting, and leaves out anyone with a visit still to come", () => {
    const opps = [{ id: "o1", contactId: "k1", contact: { name: "Done" } }, { id: "o2", contactId: "k2", contact: { name: "Coming" } }, { id: "o3", contactId: "k3", contact: { name: "Cancelled" } }, { id: "o4", contactId: "k4", createdAt: "2026-12-06T20:00:00Z", contact: { name: "Nothing" } }];
    const events = [ev({ id: "a", contactId: "k1", startTime: "2026-12-03T11:00:00-08:00" }), ev({ id: "b", contactId: "k2" }), ev({ id: "c", contactId: "k3", appointmentStatus: "cancelled", startTime: "2026-12-07T11:00:00-08:00" })];
    expect(waitingList(opps, events, now).map((w) => [w.name, w.why, w.days])).toEqual([["Done", "done, no quote yet", 5], ["Nothing", "no booking found", 2], ["Cancelled", "cancelled", 1]]);
  });
  it("has its own switch, and stops the photo request for someone who cancelled", () => {
    expect(agentModes("ag_rebook:approve")).toEqual({ ag_rebook: "approve" });
    expect(planPhotos("lights", { id: "o", changedAt: "x", person: { name: "P" }, tags: ["appointment cancelled"] }).steps[0]).toMatch(/^STOP/);
  });
});
