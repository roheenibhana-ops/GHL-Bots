// Suggestions from similar finished jobs (SIMILAR_JOBS, on; owner, 2026-12-12: "Yeah bloody brilliant"). When a Rivet
// checklist (Dunzo) or a Tinsel load (Santa's Lights) is still missing a count or footage, the app looks at FINISHED jobs of
// the same company and kind on similar houses nearby and shows what they really had, as a suggestion to check:
// "Downspouts 4 (similar jobs, check)". Code only, no model call.
//
// History, strongest first (one job's fields: the stronger source wins per field):
//  1. joblearn actuals (library kind `jl`): what the crew really found, compared after the job.
//  2. Clark's paper form and team notes on a finished `mat` record (measured).
//  3. Clark's written note on a finished `mat` record, or footage written on a finished `ll` record.
//  4. The final line items of finished Jobber jobs, harvested here an hour at a time (library kind `simhist`, one row per
//     company): stories and square feet from the cleaning line, Clog Hog filters (one per downspout with no guards),
//     downspout lines, seamless gutter and guard feet; Lights footage lines.
// Never used as history: anything from a photo, an estimate, a default or an earlier suggestion; test jobs; the other
// company's jobs (the two share addresses).
//
// Similarity: same company and kind group, stories (must match when known; needed on both sides for feet), size (square
// feet within 25 percent; gutter feet for downspouts when that is all there is), then location: the same street, else the
// same ZIP, else the same city, the first that has at least 3 jobs (5 for downspouts with stories unknown), the 15 newest.
// The values must agree (the median, with 60 percent within 1 for counts or 20 percent for feet, and the largest no more
// than twice the smallest); otherwise nothing.
//
// A suggestion fills ONLY a field that is still unknown. It is an overlay for display (the card, the page, the Jobber block
// and line): never written into the checklist or load the app keeps (`r.list`, `r.load`), so the questions to customers
// (needsAsk), the joblearn snapshot, the read hash and Sam's "new or changed" key never see it. End caps and miters stay
// notes or photos only (owner's rule), and colours, sizes, guards on, stories and clean type are never suggested.
// Churn: a value is kept for the Pacific day, and only moves on a real change (stick). Reads only: no Jobber writes, no texts.
import type { Account, Env } from "./types";
import { sb, sbAll } from "./db";
import { gql, isThrottled } from "./jobber";
import type { Checklist, F, MatKind, MatRec } from "./materials";
import { kindOf, writtenRank } from "./materials";
import type { Load, LlRec } from "./lightsload";
import { isLightsInstall, isPermanent, isTestJob } from "./lightsload";
import { MIN_JOBS, latestPerJob, lineFacts, llFootage, llStories, type JLine, type JlRec } from "./joblearn";

const E = (env: Env) => env as unknown as Record<string, string | undefined>;
const TZ = "America/Los_Angeles";
export const simMode = (env: Env): "on" | "off" => ((E(env).SIMILAR_JOBS ?? "on").trim() === "off" ? "off" : "on");
/** At least this many similar finished jobs (the same rule as joblearn's lessons). */
export const SIM_MIN = MIN_JOBS;
/** Downspouts with this job's stories unknown need more jobs. */
export const SIM_MIN_LOOSE = 5;
/** The newest jobs used within a location tier. */
export const SIM_MAX = 15;
/** How far back the history harvest goes. */
export const BACK_START = "2025-07-01T00:00:00Z";
export const PAGE = 25;

export type HistKind = "install" | "clean" | "parts" | "seasonal" | "permanent";
export type HSrc = "jl" | "form" | "team" | "clark" | "line";
/** A finished job's real facts, compact. `street` is normalised (normStreet), `zip` 5 digits, `city` lower case. */
export type HistJob = {
  id: string; n: number; co: Account; kind: HistKind; done: string; street: string; zip: string; city: string;
  stories: number | null; sqft: number | null; guardsOn: boolean | null; downspouts: number | null; filters: number | null;
  gutterFt: number | null; guardFt: number | null; roofFt: number | null; permFt: number | null;
  src: Partial<Record<HistField, HSrc>>;
};
export type HistField = "stories" | "sqft" | "guardsOn" | "downspouts" | "filters" | "gutterFt" | "guardFt" | "roofFt" | "permFt";
const HIST_FIELDS: HistField[] = ["stories", "sqft", "guardsOn", "downspouts", "filters", "gutterFt", "guardFt", "roofFt", "permFt"];
const RANK: Record<HSrc, number> = { jl: 5, form: 4, team: 4, clark: 3, line: 2 };

/** A suggestion: the value, how many jobs it came from, their spread, the location tier and the Pacific day it was made. */
export type Sugg = { v: number; n: number; lo: number; hi: number; tier: "street" | "zip" | "city"; at: string;
  /** A count that moved by 1, waiting: taken only when it is still the new value on a later Pacific day (stick). */
  pend?: { v: number; since: string } };
export type SimKey = "downspouts" | "gutterFt" | "guardFt" | "rooflineFt" | "permanentFt";
export type SimFields = Partial<Record<SimKey, Sugg>>;
/** Which history field a suggestion is made from. */
const HF: Record<SimKey, HistField> = { downspouts: "downspouts", gutterFt: "gutterFt", guardFt: "guardFt", rooflineFt: "roofFt", permanentFt: "permFt" };
const FEET: SimKey[] = ["gutterFt", "guardFt", "rooflineFt", "permanentFt"];

