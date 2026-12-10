import { describe, expect, it } from "vitest";
import { BOOKING_LINKS, CONSULT, consultBlock, consultFallback, isHoliday, pickOffer, takeBooking, wantsConsult, whenPacific } from "../src/consult";
import { BOOKING_LINK } from "../src/booking";
import { replyProblems } from "../src/bot";

describe("consult with Clark", () => {
  it("knows each company's calendar and link", () => {
    expect(BOOKING_LINK.dunzo).toBe(CONSULT.dunzo.link);
    expect(BOOKING_LINK.lights).toBe(CONSULT.lights.link);
    expect(CONSULT.dunzo.link).toContain("dunzo-gutters-appointment");
    expect(CONSULT.lights.link).toContain("virtual-walkthroughs");
  });

  it("spots someone asking for Clark, a consult or a walkthrough", () => {
    for (const t of ["Can I talk to Clark?", "could the owner give me a call", "I'd like a consultation", "can we do a walkthrough", "can we do a video call", "Can Clark call me tomorrow?"])
      expect(wantsConsult(t), t).toBe(true);
  });

  it("does not fire on everyday messages, complaints or a no", () => {
    for (const t of ["How much for a 2 story?", "I'm the owner of the house, my tenant lives there", "ok thanks", "When can you come?", "STOP",
      "Hi Clark, is the inspection free?", "Thanks Clark, I am free Tuesday", "Sorry I missed your phone call", "Can I speak to someone?",
      "talk to a manager, your crew left a mess", "can someone come out and take a look", "please don't book a call", "no need for a walkthrough, just send the quote"])
      expect(wantsConsult(t), t).toBe(false);
  });

  it("keeps going once the link or a time was sent, so a picked time is understood", () => {
    expect(wantsConsult("Friday works", [{ role: "assistant", content: `Grab a time here ${CONSULT.dunzo.link}` }])).toBe(true);
    expect(wantsConsult("the first one", [{ role: "assistant", content: "Clark has Fri, Jan 15 at 10:00 AM free, does that suit?" }])).toBe(true);
    expect(wantsConsult("Friday works", [{ role: "assistant", content: "Thanks, we will be in touch" }])).toBe(false);
  });

  it("offers the earliest time on each of the next few days, never too soon", () => {
    const now = Date.parse("2026-12-10T17:00:00Z"); // 9am Pacific
    const slots = ["2026-12-10T10:00:00-08:00", "2026-12-10T14:00:00-08:00", "2026-12-10T15:00:00-08:00", "2026-12-11T08:00:00-08:00", "2026-12-11T09:00:00-08:00", "2026-12-14T08:00:00-08:00", "2026-12-15T08:00:00-08:00"];
    expect(pickOffer(slots, now)).toEqual(["2026-12-10T14:00:00-08:00", "2026-12-11T08:00:00-08:00", "2026-12-14T08:00:00-08:00"]);
    expect(pickOffer([], now)).toEqual([]);
  });

  it("tells the writer the link and the exact times, or just the link", () => {
    const offer = ["2027-01-15T10:00:00-08:00"];
    const b = consultBlock("dunzo", offer);
    expect(b).toContain(CONSULT.dunzo.link);
    expect(b).toContain(whenPacific(offer[0]));
    expect(b).toContain("last line BOOK");
    const none = consultBlock("lights", []);
    expect(none).toContain(CONSULT.lights.link);
    expect(none).not.toContain("last line BOOK");
  });

  it("fills in the offered times and only books one that was offered", () => {
    const offer = ["2027-01-15T10:00:00-08:00", "2027-01-22T10:00:00-08:00"];
    const r = takeBooking("You are booked with Clark for [[2]], a confirmation is on its way.\nBOOK 2", offer);
    expect(r.slot).toBe(offer[1]);
    expect(r.text).toBe(`You are booked with Clark for ${whenPacific(offer[1])}, a confirmation is on its way.`);
    expect(r.problem).toBeUndefined();
    expect(takeBooking("All set [[1]].\nbook 1.", offer).slot).toBe(offer[0]);
    expect(takeBooking("All set.\nBOOK 5", offer).problem).toBeTruthy();
    expect(takeBooking("Clark has [[3]] free", offer).problem).toBeTruthy();
    expect(takeBooking("BOOK 1 you are set for [[1]]", offer).problem).toBeTruthy();
    expect(takeBooking("You are booked for Friday!", offer).problem).toBeTruthy();
    expect(takeBooking("Here is the link", offer)).toEqual({ text: "Here is the link", check: "Here is the link", slot: null });
  });

  it("checks the writer's own words, so a date for the work is still blocked", () => {
    const offer = ["2027-01-15T10:00:00-08:00"];
    const ok = takeBooking(`Clark has [[1]] free for a quick video call, want that one? Or pick a time here: ${CONSULT.dunzo.link}`, offer);
    expect(replyProblems(ok.check, BOOKING_LINKS)).toEqual([]);
    expect(ok.text).toContain(whenPacific(offer[0]));
    const sneaky = takeBooking(`Clark has [[1]] free, and the crew can come out Friday at 9am ${CONSULT.dunzo.link}`, offer);
    expect(replyProblems(sneaky.check, BOOKING_LINKS).join()).toMatch(/date/);
    const typed = takeBooking(`Clark is free Tuesday at 3pm ${CONSULT.dunzo.link}`, offer);
    expect(replyProblems(typed.check, BOOKING_LINKS).join()).toMatch(/date/);
    expect(replyProblems("Book here https://api.leadconnectorhq.com/widget/bookings/something-else", BOOKING_LINKS).join()).toMatch(/link/);
  });

  it("falls back to the link in house style, and says the right thing", () => {
    for (const a of ["dunzo", "lights"] as const) for (const why of ["the time is no longer free", "the calendar said no: 500", "they already have a visit booked"]) {
      const t = consultFallback(a, "Sam", why);
      expect(t.replace(CONSULT[a].link, "")).not.toMatch(/[\u2013\u2014-]/);
      expect(t).toMatch(/team$/);
      if (/already/.test(why)) { expect(t).not.toContain("http"); expect(t).not.toMatch(/gone/); }
      else expect(t).toContain(CONSULT[a].link);
    }
  });
});

