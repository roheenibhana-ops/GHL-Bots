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

const ASK = [
  /\b(talk|speak|chat|call|meet|see|hear from|get hold of|get ahold of|reach)\b.{0,25}\b(clark|the owner|your owner|your boss|the boss|a manager|the manager)\b/i,
  /\b(clark|the owner|your boss|the boss)\b.{0,25}\b(call|ring|talk|speak|chat|meet|come out|available|free)\b/i,
  /\bconsult(ation)?s?\b/i,
  /\bwalk ?throughs?\b/i,
  /\b(on ?site|in person)\b.{0,30}\b(assessment|visit|estimate|quote|look)\b/i,
  /\b(come|swing|stop) (out|by|over)\b.{0,30}\b(look|see|check)\b/i,
  /\b(video|phone|zoom|facetime|quick) (call|chat|meeting)\b/i,
  /\b(book|set up|schedule|arrange|organi[sz]e)\b.{0,20}\b(call|meeting|appointment|time to talk|chat)\b/i,
  /\b(talk|speak|chat|meet)\b.{0,20}\b(someone|somebody|a person|in person|you guys|face to face)\b/i,
];
/**
 * Does the conversation call for Clark's calendar? True when the latest customer message asks for Clark, a consult, a
 * walkthrough, a call or a visit, or when one of our last few texts already sent the booking link (they may be picking a
 * time now). Pure.
 */
export function wantsConsult(latest: string, recent: { role: "user" | "assistant"; content: string }[] = []): boolean {
  if (ASK.some((r) => r.test(latest))) return true;
  return recent.slice(-4).some((m) => m.role === "assistant" && (BOOKING_LINKS.some((l) => m.content.includes(l)) || /\b(consult|walkthrough) with clark\b|clark'?s (open )?times\b/i.test(m.content)));
}

/**
 * The times to offer: from Clark's free slots (ISO, from GoHighLevel), the earliest on each of the next few days, at
 * least `leadHours` ahead so nobody is booked for an hour from now. Pure.
 */
export function pickOffer(slots: string[], now = Date.now(), max = 3, leadHours = 3): string[] {
  const out: string[] = [], days = new Set<string>();
  for (const s of [...slots].sort((x, y) => Date.parse(x) - Date.parse(y))) {
    const t = Date.parse(s);
    if (!isFinite(t) || t < now + leadHours * 3_600_000) continue;
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date(t));
    if (days.has(day)) continue;
    days.add(day); out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

/** What the writer is told about Clark's calendar for this customer. Pure. */
export function consultBlock(a: Account, offer: string[]): string {
  const c = CONSULT[a];
  return [
    `CLARK'S CALENDAR: this customer wants to talk with Clark (the owner) or asked for a consult, a call, a visit or a walkthrough. Help them book ${c.what} (${c.minutes} minutes). Do not hand this to the team and do not just say someone will call: help them book it now. You are not Clark and never say you are.`,
    `THE BOOKING LINK, where they can pick any time that suits them (copy it exactly, on its own at the end): ${c.link}`,
    offer.length
      ? `CLARK'S OPEN TIMES (Sacramento time). You may offer one or two of these, written exactly as shown, and nothing else: ${offer.map((s, i) => `${i + 1}) ${whenPacific(s)}`).join("  ")}`
      : "There are no open times to offer by text right now, so send the booking link.",
    offer.length
      ? "If their LATEST message clearly picks one of those exact times, book it: say it is booked for that time and that a confirmation is on its way, and end your reply with a separate last line BOOK <number of that time>, for example BOOK 2. Only for a time from that list, and only when they clearly chose it. If they want a different time, or it is unclear, send the booking link instead and do not write BOOK."
      : "",
    "This is a call with Clark about their home, not a date for the work: never give a date for the work itself.",
  ].filter(Boolean).join("\n");
}

/** Takes the BOOK line off a written reply. Returns the text to send and the chosen time, when it is one that was offered. Pure. */
export function takeBooking(text: string, offer: string[]): { text: string; slot: string | null } {
  const m = text.match(/(?:^|\n|\s)\[?BOOK\s*#?(\d)\]?\s*$/);
  if (!m) return { text, slot: null };
  const n = Number(m[1]);
  return { text: text.slice(0, m.index).trim(), slot: n >= 1 && n <= offer.length ? offer[n - 1] : null };
}

/** The offered times as they read in a text, so the date guardrail lets exactly these through. Pure. */
export const offerLabels = (offer: string[]) => offer.map(whenPacific);

/** The text that goes when a picked time could not be booked (taken meanwhile, or the calendar said no). Pure. */
export function consultFallback(a: Account, first?: string): string {
  const team = a === "dunzo" ? "The Dunzo Gutters team" : "The Santa's Lights team";
  return `Sorry${first?.trim() ? " " + first.trim() : ""}, that time has just gone. You can pick another time with Clark that suits you here: ${CONSULT[a].link} ${team}`;
}