/** What the job being filled looks like. */
export type Probe = { co: Account; kind: string; jobId: string; street: string; zip: string; city: string; stories: number | null; sqft: number | null; gutterFt: number | null; guardsOn: boolean | null };

// ---------- Addresses (pure) ----------
const SUFFIX: Record<string, string> = { street: "st", st: "st", avenue: "ave", ave: "ave", av: "ave", drive: "dr", dr: "dr", road: "rd", rd: "rd", court: "ct", ct: "ct", circle: "cir", cir: "cir", lane: "ln", ln: "ln", way: "way", place: "pl", pl: "pl", boulevard: "blvd", blvd: "blvd", terrace: "ter", ter: "ter", trail: "trl", trl: "trl", parkway: "pkwy", pkwy: "pkwy", loop: "loop" };
/** The street without the house number, unit or suffix spelling: "4007 Haack Way, Unit 2" and "4011 haack way" are one street. Pure. */
export function normStreet(s: string | null | undefined): string {
  const t = String(s ?? "").toLowerCase().split(",")[0].replace(/#\s*\S+/g, " ").replace(/\./g, " ").replace(/\b(?:unit|apt|suite|ste)\b.*$/, "").replace(/\s+/g, " ").trim();
  const w = t.split(" ").filter(Boolean);
  while (w.length && /^\d+[a-z]?$/.test(w[0])) w.shift();
  if (w.length > 1 && SUFFIX[w[w.length - 1]]) w[w.length - 1] = SUFFIX[w[w.length - 1]];
  return w.join(" ");
}
/** The 5 digit ZIP, or "". Pure. */
export const zipOf = (s: string | null | undefined) => /\b(\d{5})(?:-\d{4})?\b/.exec(String(s ?? ""))?.[1] ?? "";
export const cityOf = (s: string | null | undefined) => String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
/** Street, city and ZIP out of one address line ("4007 Haack Way, Unit 2, Elk Grove, CA 95758"). Pure. */
export function splitAddress(a: string | null | undefined): { street: string; city: string; zip: string } {
  const parts = String(a ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const zip = zipOf(a);
  // The city is the part before the "CA 95758" part, when there is one.
  const stateAt = parts.findIndex((p) => /^[A-Za-z]{2}\s+\d{5}/.test(p) || /^\d{5}/.test(p));
  const city = stateAt > 1 ? parts[stateAt - 1] : parts.length >= 3 ? parts[parts.length - 2] : "";
  return { street: normStreet(parts[0] ?? ""), city: cityOf(city), zip };
}

// ---------- History from the harvest and the records (pure) ----------
export type HarvestJob = {
  id: string; jobNumber: number; title: string | null; jobStatus?: string | null; total?: number | null; completedAt: string | null;
  client?: { name?: string | null } | null; property?: { address?: { street1?: string | null; city?: string | null; postalCode?: string | null } | null } | null;
  lineItems: { nodes: (JLine & { unitPrice?: number | null })[] };
};
const STORY = /\b(single|one|1|two|2|double|three|3)[\s-]*stor(?:y|ey|ies)\b/i;
const storiesIn = (t: string): number | null => { const m = STORY.exec(t); if (!m) return null; const w = m[1].toLowerCase(); return /single|one|1/.test(w) ? 1 : /two|2|double/.test(w) ? 2 : 3; };
const CLEAN_LINE = /gutter\s*clean|clean(?:ing)?\b.*gutter|gutter maintenance/i;
const GUARD_LINE = /guard|lock.?on|leaf\s*blaster|micro.?mesh/i;
const FILTER_LINE = /clog\s*hog|filter/i;
/** Lights lines whose feet are not roofline or permanent track: trees, bushes, wraps, ground and path runs, fences, windows. */
const NOT_ROOF = /tree|bush|shrub|wrap|wreath|pillar|column|railing|\bpath|walk|stake|ground|fence|window|garland|driveway|yard|lawn/i;
const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
const empty = (j: Omit<HistJob, HistField | "src">): HistJob => ({ ...j, stories: null, sqft: null, guardsOn: null, downspouts: null, filters: null, gutterFt: null, guardFt: null, roofFt: null, permFt: null, src: {} });
const hasFact = (h: HistJob) => HIST_FIELDS.some((k) => k !== "stories" && k !== "sqft" && h[k] !== null);

/**
 * A finished Jobber job's final line items as history, or null (a test job, not this company's kind of work, a Lights
 * takedown or removal, not finished). Read in code: "Gutter cleaning, 2 story" with its square feet as the quantity gives
 * stories and size; Clog Hog filters with no guard line give the downspout count; downspout lines, seamless gutter and guard
 * feet (lineFacts); Lights footage lines (a roofline, linear or feet line with a quantity of 20 or more, else footage named
 * in the line names). Pure.
 */
export function histFromLines(j: HarvestJob, co: Account): HistJob | null {
  if (!j.completedAt || isTestJob(j.client?.name, j.title)) return null;
  // A filter line at $0 is Quote draft's "count unknown, for Clark" placeholder: not a real count.
  const lines = (j.lineItems?.nodes ?? []).filter((l) => !(FILTER_LINE.test(l.name) && l.unitPrice === 0));
  const a = j.property?.address ?? null;
  const base = { id: j.id, n: j.jobNumber, co, done: j.completedAt, street: normStreet(a?.street1), zip: zipOf(a?.postalCode), city: cityOf(a?.city) };
  const text = lines.map((l) => `${l.name} ${l.description ?? ""}`).join("\n");
  if (co === "dunzo") {
    const kind = kindOf(lines.map((l) => l.name), j.title);
    if (!kind) return null;
    const h = empty({ ...base, kind });
    const f = lineFacts(lines);
    const set = (k: HistField, v: number | null) => { if (v !== null && v > 0) { (h as Record<HistField, unknown>)[k] = v; h.src[k] = "line"; } };
    const st = lines.map((l) => storiesIn(l.name)).find((x) => x !== null) ?? storiesIn(text);
    set("stories", st ?? null);
    const cl = lines.find((l) => CLEAN_LINE.test(l.name) && Number(l.quantity) >= 500 && Number(l.quantity) <= 12000);
    set("sqft", cl ? Math.round(Number(cl.quantity)) : null);
    const guardLine = lines.some((l) => GUARD_LINE.test(l.name));
    set("filters", num(f.filters));
    // Filters as the downspout count only with no guard line, not an install, and at least 2 (a lone filter is no house's count).
    const fl = num(f.filters);
    set("downspouts", num(f.downspouts) ?? (!guardLine && kind !== "install" && fl !== null && fl >= 2 ? fl : null));
    set("gutterFt", num(f.gutterFt));
    set("guardFt", num(f.guardFt));
    return h;
  }
  if (!isLightsInstall(j.title, j.total ?? 1)) return null;
  const kind: HistKind = isPermanent(j.title) ? "permanent" : "seasonal";
  const h = empty({ ...base, kind });
  const st = storiesIn(text);
  if (st) { h.stories = st; h.src.stories = "line"; }
  const fl = lines.filter((l) => /roofline|roof line|linear|\blf\b|\bft\b|feet|track/i.test(l.name) && !NOT_ROOF.test(l.name) && Number(l.quantity) >= 20 && Number(l.quantity) <= 3000);
  const ft = fl.length ? Math.round(fl.reduce((t, l) => t + Number(l.quantity), 0)) : llFootage(lines.map((l) => l.name).join("\n")).ft;
  if (ft) { const k: HistField = kind === "permanent" ? "permFt" : "roofFt"; h[k] = ft; h.src[k] = "line"; }
  return h;
}

const WRITTEN_CTX = new Set(["quote", "clark", "customer", "call", "team", "clark_form"]);
const MEASURED: Record<string, HSrc | undefined> = { clark_form: "form", team: "team", clark: "clark" };
/** Is a record's job finished: off the open list AND its "before the job" snapshot was frozen (a visit came or was done), so
 * an archived (cancelled) job or one dropped as not gutter work, which never had a visit day, is not history. */
const finished = (r: { open?: boolean; pre?: { at?: string } | null }) => r.open === false && !!r.pre?.at;

/**
 * History from the app's own records (ranks 1 to 3): joblearn actuals, and Clark's form, team notes and Clark's notes on
 * finished checklists; footage written on finished Lights loads. Stories and size only from something written. The other
 * company's records never mix (each record carries its company). Pure.
 */
export function histFromRecs(mats: MatRec[], jls: JlRec[], lls: LlRec[]): HistJob[] {
  const out = new Map<string, HistJob>();
  const put = (h: HistJob) => out.set(h.id, out.has(h.id) ? mergeHist(out.get(h.id)!, h) : h);
  const matBy = new Map(mats.map((r) => [r.jobId, r]));
  const llBy = new Map(lls.map((r) => [r.jobId, r]));
  for (const r of mats) {
    if (!finished(r) || !r.list || isTestJob(r.client, r.title)) continue;
    const c = r.list;
    const a = r.zip || r.city ? { street: normStreet(r.street), zip: r.zip ?? "", city: cityOf(r.city) } : { ...splitAddress(r.address), street: normStreet(r.street || splitAddress(r.address).street) };
    const h = empty({ id: r.jobId, n: r.jobNumber, co: "dunzo", kind: c.kind, done: r.pre?.at ?? r.checkedAt ?? r.readAt ?? "", ...a });
    const take = (k: HistField, f: F<number | boolean> | undefined, ctx = false) => {
      if (!f || f.v === null) return;
      const s = MEASURED[f.src] ?? (ctx && WRITTEN_CTX.has(f.src) ? "clark" : undefined);
      if (!s) return;
      (h as Record<HistField, unknown>)[k] = f.v; h.src[k] = s;
    };
    take("stories", c.stories, true); take("sqft", c.homeSqft, true); take("guardsOn", c.guardsOn, true);
    take("downspouts", c.downspouts); take("gutterFt", c.gutterFt); take("guardFt", c.guardFt);
    if (c.filters.src !== "default") take("filters", c.filters);
    if (hasFact(h)) put(h);
  }
  for (const r of lls) {
    if (!finished(r) || !r.load || isTestJob(r.client, r.title)) continue;
    const l = r.load;
    const h = empty({ id: r.jobId, n: r.jobNumber, co: "lights", kind: l.kind, done: r.pre?.at ?? r.checkedAt ?? r.readAt ?? "", street: normStreet(r.street), zip: r.zip ?? "", city: cityOf(r.city) });
    const st = llStories(l);
    // Stories read out of the load's sources text: written somewhere, but as weak as a line.
    if (st) { h.stories = st; h.src.stories = "line"; }
    if (l.kind === "seasonal" && l.rooflineFt && !l.rooflineEst) { h.roofFt = l.rooflineFt; h.src.roofFt = "clark"; }
    if (l.kind === "permanent" && l.permanentFt && !l.permanentEst) { h.permFt = l.permanentFt; h.src.permFt = "clark"; }
    if (hasFact(h)) put(h);
  }
  const MAP: Record<string, HistField> = { downspouts: "downspouts", gutterFt: "gutterFt", guardFt: "guardFt", filters: "filters", stories: "stories", rooflineFt: "roofFt", permanentFt: "permFt" };
  for (const j of latestPerJob(jls)) {
    if (j.status !== "compared") continue;
    const rec = j.company === "dunzo" ? matBy.get(j.jobId) : llBy.get(j.jobId);
    if (!rec || isTestJob(j.client, (rec as { title?: string }).title)) continue;
    const m = rec as Partial<MatRec & LlRec>;
    const loc = j.company === "dunzo" && !(m.zip || m.city) ? { ...splitAddress(m.address), street: normStreet(m.street || splitAddress(m.address).street) } : { street: normStreet(m.street), zip: m.zip ?? "", city: cityOf(m.city) };
    const h = empty({ id: j.jobId, n: j.jobNumber, co: j.company, kind: j.kind as HistKind, done: j.doneAt ?? j.checkedAt, ...loc });
    // Stories only when the crew's side really had them (storiesAct): joblearn's ctx falls back to the prediction otherwise.
    if (j.ctx?.stories && j.ctx.storiesAct) { h.stories = j.ctx.stories; h.src.stories = "jl"; }
    for (const f of j.fields ?? []) {
      const k = MAP[f.field];
      if (!k || typeof f.actual !== "number" || !f.actSrc) continue;
      (h as Record<HistField, unknown>)[k] = f.actual; h.src[k] = "jl";
    }
    if (hasFact(h)) put(h);
  }
  return [...out.values()];
}

/** One job seen twice: per field, the stronger source wins; where only one has the field, it is kept. Pure. */
export function mergeHist(a: HistJob, b: HistJob): HistJob {
  const o: HistJob = { ...a, src: { ...a.src }, street: a.street || b.street, zip: a.zip || b.zip, city: a.city || b.city, done: a.done || b.done };
  for (const k of HIST_FIELDS) {
    const av = a[k], bv = b[k];
    if (bv === null || bv === undefined) continue;
    const ar = av === null || av === undefined ? -1 : RANK[a.src[k] ?? "line"];
    const br = RANK[b.src[k] ?? "line"];
    if (br > ar) { (o as Record<HistField, unknown>)[k] = bv; o.src[k] = b.src[k] ?? "line"; }
  }
  return o;
}

// ---------- Similar jobs and agreement (pure) ----------
export const kindGroupOf = (k: string) => (k === "parts" ? "clean" : k);
const within = (a: number, b: number, pct: number) => b > 0 && Math.abs(a - b) <= b * pct;

/** The similar finished jobs for one field, or null when there are too few. Pure. */
export function pool(h: HistJob[], me: Probe, field: SimKey): { jobs: HistJob[]; tier: Sugg["tier"] } | null {
  const hf = HF[field];
  const feet = FEET.includes(field);
  if (feet && me.stories === null) return null;
  if ((field === "gutterFt" || field === "guardFt") && !me.sqft) return null;
  const need = field === "downspouts" && me.stories === null ? SIM_MIN_LOOSE : SIM_MIN;
  let c = h.filter((x) => x.co === me.co && kindGroupOf(x.kind) === kindGroupOf(me.kind) && x.id !== me.jobId && typeof x[hf] === "number" && (x[hf] as number) > 0);
  if (me.stories !== null) c = c.filter((x) => x.stories === me.stories);
  if (me.sqft) c = c.filter((x) => x.sqft !== null && within(x.sqft, me.sqft!, 0.25));
  else if (field === "downspouts" && me.gutterFt) c = c.filter((x) => x.gutterFt !== null && within(x.gutterFt, me.gutterFt!, 0.25));
  const newest = (xs: HistJob[]) => [...xs].sort((a, b) => b.done.localeCompare(a.done)).slice(0, SIM_MAX);
  const st = normStreet(me.street);
  const tiers: [Sugg["tier"], (x: HistJob) => boolean][] = [
    // The same street in the same town (a "Main St" in another city is not the same street).
    ["street", (x) => !!st && x.street === st && ((!!me.zip && x.zip === me.zip) || (!!me.city && x.city === cityOf(me.city)))],
    ["zip", (x) => !!me.zip && x.zip === me.zip],
    ["city", (x) => !!me.city && x.city === cityOf(me.city)],
  ];
  for (const [tier, ok] of tiers) {
    const got = c.filter(ok);
    if (got.length >= need) return { jobs: newest(got), tier };
  }
  return null;
}

/** Do the values agree: the median (counts whole, feet to 10), 60 percent of them close to it and the largest no more than twice the smallest. Pure. */
export function agree(vals: number[], unit: "count" | "ft"): { v: number; lo: number; hi: number } | null {
  const xs = vals.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (xs.length < SIM_MIN) return null;
  const m = xs.length >> 1;
  const med = xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2;
  const lo = xs[0], hi = xs[xs.length - 1];
  if (hi > lo * 2) return null;
  const close = xs.filter((x) => (unit === "count" ? Math.abs(x - med) <= 1 : Math.abs(x - med) <= med * 0.2)).length;
  if (close / xs.length < 0.6) return null;
  const v = unit === "count" ? Math.round(med) : Math.round(med / 10) * 10;
  return v > 0 ? { v, lo, hi } : null;
}

/** The suggestions for the fields asked for. Only downspouts, gutter feet, guard feet and Lights footage are ever made. Pure. */
export function suggest(h: HistJob[], me: Probe, fields: SimKey[], today: string): SimFields {
  const out: SimFields = {};
  for (const f of fields) {
    if (!(f in HF)) continue;
    const p = pool(h, me, f);
    if (!p) continue;
    const a = agree(p.jobs.map((x) => x[HF[f]] as number), FEET.includes(f) ? "ft" : "count");
    if (a) out[f] = { ...a, n: p.jobs.length, tier: p.tier, at: today };
  }
  return out;
}

/** The fields a Dunzo checklist may get: downspouts always; gutter feet only on new gutters; guard feet only on guards work. Pure. */
export function fieldsForList(c: Checklist | null | undefined): SimKey[] {
  if (!c) return [];
  if (c.kind !== "install") return ["downspouts"];
  const work = c.work.v ?? [];
  return ["downspouts", ...(work.includes("new install") || work.includes("replacement") ? ["gutterFt" as const] : []), ...(work.includes("guards") ? ["guardFt" as const] : [])];
}
/** The fields a Lights load may get: roofline footage when a roofline was bought; permanent footage. Pure. */
export function fieldsForLoad(l: Load | null | undefined, rooflineBought: boolean): SimKey[] {
  if (!l) return [];
  return l.kind === "permanent" ? ["permanentFt"] : rooflineBought ? ["rooflineFt"] : [];
}
/** What this checklist's job looks like, from what is written about it (never a photo read or a guess). Pure. */
export function probeOfList(r: Pick<MatRec, "jobId" | "street" | "address" | "zip" | "city">, c: Checklist): Probe {
  const w = (f: F<number | boolean>) => (f.v !== null && WRITTEN_CTX.has(f.src) ? f.v : null);
  const a = splitAddress(r.address);
  return { co: "dunzo", kind: c.kind, jobId: r.jobId, street: r.street || a.street, zip: r.zip || a.zip, city: r.city || a.city, stories: w(c.stories) as number | null, sqft: w(c.homeSqft) as number | null, gutterFt: w(c.gutterFt) as number | null, guardsOn: w(c.guardsOn) as boolean | null };
}
export function probeOfLoad(r: Pick<LlRec, "jobId" | "street" | "zip" | "city">, l: Load): Probe {
  return { co: "lights", kind: l.kind, jobId: r.jobId, street: r.street ?? "", zip: r.zip ?? "", city: r.city ?? "", stories: llStories(l), sqft: null, gutterFt: null, guardsOn: null };
}

/**
 * Churn control: a suggestion is kept for the Pacific day it was made, and after that only replaced when the value really
 * moves or no longer qualifies. Feet move at 15 percent. A count moves at once by 2 or more; a move of 1 (an even number of
 * jobs can put the median either side of a half) is only taken when the new value is still there on a later Pacific day
 * (`pend`), so it cannot flip 4, 5, 4 on alternate days. A kept suggestion keeps its job count and spread too, so nothing
 * on the card or in Jobber changes because history grew by a job. Pure.
 */
export function stick(prev: SimFields | undefined, next: SimFields, today: string): SimFields {
  const out: SimFields = {};
  const keys = new Set([...Object.keys(prev ?? {}), ...Object.keys(next)]) as Set<SimKey>;
  for (const k of keys) {
    const p = prev?.[k], n = next[k];
    if (p && p.at === today) { out[k] = p; continue; }
    if (!n) continue;
    if (!p) { out[k] = n; continue; }
    if (FEET.includes(k)) { out[k] = Math.abs(n.v - p.v) >= p.v * 0.15 ? n : p; continue; }
    const d = Math.abs(n.v - p.v);
    if (d >= 2) { out[k] = n; continue; }
    if (d === 0) { const { pend: _drop, ...keep } = p; out[k] = keep; continue; }
    if (p.pend && p.pend.v === n.v && p.pend.since < today) { out[k] = n; continue; }
    out[k] = { ...p, pend: { v: n.v, since: p.pend && p.pend.v === n.v ? p.pend.since : today } };
  }
  return out;
}

// ---------- The overlay (pure) ----------
type SimF<T> = F<T> & { n?: number; lo?: number; hi?: number };
const asF = (s: Sugg): SimF<number> => ({ v: s.v, src: "similar", n: s.n, lo: s.lo, hi: s.hi });
/**
 * The checklist as shown: every field still unknown that has a suggestion is filled, tagged "similar". Nothing known is ever
 * replaced (written, Clark's form, team notes, calls, photo reads, estimates, defaults). With no guards on, the filters to
 * bring follow a suggested downspout count. End caps and miters are never filled. Pure.
 */
export function withSimilar(c: Checklist | null | undefined, s: SimFields | undefined | null): Checklist | null {
  if (!c) return c ?? null;
  if (!s || !Object.keys(s).length) return c;
  const x: Checklist = { ...c };
  const ok = fieldsForList(c);
  for (const k of ["downspouts", "gutterFt", "guardFt"] as const) {
    const sg = s[k];
    if (sg && ok.includes(k) && x[k].v === null) x[k] = asF(sg);
  }
  // Filters follow only when "no guards" was written somewhere (never a photo read or a default).
  if (x.kind !== "install" && x.downspouts.src === "similar" && x.filters.v === null && x.guardsOn.v === false && writtenRank(x.guardsOn.src) > 0) x.filters = { ...x.downspouts };
  return x;
}
/** A record's suggestions, or none when they were made for another checklist kind than the list now has. Pure. */
export const simOf = (r: { sim?: SimFields; simKind?: string; list?: Checklist | null } | null | undefined): SimFields | undefined =>
  r?.sim && r.list && (!r.simKind || r.simKind === r.list.kind) ? r.sim : undefined;
/** The Lights load as shown: footage still unknown filled from similar jobs, marked (never an estimate). Pure. */
export function loadWithSimilar(l: Load | null | undefined, s: SimFields | undefined | null): Load | null {
  if (!l) return l ?? null;
  if (!s) return l;
  const sim = (x: Sugg) => ({ n: x.n, lo: x.lo, hi: x.hi });
  if (l.kind === "seasonal" && !l.rooflineFt && s.rooflineFt) return { ...l, rooflineFt: s.rooflineFt.v, rooflineEst: false, rooflineSim: sim(s.rooflineFt) };
  if (l.kind === "permanent" && !l.permanentFt && s.permanentFt) return { ...l, permanentFt: s.permanentFt.v, permanentEst: false, permanentSim: sim(s.permanentFt) };
  return l;
}
/** How many values a checklist shows from similar jobs. Pure. */
export const simCount = (c: Checklist | null | undefined) => (c ? (Object.values(c) as unknown[]).filter((v) => !!v && typeof v === "object" && (v as F<unknown>).src === "similar" && (v as F<unknown>).v !== null).length : 0);
/** The spread as words: "4 to 6", or "all 5". Pure. */
export const spreadWords = (lo?: number, hi?: number) => (lo === undefined || hi === undefined ? "" : lo === hi ? `all ${lo}` : `${lo} to ${hi}`);
/** The crew check line for a suggested value ("Downspouts: count on site (similar jobs say about 4)"). Pure. */
export function simChecks(c: Checklist | null | undefined): string[] {
  if (!c) return [];
  const o: string[] = [];
  if (c.downspouts.src === "similar") o.push(`Downspouts: count on site (similar jobs say about ${c.downspouts.v})`);
  if (c.gutterFt.src === "similar") o.push(`Gutter feet: measure (similar jobs say about ${c.gutterFt.v} ft)`);
  if (c.guardFt.src === "similar") o.push(`Guard feet: measure (similar jobs say about ${c.guardFt.v} ft)`);
  return o;
}

/** Quote draft's facts as a probe (the lead's own words: stories, home size, gutter feet, address). Pure. */
export type LeadFacts = { services?: string[]; street1?: string | null; city?: string | null; zip?: string | null; stories?: number | null; homeSqft?: number | null; lf?: number | null; guardsOn?: "yes" | "no" | null };
export function probeOfFacts(f: LeadFacts, id = ""): Probe {
  const sv = f.services ?? [];
  const kind = sv.includes("install") || sv.includes("guards") ? "install" : "clean";
  return { co: "dunzo", kind, jobId: id, street: f.street1 ?? "", zip: zipOf(f.zip), city: cityOf(f.city), stories: f.stories ?? null, sqft: f.homeSqft ?? null, gutterFt: f.lf ?? null, guardsOn: f.guardsOn === "yes" ? true : f.guardsOn === "no" ? false : null };
}
/** The fields worth a team line for a lead: downspouts when the count is not known; gutter or guard feet on that work when no length was given. Pure. */
export function fieldsForFacts(f: LeadFacts & { downspouts?: number | null }): SimKey[] {
  const sv = f.services ?? [];
  // Only a clean, an install or guards has similar jobs to go by (a repair or downspouts only lead is neither).
  if (!sv.some((x) => x === "cleaning" || x === "install" || x === "guards")) return [];
  const o: SimKey[] = [];
  if (!f.downspouts) o.push("downspouts");
  if (!f.lf && sv.includes("install")) o.push("gutterFt");
  if (!f.lf && sv.includes("guards")) o.push("guardFt");
  return o;
}

const WORD: Record<string, string> = { install: "installs", clean: "cleans", parts: "cleans", seasonal: "Christmas light installs", permanent: "permanent light installs" };
const LABEL: Record<SimKey, string> = { downspouts: "downspouts", gutterFt: "gutter", guardFt: "guards", rooflineFt: "roofline", permanentFt: "permanent lights" };
/** Lines for the team (Quote draft's pinned note and Kristina's email, the card draft email). Never for a customer. Pure. */
export function simHints(h: HistJob[], me: Probe, fields: SimKey[], today: string): string[] {
  const s = suggest(h, me, fields, today);
  return (Object.entries(s) as [SimKey, Sugg][]).map(([k, x]) => {
    const where = x.tier === "street" ? "on the same street" : x.tier === "zip" ? `in ${me.zip}` : `in ${me.city.replace(/\b\w/g, (c) => c.toUpperCase())}`;
    const ctx = [me.stories ? `${me.stories} story` : "", me.sqft ? `about ${me.sqft.toLocaleString("en-US")} sq ft` : ""].filter(Boolean).join(", ");
    const val = FEET.includes(k) ? `${x.v} ft` : String(x.v);
    return `Similar finished ${WORD[me.kind] ?? "jobs"} ${where}${ctx ? `, ${ctx}` : ""}: ${LABEL[k]} ${val} (${spreadWords(x.lo, x.hi)}, ${x.n} jobs). Check.`;
  });
}

// ---------- The store (I/O) ----------
/** One row per company (library kind `simhist`): the harvested lines, the records folded in once a day, the harvest's place. */
export type SimStore = {
  co: Account;
  /** Harvested finished jobs with at least one fact, by id (the harvest moves by time window and cursor, so a job with no
   * fact is simply not kept; older rows may still hold nulls, which are dropped on the next save). */
  lines: Record<string, HistJob | null>;
  /** From the app's records (jl, mat, ll), rebuilt once a Pacific day. */
  recs: HistJob[]; recsDay: string | null;
  back: { before: string | null; cursor: string | null; done: boolean };
  fwd: { after: string | null; before: string | null; cursor: string | null; day: string | null };
  at: string | null; calls: number; log: { at: string; got: number; note: string }[];
  /** Jobber problems in a row that were not throttling; after 3 the harvest rests 24 hours (errUntil). */
  errs?: number; errUntil?: string | null;
};
export const emptyStore = (co: Account): SimStore => ({ co, lines: {}, recs: [], recsDay: null, back: { before: null, cursor: null, done: false }, fwd: { after: null, before: null, cursor: null, day: null }, at: null, calls: 0, log: [] });
/** All the history in a store, one job per id (the records beat the lines per field). Pure. */
export function histOf(s: SimStore | null | undefined): HistJob[] {
  if (!s) return [];
  const m = new Map<string, HistJob>();
  for (const h of Object.values(s.lines ?? {})) if (h) m.set(h.id, h);
  for (const h of s.recs ?? []) m.set(h.id, m.has(h.id) ? mergeHist(m.get(h.id)!, h) : h);
  return [...m.values()].filter((h) => h.co === s.co);
}
/** How much history there is, for the page ("212 Dunzo jobs, 31 with downspouts"). Pure. */
export function histStats(h: HistJob[]): { jobs: number; downspouts: number; gutterFt: number; guardFt: number; roofFt: number; permFt: number } {
  return { jobs: h.length, downspouts: h.filter((x) => x.downspouts).length, gutterFt: h.filter((x) => x.gutterFt).length, guardFt: h.filter((x) => x.guardFt).length, roofFt: h.filter((x) => x.roofFt).length, permFt: h.filter((x) => x.permFt).length };
}

export async function loadHist(env: Env, co: Account): Promise<{ id: number | null; s: SimStore }> {
  const [row] = await sb<{ id: number; body: SimStore }[]>(env, "GET", `library?kind=eq.simhist&company=eq.${co}&select=id,body&order=id.desc&limit=1`);
  return row ? { id: row.id, s: { ...emptyStore(co), ...row.body, co } } : { id: null, s: emptyStore(co) };
}
async function saveHist(env: Env, id: number | null, s: SimStore): Promise<void> {
  for (const [k, v] of Object.entries(s.lines ?? {})) if (!v) delete s.lines[k];
  if (id) await sb(env, "PATCH", `library?id=eq.${id}`, { body: s }, "return=minimal");
  else await sb(env, "POST", "library", { company: s.co, kind: "simhist", body: s }, "return=minimal");
}
/** The history for one company, ready to use, or null when it could not be read (callers then keep what they had). */
export async function histFor(env: Env, co: Account): Promise<HistJob[] | null> {
  if (simMode(env) === "off") return null;
  return histOf((await loadHist(env, co)).s);
}

// ---------- The harvest (I/O) ----------
const pacDayOf = (now: number) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(now));
/** The harvest's minute: 30 past each hour (UTC), which no other run owns. Pure. */
export const simSlot = (minute: number) => minute === 30;
/** Which company's turn: Dunzo on even UTC hours, Lights on odd. Pure. */
export const simCompany = (now: number): Account => (new Date(now).getUTCHours() % 2 === 0 ? "dunzo" : "lights");
const JOBS_Q = `query($f: JobFilterAttributes, $c: String) { jobs(first: ${PAGE}, after: $c, filter: $f) { nodes { id jobNumber title jobStatus total completedAt client { name } property { address { street1 city postalCode } } lineItems(first: 30) { nodes { name description quantity unitPrice } } } pageInfo { hasNextPage endCursor } } }`;

/** Puts one page of harvested jobs into the store. Pure. */
export function addPage(s: SimStore, nodes: HarvestJob[], co: Account): number {
  let got = 0;
  for (const j of nodes) {
    const h = histFromLines(j, co);
    if (h && hasFact(h)) { s.lines[j.id] = h; got++; }
  }
  return got;
}

/** Only the record fields the fold uses (not the whole body: the records grow, and the fold reads every one). */
const REC_COLS = ["jobId", "jobNumber", "client", "title", "street", "address", "zip", "city", "open", "checkedAt", "readAt"];
const recSelect = (body: "list" | "load") => [...REC_COLS, body].map((c) => `${c}:body->${c}`).join(",") + ",preAt:body->pre->at";
type RecRow = Record<string, unknown> & { preAt?: string | null };
const recOf = (r: RecRow) => { const { preAt, ...rest } = r; return { ...rest, pre: preAt ? { at: preAt } : undefined } as unknown as MatRec & LlRec; };
/** After this many Jobber problems in a row (not throttling) the harvest rests a day. */
export const SIM_ERR_MAX = 3;

/**
 * On minute 30 (UTC) every hour, one step for one company: once a Pacific day the app's records are folded in (one read of
 * kind mat or ll and one of jl, only the fields used); otherwise one page of 25 finished jobs from Jobber (one call):
 * backwards to July 2025 until done, then a forward page once a day for jobs finished since. True only when it did a step
 * that used its calls (the fold, or a page read): the rest of the minute then waits. Throttled or a problem: false, so the
 * rest of the minute runs, the place is kept for the next hour, and after 3 problems in a row (not throttling) it rests 24
 * hours. Reads only.
 */
export async function simTick(env: Env, now = Date.now(), o: { force?: Account } = {}): Promise<boolean | Record<string, unknown>> {
  if (simMode(env) === "off" && !o.force) return false;
  if (!o.force && !simSlot(new Date(now).getUTCMinutes())) return false;
  const co = o.force ?? simCompany(now);
  const nowIso = new Date(now).toISOString();
  const today = pacDayOf(now);
  const { id, s } = await loadHist(env, co);
  s.calls = 1;
  const note = (got: number, t: string) => { s.log = [{ at: nowIso, got, note: t }, ...(s.log ?? [])].slice(0, 20); s.at = nowIso; };
  if (s.recsDay !== today) {
    const kind = co === "dunzo" ? "mat" : "ll";
    const [recs, jls] = await Promise.all([
      sbAll<RecRow>(env, `library?kind=eq.${kind}&company=eq.${co}&select=${recSelect(co === "dunzo" ? "list" : "load")}&order=id.asc`),
      sbAll<{ body: JlRec }>(env, `library?kind=eq.jl&company=eq.${co}&select=body&order=id.asc`),
    ]);
    s.calls += 2;
    const bodies = recs.map(recOf);
    s.recs = histFromRecs(co === "dunzo" ? bodies : [], jls.map((r) => r.body), co === "lights" ? bodies : []).filter((h) => h.co === co);
    s.recsDay = today;
    note(s.recs.length, `records folded in: ${s.recs.length} finished jobs with real facts`);
    await saveHist(env, id, s);
    return o.force ? { co, did: s.log[0].note } : true;
  }
  if (!o.force && s.errUntil && s.errUntil > nowIso) return false;
  let win: { after: string; before: string; cursor: string | null } | null = null;
  if (!s.back.done) win = { after: BACK_START, before: s.back.before ?? nowIso, cursor: s.back.cursor };
  else if (s.fwd.cursor || s.fwd.day !== today) win = { after: s.fwd.after ?? s.back.before ?? BACK_START, before: s.fwd.cursor ? s.fwd.before ?? nowIso : nowIso, cursor: s.fwd.cursor };
  if (!win) return o.force ? { co, did: "nothing due: the history is up to date for today" } : false;
  let did = false;
  try {
    const r = await gql<{ jobs: { nodes: HarvestJob[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } }>(env, co, JOBS_Q, { f: { completedAt: { after: win.after, before: win.before } }, c: win.cursor });
    s.calls++;
    const got = addPage(s, r.jobs.nodes, co);
    const more = r.jobs.pageInfo.hasNextPage && !!r.jobs.pageInfo.endCursor;
    if (!s.back.done) {
      s.back = { before: win.before, cursor: more ? r.jobs.pageInfo.endCursor : null, done: !more };
      if (!more) s.fwd = { after: win.before, before: null, cursor: null, day: today };
    } else {
      s.fwd = more ? { after: win.after, before: win.before, cursor: r.jobs.pageInfo.endCursor, day: s.fwd.day } : { after: win.before, before: null, cursor: null, day: today };
    }
    s.errs = 0; s.errUntil = null;
    note(got, `${s.back.done ? "new" : "back"} page: ${r.jobs.nodes.length} finished jobs read, ${got} with facts${more ? "" : ", done"}`);
    did = true;
  } catch (e) {
    if (isThrottled(e)) note(0, "Jobber was busy: trying again next hour");
    else {
      s.errs = (s.errs ?? 0) + 1;
      const rest = s.errs >= SIM_ERR_MAX;
      if (rest) { s.errUntil = new Date(now + 24 * 3_600_000).toISOString(); s.errs = 0; }
      note(0, `problem: ${String((e as Error).message ?? e).slice(0, 160)}${rest ? " (3 in a row: resting 24 hours)" : ""}`);
    }
  }
  await saveHist(env, id, s);
  return o.force ? { co, did: s.log[0].note } : did;
}
