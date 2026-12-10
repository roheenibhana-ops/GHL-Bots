import type { Account } from "./types";

/**
 * A consult with Clark (owner, 2026-12-10: "if someone wants a consult with Clark send them his cal link for ghl for each
 * co and help them book"). Everything here is pure, so the bots' guardrails can use it without reaching the network.
 * The calendar calls (open times, making the booking) are in booking.ts.
 */
export interface Consult { calendarId: string; link: string; what: string; minutes: number }
export const CONSULT: Record<Account, Consult> = {
  // "Dunzo Consultation With Clark": 30 minutes on Google Meet, Clark only.
  dunzo: { calendarId: "ebrRp2r8kPm2KAK3LqDU", link: "https://api.leadconnectorhq.com/widget/bookings/dunzo-gutters-appointment", what: "a video consult with Clark", minutes: 30 },
  // "Clark's Walkthrough": 15 minutes, a virtual walkthrough with Clark.
  lights: { calendarId: "qREhVoiICZZxk59kpa7H", link: "https://api.leadconnectorhq.com/widget/bookings/virtual-walkthroughs", what: "a video walkthrough with Clark", minutes: 15 },
};
export const BOOKING_LINKS = [CONSULT.dunzo.link, CONSULT.lights.link];

/** "Tue, Dec 9 at 2:00 PM", in Sacramento time. Pure. */
export function whenPacific(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" }).format(d);
  return `${day} at ${time}`;
}

// Narrow on purpose: Clark or the owner named with a call or a meeting, a consult, or a walkthrough. A general "can I talk
// to someone" or a complaint stays with the team's handoff.
const ASK = [
  /\b(talk|speak|chat|call|meet|see|hear from|get hold of|get ahold of|reach)\b.{0,25}\b(clark|the owner|your owner)\b/i,
  /\b(clark|the owner)\b.{0,25}\b(call|ring|talk|speak|chat|meet|phone)\b/i,
  /\bconsult(ation)?s?\b/i,
  /\bwalk ?throughs?\b/i,
  /\bvideo (call|chat|meeting|consult)\b/i,
];
// A no only counts right before the request ("please don't book a call", "no need for a walkthrough"), not an opener
// like "Not sure what size we need, can we do a walkthrough?".
const NOT = /\b(don'?t|do not|dont|no need for|not|never|no thanks|rather not|without)\b[^.,;?!]{0,12}$/i;
const asks = (t: string) => ASK.some((r) => { const m = t.match(r); return !!m && !NOT.test(t.slice(0, m.index)); });
/** A time as the code writes it into a text ("Fri, Jan 15 at 10:00 AM"). */
const LABEL = /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun), [A-Z][a-z]{2} \d{1,2} at \d{1,2}:\d{2}\s?(AM|PM)\b/;
/**
 * Does the conversation call for Clark's calendar? True when the latest customer message asks for Clark, a consult or a
 * walkthrough (and is not turning one down), or when one of our last few texts sent the booking link or offered Clark's
 * times (they may be picking one now). Pure.
 */
export function wantsConsult(latest: string, recent: { role: "user" | "assistant"; content: string }[] = []): boolean {
  if (asks(latest)) return true;
  return recent.slice(-4).some((m) => m.role === "assistant" && (BOOKING_LINKS.some((l) => m.content.includes(l)) || LABEL.test(m.content)));
}

/**
 * The times to offer: from Clark's free slots (ISO, from GoHighLevel), the earliest on each of the next few days, at
 * least `leadHours` ahead so nobody is booked for an hour from now. Pure.
 */
