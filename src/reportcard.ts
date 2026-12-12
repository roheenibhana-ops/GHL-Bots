import { runAgent, type Turn } from "./agents";
import { sb } from "./db";
import { addressLine, ccProject, ccProjectPhotos, photoUrl, projectWalks, shareToken, type Walk } from "./companycam";
import { notesBy, notesText, photoTime, pickNotes, walkNote } from "./crewnotes";
import type { Env } from "./types";

/**
 * Report cards: the paper Gutter Health Report Card the crew leaves with the customer.
 * The crew photographs both sides into CompanyCam, an agent reads the handwriting, and each card becomes
 * structured data the app can turn into a report and a quote. A person checks every card before it is used.
 */

export const AREAS = [
  { key: "gutters", name: "Gutters", actions: ["Clean", "Repair", "Replace", "Guards"] },
  { key: "downspouts", name: "Downspouts", actions: ["Repair", "Replace", "Add new", "Filters"] },
  { key: "roofCleaning", name: "Roof Cleaning", actions: ["Full roof", "Half roof", "Spot treatment"] },
  { key: "woodFascia", name: "Wood Fascia", actions: ["Repair", "Replace"] },
  { key: "solarPanels", name: "Solar Panels", actions: ["Clean", "Remove nests"] },
  { key: "pressureWashing", name: "Pressure Washing", actions: ["Driveway", "Walkway", "Patio", "House"] },
] as const;
export type AreaKey = (typeof AREAS)[number]["key"];
export const SERVICES = ["Gutter cleaning", "Gutter repair", "Gutter installation", "Gutter guards", "Downspout repair", "Roof cleaning", "Solar panel cleaning", "Pressure washing", "Other"];
export const GRADES = ["A", "B", "C", "D", "F", "NA"] as const;
export type Grade = (typeof GRADES)[number];

export interface Recommendation { area: string; actions: string[]; feet?: number | null; count?: number | null; why?: string | null }
export interface CardData {
  date: string | null;
  tech: string | null;
  servicedToday: string[];
  other?: string | null;
  bucketsRemoved: number | null;
  grades: Partial<Record<AreaKey, Grade | null>>;
  nextVisit: "Spring" | "Fall" | "Both" | "unclear" | null;
  recommendations: Recommendation[];
  photoOfBothSidesTaken: boolean | null;
  unclear: string[];
  /** The home's size, when the tech wrote it on the card. The price needs it. */
  home?: { stories: 1 | 2 | null; homeSqft: number | null; roofSqft: number | null };
  /** Made from the crew's photo notes because no paper card was photographed. Held until the real card comes in or a person approves it. */
  fromNotes?: boolean;
  /** What the app filled in or added from the crew's spoken notes on the job photos (the paper card always wins). Team only. */
  fromCrewNotes?: string[];
  /** The crew's spoken notes that were used, trimmed, and who spoke them. Team only, never shown to the customer. */
  crewNotes?: { by: string | null; text: string } | null;
  /** The CompanyCam walkthroughs looked at for this card (owner, 2026-12-12): name, share link (null when not shared, so not
   * read), who made it. Team only, never shown to the customer. */
  walks?: CardWalk[];
  /** The CompanyCam videos heard with speech to text for this card (owner, 2026-12-12): who spoke, how long, when. Team
   * only, never shown to the customer. */
  videos?: CardVideo[];
}
export interface CardWalk { title: string; url: string | null; by: string | null; shared: boolean }
export interface CardVideo { by: string | null; secs: number | null; at: string }
export interface CardPhoto { id: string; thumb: string; full: string }
export interface ReportCard { id: string; quote_facts?: Record<string, unknown>; job_photos?: JobPhoto[]; project_id: string; project_name: string | null; address: string | null; front: CardPhoto | null; back: CardPhoto | null; card: CardData; flags: string[]; status: "draft" | "checked"; created_at: string; updated_at: string }

/** The person's name from a job title: crews add the work after a slash or dash ("Kozue Shimabukuro / gutter clean"). Pure. */
export const personName = (s: string) => s.split(/\s*[\/|]\s*|\s+[-\u2013]\s+/)[0].trim();

const str = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim().slice(0, 200) : null);
const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : typeof x === "string" && /^\d+(\.\d+)?$/.test(x.trim()) ? Number(x) : null);

/** Cleans one card the agent read, keeping only known areas, grades, services and actions. Pure. */
export function cleanCard(x: Record<string, unknown>): CardData {
  const g = (x.grades ?? {}) as Record<string, unknown>;
  const grades: CardData["grades"] = {};
  for (const a of AREAS) {
    const v = String(g[a.key] ?? "").toUpperCase().replace("N/A", "NA").trim();
    grades[a.key] = (GRADES as readonly string[]).includes(v) ? (v as Grade) : null;
  }
  const recs = (Array.isArray(x.recommendations) ? x.recommendations : []).map((r: Record<string, unknown>): Recommendation | null => {
    const area = AREAS.find((a) => a.name.toLowerCase() === String(r.area ?? "").toLowerCase() || a.key.toLowerCase() === String(r.area ?? "").toLowerCase());
    if (!area) return null;
    const actions = (Array.isArray(r.actions) ? r.actions : []).map((s) => (area.actions as readonly string[]).find((k) => k.toLowerCase() === String(s).toLowerCase())).filter((s): s is string => !!s);
    if (!actions.length && !str(r.why)) return null;
    return { area: area.name as string, actions, feet: num(r.feet), count: num(r.count), why: str(r.why) };
  }).filter((r): r is Recommendation => !!r);
  const nv = String(x.nextVisit ?? "");
  const date = str(x.date);
  return {
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
    tech: str(x.tech),
    servicedToday: (Array.isArray(x.servicedToday) ? x.servicedToday : []).map((s) => SERVICES.find((k) => k.toLowerCase() === String(s).toLowerCase())).filter((s): s is string => !!s),
    other: str(x.other),
    bucketsRemoved: num(x.bucketsRemoved),
    grades,
    nextVisit: (["Spring", "Fall", "Both", "unclear"] as const).find((k) => k.toLowerCase() === nv.toLowerCase()) ?? null,
    recommendations: recs,
    photoOfBothSidesTaken: typeof x.photoOfBothSidesTaken === "boolean" ? x.photoOfBothSidesTaken : null,
    unclear: (Array.isArray(x.unclear) ? x.unclear : []).map(str).filter((s): s is string => !!s).slice(0, 8),
    home: cleanHome(x.home ?? x),
    ...(x.fromNotes === true ? { fromNotes: true } : {}),
    ...cleanCrew(x),
  };
}

