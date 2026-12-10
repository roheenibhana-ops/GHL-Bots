import { sb } from "./db";
import { credsFor, ghlRaw } from "./ghl";
import { STAGES, planLost, type Plan } from "./flows";
import type { Account, Env } from "./types";
import { CONSULT, pickOffer, whenPacific } from "./consult";
export { whenPacific };

/**
 * Walkthrough and consultation bookings, read from the GoHighLevel calendars themselves. This replaces the two GoHighLevel
 * workflows "Update Pipeline When A Booking Is Made" and "... Is Cancelled" (docs/ghl-workflows), and adds what they never did:
 * the booking reaches Jobber, a cancelled or missed booking gets a rebook text, and a walkthrough that is done with no quote
 * after it shows on a list instead of sitting in Appointment Set unseen.
 * GoHighLevel's own calendar still sends its standard confirmation and reminder texts. Nothing here repeats those.
 */
export const CLARK_USER = "hfwlso27OslzgAPY8lm1";
/** The public booking page of Clark's calendar in each company. The only link a rebook text may carry. */
export const BOOKING_LINK: Record<Account, string> = { dunzo: CONSULT.dunzo.link, lights: CONSULT.lights.link };
export const VISIT_WORD: Record<Account, string> = { dunzo: "appointment", lights: "walkthrough" };
export const OFF_TAG = { cancelled: "appointment cancelled", noshow: "no show" } as const;

export interface CalEvent { id: string; calendarId: string; calendarName?: string; contactId?: string; title?: string; appointmentStatus?: string; startTime: string; dateAdded?: string; dateUpdated?: string; deleted?: boolean; createdBy?: { source?: string | null } | null; appointmentMeta?: { defaultFormDetails?: { firstName?: string; lastName?: string; email?: string; phone?: string } } | null }
export interface BookingData { id: string; contactId: string; startTime: string; calendar: string; status: string; how: "cancelled" | "noshow" | "made"; person: { name: string; phone?: string; email?: string } }

/** Only the calendars customers book a visit on. The podcast and personal calendars are left out. Pure. */
export const isBookingCalendar = (name: string) => /walkthrough|consultation/i.test(name);
const active = (s?: string) => !["cancelled", "noshow", "invalid"].includes((s ?? "").toLowerCase());
/** Team tasks that GoHighLevel puts on the calendar (rehash follow ups) are not customer bookings. */
/** The marker on bookings this app makes by text, so they count as customer bookings even though they come in through the API. */
export const BY_TEXT = "booked by text";
const real = (e: CalEvent) => !e.deleted && !!e.contactId && ((e.createdBy?.source ?? "") !== "third_party" || (e.title ?? "").includes(BY_TEXT));

const calCache = new Map<Account, { id: string; name: string }[]>();
export async function bookingCalendars(env: Env, a: Account): Promise<{ id: string; name: string }[]> {
  if (calCache.has(a)) return calCache.get(a)!;
  const c = credsFor(env, a);
  const d = await ghlRaw<{ calendars?: { id: string; name: string; isActive?: boolean }[] }>(c, "GET", `/calendars/?locationId=${c.locationId}`);
  const list = (d.calendars ?? []).filter((x) => x.isActive !== false && isBookingCalendar(x.name)).map((x) => ({ id: x.id, name: x.name }));
  calCache.set(a, list);
  return list;
}

/** Every booking on the company's booking calendars whose visit time falls in the window. */
export async function bookingEvents(env: Env, a: Account, fromMs: number, toMs: number): Promise<CalEvent[]> {
  const c = credsFor(env, a);
  const out: CalEvent[] = [];
  for (const cal of await bookingCalendars(env, a)) {
    const d = await ghlRaw<{ events?: CalEvent[] }>(c, "GET", `/calendars/events?locationId=${c.locationId}&calendarId=${cal.id}&startTime=${fromMs}&endTime=${toMs}`);
    out.push(...(d.events ?? []).map((e) => ({ ...e, calendarName: cal.name })));
  }
  return out;
}

const who = (e: CalEvent) => { const f = e.appointmentMeta?.defaultFormDetails; return { name: [f?.firstName, f?.lastName].filter(Boolean).join(" ").trim() || (e.title ?? "").trim() || "A customer", phone: f?.phone, email: f?.email }; };

/**
 * What the booking flows would do for what has just happened on the calendars. Pure.
 * A new booking is seen once (by when it was added). A cancelled or missed one is seen once per booking, and only while it is
 * fresh: nobody is texted about a visit that fell through more than two days ago.
 */
