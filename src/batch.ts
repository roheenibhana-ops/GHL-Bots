import { sb } from "./db";
import { addTags, credsFor, getContact, sendSms, updateContact } from "./ghl";
import { setStage } from "./stages";
import { isSmsDnd, normalizePhone } from "./safety";
import { assess } from "./check";
import { findClientsByPhones } from "./jobber";
import { plainPunctuation } from "./bot";
import { deadlineNote, promoDeadline, withDeadline } from "./deadline";
import type { Account, Env } from "./types";

/** Milliseconds since midnight in Sacramento (Pacific time), including daylight saving. */
export function pacificMsSinceMidnight(now: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour12: false, hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return (((get("hour") % 24) * 60 + get("minute")) * 60 + get("second")) * 1000;
}

/**
 * How many campaign texts to send in this 10-minute run, so the day's cap is spread evenly across the sending window.
 * Returns 0 outside the window or once the cap has been reached.
 */
export function planBatch(o: { cap: number; sentToday: number; msSinceMidnight: number; startHour: number; endHour: number; maxPerRun: number }): number {
  if (o.cap <= 0 || o.sentToday >= o.cap) return 0;
  const start = o.startHour * 3_600_000;
  const end = o.endHour * 3_600_000;
  if (o.msSinceMidnight < start || o.msSinceMidnight >= end) return 0;
  const runsLeft = Math.max(1, Math.floor((end - o.msSinceMidnight) / 600_000));
  return Math.min(o.maxPerRun, Math.ceil((o.cap - o.sentToday) / runsLeft));
}

/** Adds a short note (the deadline) to a promo text just before the opt out line, once. */
export function withPromoNote(body: string, note: string | undefined): string {
  const n = (note ?? "").trim();
  if (!n || body.includes(n)) return body;
  // The text already gives the date in its own words, like "through Dec 15": do not repeat it.
  const m = /through ([A-Z][a-z]+) (\d{1,2})/.exec(n);
  if (m && new RegExp(`through ${m[1].slice(0, 3)}[a-z]*\\.? ${m[2]}\\b`).test(body)) return body;
  return /Reply STOP to opt out\.?\s*$/.test(body) ? body.replace(/\s*Reply STOP to opt out\.?\s*$/, ` ${n} Reply STOP to opt out.`) : `${body} ${n}`;
}

/** The daily limit for a date: a special limit for that day if one is set (like "2026-11-27:100"), else the normal one. */
export function capForDate(base: number, special: string | undefined, today: string): number {
  for (const part of (special ?? "").split(",")) {
    const [d, n] = part.trim().split(":");
    if (d === today && /^\d+$/.test(n ?? "")) return Number(n);
  }
  return base;
}

/**
 * Where the opt out brake starts counting: the last 3 days, or from BRAKE_FROM if that is later.
 * BRAKE_FROM is set when the list is cleaned up, so texts to old leads that were since removed are not held against the new list. Pure.
 */
export function brakeSince(now: Date, from: string | undefined): string {
  const three = now.getTime() - 3 * 86_400_000;
  const f = from ? Date.parse(from) : NaN;
  return new Date(Number.isFinite(f) && f > three && f <= now.getTime() ? f : three).toISOString();
}

/**
 * The opt out brake: too many STOPs among recent promo texts. Pure.
 * GoHighLevel restricts an account whose opt out rate runs over its bar (it calls 0 to 2% good, and restricted Dunzo at 20%
 * on 2026-11-28, warning of permanent suspension). So the line here is 2%, once at least 2 people have opted out.
 */
export function brakeTripped(sent: number, stops: number, limit = 0.02, minSent = 25, minStops = 2): boolean {
  return sent >= minSent && stops >= minStops && stops / sent > limit;
}

/** True when today (a Pacific date, YYYY-MM-DD) is on the list of days with no sending. */
export function isBlackout(list: string | undefined, today: string): boolean {
  return (list ?? "").split(",").map((x) => x.trim()).includes(today);
}

const NEVER_TEXT_TAGS = ["bot-paused", "bot-needs-human", "bot-opted-out"];

type Row = { id: string; account: Account; contact_id: string; body: string; phone_e164: string | null };