/** The spoken notes fields, kept only when they hold something. Pure. */
function cleanCrew(x: Record<string, unknown>): Pick<CardData, "fromCrewNotes" | "crewNotes" | "walks" | "videos"> {
  const from = (Array.isArray(x.fromCrewNotes) ? x.fromCrewNotes : []).map(str).filter((s): s is string => !!s).slice(0, 16);
  const cn = (x.crewNotes && typeof x.crewNotes === "object" ? x.crewNotes : null) as { by?: unknown; text?: unknown } | null;
  const text = typeof cn?.text === "string" ? cn.text.replace(/\s+/g, " ").trim().slice(0, 1500) : "";
  const by = typeof cn?.by === "string" && cn.by.trim() ? cn.by.trim().slice(0, 40) : null;
  const walks = cleanWalks(x.walks);
  const videos = cleanVideos(x.videos);
  return { ...(from.length ? { fromCrewNotes: from } : {}), ...(text ? { crewNotes: { by, text } } : {}), ...(walks.length ? { walks } : {}), ...(videos.length ? { videos } : {}) };
}
/** The videos on a card: at most 6, no link (a video's link is a signed file link and never kept). Pure. */
export function cleanVideos(v: unknown): CardVideo[] {
  return (Array.isArray(v) ? v : []).filter((w): w is Record<string, unknown> => !!w && typeof w === "object").map((w) => {
    const secs = Number(w.secs);
    return { by: typeof w.by === "string" && w.by.trim() ? w.by.trim().slice(0, 40) : null, secs: Number.isFinite(secs) && secs > 0 ? Math.round(secs) : null, at: typeof w.at === "string" ? w.at.slice(0, 30) : "" };
  }).slice(0, 6);
}
/** The walkthroughs on a card: at most 3, a share link only when it is CompanyCam's own. Pure. */
export function cleanWalks(v: unknown): CardWalk[] {
  return (Array.isArray(v) ? v : []).filter((w): w is Record<string, unknown> => !!w && typeof w === "object").map((w) => {
    const url = typeof w.url === "string" && w.url.length <= 400 && shareToken(w.url) ? w.url : null;
    return { title: typeof w.title === "string" ? w.title.replace(/\s+/g, " ").trim().slice(0, 160) : "", url, by: typeof w.by === "string" && w.by.trim() ? w.by.trim().slice(0, 40) : null, shared: w.shared === true && !!url };
  }).slice(0, 3);
}
/** The card with the walkthroughs looked at noted on it (so Kristina's email can name them). The same card when nothing
 * changes. Pure. */
export function withWalks(card: CardData, walks: (Pick<Walk, "title" | "url" | "by" | "shared"> & Partial<Pick<Walk, "video" | "text" | "at">>)[]): CardData {
  // Videos (heard with speech to text) are listed apart from walkthroughs: they have no share link and are never "not shared".
  const w = cleanWalks(walks.filter((x) => !x.video));
  const v = cleanVideos(walks.filter((x) => x.video && x.text).map((x) => ({ by: x.by, secs: x.video?.secs ?? null, at: x.at ?? "" })));
  const sameW = !w.length || JSON.stringify(w) === JSON.stringify(card.walks ?? []);
  const sameV = !v.length || JSON.stringify(v) === JSON.stringify(card.videos ?? []);
  if (sameW && sameV) return card;
  return { ...card, ...(sameW ? {} : { walks: w }), ...(sameV ? {} : { videos: v }) };
}

/** The home's size as written on the card: stories (1 or 2), home square feet and roof square feet. Pure. */
export function cleanHome(v: unknown): NonNullable<CardData["home"]> {
  const h = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const sq = (n: unknown, max: number) => { const k = num(typeof n === "string" ? n.replace(/[, ]|sq\.?\s*ft\.?|sqft/gi, "") : n); return k && k >= 200 && k <= max ? Math.round(k) : null; };
  const st = Number(h.stories);
  return { stories: st === 1 || st === 2 ? st : null, homeSqft: sq(h.homeSqft, 20000), roofSqft: sq(h.roofSqft, 30000) };
}

/** Things a person should look at before the card is used: grades and recommendations that disagree, and gaps. Pure. */
export function cardFlags(c: CardData, hasFront: boolean, hasBack: boolean): string[] {
  const unshared = (c.walks ?? []).filter((w) => !w.shared).map((w) => `A CompanyCam walkthrough${w.title ? ` ("${w.title}")` : ""} is not shared, so the app could not read it: open it in CompanyCam.`);
  if (c.fromNotes) return ["Made from the crew's photos and notes: no paper card was photographed. The customer is sent this report one hour after the job is closed, unless the paper card comes in first.", ...(!c.home?.stories && !c.home?.homeSqft ? ["No home size, so prices that depend on it are at the minimum."] : []), ...unshared];
  const out: string[] = [];
  if (!hasFront) out.push("No photo of the front of the card, so there are no grades.");
  if (!hasBack) out.push("No photo of the back of the card, so there are no recommendations.");
  for (const a of AREAS) {
    const g = c.grades[a.key];
    const rec = c.recommendations.find((r) => r.area === a.name);
    if (g === "A" && rec) out.push(`${a.name} graded A but ${rec.actions.join(", ").toLowerCase() || "work"} recommended.`);
    if (g && ["B", "C", "D", "F"].includes(g) && !rec && hasBack) out.push(`${a.name} graded ${g} but nothing recommended for it.`);
  }
  if (hasFront && !c.date) out.push("No date could be read.");
  if (hasFront && !c.nextVisit) out.push("No next visit ticked.");
  if (c.nextVisit === "Both" || c.nextVisit === "unclear") out.push("Next visit is unclear.");
  if (hasBack && c.photoOfBothSidesTaken === false) out.push("Photo of both sides taken is not ticked.");
  if ((hasFront || hasBack) && !c.home?.stories && !c.home?.homeSqft) out.push("No home size on the card (stories and square feet). The price needs it: ask the tech, or type it in at the Price step.");
  if (c.fromCrewNotes?.length) out.push(`From ${c.crewNotes?.by ?? "the crew"}'s spoken notes, not the paper card (check): ${c.fromCrewNotes.join("; ")}.`);
  out.push(...unshared);
  const seen = new Set(out.map((x) => x.toLowerCase().slice(0, 30)));
  return [...out, ...c.unclear.filter((u) => !seen.has(u.toLowerCase().slice(0, 30)))];
}