import { BY_TEXT, planBookings } from "../src/booking";
it("a booking made by text is still seen by the booking watcher", () => {
  const ev = (title: string) => ({ id: "e1", calendarId: CONSULT.dunzo.calendarId, contactId: "c1", title, appointmentStatus: "confirmed", startTime: "2027-01-15T18:00:00Z", dateAdded: "2026-12-10T20:00:00Z", createdBy: { source: "third_party" } });
  expect(planBookings("dunzo", [ev(`Sam (a video consult with Clark, ${BY_TEXT})`)], "2026-12-10T00:00:00Z", Date.parse("2026-12-10T21:00:00Z")).map((p) => p.flow)).toEqual(["booking_made"]);
  expect(planBookings("dunzo", [ev("Rehash follow up")], "2026-12-10T00:00:00Z", Date.parse("2026-12-10T21:00:00Z"))).toEqual([]);
});

it("keeps Clark's times to sentences about the call, and reads openers right", () => {
  const offer = ["2027-01-15T10:00:00-08:00"];
  expect(takeBooking("Clark has [[1]], and the crew will be out [[1]] to clean", offer).problem).toBeTruthy();
  expect(takeBooking("Your clean is booked for [[1]].\nBOOK 1", offer).problem).toBeTruthy();
  expect(takeBooking("You are booked with Clark for [[1]].\nBOOK 1", offer).problem).toBeUndefined();
  expect(wantsConsult("Not sure what size we need, can we do a walkthrough?")).toBe(true);
  expect(wantsConsult("Not urgent but could I talk to Clark")).toBe(true);
  expect(wantsConsult("I don't mind when, can Clark call me?")).toBe(true);
  expect(wantsConsult("please don't book a call")).toBe(false);
  expect(wantsConsult("no need for a walkthrough, just send the quote")).toBe(false);
});

it("never offers a call with Clark on a holiday or a day off", () => {
  const now = Date.parse("2026-12-20T17:00:00Z");
  const slots = ["2026-12-25T12:00:00-08:00", "2027-01-01T12:00:00-08:00", "2027-01-08T12:00:00-08:00", "2027-01-15T12:00:00-08:00"];
  expect(pickOffer(slots, now)).toEqual(["2027-01-08T12:00:00-08:00", "2027-01-15T12:00:00-08:00"]);
  expect(pickOffer(slots, now, 3, 3, (d) => d === "2027-01-08")).toEqual(["2027-01-15T12:00:00-08:00"]);
  expect(isHoliday("2027-11-25")).toBe(true); // Thanksgiving 2027
  expect(isHoliday("2027-11-26")).toBe(false);
});