export function planBookings(a: Account, events: CalEvent[], since: string, now = Date.now()): Plan[] {
  const plans: Plan[] = [];
  const word = VISIT_WORD[a];
  for (const e of events.filter(real)) {
    const p = who(e), st = (e.appointmentStatus ?? "").toLowerCase();
    const base = { id: e.id, contactId: e.contactId!, startTime: e.startTime, calendar: e.calendarName ?? "", status: st, person: p };
    if (st === "cancelled" || st === "noshow") {
      if ((e.dateUpdated ?? "") <= since || now - Date.parse(e.startTime) > 2 * 86_400_000) continue;
      const how = st === "noshow" ? "noshow" as const : "cancelled" as const;
      const data = { ...base, how } satisfies BookingData as unknown as Record<string, unknown>;
      const summary = how === "noshow" ? `Missed the ${word} on ${whenPacific(e.startTime)}` : `Cancelled the ${word} on ${whenPacific(e.startTime)}`;
      plans.push({ flow: "booking_off", account: a, key: `booking_off:${a}:${e.id}:${how}`, subject: p.name, at: e.dateUpdated!, summary, data,
        steps: ["Stop if they already have another visit booked", `Tag the contact: ${OFF_TAG[how]}`, "Leave the lead in Appointment Set, so it shows on the walkthroughs waiting list", "Add a note on the Jobber client"] });
      plans.push({ flow: "ag_rebook", account: a, key: `ag_rebook:${a}:${e.id}`, subject: p.name, at: e.dateUpdated!, summary, data,
        steps: ["Stop if they already have another visit booked", "Check it is safe to text them", "Text one line with the link to pick a new time"] });
    } else if (active(st) && (e.dateAdded ?? "") > since) {
      plans.push({ flow: "booking_made", account: a, key: `booking_made:${a}:${e.id}`, subject: p.name, at: e.dateAdded!, summary: `Booked a ${word} for ${whenPacific(e.startTime)}`, data: { ...base, how: "made" } satisfies BookingData as unknown as Record<string, unknown>,
        steps: ["Move the lead to Appointment Set if it is in an earlier stage, or create it there with Clark as owner", "Never move a lead back from a later stage", "Take off the cancelled and no show tags", "Find or create the client in Jobber", `Add the ${word} time as a note on the Jobber client`] });
    }
  }
  return plans;
}

/** Does this contact have a visit still to come, other than the one given? Pure. */
export const hasAnother = (events: CalEvent[], contactId: string, notId: string, now = Date.now()) =>
  events.some((e) => real(e) && e.contactId === contactId && e.id !== notId && active(e.appointmentStatus) && Date.parse(e.startTime) > now);

/** The fixed wording of the rebook text. As the team, no hyphens, no price, no date. Pure. */
export function rebookText(a: Account, first: string | undefined, how: "cancelled" | "noshow"): string {
  const hi = `Hi${first?.trim() ? " " + first.trim() : ""}, `;
  const team = a === "dunzo" ? "The Dunzo Gutters team" : "The Santa's Lights team";
  const open = how === "noshow" ? `sorry we missed you for the ${VISIT_WORD[a]}.` : `no problem at all about the ${VISIT_WORD[a]}.`;
  return `${hi}${open} Whenever you are ready you can pick a new time that suits you here: ${BOOKING_LINK[a]} ${team}`;
}

export interface Waiting { name: string; contactId: string; oppId: string; why: "done, no quote yet" | "cancelled" | "no show" | "no booking found"; visit: string | null; days: number }
type WOpp = { id: string; contactId?: string; createdAt?: string; lastStageChangeAt?: string; contact?: { id?: string; name?: string } };
/**
 * Leads sitting in Appointment Set with nothing ahead of them: the visit is over and no quote has moved them on, or it was
 * cancelled or missed, or there is no booking at all. A lead with a visit still to come is not waiting. Pure.
 */
export function waitingList(opps: WOpp[], events: CalEvent[], now = Date.now()): Waiting[] {
  const out: Waiting[] = [];
  for (const o of opps) {
    const cid = o.contactId ?? o.contact?.id ?? "";
    const mine = events.filter((e) => real(e) && e.contactId === cid).sort((x, y) => Date.parse(y.startTime) - Date.parse(x.startTime));
    if (mine.some((e) => active(e.appointmentStatus) && Date.parse(e.startTime) > now)) continue;
    const last = mine[0];
    const st = (last?.appointmentStatus ?? "").toLowerCase();
    const since = last ? Date.parse(last.startTime) : Date.parse(o.lastStageChangeAt ?? o.createdAt ?? "") || now;
    out.push({ name: o.contact?.name ?? "A customer", contactId: cid, oppId: o.id, why: !last ? "no booking found" : st === "cancelled" ? "cancelled" : st === "noshow" ? "no show" : "done, no quote yet", visit: last ? whenPacific(last.startTime) : null, days: Math.max(0, Math.floor((now - since) / 86_400_000)) });
  }
  return out.sort((x, y) => y.days - x.days);
}