/** One photographed side of a card, as the agent read it. */
export interface Side { photo: number; side: "front" | "back"; data: Record<string, unknown> }

/** Reads the agent's answer: each photo that is a report card, and which side it shows. Pure. */
export function parseSides(raw: string, photoCount: number): Side[] {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return [];
  let d: { sides?: Record<string, unknown>[] };
  try { d = JSON.parse(m[0]); } catch { return []; }
  const seen = new Set<number>();
  return (d.sides ?? []).filter((x) => typeof x.photo === "number" && x.photo >= 1 && x.photo <= photoCount && (x.side === "front" || x.side === "back") && !seen.has(x.photo as number) && seen.add(x.photo as number)).map((x) => ({ photo: x.photo as number, side: x.side as "front" | "back", data: x }));
}

/**
 * Puts the sides of each card together by when they were taken: the crew photographs the front and then the back
 * within a minute or two. A second photo of the same side moments later is treated as a retake. Pure.
 */
export function pairSides(sides: Side[], takenAt: (photo: number) => number, windowMs = 180_000): { front: Side | null; back: Side | null; retakes: number }[] {
  const t = (s: Side) => takenAt(s.photo);
  const fronts = sides.filter((s) => s.side === "front").sort((a, b) => t(a) - t(b));
  const backs = sides.filter((s) => s.side === "back").sort((a, b) => t(a) - t(b));
  const used = new Set<number>();
  const out: { front: Side | null; back: Side | null; retakes: number }[] = [];
  for (const f of fronts) {
    // The nearest unused back taken within the window, preferring one taken after the front.
    const near = backs.filter((b) => !used.has(b.photo) && Math.abs(t(b) - t(f)) <= windowMs).sort((a, b) => (t(a) >= t(f) ? 0 : 1) - (t(b) >= t(f) ? 0 : 1) || Math.abs(t(a) - t(f)) - Math.abs(t(b) - t(f)));
    const back = near[0] ?? null;
    let retakes = 0;
    if (back) {
      used.add(back.photo);
      // Another back taken moments after this one, and closer to this front than to any other, is a retake.
      for (const b of backs) if (!used.has(b.photo) && Math.abs(t(b) - t(back)) <= 60_000 && !fronts.some((g) => g !== f && Math.abs(t(b) - t(g)) < Math.abs(t(b) - t(f)))) { used.add(b.photo); retakes++; }
    }
    out.push({ front: f, back, retakes });
  }
  for (const b of backs) if (!used.has(b.photo)) out.push({ front: null, back: b, retakes: 0 });
  return out;
}

/** One card from its two sides. Pure. */
export function joinSides(front: Side | null, back: Side | null): CardData {
  const f = front?.data ?? {}, b = back?.data ?? {};
  const fh = cleanHome(f.home ?? f), bh = cleanHome(b.home ?? b);
  const card = cleanCard({ ...f, home: { stories: fh.stories ?? bh.stories, homeSqft: fh.homeSqft ?? bh.homeSqft, roofSqft: fh.roofSqft ?? bh.roofSqft }, recommendations: b.recommendations, photoOfBothSidesTaken: b.photoOfBothSidesTaken, unclear: [...(Array.isArray(f.unclear) ? f.unclear : []), ...(Array.isArray(b.unclear) ? b.unclear : [])] });
  // A row with no grade circled on the front, All good ticked on the back and nothing recommended is an A (owner, 2026-12-04).
  const good = (Array.isArray(b.allGood) ? b.allGood : []).map((x) => String(x).toLowerCase().trim());
  for (const a of AREAS) {
    if (card.grades[a.key] == null && (good.includes(a.name.toLowerCase()) || good.includes(a.key.toLowerCase())) && !card.recommendations.some((r) => r.area === a.name)) card.grades[a.key] = "A";
  }
  return card;
}

function system(): string {
  return [
    "You read photos of a paper form called the Dunzo Gutters Gutter Health Report Card, filled in by hand by a technician, and turn each card into data.",
    "",
    "THE FORM. The front has: Serviced Today checkboxes (" + SERVICES.join(", ") + ", with a line after Other), a Date, 'We removed __ five gallon buckets of gunk', Your Home's Grades with one letter circled per row (A, B, C, D, F or N/A) for " + AREAS.map((a) => a.name).join(", ") + ", Your tech (a signature), and Next visit with Spring and Fall boxes.",
    "The back is titled What Dunzo Recommends. For each area there is an All good box (nothing needed), then checkboxes and a handwritten WHY line: " + AREAS.map((a) => `${a.name} (${a.actions.join(", ")})`).join("; ") + ". Gutters also has a Feet blank. At the bottom: a 'Photo of both sides taken' checkbox.",
    "",
    "HOW TO READ:",
    "- The photos may be sideways or upside down. Read them in whatever direction the text runs.",
    "- Many photos in the project are job site photos (roofs, gutters, houses). Ignore any photo that is not this form.",
    "- Read each photo on its own and say whether it shows the front or the back of a card. Do not try to match fronts to backs: the app does that from the time each photo was taken.",
    "- A box counts as ticked only if it has a clear mark in it. A circled grade counts only if one letter in that row is clearly circled; if none is, use null.",
    "- Copy handwriting exactly as written, fixing only obvious spelling. If a number in the WHY line is how many (filters, panels, downspouts), also put it in count. Put the Feet number in feet.",
    "- Never guess. If something is hard to read or ambiguous, still give your best reading and add a short plain note to unclear saying what to check, like 'Feet could be 306 or 300'.",
    "- Dates are written month day year. Give them as YYYY-MM-DD. A two digit year like 26 means 2026.",
    "- HOME SIZE. The tech may write the size of the home on either side, on a printed line or by hand in a margin: the number of stories (1 or 2, also written as single story or two story), the home's square feet, and the roof's square feet. Give them in home on whichever side they are written. Only what is written: never work one out from another.",
    "",
    'OUTPUT: one JSON object and nothing else: {"sides":[ one entry per photo that shows a report card ]}.',
    'A front: {"photo": <number>, "side": "front", "date": "YYYY-MM-DD or null", "tech": "name or null", "servicedToday": ["exact Serviced Today labels that are ticked"], "other": "text after Other or null", "bucketsRemoved": number or null, "grades": {' + AREAS.map((a) => `"${a.key}": "A|B|C|D|F|NA or null"`).join(", ") + '}, "nextVisit": "Spring|Fall|Both|null", "home": {"stories": 1|2|null, "homeSqft": number or null, "roofSqft": number or null}, "unclear": ["short notes"]}',
    'A back: {"photo": <number>, "side": "back", "allGood": ["exact names of the areas whose All good box is ticked"], "recommendations": [{"area": "exact area name", "actions": ["exact ticked labels"], "feet": number or null, "count": number or null, "why": "the handwriting or null"}], "photoOfBothSidesTaken": true|false|null, "home": {"stories": 1|2|null, "homeSqft": number or null, "roofSqft": number or null}, "unclear": ["short notes"]}',
    "Only list an area in recommendations if something is ticked or written for it. In unclear, only note things that are hard to read: do not point out grades that disagree with recommendations, or blank lines, because the app checks those itself. If no photo is a report card, answer {\"sides\":[]}.",
  ].join("\n");
}

