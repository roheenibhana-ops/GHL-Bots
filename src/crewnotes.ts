/**
 * The crew's notes on their CompanyCam photos. Sam uploads the job's photos and then speaks the whole story of the job
 * (what he saw, what needs doing, counts, feet, stories) into one photo's description with the phone keyboard's
 * microphone (owner, 2026-12-12). So a note can be one long walkthrough, full of misheard words, and it must be read in
 * full. These helpers are pure.
 */

export interface CrewNote { text: string; by?: string | null; at?: number | null }
export interface PickedNote { index: number; text: string; by: string | null; whole: boolean }

/** A photo's time in ms: CompanyCam gives an ISO string or unix seconds. 0 when unknown. */
export function photoTime(x: unknown): number {
  if (typeof x === "number" && Number.isFinite(x)) return x < 1e12 ? x * 1000 : x;
  if (typeof x === "string" && x.trim()) { if (/^\d+$/.test(x.trim())) return photoTime(Number(x.trim())); const t = Date.parse(x); return Number.isFinite(t) ? t : 0; }
  return 0;
}

/** The first name from a CompanyCam creator_name ("Samuel Smith" is "Samuel"), or null. */
export function firstName(s: unknown): string | null {
  const w = String(s ?? "").trim().split(/\s+/)[0] ?? "";
  const n = w.replace(/[^A-Za-z']/g, "");
  return n.length >= 2 ? n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() : null;
}

/**
 * The notes to read: each cut at perCap, the longest (the spoken story) kept whole, and the rest fitted into what is
 * left of total in their original order. Empty notes and repeats are dropped. Returned in the original order.
 */
export function pickNotes(notes: CrewNote[], perCap = 3000, total = 8000): PickedNote[] {
  const seen = new Set<string>();
  const list = notes.map((n, index) => ({ index, text: String(n.text ?? "").replace(/\s+/g, " ").trim(), by: firstName(n.by) }))
    .filter((n) => { const k = n.text.toLowerCase(); if (!n.text || seen.has(k)) return false; seen.add(k); return true; });
  if (!list.length) return [];
  const long = list.reduce((a, b) => (b.text.length > a.text.length ? b : a));
  const out = new Map<number, PickedNote>();
  const first = long.text.slice(0, Math.min(perCap, total));
  out.set(long.index, { index: long.index, text: first, by: long.by, whole: first.length === long.text.length });
  let left = total - first.length;
  for (const n of list) {
    if (n.index === long.index) continue;
    if (left < 40) break;
    const t = n.text.slice(0, Math.min(perCap, left));
    out.set(n.index, { index: n.index, text: t, by: n.by, whole: t.length === n.text.length });
    left -= t.length;
  }
  return [...out.values()].sort((a, b) => a.index - b.index);
}

/** Who spoke the notes: the writer of the longest note, else of any note, else null. */
export function notesBy(picked: PickedNote[]): string | null {
  if (!picked.length) return null;
  const long = picked.reduce((a, b) => (b.text.length > a.text.length ? b : a));
  return long.by ?? picked.find((p) => p.by)?.by ?? null;
}

/** The notes as one block for the team, longest first, cut at max characters. */
export function notesText(picked: PickedNote[], max = 1500): string {
  const all = [...picked].sort((a, b) => b.text.length - a.text.length).map((p) => p.text).join(" / ");
  return all.length > max ? all.slice(0, max - 3).replace(/\s+\S*$/, "") + "..." : all;
}

/**
 * The photo notes for Sam's material checklist: each note up to perCap, total in all, the longest (the spoken story) kept
 * whole, then put back in the order given (CompanyCam's, newest first), each line headed by its photo's day. Pure.
 */
export function ccNotesText(notes: { at: unknown; t: string }[], label: (at: unknown) => string, perCap = 2000, total = 4000): string {
  const withText = notes.filter((n) => n.t);
  const picked = pickNotes(withText.map((n) => ({ text: n.t })), perCap, total);
  return picked.map((p) => `${label(withText[p.index].at)}: ${p.text}`).join("\n");
}