/** The walkthroughs waiting list for one company, read fresh from GoHighLevel. Reads only. */
export async function walkthroughsWaiting(env: Env, a: Account, now = Date.now()): Promise<Waiting[]> {
  const { stageIds } = await import("./flowwatch");
  const stage = (await stageIds(env, a))["appointment set"];
  if (!stage) return [];
  const c = credsFor(env, a);
  const d = await ghlRaw<{ opportunities?: (WOpp & { status?: string })[] }>(c, "GET", `/opportunities/search?location_id=${c.locationId}&pipeline_id=${STAGES[a].pipeline}&pipeline_stage_id=${stage}&status=open&limit=100`);
  const events = await bookingEvents(env, a, now - 120 * 86_400_000, now + 120 * 86_400_000);
  return waitingList(d.opportunities ?? [], events, now);
}

/**
 * One look at the booking calendars of both companies. Reads only: what it finds is written to flow_runs, as pending when
 * the flow is switched on and as a watch row when it is not. Keeps its own place, apart from the main watcher.
 */
export async function watchBookings(env: Env, now = Date.now()): Promise<{ seen: number; errors: string[] }> {
  if (env.FLOWS_WATCH === "off") return { seen: 0, errors: [] };
  const rows = await sb<{ id: number; body: { since: string } }[]>(env, "GET", "library?kind=eq.bookingstate&select=id,body&order=id.desc&limit=1");
  // The first look starts from now: bookings made before this was built are not acted on.
  const since = rows[0]?.body.since ?? new Date(now).toISOString();
  const started = new Date(now - 60_000).toISOString();
  const plans: Plan[] = [], errors: string[] = [];
  for (const a of ["dunzo", "lights"] as Account[]) {
    try { plans.push(...planBookings(a, await bookingEvents(env, a, now - 3 * 86_400_000, now + 180 * 86_400_000), since, now)); }
    catch (e) { errors.push(`${a}: ${(e as Error).message.slice(0, 160)}`); }
    // Leads that have just landed in Lost are read on this run too, for the same reason: the main look has no calls to spare.
    try {
      const { stageIds } = await import("./flowwatch");
      const ids = await stageIds(env, a);
      const lost = ids[Object.keys(ids).find((k) => k.startsWith("lost")) ?? ""];
      if (lost) {
        const c = credsFor(env, a);
        const d = await ghlRaw<{ opportunities?: Parameters<typeof planLost>[1] }>(c, "GET", `/opportunities/search?location_id=${c.locationId}&pipeline_id=${STAGES[a].pipeline}&pipeline_stage_id=${lost}&status=open&limit=50`);
        plans.push(...planLost(a, d.opportunities ?? [], since));
        // The team also marks a lead lost where it sits, in any column (owner, 2026-12-09). Those leave the board too.
        const l = await ghlRaw<{ opportunities?: Parameters<typeof planLost>[1] }>(c, "GET", `/opportunities/search?location_id=${c.locationId}&pipeline_id=${STAGES[a].pipeline}&status=lost&limit=50`);
        plans.push(...planLost(a, l.opportunities ?? [], since));
      }
    } catch (e) { errors.push(`${a} lost: ${(e as Error).message.slice(0, 160)}`); }
    // And brand new leads, for the front door (owner, tags, stage, the team text and the customer's quote details).
    try {
      const { stageIds } = await import("./flowwatch");
      const { planIntake, INTAKE_STAGES } = await import("./intake");
      const ids = await stageIds(env, a);
      const c = credsFor(env, a);
      for (const name of INTAKE_STAGES) {
        if (!ids[name]) continue;
        const d = await ghlRaw<{ opportunities?: import("./intake").IOpp[] }>(c, "GET", `/opportunities/search?location_id=${c.locationId}&pipeline_id=${STAGES[a].pipeline}&pipeline_stage_id=${ids[name]}&status=open&order=added_desc&limit=20`);
        plans.push(...planIntake(a, d.opportunities ?? [], name, since));
      }
    } catch (e) { errors.push(`${a} new leads: ${(e as Error).message.slice(0, 160)}`); }
  }
  let seen = 0;
  if (plans.length) {
    const { liveSet } = await import("./flowlive");
    const { agentMode } = await import("./agentlive");
    const live = liveSet(env);
    const out = plans.map((p) => ({ flow: p.flow, account: p.account, key: p.key, subject: p.subject.slice(0, 120), summary: p.summary.slice(0, 200), plan: { steps: p.steps, stage: null, at: p.at, data: p.data ?? null }, mode: live.has(p.flow) || agentMode(env, p.flow) !== "off" ? "pending" : "watch" }));
    seen = (await sb<{ id: number }[]>(env, "POST", "flow_runs?on_conflict=key", out, "resolution=ignore-duplicates,return=representation")).length;
  }
  // A failed read keeps the old place, so nothing is lost: the same bookings are simply looked at again.
  if (!errors.length) {
    if (rows[0]) await sb(env, "PATCH", `library?id=eq.${rows[0].id}`, { body: { since: started } }, "return=minimal");
    else await sb(env, "POST", "library", { company: "all", kind: "bookingstate", body: { since: started } }, "return=minimal");
  }
  return { seen, errors };
}