/**
 * The model's why for a recommendation added from the notes reaches the customer as "What our tech saw", so it is held to
 * code too, not only the prompt: one short plain sentence, at most 160 characters, no digits, no dashes, no names (a capital
 * letter after the first word) and no words about people or blame. Anything else is dropped (null). Pure.
 */
export function safeWhy(x: unknown): string | null {
  const t = String(x ?? "").replace(/\s+/g, " ").trim();
  if (!t || t.length > 160) return null;
  if (/[0-9]|[-\u2010-\u2015]/.test(t)) return null;
  if (/\b(tenant|owner|landlord|renter|neighbou?r|lazy|fault|blame|complain|dirty|messy|careless|idiot|crap|damn)/i.test(t)) return null;
  if (t.split(" ").slice(1).some((w) => /^[A-Z]/.test(w) && w !== "I")) return null;
  return t;
}

/**
 * Puts what the crew's spoken notes add onto the card read from paper. The paper card always wins: the notes only fill
 * what it left blank (buckets, home size, an ungraded area, feet or count on a recommendation) and add a recommendation
 * the card does not have, never for an area the card graded A or N/A. Each thing taken from the notes is listed in
 * fromCrewNotes. With nothing taken, the card comes back as it was. Pure.
 */
export function mergeCrewNotes(card: CardData, notes: Record<string, unknown> | null, said: { by: string | null; text: string } | null): CardData {
  if (!notes) return card;
  const from: string[] = [];
  const out: CardData = { ...card, grades: { ...card.grades }, recommendations: card.recommendations.map((r) => ({ ...r, actions: [...r.actions] })), home: { ...(card.home ?? { stories: null, homeSqft: null, roofSqft: null }) } };
  const add = cleanCard({ grades: notes.grades, recommendations: notes.recommendations, home: notes.home ?? {}, bucketsRemoved: notes.bucketsRemoved });
  if (out.bucketsRemoved == null && add.bucketsRemoved != null && add.bucketsRemoved > 0 && add.bucketsRemoved <= 100) { out.bucketsRemoved = add.bucketsRemoved; from.push(`buckets removed ${add.bucketsRemoved}`); }
  const h = out.home!, nh = add.home!;
  if (!h.stories && nh.stories) { h.stories = nh.stories; from.push(`${nh.stories} story home`); }
  if (!h.homeSqft && nh.homeSqft) { h.homeSqft = nh.homeSqft; from.push(`home ${nh.homeSqft} sq ft`); }
  if (!h.roofSqft && nh.roofSqft) { h.roofSqft = nh.roofSqft; from.push(`roof ${nh.roofSqft} sq ft`); }
  const closed = (k: AreaKey) => card.grades[k] === "A" || card.grades[k] === "NA";
  for (const r of add.recommendations) {
    const a = AREAS.find((x) => x.name === r.area)!;
    if (closed(a.key) || !r.actions.length) continue;
    const have = out.recommendations.find((x) => x.area === r.area);
    if (!have) {
      out.recommendations.push({ area: r.area, actions: r.actions, feet: r.feet ?? null, count: r.count ?? null, why: safeWhy(r.why) });
      from.push(`${r.area}: ${r.actions.join(", ")} added${r.feet ? `, ${r.feet} ft` : ""}${r.count ? `, ${r.count} of them` : ""}`);
      continue;
    }
    const extra = r.actions.filter((x) => !have.actions.includes(x));
    if (extra.length) { have.actions.push(...extra); from.push(`${r.area}: ${extra.join(", ")} added`); }
    if (have.feet == null && r.feet) { have.feet = r.feet; from.push(`${r.area}: ${r.feet} ft`); }
    if (have.count == null && r.count) { have.count = r.count; from.push(`${r.area}: count ${r.count}`); }
  }
  for (const a of AREAS) {
    const g = add.grades[a.key];
    if (card.grades[a.key] != null || !g || g === "NA") continue;
    // An area with work recommended cannot be A.
    if (g === "A" && out.recommendations.some((r) => r.area === a.name)) continue;
    out.grades[a.key] = g;
    from.push(`${a.name} graded ${g}`);
  }
  if (!from.length) return card;
  return { ...out, fromCrewNotes: [...(card.fromCrewNotes ?? []), ...from].slice(0, 16), ...(said?.text ? { crewNotes: { by: said.by, text: said.text.slice(0, 1500) } } : {}) };
}

