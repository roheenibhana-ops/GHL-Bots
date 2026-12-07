// Google reviews, ported from the standalone scoreboard (supabase/functions/jobber-sync/reviews.ts): read the listing's total review
// count and rating from the Places API, remember it, and add the new reviews since the last reading to today's hand entered count.
// Only the count and the rating are available this way, not who wrote a review.
import type { Env } from "../types";
import { cfgAll, cfgSet, sb, today } from "./data";

export interface ReviewDeps {
  placeId: string | null;
  apiKey: string;
  /** Today in the business's time zone, YYYY-MM-DD. */
  today: string;
  fetchFn?: (url: string, init: { headers: Record<string, string> }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;
  /** The most recent stored total from a day before `day`, or null when there is none yet. */
  previousTotal: (day: string) => Promise<number | null>;
  saveSnapshot: (s: { day: string; total: number; rating: number | null }) => Promise<void>;
  /** The review count already entered (by hand or earlier today) for that day. */
  loadManualReviews: (day: string) => Promise<number>;
  saveManualReviews: (day: string, reviews: number) => Promise<void>;
}

export interface ReviewResult { ok: boolean; skipped?: string; error?: string; total?: number; rating?: number | null; newToday?: number }

/** New reviews since the last reading. The first reading has nothing to compare with, and a drop (Google removed one) counts as none. */
export const newReviews = (previous: number | null, total: number): number => (previous === null ? 0 : Math.max(0, total - previous));

export async function snapshotReviews(d: ReviewDeps): Promise<ReviewResult> {
  const placeId = String(d.placeId ?? "").trim();
  if (!placeId) return { ok: false, skipped: "Add the Google Place ID in Goals and settings first." };
  if (!d.apiKey) return { ok: false, skipped: "The Google key is not set. Add it in Settings, under Connections, Google reviews." };
  const doFetch = d.fetchFn ?? ((url, init) => fetch(url, init));
  let body: { rating?: number; userRatingCount?: number; error?: { message?: string } };
  try {
    const res = await doFetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, { headers: { "X-Goog-Api-Key": d.apiKey, "X-Goog-FieldMask": "rating,userRatingCount" } });
    body = (await res.json()) as typeof body;
    if (!res.ok) return { ok: false, error: `Google said: ${body?.error?.message ?? res.status}` };
  } catch (e) {
    return { ok: false, error: `Could not reach Google: ${(e as Error).message}` };
  }
  const total = Number(body.userRatingCount);
  if (!Number.isFinite(total) || total < 0) return { ok: false, error: "Google gave no review count for that place." };
  const rating = typeof body.rating === "number" ? body.rating : null;
  const previous = await d.previousTotal(d.today);
  const newToday = newReviews(previous, total);
  await d.saveSnapshot({ day: d.today, total, rating });
  // Never lower a count someone typed in: take the larger of the two.
  if (newToday > 0 && newToday > (await d.loadManualReviews(d.today))) await d.saveManualReviews(d.today, newToday);
  return { ok: true, total, rating, newToday };
}

export type Snapshot = { day: string; total: number; rating: number | null; updated_at?: string };

/** The most recent stored total from a day before `day` (the old review_snapshots query), or null. Pure. */
export function previousTotal(list: Snapshot[], day: string): number | null {
  const before = list.filter((s) => s.day < day).sort((a, b) => (a.day < b.day ? 1 : -1))[0];
  return before ? Number(before.total) : null;
}

/** The list with this day's reading put in, replacing an earlier reading of the same day, oldest first. Pure. */
export function withSnapshot(list: Snapshot[], s: Snapshot): Snapshot[] {
  return [...list.filter((x) => x.day !== s.day), s].sort((a, b) => (a.day < b.day ? -1 : 1));
}

/** Today's reading, stored the way the standalone scoreboard stores it: review_snapshots (in sbd_config) and sbd_manual_daily. */
export async function reviewsNow(env: Env): Promise<ReviewResult> {
  const cfg = await cfgAll(env);
  const list = (Array.isArray(cfg.review_snapshots) ? cfg.review_snapshots : []) as Snapshot[];
  return snapshotReviews({
    placeId: (cfg.settings?.google_place_id as string | null) ?? null,
    apiKey: String((env as any).GOOGLE_PLACES_KEY ?? ""),
    today: today(),
    previousTotal: async (day) => previousTotal(list, day),
    saveSnapshot: (s) => cfgSet(env, "review_snapshots", withSnapshot(list, { ...s, updated_at: new Date().toISOString() })),
    loadManualReviews: async (day) => {
      const rows = await sb<{ reviews: number }[]>(env, "GET", `sbd_manual_daily?date=eq.${day}&select=reviews`);
      return Number(rows[0]?.reviews ?? 0);
    },
    saveManualReviews: async (day, reviews) => {
      await sb(env, "POST", "sbd_manual_daily?on_conflict=date", { date: day, reviews }, "resolution=merge-duplicates,return=minimal");
    },
  });
}