// ---------- Booking a consult with Clark ----------

/** Clark's open times on the company's consult calendar over the next month, as GoHighLevel gives them (ISO, Pacific). */
export async function freeSlots(env: Env, a: Account, now = Date.now(), days = 31): Promise<string[]> {
  const c = credsFor(env, a);
  const d = await ghlRaw<Record<string, { slots?: string[] } | string>>(c, "GET", `/calendars/${CONSULT[a].calendarId}/free-slots?startDate=${now}&endDate=${now + days * 86_400_000}&timezone=America/Los_Angeles`);
  return Object.values(d).flatMap((v) => (typeof v === "object" && v && Array.isArray(v.slots) ? v.slots : []));
}

/** The few times worth offering a customer by text. Never throws: no times just means the link is sent instead. */
export async function consultOffer(env: Env, a: Account, now = Date.now()): Promise<string[]> {
  const { isBlackout } = await import("./batch");
  return pickOffer(await freeSlots(env, a, now).catch(() => []), now, 3, 3, (day) => isBlackout(env.BLACKOUT_DATES, day));
}

/**
 * Books the time a customer picked on Clark's calendar. Checks first that the time is still free and that they have no
 * other visit coming up. GoHighLevel sends its own confirmation; the booking watcher then does the stage, tags and Jobber note.
 */
export async function bookConsult(env: Env, a: Account, contactId: string, slot: string, name: string, now = Date.now()): Promise<{ ok: boolean; why: string; id?: string; already?: boolean }> {
  const c = credsFor(env, a), cal = CONSULT[a];
  const start = Date.parse(slot);
  if (!isFinite(start) || start < now + 30 * 60_000) return { ok: false, why: "the time has passed" };
  const events = await bookingEvents(env, a, now - 86_400_000, now + 180 * 86_400_000).catch(() => null);
  if (!events) return { ok: false, why: "the calendar could not be read" };
  // Already booked for this very time (a retry after the text did not go): nothing more to do, and it is not booked twice.
  const mine = events.filter((e) => real(e) && e.contactId === contactId && active(e.appointmentStatus) && Date.parse(e.startTime) > now);
  if (mine.some((e) => Date.parse(e.startTime) === start)) return { ok: true, already: true, why: `already booked for ${whenPacific(slot)}` };
  if (mine.length) return { ok: false, why: "they already have a visit booked" };
  const free = await freeSlots(env, a, now).catch(() => null);
  if (!free) return { ok: false, why: "the calendar could not be read" };
  if (!free.some((s) => Date.parse(s) === start)) return { ok: false, why: "the time is no longer free" };
  try {
    const r = await ghlRaw<{ id?: string; appointment?: { id?: string } }>(c, "POST", "/calendars/events/appointments", {
      calendarId: cal.calendarId, locationId: c.locationId, contactId, assignedUserId: CLARK_USER,
      startTime: slot, endTime: new Date(start + cal.minutes * 60_000).toISOString(),
      title: `${name} (${cal.what}, ${BY_TEXT})`, appointmentStatus: "confirmed", toNotify: true,
    });
    return { ok: true, why: `booked for ${whenPacific(slot)}`, id: r.id ?? r.appointment?.id };
  } catch (e) { return { ok: false, why: `the calendar said no: ${(e as Error).message.slice(0, 140)}` }; }
}