function notesSystem(): string {
  return [
    "You work for Dunzo Gutters. The crew filled in the paper Gutter Health Report Card, and the app has read it. The crew lead also spoke notes about the job into the descriptions of the job photos with his phone's microphone, often the whole story of the job in one long note. A note named CompanyCam Walkthrough is the itemised summary CompanyCam made from what the crew said while walking around the job taking photos: read it the same way, as the crew's notes. Find what the notes add to the card.",
    "",
    "THE CARD has six areas, each with a grade (A best, then B, C, D, F worst) and things Dunzo can recommend:",
    ...AREAS.map((a) => `- ${a.name}: ${a.actions.join(", ")}`),
    "",
    "RULES:",
    "- The paper card always wins. Never change or repeat anything already on it. Only give what it left blank, and new work it does not have.",
    "- Fill a blank only when a note clearly states it: buckets of debris removed, one or two story, home or roof square feet, feet of gutter or a count (downspouts, filters, panels) for a recommendation.",
    "- Grade an area the card left ungraded only if the notes clearly describe its condition. Never grade an area the card graded.",
    "- Recommend work the card does not have only when a note clearly says the work is needed. Use the exact action labels above. An area you recommend work for cannot be A.",
    "- The notes are spoken into a phone, so expect wrong words that sound like the right ones. Work out what a gutter tech most likely said when it is clear. If a note is garbled and you cannot tell what it means, ignore it.",
    "- Never invent a number. Only numbers the notes state.",
    "- why is one short plain sentence a homeowner will read, saying what was seen. Write it yourself in neutral words. Do not copy the crew's wording. No dashes or hyphens.",
    "- Leave out anything about people: tenants, owners, neighbours, who is to blame, how anyone lives. Leave out complaints, jokes, slang and anything about the crew's own difficulty or safety.",
    "- No prices, no dates for work, no promises.",
    "",
    'OUTPUT: one JSON object and nothing else, holding only what the notes add (empty when they add nothing): {"grades": {"area key": "A|B|C|D|F"}, "recommendations": [{"area": "exact area name", "actions": ["exact labels"], "feet": number or null, "count": number or null, "why": "one plain sentence"}], "home": {"stories": 1|2|null, "homeSqft": number or null, "roofSqft": number or null}, "bucketsRemoved": number or null}',
  ].join("\n");
}

/** The card as the notes reader sees it: only what is on it. Pure. */
function cardForNotes(c: CardData): string {
  return JSON.stringify({ grades: c.grades, recommendations: c.recommendations.map((r) => ({ area: r.area, actions: r.actions, feet: r.feet ?? null, count: r.count ?? null })), home: c.home ?? null, bucketsRemoved: c.bucketsRemoved });
}

/**
 * The crew's notes on the job's photos taken around the card's visit: within 2.5 days of the card's photos (or its date).
 * With no time for the card, the newest photo in the project stands in, so notes from earlier visits to the same house are
 * left out; with no time on any photo, no notes are taken. CompanyCam walkthroughs made in the same window are notes too,
 * each kept whole (owner, 2026-12-12); one that is not shared has no text but is still returned in walks. Pure.
 */
export function notesAround(all: { description?: { plain_text_content?: string | null } | null; captured_at?: unknown; creator_name?: string }[], at: number, walks: Walk[] = []): { by: string | null; text: string; notes: ReturnType<typeof pickNotes>; walks: Walk[] } | null {
  // Only photo times stand in for the card's: a walkthrough's time never anchors the window.
  const when = at || Math.max(0, ...all.map((p) => photoTime(p.captured_at)));
  if (!when) return null;
  const near = all.filter((p) => (p.description?.plain_text_content ?? "").trim() && (!photoTime(p.captured_at) || Math.abs(photoTime(p.captured_at) - when) <= 2.5 * 86_400_000));
  const ws = walks.filter((w) => photoTime(w.at) && Math.abs(photoTime(w.at) - when) <= 2.5 * 86_400_000);
  const picked = pickNotes([...near.map((p) => ({ text: p.description?.plain_text_content ?? "", by: p.creator_name ?? null })), ...ws.filter((w) => w.text).map(walkNote)]);
  if (!picked.length && !ws.length) return null;
  return { by: notesBy(picked), text: notesText(picked), notes: picked, walks: ws };
}

/** When a card's visit was: its front or back photo's time, else its date at noon, else 0. Pure. */
export function cardTime(all: { id: string; captured_at?: unknown }[], front: { id: string } | null | undefined, back: { id: string } | null | undefined, date: string | null | undefined): number {
  const t = (ph: { id: string } | null | undefined) => (ph ? photoTime(all.find((p) => p.id === ph.id)?.captured_at) : 0);
  return t(front) || t(back) || (date ? Date.parse(date + "T12:00:00Z") || 0 : 0);
}

/** One text read: what the crew's notes add to a card read from paper, merged in. The card as it was when the read fails. */
async function withNotes(env: Env, card0: CardData, said: NonNullable<ReturnType<typeof notesAround>>): Promise<CardData> {
  const card = withWalks(card0, said.walks);
  if (!said.notes.length) return card;
  const text = [`THE CARD as read from paper: ${cardForNotes(card)}`, "", "THE CREW'S NOTES on the job photos:", ...said.notes.map((n, k) => `${n.label ?? `Note ${k + 1}${n.by ? ` (${n.by})` : ""}`}: "${n.text}"`), "", "What do the notes add?"].join("\n");
  const got = await runAgent(env, { name: "report", system: notesSystem(), maxTokens: 2000, model: env.BOT_MODEL }, [{ role: "user", content: text }]).catch(() => "");
  const m = got.match(/\{[\s\S]*\}/);
  let parsed: Record<string, unknown> | null = null;
  try { parsed = m ? (JSON.parse(m[0]) as Record<string, unknown>) : null; } catch { parsed = null; }
  return mergeCrewNotes(card, parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null, { by: said.by, text: said.text });
}

/** The home size from the card goes into the pricing facts only where they are still blank: a number a person typed stays. Pure. */
export function fillFacts(facts: Record<string, unknown>, h: { stories: number | null; homeSqft: number | null; roofSqft: number | null }): Record<string, unknown> {
  const out = { ...facts };
  for (const k of ["stories", "homeSqft", "roofSqft"] as const) if ((out[k] == null || out[k] === "") && h[k]) out[k] = h[k];
  return out;
}

/** How long after a paper card is read the crew's notes are looked at again before it is quoted. */
export const LATE_NOTES_WAIT = 20 * 60_000;
/**
 * Whether a paper card should have the crew's notes looked at again before it is quoted: Sam uploads the photos first and
 * speaks the story afterwards, so the notes are often not there when the card is read 60 seconds after the last photo
 * (owner, 2026-12-12). Not for a stand in card, one that already took notes, or one a person checked. Pure.
 */
export function lateNotesDue(rc: { card: CardData; status: string; quote?: unknown }): boolean {
  return !rc.card.fromNotes && !rc.card.crewNotes && !rc.card.fromCrewNotes?.length && rc.status !== "checked" && !rc.quote;
}