/** Sends today's share of approved campaign texts. Does nothing unless sending is enabled and a daily cap is set. */
export async function runDailyBatch(env: Env): Promise<Record<string, unknown>> {
  if (env.SENDING_ENABLED !== "true") return { skipped: "campaign sending is off" };
  const campaign = env.BATCH_CAMPAIGN ?? "pilot-2";
  const now = new Date();
  // Nothing goes out before the start date (Pacific), so sending can be switched on the night before.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(now);
  const cap = capForDate(Number(env.DAILY_CAP ?? 0), env.DAILY_CAP_DATES, today);
  if (!(cap > 0)) return { skipped: "DAILY_CAP is not set" };
  if (env.START_ON && today < env.START_ON) return { skipped: `waiting for the start date ${env.START_ON}` };
  if (isBlackout(env.BLACKOUT_DATES, today)) return { skipped: `no sending today (${today} is a day off)` };
  if (env.PROMO_REST_DAY === today) return { skipped: "resting today after the opt out brake, back on tomorrow" };
  // Opt out brake: carriers and GoHighLevel suspend numbers whose opt out rate runs high (a healthy rate is under 2%).
  // If more than 2% of the last 3 days' promo texts ended in STOP, and at least 2 people did, sending stops for the rest of the day and the team is told.
  const recent = await sb<{ contact_id: string }[]>(env, "GET", `messages?campaign=eq.${encodeURIComponent(campaign)}&status=eq.sent&sent_at=gte.${brakeSince(now, env.BRAKE_FROM)}&select=contact_id&limit=1000`);
  if (recent.length) {
    const ids = [...new Set(recent.map((r) => r.contact_id))];
    const stops = (await sb<{ contact_id: string }[]>(env, "GET", `optouts?contact_id=in.(${ids.slice(0, 300).map(encodeURIComponent).join(",")})&select=contact_id`)).length;
    if (brakeTripped(ids.length, stops, Number(env.OPTOUT_BRAKE ?? 0.02))) {
      const { saveSetting } = await import("./settings");
      // The brake rests the promo for the rest of today only and counts afresh from now, so it picks up again tomorrow
      // morning by itself. It never switches the promo off: only the owner does that (owner, 2026-12-04).
      await saveSetting(env, "PROMO_REST_DAY", today);
      await saveSetting(env, "BRAKE_FROM", now.toISOString());
      const { alertTeam } = await import("./convo");
      await alertTeam(env, `From The Partridge Standard app: promo texts have stopped for today and start again tomorrow morning. ${stops} of the last ${ids.length} people replied STOP (${Math.round((stops / ids.length) * 100)}%). The app does this to stay under GoHighLevel's opt out limit. Nothing to do: Roheeni has been told.`).catch(() => undefined);
      return { skipped: `opt out brake: ${stops} of ${ids.length} opted out` };
    }
  }
  const ms = pacificMsSinceMidnight(now);
  const dayStart = new Date(now.getTime() - ms).toISOString();
  const enc = encodeURIComponent(campaign);

  const todays = await sb<{ contact_id: string }[]>(env, "GET", `messages?campaign=eq.${enc}&status=eq.sent&sent_at=gte.${dayStart}&select=contact_id&limit=2000`);
  const sentToday = todays.length;
  // One STOP from today's texts ends the promo for the day. GoHighLevel watches the rate day by day, and at these volumes a
  // second STOP would already be over its bar. Tomorrow starts fresh, unless the brake above has paused it.
  if (sentToday) {
    const stopsToday = (await sb<{ contact_id: string }[]>(env, "GET", `optouts?contact_id=in.(${[...new Set(todays.map((t) => t.contact_id))].slice(0, 300).map(encodeURIComponent).join(",")})&select=contact_id`)).length;
    if (stopsToday >= 1) return { skipped: `done for today: ${stopsToday} of today's ${sentToday} replied STOP`, sentToday, cap };
  }
  const n = planBatch({ cap, sentToday, msSinceMidnight: ms, startHour: Number(env.QUIET_END_HOUR), endHour: Number(env.QUIET_START_HOUR), maxPerRun: Number(env.BATCH_MAX_PER_RUN ?? 8) });
  if (n === 0) return { skipped: "nothing due this run", sentToday, cap };

  const rows = await sb<Row[]>(env, "GET", `messages?campaign=eq.${enc}&status=eq.approved&order=created_at.asc&limit=${n}&select=id,account,contact_id,body,phone_e164`);
  const result = { sent: 0, skipped: 0, held: 0, failed: 0, sentToday, cap };
  for (const m of rows) {
    // Claim first: only one run can ever send a given message.
    const claimed = await sb<{ id: string }[]>(env, "PATCH", `messages?id=eq.${m.id}&status=eq.approved`, { status: "sending" }, "return=representation");
    if (!claimed.length) continue;
    try {
      // Never text the same person twice in one campaign, whatever the list says.
      const prior = await sb<{ id: string }[]>(env, "GET", `messages?campaign=eq.${enc}&contact_id=eq.${encodeURIComponent(m.contact_id)}&status=in.(sent,sending)&id=neq.${m.id}&select=id&limit=1`);
      // The same phone can be on both companies' lists (two contacts, one person): only ever one promo per number.
      const samePhone = m.phone_e164 ? await sb<{ id: string }[]>(env, "GET", `messages?campaign=eq.${enc}&phone_e164=eq.${encodeURIComponent(m.phone_e164)}&status=in.(sent,sending)&id=neq.${m.id}&select=id&limit=1`) : [];
      if (prior.length || samePhone.length) {
        await sb(env, "PATCH", `messages?id=eq.${m.id}`, { status: "skipped" }, "return=minimal");
        result.skipped++;
        continue;
      }
      const creds = credsFor(env, m.account);
      const c = await getContact(creds, m.contact_id);
      const tags = (c.tags ?? []).map((t) => t.toLowerCase());
      if (isSmsDnd(c) || NEVER_TEXT_TAGS.some((t) => tags.includes(t))) {
        await sb(env, "PATCH", `messages?id=eq.${m.id}`, { status: "skipped" }, "return=minimal");
        result.skipped++;
        continue;
      }
      // Always look in Jobber right before sending: no promo to someone with an open quote, an existing cleaning quote, a recent booking request, or a recent or unfinished job.
      const phone = normalizePhone(c.phone);
      // The offer is Dunzo's, so it is always Dunzo's Jobber that is checked, whichever number the text goes from.
      if (phone) {
        const found = await findClientsByPhones(env, "dunzo", [phone]);
        const a = assess(found.get(phone) ?? [], phone);
        if (a.found && (a.openQuotes > 0 || a.cleaningQuotes > 0 || a.recentJobs > 0 || a.recentRequests > 0)) {
          await sb(env, "PATCH", `messages?id=eq.${m.id}`, { status: "held" }, "return=minimal");
          result.held++;
          continue;
        }
      }
      // The deadline printed is the one for today's sends: texts going out from Dec 13 get a later date than Dec 15.
      const dl = promoDeadline(env.PROMO_DEADLINE, env.PROMO_DEADLINE_STEPS, today);
      const text = withPromoNote(withDeadline(plainPunctuation(m.body), dl), deadlineNote(dl));
      await sendSms(creds, m.contact_id, text);
      if (text !== m.body) await sb(env, "PATCH", `messages?id=eq.${m.id}`, { body: text }, "return=minimal");
      await sb(env, "PATCH", `messages?id=eq.${m.id}`, { status: "sent", sent_at: new Date().toISOString() }, "return=minimal");
      if (env.BOT_TAG) await addTags(creds, m.contact_id, [env.BOT_TAG]).catch(() => undefined);
      if (m.account === "dunzo" && env.PROMO_OWNER_ID && c.assignedTo !== env.PROMO_OWNER_ID) await updateContact(creds, m.contact_id, { assignedTo: env.PROMO_OWNER_ID }).catch(() => undefined);
      await setStage(env, m.account, m.contact_id, "New Lead");
      result.sent++;
    } catch {
      await sb(env, "PATCH", `messages?id=eq.${m.id}`, { status: "failed" }, "return=minimal");
      result.failed++;
    }
  }
  return result;
}

/** Marks the oldest N pending drafts as approved, ready for the batch sender. */
export async function approveBatch(env: Env, campaign: string, count: number): Promise<number> {
  const enc = encodeURIComponent(campaign);
  const rows = await sb<{ id: string }[]>(env, "GET", `messages?campaign=eq.${enc}&status=eq.pending_approval&order=created_at.asc&limit=${Math.max(0, Math.min(count, 1000))}&select=id`);
  if (!rows.length) return 0;
  for (let i = 0; i < rows.length; i += 100) await sb(env, "PATCH", `messages?id=in.(${rows.slice(i, i + 100).map((r) => r.id).join(",")})&status=eq.pending_approval`, { status: "approved" }, "return=minimal");
  return rows.length;
}

/** Puts every approved but not yet sent draft back to waiting. The emergency brake. */
export async function unapproveAll(env: Env, campaign: string): Promise<void> {
  await sb(env, "PATCH", `messages?campaign=eq.${encodeURIComponent(campaign)}&status=eq.approved`, { status: "pending_approval" }, "return=minimal");
}
