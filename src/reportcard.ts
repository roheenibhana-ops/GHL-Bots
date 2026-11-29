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
}
export interface CardPhoto { id: string; thumb: string; full: string }
export interface ReportCard { id: string; project_id: string; project_name: string | null; address: string | null; front: CardPhoto | null; back: CardPhoto | null; card: CardData; flags: string[]; status: "draft" | "checked"; created_at: string; updated_at: string }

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
  };
}

/** Things a person should look at before the card is used: grades and recommendations that disagree, and gaps. Pure. */
export function cardFlags(c: CardData, hasFront: boolean, hasBack: boolean): string[] {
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
  return [...out, ...c.unclear];
}

/** Reads the agent's answer: cards with the photo numbers they came from. Pure. */
export function parseCards(raw: string, photoCount: number): { front: number | null; back: number | null; card: CardData }[] {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return [];
  let d: { cards?: Record<string, unknown>[] };
  try { d = JSON.parse(m[0]); } catch { return []; }
  const pick = (n: unknown) => (typeof n === "number" && n >= 1 && n <= photoCount ? n : null);
  return (d.cards ?? []).map((c) => ({ front: pick(c.front), back: pick(c.back), card: cleanCard(c) })).filter((c) => c.front || c.back);
}

function system(): string {
  return [
    "You read photos of a paper form called the Dunzo Gutters Gutter Health Report Card, filled in by hand by a technician, and turn each card into data.",
    "",
    "THE FORM. The front has: Serviced Today checkboxes (" + SERVICES.join(", ") + ", with a line after Other), a Date, 'We removed __ five gallon buckets of gunk', Your Home's Grades with one letter circled per row (A, B, C, D, F or N/A) for " + AREAS.map((a) => a.name).join(", ") + ", Your tech (a signature), and Next visit with Spring and Fall boxes.",
    "The back is titled What Dunzo Recommends. For each area there are checkboxes and a handwritten WHY line: " + AREAS.map((a) => `${a.name} (${a.actions.join(", ")})`).join("; ") + ". Gutters also has a Feet blank. At the bottom: a 'Photo of both sides taken' checkbox.",
    "",
    "HOW TO READ:",
    "- The photos may be sideways or upside down. Read them in whatever direction the text runs.",
    "- Many photos in the project are job site photos (roofs, gutters, houses). Ignore any photo that is not this form.",
    "- Each card is usually photographed front then back within a few seconds. Pair a front with the back that belongs to it. If one side was photographed twice, use the clearer one. A card can have only a front or only a back.",
    "- A box counts as ticked only if it has a clear mark in it. A circled grade counts only if one letter in that row is clearly circled; if none is, use null.",
    "- Copy handwriting exactly as written, fixing only obvious spelling. If a number in the WHY line is how many (filters, panels, downspouts), also put it in count. Put the Feet number in feet.",
    "- Never guess. If something is hard to read or ambiguous, still give your best reading and add a short plain note to unclear saying what to check, like 'Feet could be 306 or 300'.",
    "- Dates are written month day year. Give them as YYYY-MM-DD. A two digit year like 26 means 2026.",
    "",
    'OUTPUT: one JSON object and nothing else: {"cards":[{"front": <photo number or null>, "back": <photo number or null>, "date": "YYYY-MM-DD or null", "tech": "name or null", "servicedToday": ["exact Serviced Today labels that are ticked"], "other": "text after Other or null", "bucketsRemoved": number or null, "grades": {' + AREAS.map((a) => `"${a.key}": "A|B|C|D|F|NA or null"`).join(", ") + '}, "nextVisit": "Spring|Fall|Both|null", "recommendations": [{"area": "exact area name", "actions": ["exact ticked labels"], "feet": number or null, "count": number or null, "why": "the handwriting or null"}], "photoOfBothSidesTaken": true|false|null, "unclear": ["short notes"]}]}',
    "Only list an area in recommendations if something is ticked or written for it. If there are no report cards in the photos, answer {\"cards\":[]}.",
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
  const found = parseCards(raw, photos.length);
  const ph = (n: number | null): CardPhoto | null => (n ? { id: photos[n - 1].id, thumb: photos[n - 1].thumb, full: photos[n - 1].full } : null);
  const now = new Date().toISOString();
  const rows = found.map((f) => {
    const front = ph(f.front), back = ph(f.back);
    return { id: `${projectId}-${front?.id ?? "x"}-${back?.id ?? "x"}`, project_id: projectId, project_name: project.name ?? null, address: addressLine(project) || null, front, back, card: f.card, flags: cardFlags(f.card, !!front, !!back), status: "draft", updated_at: now };
  });
  // Reading the same photos again replaces the draft, but never a card a person already checked.
  const done = rows.length ? new Set((await sb<{ id: string }[]>(env, "GET", `report_cards?id=in.(${rows.map((r) => encodeURIComponent(r.id)).join(",")})&status=eq.checked&select=id`)).map((r) => r.id)) : new Set<string>();
  const fresh = rows.filter((r) => !done.has(r.id));
  if (fresh.length) await sb(env, "POST", "report_cards?on_conflict=id", fresh, "resolution=merge-duplicates,return=minimal");
  return { cards: await listCards(env, projectId), looked: photos.length };
}

export const listCards = (env: Env, projectId?: string) =>
  sb<ReportCard[]>(env, "GET", `report_cards?select=*${projectId ? `&project_id=eq.${encodeURIComponent(projectId)}` : ""}&order=created_at.desc&limit=60`).then((r) => r.sort((a, b) => String(b.card?.date ?? "").localeCompare(String(a.card?.date ?? ""))));

/** Saves a person's corrections, or marks the card as checked. Flags are worked out again from the corrected card. */
export async function saveCard(env: Env, id: string, card: unknown, status?: "draft" | "checked"): Promise<ReportCard | null> {
  const [cur] = await sb<ReportCard[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(id)}&limit=1`);
  if (!cur) return null;
  const c = card && typeof card === "object" ? cleanCard(card as Record<string, unknown>) : cur.card;
  const [saved] = await sb<ReportCard[]>(env, "PATCH", `report_cards?id=eq.${encodeURIComponent(id)}`, { card: c, flags: cardFlags(c, !!cur.front, !!cur.back), ...(status ? { status } : {}), updated_at: new Date().toISOString() }, "return=representation");
  return saved ?? null;
}