/**
 * Reads the crew's notes on the job's photos once more for a paper card read earlier, and saves what they add: the card,
 * its flags and the home size in its pricing facts. One CompanyCam call, at most one text read and one write.
 */
export async function lateNotes(env: Env, id: string): Promise<string> {
  const [rc] = await sb<(ReportCard & { quote?: unknown })[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(id)}&limit=1`);
  if (!rc) return "card not found";
  if (!lateNotesDue(rc)) return "not needed";
  const all = await ccProjectPhotos(env, rc.project_id, 60);
  // A walkthrough is often finished after the photos, so it is looked for here too (at most 4 more calls), and the crew's
  // roof videos heard by ccvTick in the meantime (at most 3 more: a list, a cache read, a queue write).
  const { walks } = await projectWalks(env, [rc.project_id], { maxFetch: 1, maxCalls: 4, videos: 3 }).catch(() => ({ walks: [] as Walk[] }));
  const said = notesAround(all, cardTime(all, rc.front, rc.back, rc.card.date), walks);
  if (!said) return "no crew notes";
  const card = await withNotes(env, rc.card, said);
  if (card === rc.card) return "notes added nothing";
  const nw = said.walks.filter((w) => w.text && !w.video).length, nv = said.walks.filter((w) => w.text && w.video).length;
  const fromWalk = nw || nv ? ` (with ${[nw ? `${nw} walkthrough` : "", nv ? `${nv} video` : ""].filter(Boolean).join(" and ")})` : "";
  const h = card.home;
  const facts = h && (h.stories || h.homeSqft || h.roofSqft) ? { quote_facts: fillFacts(rc.quote_facts ?? {}, h) } : {};
  // Only while nobody has checked it or quoted it in the meantime.
  await sb(env, "PATCH", `report_cards?id=eq.${encodeURIComponent(id)}&status=eq.draft&quote=is.null`, { card, flags: cardFlags(card, !!rc.front, !!rc.back), updated_at: new Date().toISOString(), ...facts }, "return=minimal");
  return `${card.fromCrewNotes?.length ?? 0} things taken from the crew's notes${fromWalk}`;
}

/** Reads the report cards in a CompanyCam project (its newest photos, or the ones chosen) and saves each card as a draft. */
export async function readCards(env: Env, projectId: string, photoIds?: string[]): Promise<{ cards: ReportCard[]; looked: number }> {
  const project = await ccProject(env, projectId);
  const all = await ccProjectPhotos(env, projectId, 60);
  const chosen = (photoIds?.length ? all.filter((p) => photoIds.includes(p.id)) : all).slice(0, 20);
  const photos = chosen.map((p) => ({ id: p.id, thumb: photoUrl(p, "thumb") ?? "", full: photoUrl(p, "full") ?? photoUrl(p, "view") ?? "", view: photoUrl(p, "view") ?? "" })).filter((p) => p.full);
  if (!photos.length) throw new Error("That job has no photos yet.");
  const look = (useFull: boolean): Turn["content"] => {
    const content: Exclude<Turn["content"], string> = [];
    photos.forEach((p, i) => { content.push({ type: "text", text: `Photo ${i + 1}:` }); content.push({ type: "image", source: { type: "url", url: useFull ? p.full : p.view || p.full } }); });
    content.push({ type: "text", text: `That is all ${photos.length} photos. Find the report cards and read them.` });
    return content;
  };
  const agent = { name: "report", system: system(), maxTokens: 6000, model: env.BOT_MODEL };
  const raw = await runAgent(env, agent, [{ role: "user", content: look(true) }]).catch(() => runAgent(env, agent, [{ role: "user", content: look(false) }]));
  const sides = parseSides(raw, photos.length);
  const taken = (n: number) => photoTime(chosen.find((p) => p.id === photos[n - 1].id)?.captured_at);
  const ph = (s: Side | null): CardPhoto | null => (s ? { id: photos[s.photo - 1].id, thumb: photos[s.photo - 1].thumb, full: photos[s.photo - 1].full } : null);
  const now = new Date().toISOString();
  const pairs = pairSides(sides, taken);
  const cards = pairs.map((pr) => joinSides(pr.front, pr.back));
  // The crew lead's spoken notes on the job's photos fill what the paper card left blank (owner, 2026-12-12). One text
  // read per card that has notes, at most two cards a read (call limit). With no notes, or a failed read, the card is as read.
  // CompanyCam walkthroughs of the job are the crew's notes too (owner, 2026-12-12): looked for once for all the cards. So
  // are the crew's roof videos once transcribed; up to 3 new ones go on the queue here (a list, a cache read and a write
  // each), heard while the card waits for its notes (autoQuoteNext), so lateNotes can read them.
  const { walks } = pairs.length ? await projectWalks(env, [projectId], { maxFetch: 1, maxCalls: 4, videos: 5, videoQueue: 3 }).catch(() => ({ walks: [] as Walk[] })) : { walks: [] as Walk[] };
  let reads = 0;
  for (let i = 0; i < pairs.length && reads < 2; i++) {
    const pr = pairs[i];
    const at = (pr.front ? taken(pr.front.photo) : 0) || (pr.back ? taken(pr.back.photo) : 0) || (cards[i].date ? Date.parse(cards[i].date + "T12:00:00Z") : 0);
    const said = notesAround(all, at, walks);
    if (!said) continue;
    if (said.notes.length) reads++;
    cards[i] = await withNotes(env, cards[i], said);
  }
  const rows = pairs.map((pr, i) => {
    const card = cards[i];
    const front = ph(pr.front), back = ph(pr.back);
    // The home size the tech wrote goes straight into the pricing facts, so nobody types it in again.
    const h = card.home;
    const facts = h && (h.stories || h.homeSqft || h.roofSqft) ? { quote_facts: { stories: h.stories, homeSqft: h.homeSqft, roofSqft: h.roofSqft } } : {};
    return { id: `${projectId}-${front?.id ?? "x"}-${back?.id ?? "x"}`, project_id: projectId, project_name: personName(project.name ?? "") || null, address: addressLine(project) || null, front, back, card, flags: cardFlags(card, !!front, !!back), status: "draft", updated_at: now, ...facts };
  });
  // Cards from an earlier reading that paired these photos differently are replaced, unless a person checked them.
  const ids = new Set(rows.map((r) => r.id));
  const usedPhotos = new Set(rows.flatMap((r) => [r.front?.id, r.back?.id]).filter(Boolean));
  const old = await sb<{ id: string; status: string; front: CardPhoto | null; back: CardPhoto | null }[]>(env, "GET", `report_cards?project_id=eq.${encodeURIComponent(projectId)}&select=id,status,front,back`);
  const stale = old.filter((o) => o.status !== "checked" && !ids.has(o.id) && (usedPhotos.has(o.front?.id) || usedPhotos.has(o.back?.id))).map((o) => o.id);
  if (stale.length) await sb(env, "DELETE", `report_cards?id=in.(${stale.map(encodeURIComponent).join(",")})`, undefined, "return=minimal");
  // Reading the same photos again replaces the draft, but never a card a person already checked.
  const done = rows.length ? new Set((await sb<{ id: string }[]>(env, "GET", `report_cards?id=in.(${rows.map((r) => encodeURIComponent(r.id)).join(",")})&status=eq.checked&select=id`)).map((r) => r.id)) : new Set<string>();
  const fresh = rows.filter((r) => !done.has(r.id));
  if (fresh.length) await sb(env, "POST", "report_cards?on_conflict=id", fresh, "resolution=merge-duplicates,return=minimal");
  return { cards: await listCards(env, projectId), looked: photos.length };
}