export function pickOffer(slots: string[], now = Date.now(), max = 3, leadHours = 3, isDayOff: (day: string) => boolean = () => false): string[] {
  const out: string[] = [], days = new Set<string>();
  for (const s of [...slots].sort((x, y) => Date.parse(x) - Date.parse(y))) {
    const t = Date.parse(s);
    if (!isFinite(t) || t < now + leadHours * 3_600_000) continue;
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date(t));
    if (days.has(day) || isHoliday(day) || isDayOff(day)) continue;
    days.add(day); out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

/** Days nobody is offered a call with Clark, even when his calendar shows him free. Pure. */
export function isHoliday(day: string): boolean {
  const [y, m, d] = day.split("-").map(Number);
  const md = day.slice(5);
  if (["12-24", "12-25", "12-26", "12-31", "01-01", "07-04"].includes(md)) return true;
  // Thanksgiving: the fourth Thursday of November.
  if (m === 11) { const first = new Date(Date.UTC(y, 10, 1)).getUTCDay(); if (d === 1 + ((4 - first + 7) % 7) + 21) return true; }
  return false;
}

/**
 * What the writer is told about Clark's calendar. The writer never types a time: it writes [[1]], [[2]] ... and the code
 * puts the exact time in after every check, so the rule against promising a date for the work stays as strict as ever. Pure.
 */
export function consultBlock(a: Account, offer: string[]): string {
  const c = CONSULT[a];
  return [
    `CLARK'S CALENDAR: if this customer wants to talk with Clark (the owner), or asked for a consult or a walkthrough, help them book ${c.what} (${c.minutes} minutes) yourself. If they are upset, complaining, or want a person right now, the usual rules for passing to the team come first. You are not Clark and never say you are.`,
    `THE BOOKING LINK, where they can pick any time that suits them (copy it exactly, on its own at the end): ${c.link}`,
    offer.length
      ? `CLARK'S OPEN TIMES. Never type a day, date or time yourself. To offer a time write its code exactly, for example "Clark has [[1]] or [[2]] free, either suit?", and it is filled in for you: ${offer.map((s, i) => `[[${i + 1}]] is ${whenPacific(s)}`).join(", ")}. Offer one or two, and always add the booking link too.`
      : "There are no open times to offer by text right now, so send the booking link.",
    offer.length
      ? "If their LATEST message clearly picks one of those exact times, book it: say it is booked for that time (write its code, like [[2]]) and that a confirmation is on its way, and end your reply with a separate last line BOOK <number>, for example BOOK 2. Only when they clearly chose one of those times. If they want a different time, or it is unclear, send the booking link and do not write BOOK."
      : "",
    "This is a call with Clark about their home, not a date for the work: never give a date for the work itself.",
  ].filter(Boolean).join("\n");
}

/**
 * Takes the BOOK line off a written reply and fills in the offered times. `slot` is the time they picked, when it is one
 * that was offered. `problem` is set when the reply cannot go: a time code that was not offered, a BOOK left in the text,
 * or a reply that says it is booked when nothing was picked. Pure.
 */
export function takeBooking(text: string, offer: string[]): { text: string; check: string; slot: string | null; problem?: string } {
  let t = text, slot: string | null = null;
  const out = (problem?: string) => ({ text: t, check: c, slot, ...(problem ? { problem } : {}) });
  let c = t;
  const m = t.match(/(?:^|\s)\[?\s*BOOK\s*#?\s*(\d)\s*\]?[\s.!"')]*$/i);
  if (m) {
    const n = Number(m[1]);
    t = t.slice(0, m.index).trim();
    c = t;
    slot = n >= 1 && n <= offer.length ? offer[n - 1] : null;
    if (!slot) return out("it booked a time that was not offered");
  }
  if (/\bBOOK\s*#?\s*\d\b/.test(t)) return out("it left the BOOK line inside the text");
  // What is checked is the writer's own words, with the codes taken out: any day or time it typed itself is still caught.
  c = t.replace(/\[\[\d\]\]/g, "that time");
  // A time code may only sit in a sentence about Clark or the call, never one about the work.
  for (const sentence of t.split(/(?<=[.!?])\s+|\n+/).filter((x) => /\[\[\d\]\]/.test(x)))
    if (!/\b(clark|call|consult|walkthrough|chat|meeting|booked|book)\b/i.test(sentence) || /\b(crew|clean|cleaning|install|installs|job|work|removal|takedown|team will be out|come out|tech)\b/i.test(sentence))
      return out("it put one of Clark's times in a sentence that is not about the call with Clark");
  if (/\[\[(\d)\]\]/.test(t)) {
    let bad = false;
    t = t.replace(/\[\[(\d)\]\]/g, (_, d) => { const i = Number(d) - 1; if (i < 0 || i >= offer.length) { bad = true; return ""; } return whenPacific(offer[i]); });
    if (bad) return out("it used a time code that was not offered");
  }
  if (!slot && /\b(you'?re|you are|you'?ve been|all|that'?s|it'?s|is) (now )?(booked|locked in|confirmed)\b|confirmation is on its way/i.test(t)) return out("it says a time is booked but did not book one");
  return out();
}

/** The text that goes when a picked time could not be booked. Says why in plain words. Pure. */
export function consultFallback(a: Account, first: string | undefined, why = ""): string {
  const team = a === "dunzo" ? "The Dunzo Gutters team" : "The Santa's Lights team";
  const hi = `Sorry${first?.trim() ? " " + first.trim() : ""}`;
  if (/already have a visit/.test(why)) return `Thanks${first?.trim() ? " " + first.trim() : ""}, you already have a time booked with us, so the team will be in touch about it. ${team}`;
  if (/no longer free|has passed/.test(why)) return `${hi}, that time has just gone. You can pick another time with Clark that suits you here: ${CONSULT[a].link} ${team}`;
  return `${hi}, we could not lock that time in just now. You can pick a time with Clark that suits you here: ${CONSULT[a].link} ${team}`;
}
