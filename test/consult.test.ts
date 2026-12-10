import { describe, expect, it } from "vitest";
import { BOOKING_LINKS, CONSULT, consultBlock, consultFallback, offerLabels, pickOffer, takeBooking, wantsConsult, whenPacific } from "../src/consult";
import { BOOKING_LINK } from "../src/booking";
import { replyProblems } from "../src/bot";

describe("consult with Clark", () => {
  it("knows each company's calendar and link", () => {
    expect(BOOKING_LINK.dunzo).toBe(CONSULT.dunzo.link);
    expect(BOOKING_LINK.lights).toBe(CONSULT.lights.link);
    expect(CONSULT.dunzo.link).toContain("dunzo-gutters-appointment");
    expect(CONSULT.lights.link).toContain("virtual-walkthroughs");
  });

  it("spots someone asking for Clark, a consult, a walkthrough or a call", () => {
    for (const t of ["Can I talk to Clark?", "could the owner give me a call", "I'd like a consultation", "can we do a walkthrough", "can someone come out and take a look", "can we do a quick video call", "can I book a call", "Is Clark free next week"])
      expect(wantsConsult(t), t).toBe(true);
  });

  it("does not fire on everyday messages", () => {
    for (const t of ["How much for a 2 story?", "I'm the owner of the house, my tenant lives there", "ok thanks", "When can you come?", "STOP"])
      expect(wantsConsult(t), t).toBe(false);
  });

  it("keeps going once the link was sent, so a picked time is understood", () => {
    expect(wantsConsult("Friday works", [{ role: "assistant", content: `Grab a time here ${CONSULT.dunzo.link}` }])).toBe(true);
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

  it("takes the BOOK line off and only books a time that was offered", () => {
    const offer = ["2027-01-15T10:00:00-08:00", "2027-01-22T10:00:00-08:00"];
    expect(takeBooking("You are booked with Clark for Fri, Jan 22 at 10:00 AM.\nBOOK 2", offer)).toEqual({ text: "You are booked with Clark for Fri, Jan 22 at 10:00 AM.", slot: offer[1] });
    expect(takeBooking("All set.\nBOOK 5", offer).slot).toBeNull();
    expect(takeBooking("Here is the link", offer)).toEqual({ text: "Here is the link", slot: null });
  });

  it("lets the booking link and the offered times past the guardrails, and nothing else", () => {
    const offer = ["2027-01-15T10:00:00-08:00"];
    const label = offerLabels(offer)[0];
    const ok = `Clark is free ${label} for a quick video call, want that one? Or pick a time here: ${CONSULT.dunzo.link}`;
    expect(replyProblems(ok, BOOKING_LINKS, offerLabels(offer))).toEqual([]);
    expect(replyProblems(ok)).not.toEqual([]); // without the allowances it is blocked
    expect(replyProblems(`Clark is free Tuesday at 3pm, want that? ${CONSULT.dunzo.link}`, BOOKING_LINKS, offerLabels(offer)).join()).toMatch(/date/);
    expect(replyProblems(`The crew can come out Friday ${CONSULT.dunzo.link}`, BOOKING_LINKS, offerLabels(offer)).join()).toMatch(/date/);
    expect(replyProblems("Book here https://api.leadconnectorhq.com/widget/bookings/something-else", BOOKING_LINKS).join()).toMatch(/link/);
  });

  it("falls back to the link in house style", () => {
    for (const a of ["dunzo", "lights"] as const) {
      const t = consultFallback(a, "Sam");
      expect(t).toContain(CONSULT[a].link);
      expect(t.replace(CONSULT[a].link, "")).not.toMatch(/[–—-]/);
      expect(t).toMatch(/team$/);
    }
  });
});