export const listCards = (env: Env, projectId?: string) =>
  sb<ReportCard[]>(env, "GET", `report_cards?select=*${projectId ? `&project_id=eq.${encodeURIComponent(projectId)}` : ""}&order=created_at.desc&limit=150`).then((r) => r.sort((a, b) => String(b.card?.date ?? "").localeCompare(String(a.card?.date ?? ""))));

/** Saves a person's corrections, or marks the card as checked. Flags are worked out again from the corrected card. */
export async function saveCard(env: Env, id: string, card: unknown, status?: "draft" | "checked"): Promise<ReportCard | null> {
  const [cur] = await sb<ReportCard[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(id)}&limit=1`);
  if (!cur) return null;
  const c = card && typeof card === "object" ? cleanCard(card as Record<string, unknown>) : cur.card;
  const [saved] = await sb<ReportCard[]>(env, "PATCH", `report_cards?id=eq.${encodeURIComponent(id)}`, { card: c, flags: cardFlags(c, !!cur.front, !!cur.back), ...(status ? { status } : {}), ...(status === "draft" ? { shared: false } : {}), updated_at: new Date().toISOString() }, "return=representation");
  return saved ?? null;
}

/** Cleans the facts a person typed in for pricing. Pure. */
export function cleanFacts(x: Record<string, unknown>): import("./pricebook").QuoteFacts {
  const n = (v: unknown, max: number) => { const k = Number(v); return Number.isFinite(k) && k > 0 && k <= max ? Math.round(k) : null; };
  return {
    stories: x.stories === 1 || x.stories === "1" ? 1 : x.stories === 2 || x.stories === "2" ? 2 : null,
    homeSqft: n(x.homeSqft, 20000), roofSqft: n(x.roofSqft, 30000),
    walkable: x.walkable === true || x.walkable === "yes" ? true : x.walkable === false || x.walkable === "no" ? false : null,
    complexAccess: x.complexAccess === true, recurring: x.recurring === true,
    extraTravelHours: n(x.extraTravelHours, 6),
  };
}

/** Saves the pricing facts for a card and returns the priced card. */
export async function priceSaved(env: Env, id: string, facts: Record<string, unknown>) {
  const { priceCard } = await import("./pricebook");
  const f = cleanFacts(facts);
  const [rc] = await sb<ReportCard[]>(env, "PATCH", `report_cards?id=eq.${encodeURIComponent(id)}`, { quote_facts: f, updated_at: new Date().toISOString() }, "return=representation");
  return rc ? { card: rc, priced: priceCard(rc.card, f) } : null;
}

/** A job photo labelled for the customer report. */
export interface JobPhoto { id: string; thumb: string; full: string; area: AreaKey | "none"; kind: "problem" | "before" | "after" | "work" | "other"; quality: number; caption: string; takenAt: string | null; chosen: boolean; notice?: string | null; /** What the crew typed in the photo's description in CompanyCam, if anything. */ crew?: string | null }

/** Reads the agent's photo labels. Pure. */
export function parseTags(raw: string, photoCount: number): { photo: number; area: AreaKey | "none"; kind: JobPhoto["kind"]; quality: number; caption: string; notice: string | null }[] {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return [];
  let d: { photos?: Record<string, unknown>[] };
  try { d = JSON.parse(m[0]); } catch { return []; }
  const keys = AREAS.map((a) => a.key as string);
  const kinds = ["problem", "before", "after", "work", "other"];
  return (d.photos ?? []).filter((x) => typeof x.photo === "number" && x.photo >= 1 && x.photo <= photoCount).map((x) => ({
    photo: x.photo as number,
    area: (keys.includes(String(x.area)) ? x.area : "none") as AreaKey | "none",
    kind: (kinds.includes(String(x.kind)) ? x.kind : "other") as JobPhoto["kind"],
    quality: Math.min(3, Math.max(1, Math.round(Number(x.quality) || 1))),
    caption: tidyCaption(String(x.caption ?? "")),
    notice: typeof x.notice === "string" && x.notice.trim() ? x.notice.trim().slice(0, 160) : null,
  }));
}

/** Customer facing captions: short, no dashes or hyphens. Pure. */
export function tidyCaption(s: string): string {
  return s.replace(/\s*[‒-―]\s*/g, ", ").replace(/(\w)-(\w)/g, "$1 $2").replace(/\s+-\s+/g, ", ").replace(/\s{2,}/g, " ").trim().slice(0, 90);
}

/**
 * Which photos go in the report: for each part of the home on the card that needs help or has an upgrade,
 * the clearest shots that show the problem (up to 3), and for the work done, matching before and after shots. Pure.
 */
export function choosePhotos(card: CardData, photos: Omit<JobPhoto, "chosen">[]): JobPhoto[] {
  const want = new Set<string>();
  for (const a of AREAS) {
    const g = card.grades[a.key];
    if ((g && ["C", "D", "F"].includes(g)) || card.recommendations.some((r) => r.area === a.name)) want.add(a.key);
  }
  const rank = (p: Omit<JobPhoto, "chosen">) => ({ problem: 3, before: 2, work: 1, after: 0, other: -1 })[p.kind] * 10 + p.quality;
  const chosen = new Set<string>();
  for (const k of want) photos.filter((p) => p.area === k && p.kind !== "after" && p.kind !== "other" && p.quality >= 2 && !p.notice).sort((a, b) => rank(b) - rank(a)).slice(0, 3).forEach((p) => chosen.add(p.id));
  for (const a of AREAS) {
    const before = photos.filter((p) => p.area === a.key && p.kind === "before").sort((x, y) => y.quality - x.quality)[0];
    const after = photos.filter((p) => p.area === a.key && p.kind === "after").sort((x, y) => y.quality - x.quality)[0];
    if (before && after) { chosen.add(before.id); chosen.add(after.id); }
  }
  return photos.map((p) => ({ ...p, chosen: chosen.has(p.id) }));
}

function tagSystem(): string {
  return [
    "You sort job photos from a gutter company's visit to a home, so the best ones can go in a report for the homeowner.",
    "For each photo say which part of the home it mainly shows: " + AREAS.map((a) => `${a.key} (${a.name})`).join(", ") + ", or none (the ladder, tools, a paper form, a person, anything else).",
    "Say what kind of shot it is: problem (shows something wrong that a gutter, roof cleaning, solar cleaning or pressure washing company fixes: moss, debris, leaves, a clog, dirt, stains, a nest, a damaged gutter, downspout or wood trim), before (the part before work started), after (the part clean or finished), work (work in progress or newly fitted parts), other.",
    "If a photo shows something the team should know about that this company does not fix (missing or broken roof shingles, a roof leak, rot in the house, electrical, pests, a safety hazard), say so in notice, in a few plain words. These photos are kept out of the customer report until a person decides. Otherwise notice is null.",
    "Rate how clear and useful it is for a homeowner: 3 clear and obvious, 2 fine, 1 blurry, dark, too close or confusing.",
    "Write a caption a 9 year old understands, under 12 words, describing only what is visible (for example what the moss or debris looks like and where). No dashes or hyphens. Never guess at things you cannot see.",
    'OUTPUT: one JSON object and nothing else: {"photos":[{"photo": <number>, "area": "key or none", "kind": "problem|before|after|work|other", "quality": 1|2|3, "caption": "...", "notice": "... or null"}]}. One entry for every photo.',
  ].join("\n");
}

/**
 * Labels the job photos taken around the card's visit and picks the ones for the report.
 * The card's own photos and other report card photos are left out.
 */
export async function pickJobPhotos(env: Env, id: string): Promise<ReportCard | null> {
  const [rc] = await sb<ReportCard[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(id)}&limit=1`);
  if (!rc) return null;
  const others = await sb<{ front: CardPhoto | null; back: CardPhoto | null }[]>(env, "GET", `report_cards?project_id=eq.${encodeURIComponent(rc.project_id)}&select=front,back`);
  const skip = new Set(others.flatMap((o) => [o.front?.id, o.back?.id]).filter(Boolean) as string[]);
  const all = (await ccProjectPhotos(env, rc.project_id, 60)).filter((p) => !skip.has(p.id));
  // Photos from the same visit: within two days of the date on the card, when there is one.
  const day = rc.card?.date ? Date.parse(rc.card.date + "T12:00:00Z") : NaN;
  const near = Number.isFinite(day) ? all.filter((p) => p.captured_at && Math.abs(Date.parse(p.captured_at) - day) <= 2.5 * 86_400_000) : all;
  const pool = (near.length ? near : all).slice(0, 24).map((p) => ({ id: p.id, thumb: photoUrl(p, "thumb") ?? "", full: photoUrl(p, "full") ?? photoUrl(p, "view") ?? "", view: photoUrl(p, "view") ?? "", takenAt: p.captured_at ?? null, crew: (p.description?.plain_text_content ?? "").replace(/\s+/g, " ").trim().slice(0, 240) || null })).filter((p) => p.full);
  if (!pool.length) throw new Error("No job photos from around this visit in CompanyCam.");
  const look = (useFull: boolean): Turn["content"] => {
    const content: Exclude<Turn["content"], string> = [];
    pool.forEach((p, i) => { content.push({ type: "text", text: `Photo ${i + 1}:` }); content.push({ type: "image", source: { type: "url", url: useFull ? p.full : p.view || p.full } }); });
    content.push({ type: "text", text: `That is all ${pool.length} photos. Sort every one.` });
    return content;
  };
  const agent = { name: "report", system: tagSystem(), maxTokens: 4000, model: env.BOT_MODEL };
  const raw = await runAgent(env, agent, [{ role: "user", content: look(false) }]).catch(() => runAgent(env, agent, [{ role: "user", content: look(true) }]));
  const tags = parseTags(raw, pool.length);
  const labelled = tags.map((t) => ({ id: pool[t.photo - 1].id, thumb: pool[t.photo - 1].thumb, full: pool[t.photo - 1].full, takenAt: pool[t.photo - 1].takenAt, area: t.area, kind: t.kind, quality: t.quality, caption: t.caption, notice: t.notice, crew: pool[t.photo - 1].crew }));
  const job_photos = choosePhotos(rc.card, labelled);
  const [saved] = await sb<ReportCard[]>(env, "PATCH", `report_cards?id=eq.${encodeURIComponent(id)}`, { job_photos, updated_at: new Date().toISOString() }, "return=representation");
  return saved ?? null;
}

/** A person picks or drops photos, or moves one to another part of the home. */
export async function saveJobPhotos(env: Env, id: string, changes: { id: string; chosen?: boolean; area?: string }[]): Promise<ReportCard | null> {
  const [rc] = await sb<ReportCard[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(id)}&limit=1`);
  if (!rc) return null;
  const keys = AREAS.map((a) => a.key as string);
  const list = ((rc as unknown as { job_photos?: JobPhoto[] }).job_photos ?? []).map((p) => {
    const c = changes.find((x) => x.id === p.id);
    if (!c) return p;
    return { ...p, chosen: typeof c.chosen === "boolean" ? c.chosen : p.chosen, area: c.area && (keys.includes(c.area) || c.area === "none") ? (c.area as JobPhoto["area"]) : p.area };
  });
  const [saved] = await sb<ReportCard[]>(env, "PATCH", `report_cards?id=eq.${encodeURIComponent(id)}`, { job_photos: list, updated_at: new Date().toISOString() }, "return=representation");
  return saved ?? null;
}
