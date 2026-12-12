/**
 * The crew's notes on their CompanyCam photos. Sam uploads the job's photos and then speaks the whole story of the job
 * (what he saw, what needs doing, counts, feet, stories) into one photo's description with the phone keyboard's
 * microphone (owner, 2026-12-12). So a note can be one long walkthrough, full of misheard words, and it must be read in
 * full. These helpers are pure.
 */

export interface CrewNote { text: string; by?: string | null; at?: number | null; /** Kept whole like the longest note: a CompanyCam walkthrough. */ keep?: boolean; /** How the note is named to the reader ("CompanyCam Walkthrough ..."). */ label?: string }
export interface PickedNote { index: number; text: string; by: string | null; whole: boolean; label?: string }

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
 * The notes to read: each cut at perCap, the longest photo note (the spoken story) first, then the walkthroughs (keep), each
 * up to what is left of their share (half of total when there are photo notes too, all of it when there are none; perCap does
 * not cut a walkthrough), then the rest fitted into what is left of total in their original order. So walkthroughs never push
 * the spoken story out. Empty notes and repeats are dropped. Returned in the original order. With no walkthrough it is
 * exactly as it was before walkthroughs.
 */
export function pickNotes(notes: CrewNote[], perCap = 3000, total = 8000): PickedNote[] {
  const seen = new Set<string>();
  const list = notes.map((n, index) => ({ index, text: String(n.text ?? "").replace(/\s+/g, " ").trim(), by: firstName(n.by), keep: !!n.keep, label: n.label }))
    .filter((n) => { const k = n.text.toLowerCase(); if (!n.text || seen.has(k)) return false; seen.add(k); return true; });
  if (!list.length) return [];
  const out = new Map<number, PickedNote>();
  const put = (n: (typeof list)[number], t: string) => out.set(n.index, { index: n.index, text: t, by: n.by, whole: t.length === n.text.length, ...(n.label ? { label: n.label } : {}) });
  const plain = list.filter((x) => !x.keep);
  let left = total;
  if (plain.length) {
    const long = plain.reduce((a, b) => (b.text.length > a.text.length ? b : a));
    const first = long.text.slice(0, Math.min(perCap, total));
    put(long, first);
    left -= first.length;
  }
  let walkLeft = Math.min(left, plain.length ? Math.floor(total / 2) : total);
  for (const n of list.filter((x) => x.keep)) {
    if (walkLeft < 40) break;
    const t = n.text.slice(0, walkLeft);
    put(n, t);
    walkLeft -= t.length;
    left -= t.length;
  }
  for (const n of plain) {
    if (out.has(n.index)) continue;
    if (left < 40) break;
    const t = n.text.slice(0, Math.min(perCap, left));
    put(n, t);
    left -= t.length;
  }
  return [...out.values()].sort((a, b) => a.index - b.index);
}

/** A CompanyCam walkthrough as one note: its name, who made it, and its summary with the sections on one line. A CompanyCam
 * video as one note: who spoke, how long, and what was heard. Pure. */
export function walkNote(w: { title?: string | null; by?: string | null; text: string; video?: { secs: number | null } | null }): CrewNote {
  const by = firstName(w.by);
  // A CompanyCam video heard with speech to text (owner, 2026-12-12): what was said on the roof, kept whole like a walkthrough.
  if (w.video) {
    const s = w.video.secs ?? 0;
    const len = s >= 90 ? `${Math.round(s / 60)} min` : s > 0 ? `${s} s` : "";
    return { text: String(w.text ?? "").replace(/\s+/g, " ").trim(), by: w.by ?? null, keep: true, label: `CompanyCam video${by ? ` by ${by}` : ""}${len ? ` (${len})` : ""}, speech to text so some words may be wrong` };
  }
  const label = `CompanyCam Walkthrough${w.title ? ` "${String(w.title).replace(/"/g, "'")}"` : ""}${by ? ` by ${by}` : ""}`;
  return { text: String(w.text ?? "").split(/\n+/).map((l) => l.trim()).filter(Boolean).join(" | "), by: w.by ?? null, keep: true, label };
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
 * The photo notes for Sam's material checklist: each note up to perCap, total in all, the longest (the spoken story) and
 * any walkthrough (keep) kept whole, then put back in the order given (CompanyCam's, newest first), each line headed by its
 * photo's day and a walkthrough by its name. Pure.
 */
export function ccNotesText(notes: { at: unknown; t: string; keep?: boolean; label?: string }[], label: (at: unknown) => string, perCap = 2000, total = 4000): string {
  const withText = notes.filter((n) => n.t);
  const picked = pickNotes(withText.map((n) => ({ text: n.t, keep: n.keep, label: n.label })), perCap, total);
  return picked.map((p) => `${label(withText[p.index].at)}${p.label ? ` ${p.label}` : ""}: ${p.text}`).join("\n");
}
