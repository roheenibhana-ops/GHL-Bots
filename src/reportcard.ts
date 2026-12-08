import { runAgent, type Turn } from "./agents";
import { sb } from "./db";
import { addressLine, ccProject, ccProjectPhotos, photoUrl } from "./companycam";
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
}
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
  };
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
  if (c.fromNotes) return ["Made from the crew's photos and notes: no paper card was photographed. The customer is sent this report one hour after the job is closed, unless the paper card comes in first.", ...(!c.home?.stories && !c.home?.homeSqft ? ["No home size, so prices that depend on it are at the minimum."] : [])];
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
  const taken = (n: number) => Date.parse(chosen.find((p) => p.id === photos[n - 1].id)?.captured_at ?? "") || 0;
  const ph = (s: Side | null): CardPhoto | null => (s ? { id: photos[s.photo - 1].id, thumb: photos[s.photo - 1].thumb, full: photos[s.photo - 1].full } : null);
  const now = new Date().toISOString();
  const rows = pairSides(sides, taken).map((pr) => {
    const card = joinSides(pr.front, pr.back);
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
