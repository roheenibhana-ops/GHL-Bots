// Learning from finished jobs (JOB_LEARN; owner, 2026-12-12: "you gotta keep learning from all the jobs").
//
// Before a job, Rivet (src/materials.ts) and Tinsel (src/lightsload.ts) work out what the crew needs. After the job is
// done, this compares that prediction with what really happened: the job's final line items, the invoice lines, Clark's
// paper form, team notes written after the visit (typed or spoken), Sam's CompanyCam notes after the visit, and the crew's
// report card on the street. Each job's comparison is one row in `library` (kind `jl`). From all of them a short list of
// lessons per company and field is kept (one row, kind `jlessons`), each with how many jobs back it and how far off the
// numbers were. Lessons backed by 3 or more jobs go into Rivet's and Tinsel's reads ("What past jobs taught us") and the
// Quote draft notes. Everything here reads only: no Jobber writes, no texts, no prices changed.
// It follows src/quotelearn.ts: pure compare and add up functions, a thin step that reads, storage in `library`.
import type { Account, Env } from "./types";
import { sb, sbAll } from "./db";
import type { Checklist, FormValues, MatKind } from "./materials";
import type { Item, Load } from "./lightsload";
import { normDownspout, normProfile, ROUND_ANY, teamBy, writtenFacts, type WText } from "./materials";
import { extraKey, hashOf, isTestJob, normColour, pDate } from "./lightsload";
import { pacOffset } from "./crewsheet";
import { OTHER_COMPANY } from "./companycam";

const E = (env: Env) => env as unknown as Record<string, string | undefined>;
const HOUR = 3_600_000, DAY = 24 * HOUR;
/** JOB_LEARN: on (default) or off. */
export const jlMode = (env: Env): "on" | "off" => ((E(env).JOB_LEARN ?? "on").trim() === "off" ? "off" : "on");
/** Lessons need at least this many jobs before they are used. */
export const MIN_JOBS = 3;
/** Most calls one run may make (the Cloudflare limit is 50, and the steps before it on minutes 20 and 50 spend about 12). */
export const JL_BUDGET = 24;
/** What one job's look costs at most: the CompanyCam search, 2 projects' photos, the report card and the save. */
const PER_JOB = 5;
/** Minutes 20 and 50 (UTC): no other minute run owns them (see src/index.ts). */
export const jlSlot = (minute: number) => minute === 20 || minute === 50;

// ---------- Shapes ----------
export type Res = "match" | "over" | "under" | "wrong" | "missed" | "nodata" | "given";
export type ActSrc = "line" | "invoice" | "form" | "team" | "cc" | "card";
export type Val = number | string | string[] | null;
export type FieldCmp = {
  field: string; type: "num" | "cat" | "set"; unit?: "ft" | "count";
  pred: Val; predSrc: string | null; actual: Val; actSrc: ActSrc | null; actBy?: string; actAt?: string;
  off?: number; pct?: number; res: Res; missing?: string[]; extra?: string[];
};
export type JlKind = MatKind | "seasonal" | "permanent";
export type JlRec = {
  company: Account; jobId: string; jobNumber: number; client: string; kind: JlKind;
  /** storiesAct: the stories came from what was really found (report card, Clark's form, team notes), not the prediction. */
  ctx: { stories: number | null; est?: boolean; storiesAct?: boolean };
  status: "not done" | "settling" | "compared" | "never done" | "no prediction" | "gone" | "error";
  doneAt?: string; predFrom?: "pre" | "list" | "late"; weak?: boolean; predAt?: string; checkedAt: string; nextAt?: string; final: boolean; looks: number;
  fields: FieldCmp[]; sources: string[]; invoice?: string; error?: string; v: 1;
  /** The lessons (ids) the prediction was read with: a field of a lesson's own group is never counted for that lesson, so a
   * lesson in use cannot feed its own numbers and switch itself off. */
  lessons?: string[];
};
export type Stat = {
  key: string; company: Account; kind: string; field: string; src: string; ctx: string; type: "num" | "cat" | "set"; unit?: string;
  jobs: number; match: number; over: number; under: number; wrong: number; missed: number;
  medianPct?: number; medianOff?: number; pairs?: { from: string; to: string; n: number }[]; examples: number[];
};
/** "not used": a group whose prediction was "not found" (end caps and miters stay "?" by the owner's rule): shown on the
 * dashboard only, never in a read or a quote. */
export type Lesson = Stat & { id: string; text: string; status: "used" | "too few" | "on track" | "not used"; updatedAt: string; band: string };
export type Ver = { ver: string; sig: string; pending?: string };
export type LessonStore = {
  builtDay: string | null; builtAt: string | null; basedOn: number; statSig: string;
  lessons: Lesson[]; off: Record<string, { at: string }>;
  ver: Record<Account, Ver>; log: { at: string; did: string }[]; lastCo?: Account; noInvoices?: string;
  /** Nothing was due at this time: the minute runs skip the job lists until then (2 Supabase reads instead of about 8). */
  idleUntil?: string;
  /** The last time a job was compared (the daily build waits for one). */
  lastComparedAt?: string;
};
export const emptyStore = (): LessonStore => ({ builtDay: null, builtAt: null, basedOn: 0, statSig: "", lessons: [], off: {}, ver: { dunzo: { ver: "", sig: "" }, lights: { ver: "", sig: "" } }, log: [] });

// ---------- Fields ----------
type Spec = { type: "num" | "cat" | "set"; unit?: "ft" | "count"; label: string; norm?: (x: unknown) => string | null };
const lc = (x: unknown) => { const s = String(x ?? "").toLowerCase().replace(/\s+/g, " ").trim(); return s ? s : null; };
const colourNorm = (x: unknown) => { const s = lc(x); return s ? s.replace(/egg shell/, "eggshell").replace(/grey/, "gray") : null; };
export const guardNorm = (x: unknown) => { const s = lc(x); if (!s) return null; return /lock.?on/.test(s) ? "lock-on" : /leaf\s*blaster|micro.?mesh/.test(s) ? "micro-mesh" : s; };
const yesNo = (x: unknown) => (x === true || x === "yes" ? "yes" : x === false || x === "no" ? "no" : null);
export const SPECS: Record<string, Spec> = {
  gutterFt: { type: "num", unit: "ft", label: "Gutter feet" },
  size: { type: "cat", label: "Gutter size", norm: (x) => (x == null ? null : String(x).replace(/\D/g, "") || null) },
  profile: { type: "cat", label: "Gutter profile", norm: normProfile },
  gutterColour: { type: "cat", label: "Gutter colour", norm: colourNorm },
  downspouts: { type: "num", unit: "count", label: "Downspout count" },
  downspoutSize: { type: "cat", label: "Downspout size", norm: normDownspout },
  downspoutColour: { type: "cat", label: "Downspout colour", norm: colourNorm },
  guardProduct: { type: "cat", label: "Guard product", norm: guardNorm },
  guardFt: { type: "num", unit: "ft", label: "Guard feet" },
  endCaps: { type: "num", unit: "count", label: "End caps" },
  miters: { type: "num", unit: "count", label: "Miters" },
  tearOff: { type: "cat", label: "Tear off", norm: lc },
  stories: { type: "cat", label: "Stories", norm: (x) => (x == null ? null : String(x)) },
  guardsOn: { type: "cat", label: "Guards on", norm: yesNo },
  clean: { type: "cat", label: "Clean type", norm: lc },
  filters: { type: "num", unit: "count", label: "Downspout filters" },
  mitersReseal: { type: "num", unit: "count", label: "Miters to reseal" },
  rooflineFt: { type: "num", unit: "ft", label: "Roofline feet" },
  permanentFt: { type: "num", unit: "ft", label: "Permanent track feet" },
  rooflineColour: { type: "cat", label: "Roofline colour", norm: (x) => normColour(x) },
  trackColour: { type: "cat", label: "Track colour", norm: lc },
  extras: { type: "set", label: "Extras" },
};
/** Which fields belong to which kind of job: an install's lessons never go into a clean's read. */
export const FIELD_KINDS: Record<JlKind, string[]> = {
  install: ["gutterFt", "size", "profile", "gutterColour", "downspouts", "downspoutSize", "downspoutColour", "guardProduct", "guardFt", "endCaps", "miters", "tearOff", "stories"],
  clean: ["guardsOn", "clean", "downspouts", "filters", "mitersReseal", "stories"],
  parts: ["filters", "downspouts", "stories"],
  seasonal: ["rooflineFt", "rooflineColour", "extras"],
  permanent: ["permanentFt", "trackColour"],
};
/** The kind group a lesson is kept under: parts jobs learn with cleans. */
export const kindGroup = (k: JlKind | string) => (k === "parts" ? "clean" : k);

// ---------- Comparing one field (pure) ----------
/** Numbers: feet match within 5%, counts must be exact. off = predicted minus actual; pct of the actual. Pure. */
export function cmpNum(p: number | null | undefined, a: number | null | undefined, unit: "ft" | "count"): Pick<FieldCmp, "res" | "off" | "pct"> {
  if (a === null || a === undefined || !Number.isFinite(a)) return { res: "nodata" };
  if (p === null || p === undefined || !Number.isFinite(p)) return { res: "missed" };
  const off = p - a;
  const pct = a > 0 ? Math.round((off / a) * 100) : undefined;
  const ok = unit === "ft" ? Math.abs(off) <= Math.max(0.05 * a, 0) : off === 0;
  return { res: ok ? "match" : off > 0 ? "over" : "under", off, ...(pct !== undefined ? { pct } : {}) };
}
/** Categories, after the field's own normalising: "Musket Brown" and "musket brown" match. A round downspout of unknown
 * size matches any round one. Pure. */
export function cmpCat(p: unknown, a: unknown, norm: (x: unknown) => string | null = lc): Res {
  const na = a === null || a === undefined ? null : norm(a);
  if (na === null) return "nodata";
  const np = p === null || p === undefined ? null : norm(p);
  if (np === null) return "missed";
  if (np === na) return "match";
  if ((np === ROUND_ANY && /round/.test(na)) || (na === ROUND_ANY && /round/.test(np))) return "match";
  return "wrong";
}
/** Extras as a set with counts ("wreath36" x1): what was missing, what was extra, and counts that differ. Pure. */
export function cmpSet(p: Record<string, number> | null, a: Record<string, number> | null): Pick<FieldCmp, "res" | "missing" | "extra" | "off"> {
  if (!a || !Object.keys(a).length) return { res: "nodata" };
  if (!p || !Object.keys(p).length) return { res: "missed", missing: Object.keys(a) };
  const missing = Object.keys(a).filter((k) => !(k in p));
  const extra = Object.keys(p).filter((k) => !(k in a));
  const counts = Object.keys(a).filter((k) => k in p && p[k] !== a[k]);
  const off = Object.keys(p).reduce((t, k) => t + p[k], 0) - Object.keys(a).reduce((t, k) => t + a[k], 0);
  return { res: missing.length || extra.length || counts.length ? "wrong" : "match", ...(missing.length ? { missing } : {}), ...(extra.length ? { extra } : {}), ...(off ? { off } : {}) };
}
/** A set's lasting key: "tree trunk" and "trees" are both "tree", wreaths by size, colour left out. Pure. */
export const setKey = (i: Pick<Item, "what">) => extraKey({ what: i.what.toLowerCase().replace(/tree\s*trunks?/, "tree").replace(/s\b/, "").trim(), count: null, colour: null }).replace(/\|$/, "");
export const setOf = (items: Pick<Item, "what" | "count">[]): Record<string, number> => {
  const o: Record<string, number> = {};
  for (const i of items) { const k = setKey(i); if (k) o[k] = (o[k] ?? 0) + (i.count ?? 1); }
  return o;
};
const setList = (o: Record<string, number> | null) => (o ? Object.entries(o).map(([k, n]) => `${k} x${n}`) : null);

// ---------- What was predicted (pure) ----------
export type Pred = { v: Val; src: string };
/** Values that were inputs, not predictions: Clark's form and team notes. */
const GIVEN = ["clark_form", "team"];
/** Rivet's checklist as predictions. End caps and miters are the left and right (inside and outside) added up. Pure. */
export function dzPred(c: Checklist): Record<string, Pred> {
  const o: Record<string, Pred> = {};
  const put = (k: string, f: { v: unknown; src: string } | undefined, map: (v: unknown) => Val = (v) => v as Val) => { if (f) o[k] = { v: f.v === null || f.v === undefined ? null : map(f.v), src: f.src }; };
  for (const k of ["gutterFt", "size", "profile", "gutterColour", "downspouts", "downspoutSize", "downspoutColour", "guardProduct", "guardFt", "tearOff", "stories", "clean", "filters", "mitersReseal"] as const) put(k, c[k] as { v: unknown; src: string });
  put("guardsOn", c.guardsOn, (v) => yesNo(v));
  const sum = (a: { v: number | null; src: string }, b: { v: number | null; src: string }): Pred => (a.v === null && b.v === null ? { v: null, src: a.src !== "unknown" ? a.src : b.src } : { v: (a.v ?? 0) + (b.v ?? 0), src: a.v !== null ? a.src : b.src });
  const u = { v: null, src: "unknown" };
  o.endCaps = sum(c.endCapsLeft ?? u, c.endCapsRight ?? u);
  o.miters = sum(c.mitersInside ?? u, c.mitersOutside ?? u);
  return o;
}
/** Tinsel's load as predictions. Footage is "estimate" when the model estimated it from photos, else "written"; a track
 * colour suggested from photos is "suggested". Pure. */
export function llPred(l: Load): Record<string, Pred> {
  const ftSrc = (v: number | null, est?: boolean) => (v === null ? "unknown" : est ? "estimate" : "written");
  return {
    rooflineFt: { v: l.rooflineFt, src: ftSrc(l.rooflineFt, l.rooflineEst) },
    permanentFt: { v: l.permanentFt, src: ftSrc(l.permanentFt, l.permanentEst) },
    rooflineColour: { v: l.rooflineColour, src: l.rooflineColour ? "written" : "unknown" },
    trackColour: { v: l.trackColour ?? l.trackSuggested ?? null, src: l.trackColour ? "written" : l.trackSuggested ? "suggested" : "unknown" },
    extras: { v: setList(setOf(l.items)) ?? [], src: "written" },
  };
}

// ---------- What really happened (pure) ----------
export type Act = { v: Val; src: ActSrc; by?: string; at?: string };
export type JLine = { name: string; description?: string | null; quantity?: number | null };
export type JNote = { __typename?: string; message?: string | null; createdAt?: string | null; createdBy?: { __typename?: string; name?: { first?: string | null } | null } | null };
export type DoneJob = {
  id: string; jobNumber: number; title: string | null; jobStatus: string; completedAt: string | null;
  client: { name: string } | null; property: { address: { street1: string | null } } | null;
  lineItems: { nodes: JLine[] }; invoices?: { nodes: JInvoice[] } | null;
  visits: { nodes: { startAt: string | null; completedAt: string | null; isComplete: boolean }[] }; notes: { nodes: JNote[] };
};
export type JInvoice = { invoiceNumber?: string | null; invoiceStatus?: string | null; issuedDate?: string | null; lineItems: { nodes: JLine[] } };
export type CcNote = { at: string; t: string; by?: string };

const FILTER = /filter|clog\s*hog/i;
const DS_LINE = /down\s*spout|\b2\s*x\s*3\b|\b3\s*x\s*4\b|round/i;
const NOT_DS = /filter|extension|elbow|flush|unclog|clean|splash/i;
const GUTTER_RUN = /seamless|gutter\s+(?:install|replace|replacement)/i;
const GUARD_LINE = /guard|lock.?on|leaf\s*blaster|micro.?mesh/i;
const qty = (l: JLine) => { const n = Number(l.quantity); return Number.isFinite(n) ? n : 0; };
/** What a set of line items (the job's, or an invoice's) says, in code only. Pure. */
export function lineFacts(lines: JLine[]): Record<string, Val> {
  const o: Record<string, Val> = {};
  if (!lines.length) return o;
  const w = writtenFacts(lines.map((l) => ({ text: l.name, src: "quote" as const })), lines.map((l) => ({ name: l.name, quantity: l.quantity })));
  if (w.size?.v) o.size = w.size.v;
  if (w.gutterColour?.v) o.gutterColour = w.gutterColour.v;
  if (w.downspoutSize?.v) o.downspoutSize = w.downspoutSize.v;
  if (w.downspoutColour?.v) o.downspoutColour = w.downspoutColour.v;
  if (w.tearOff?.v) o.tearOff = w.tearOff.v;
  if (w.filters?.v !== undefined && w.filters?.v !== null) o.filters = w.filters.v;
  const cleanLine = lines.some((l) => /gutter\s*clean|clean(ing)?\b.*gutter|maintenance plan/i.test(l.name));
  if (w.clean?.v === "thorough") o.clean = "thorough"; else if (cleanLine) o.clean = "standard";
  let ds = 0, dsSeen = false;
  for (const l of lines) {
    if (!DS_LINE.test(l.name) || NOT_DS.test(l.name) || GUARD_LINE.test(l.name)) continue;
    const m = /\b(\d{1,2})\s+down\s*spouts?\b/i.exec(l.name) ?? /down\s*spouts?\s*[:x]\s*(\d{1,2})\b/i.exec(l.name);
    const q = qty(l);
    const n = m ? Number(m[1]) : Number.isInteger(q) && q >= 1 && q <= 30 ? q : null;
    if (n !== null) { ds += n; dsSeen = true; }
  }
  if (dsSeen) o.downspouts = ds;
  const runs = lines.filter((l) => GUTTER_RUN.test(l.name) && !GUARD_LINE.test(l.name) && qty(l) >= 20);
  if (runs.length) o.gutterFt = Math.round(runs.reduce((t, l) => t + qty(l), 0));
  const guards = lines.filter((l) => GUARD_LINE.test(l.name));
  if (guards.length) {
    o.guardProduct = guards[0].name.trim().slice(0, 50);
    const gf = guards.filter((l) => qty(l) >= 20);
    if (gf.length) o.guardFt = Math.round(gf.reduce((t, l) => t + qty(l), 0));
  }
  const miter = lines.filter((l) => /miter/i.test(l.name) && /seal/i.test(l.name));
  if (miter.length) o.mitersReseal = miter.reduce((t, l) => t + Math.max(1, Math.round(qty(l))), 0);
  return o;
}
/** What notes written after the visit say (team notes in Jobber, Sam's CompanyCam notes): oldest first, so a later note
 * wins. They are read exactly the way Rivet reads a team update (writtenFacts with team rules). Pure. */
export function noteFacts(notes: CcNote[]): Record<string, { v: Val; by?: string; at?: string }> {
  const sorted = notes.filter((n) => n.t.trim() && !/price book|Materials \(app\)|Load \(app\)/i.test(n.t)).sort((a, b) => a.at.localeCompare(b.at));
  if (!sorted.length) return {};
  const w = writtenFacts(sorted.map((n): WText => ({ text: n.t, src: "team", by: n.by ?? "", at: n.at })));
  const o: Record<string, { v: Val; by?: string; at?: string }> = {};
  const put = (k: string, f: { v: unknown; by?: string; at?: string } | undefined, map: (v: unknown) => Val = (v) => v as Val) => { if (f && f.v !== null && f.v !== undefined) o[k] = { v: map(f.v), by: f.by, at: f.at }; };
  put("gutterFt", w.gutterFt); put("downspouts", w.downspouts); put("stories", w.stories); put("filters", w.filters);
  put("guardsOn", w.guardsOn, (v) => yesNo(v)); put("size", w.size); put("gutterColour", w.gutterColour);
  put("downspoutSize", w.downspoutSize); put("downspoutColour", w.downspoutColour); put("tearOff", w.tearOff); put("clean", w.clean);
  return o;
}
/** The start of a Pacific day as an instant. */
export const dayStart = (day: string) => `${day}T00:00:00${pacOffset(day)}`;
/** Team notes in Jobber written on or after the visit day: a JobNote by a User, never an app or the customer. Pure. */
export function teamNotesAfter(j: Pick<DoneJob, "notes">, visitDay: string): CcNote[] {
  const since = new Date(Date.parse(dayStart(visitDay)) - 1).toISOString();
  const out: CcNote[] = [];
  for (const n of j.notes.nodes) {
    if (n.__typename && n.__typename !== "JobNote") continue;
    const by = teamBy(n, since);
    if (by === null || !n.message) continue;
    out.push({ at: n.createdAt ?? "", t: n.message, by });
  }
  return out;
}
/** Notes on or after the start of the visit's Pacific day. Pure. */
export const afterDay = (notes: CcNote[], visitDay: string) => { const t = Date.parse(dayStart(visitDay)); return notes.filter((n) => Date.parse(n.at) >= t); };
/** The invoice that counts: never a draft or a void one, and only the latest (a deposit or progress invoice plus the final
 * one would repeat the lines, so they are never added up). Pure. */
export function latestInvoice(j: Pick<DoneJob, "invoices">): JInvoice | null {
  const ok = (j.invoices?.nodes ?? []).filter((i) => !/draft|void/i.test(i.invoiceStatus ?? ""));
  return ok.sort((a, b) => (b.issuedDate ?? "").localeCompare(a.issuedDate ?? ""))[0] ?? null;
}
const invoiceLines = (j: Pick<DoneJob, "invoices">) => latestInvoice(j)?.lineItems.nodes ?? [];
const same = (a: Val | undefined, b: Val | undefined) => JSON.stringify(a ?? null).toLowerCase() === JSON.stringify(b ?? null).toLowerCase();
/**
 * A job's lines are copied from the approved quote, which Rivet and Tinsel read: a value the lines read at prediction time
 * (`readLines`, or the job's own lines when there is no snapshot of them) already say is not news, so it is left out. Only
 * what changed since (a line edited after the visit, an invoice that differs) counts as what really happened. Pure.
 */
export function changedFacts(now: Record<string, Val>, base: Record<string, Val>): Record<string, Val> {
  return Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== null && !same(v, base[k])));
}
/**
 * Dunzo: what really happened, each value with where it came from. Later beats earlier: the report card (stories only),
 * the job's final lines, the invoice (billed counts beat the job's), Clark's form, team notes after the visit, Sam's
 * CompanyCam notes after the visit. Pure.
 */
export function dzActuals(j: DoneJob, visitDay: string, form: FormValues | null, cc: CcNote[], cardStories: number | null, readLines: JLine[] | null = null): Record<string, Act> {
  const o: Record<string, Act> = {};
  if (cardStories) o.stories = { v: cardStories, src: "card" };
  const base = lineFacts(readLines ?? j.lineItems.nodes);
  for (const [k, v] of Object.entries(changedFacts(lineFacts(j.lineItems.nodes), base))) o[k] = { v, src: "line" };
  for (const [k, v] of Object.entries(changedFacts(lineFacts(invoiceLines(j)), base))) o[k] = { v, src: "invoice" };
  if (form) {
    const f = form;
    const put = (k: string, v: Val | undefined) => { if (v !== undefined && v !== null) o[k] = { v, src: "form" }; };
    put("gutterFt", f.gutterFt); put("downspouts", f.downspouts); put("stories", f.stories); put("size", f.size); put("profile", f.profile);
    put("gutterColour", f.gutterColour); put("downspoutSize", f.downspoutSize); put("downspoutColour", f.downspoutColour); put("tearOff", f.tearOff);
    if (f.endCapsLeft !== undefined || f.endCapsRight !== undefined) put("endCaps", (f.endCapsLeft ?? 0) + (f.endCapsRight ?? 0));
    if (f.mitersInside !== undefined || f.mitersOutside !== undefined) put("miters", (f.mitersInside ?? 0) + (f.mitersOutside ?? 0));
  }
  for (const [k, x] of Object.entries(noteFacts(teamNotesAfter(j, visitDay)))) o[k] = { v: x.v, src: "team", by: x.by, at: x.at };
  for (const [k, x] of Object.entries(noteFacts(afterDay(cc, visitDay)))) o[k] = { v: x.v, src: "cc", by: x.by, at: x.at };
  return o;
}

// Lights
const EXTRA_RE = /(?:\b(\d{1,2})\s*(?:x\s*)?)?(?:(\d{2})\s*(?:"|”|''|in\b|inch)\s*)?\b(wreath|tree\s*trunk|tree|pillar|railing|bush|shrub|window|garland|arch(?:way)?|column|post|ground\s*lighting)s?\b/gi;
/** The extras named in a line ("ROOFLINE + 2 trees", 'ROOFLINE + 1 36" wreath'). A FULL DISPLAY line's description too. Pure. */
export function lineExtras(lines: JLine[]): Item[] {
  const out: Item[] = [];
  for (const l of lines) {
    const text = /full\s*display/i.test(l.name) ? `${l.name} ${l.description ?? ""}` : l.name;
    for (const m of text.matchAll(EXTRA_RE)) {
      const what = m[3].toLowerCase().replace(/\s+/g, " ");
      out.push({ what: m[2] && what === "wreath" ? `${m[2]}" wreath` : what, count: m[1] ? Number(m[1]) : 1, colour: null });
    }
  }
  return out;
}
const TOTAL = /\b(?:total|in\s+all|altogether|overall|all\s+up)\b/i;
/** Runs on trees, bushes, wraps and the like are extras, never roofline footage. */
const NOT_ROOF = /\b(?:trees?|trunks?|bush(?:es)?|shrubs?|wraps?|wrapped|wreaths?|pillars?|columns?|posts?|railings?|windows?|garlands?|arch(?:way)?s?)\b/i;
const CODE = (c: string | null) => (c && /^(WW|CC|MC)$/.test(c) ? c : null);
/**
 * Footage named in a note, added up per colour: "used 160 ft warm white" gives 160 and WW. Runs of one colour (or with no
 * colour) add up unless a total is given; with several colours, ft is the `want` colour's runs (the colour predicted) or
 * the largest, and colour is the colour with the most feet. Runs on trees, bushes, wraps, cords and ladders are skipped. Pure.
 */
export function llFootage(text: string, want: string | null = null): { ft: number | null; colour: string | null; byColour: Record<string, number> } {
  const by: Record<string, number> = {};
  let total: number | null = null, totalColour: string | null = null, seen = false;
  for (const part of text.split(/[.;,\n]|\band\b/i)) {
    if (/cord|extension|ladder|wire/i.test(part) || NOT_ROOF.test(part)) continue;
    const c = CODE(normColour(part));
    for (const m of part.matchAll(/\b(\d{2,4})\s*(?:lf|ft|feet|foot|linear)\b/gi)) {
      const n = Number(m[1]);
      if (n < 20 || n > 3000) continue;
      if (TOTAL.test(part)) { total = n; totalColour = c; continue; }
      by[c ?? "?"] = (by[c ?? "?"] ?? 0) + n;
      seen = true;
    }
  }
  const colours = Object.keys(by).filter((k) => k !== "?").sort((a, b) => by[b] - by[a]);
  if (total !== null) return { ft: total, colour: totalColour ?? (colours.length === 1 ? colours[0] : null), byColour: by };
  if (!seen) return { ft: null, colour: null, byColour: by };
  if (colours.length <= 1) return { ft: Object.values(by).reduce((t, n) => t + n, 0), colour: colours[0] ?? null, byColour: by };
  const key = want && by[want] ? want : colours[0];
  return { ft: by[key], colour: colours[0], byColour: by };
}
const TRACK = /\b(brown|white|black|tan|beige|gr[ae]y|bronze|almond|cream)\s+track\b/i;
/**
 * Santa's Lights: what really happened. Job and invoice line names give the extras and any footage line; team notes and
 * CompanyCam notes after the install (takedown photos in January too) give the footage, its colour and the track colour. Pure.
 */
export function llActuals(j: DoneJob, visitDay: string, kind: "seasonal" | "permanent", cc: CcNote[], readLines: JLine[] | null = null, wantColour: string | null = null): Record<string, Act> {
  const o: Record<string, Act> = {};
  const ftKey = kind === "permanent" ? "permanentFt" : "rooflineFt";
  const facts = (lines: JLine[]): Record<string, Val> => {
    const f: Record<string, Val> = {};
    const ex = setOf(lineExtras(lines));
    if (Object.keys(ex).length) f.extras = setList(ex);
    const fl = lines.filter((l) => /roofline|linear|\blf\b|\bft\b|feet|track/i.test(l.name) && qty(l) >= 20);
    if (fl.length) f[ftKey] = Math.round(fl.reduce((t, l) => t + qty(l), 0));
    return f;
  };
  // The job's lines are the quote Tinsel read: only what changed since counts (see changedFacts).
  const base = facts(readLines ?? j.lineItems.nodes);
  for (const [k, v] of Object.entries(changedFacts(facts(j.lineItems.nodes), base))) o[k] = { v, src: "line" };
  for (const [k, v] of Object.entries(changedFacts(facts(invoiceLines(j)), base))) o[k] = { v, src: "invoice" };
  const notes = [...teamNotesAfter(j, visitDay).map((n) => ({ ...n, src: "team" as const })), ...afterDay(cc, visitDay).map((n) => ({ ...n, src: "cc" as const }))].sort((a, b) => a.at.localeCompare(b.at));
  for (const n of notes) {
    const f = llFootage(n.t, wantColour);
    if (f.ft !== null) o[ftKey] = { v: f.ft, src: n.src, by: n.by, at: n.at };
    const c = f.colour ?? CODE(normColour(n.t));
    if (c && kind === "seasonal") o.rooflineColour = { v: c, src: n.src, by: n.by, at: n.at };
    const t = TRACK.exec(n.t);
    if (t && kind === "permanent") o.trackColour = { v: t[1].charAt(0).toUpperCase() + t[1].slice(1).toLowerCase(), src: n.src, by: n.by, at: n.at };
  }
  return o;
}
/** Stories for a Lights job (a context, never compared): from Tinsel's own sources words. Pure. */
export function llStories(l: Load | null | undefined): number | null {
  const t = `${l?.sources ?? ""} ${l?.unsure ?? ""}`.toLowerCase();
  if (/\b(single|one|1)[\s-]*stor(y|ey)\b/.test(t)) return 1;
  if (/\b(two|2|double)[\s-]*stor(y|ey|ies)\b/.test(t)) return 2;
  if (/\b(three|3)[\s-]*stor(y|ey|ies)\b/.test(t)) return 3;
  return null;
}

// ---------- One job (pure) ----------
/** Is the job done, and when? An archived job with no completed visit was never done. Pure. */
export function doneOf(j: Pick<DoneJob, "completedAt" | "jobStatus" | "visits">): { done: boolean; doneAt: string | null; why: string; never?: boolean } {
  const vs = j.visits.nodes;
  const doneVisits = vs.filter((v) => v.isComplete || v.completedAt);
  const last = doneVisits.map((v) => v.completedAt ?? v.startAt ?? "").filter(Boolean).sort().pop() ?? null;
  if (j.completedAt) return { done: true, doneAt: j.completedAt, why: "job closed" };
  if (vs.length && doneVisits.length === vs.length) return { done: true, doneAt: last, why: "every visit complete" };
  if ((j.jobStatus === "requires_invoicing" || j.jobStatus === "archived") && doneVisits.length) return { done: true, doneAt: last, why: j.jobStatus };
  if (j.jobStatus === "archived") return { done: false, doneAt: null, why: "archived with no visit done", never: true };
  return { done: false, doneAt: null, why: "visits still to do" };
}
/** The Pacific day of the first completed visit (notes from then on count as written after the visit). Pure. */
export function visitDayOf(j: Pick<DoneJob, "visits">, doneAt: string): string {
  const first = j.visits.nodes.filter((v) => v.isComplete || v.completedAt).map((v) => v.completedAt ?? v.startAt ?? "").filter(Boolean).sort()[0];
  return pDate(first || doneAt);
}
/** The end of the Lights season a job belongs to: February 1 after it (takedown notes come in January). */
export const lightsFinalAt = (doneAt: string) => { const d = new Date(doneAt); const y = d.getUTCMonth() >= 6 ? d.getUTCFullYear() + 1 : d.getUTCFullYear(); return Date.parse(`${y}-02-01T08:00:00Z`); };
/**
 * When to look: 48 hours after the job is done (notes and invoices come late), then every 2 days. Dunzo is final with an
 * invoice and 7 days gone, or at 21 days. Lights stays open until the season ends (February 1), weekly after 21 days. Pure.
 */
export function lookPlan(doneAt: string, hasInvoice: boolean, now: number, company: Account): { compare: boolean; final: boolean; nextAt: string } {
  const d = Date.parse(doneAt);
  if (now < d + 48 * HOUR) return { compare: false, final: false, nextAt: new Date(d + 48 * HOUR).toISOString() };
  if (company === "dunzo") {
    const final = (hasInvoice && now >= d + 7 * DAY) || now >= d + 21 * DAY;
    return { compare: true, final, nextAt: new Date(now + 2 * DAY).toISOString() };
  }
  const end = lightsFinalAt(doneAt);
  return { compare: true, final: now >= end, nextAt: new Date(Math.min(end, now + (now >= d + 21 * DAY ? 7 : 2) * DAY)).toISOString() };
}
/** Where the prediction came from: the snapshot frozen before the visit day, the last checklist when it was read before the
 * visit day, or a late one (kept, shown, but weak: never in the lessons). Anything made on or after the start of the visit's
 * Pacific day may already hold what the crew found (Sam's photos and story go in before the visit is closed), so it is late. Pure. */
export function predFrom(pre: { at: string } | null | undefined, readAt: string | null | undefined, doneAt: string, visitDay?: string): "pre" | "list" | "late" {
  const cut = Math.min(Date.parse(doneAt), visitDay ? Date.parse(dayStart(visitDay)) : Infinity);
  if (pre?.at) return Date.parse(pre.at) < cut ? "pre" : "late";
  if (readAt && Date.parse(readAt) < cut) return "list";
  return "late";
}
/** Should the "before the job" snapshot still follow the latest read? Only while no visit is complete and no visit's Pacific
 * day has come (today included). Pure. */
export function preOpen(visits: { startAt: string | null; isComplete: boolean }[], now: number): boolean {
  const today = pDate(new Date(now).toISOString());
  return !visits.some((v) => v.isComplete || (!!v.startAt && pDate(v.startAt) <= today));
}
/** Every field of the kind: the prediction and what really happened, compared. Pure. */
export function compareFields(kind: JlKind, pred: Record<string, Pred>, act: Record<string, Act>): FieldCmp[] {
  const out: FieldCmp[] = [];
  for (const field of FIELD_KINDS[kind]) {
    const s = SPECS[field];
    const p = pred[field] ?? { v: null, src: "unknown" };
    const a = act[field];
    const base: FieldCmp = { field, type: s.type, ...(s.unit ? { unit: s.unit } : {}), pred: p.v ?? null, predSrc: p.src ?? null, actual: a?.v ?? null, actSrc: a?.src ?? null, ...(a?.by ? { actBy: a.by } : {}), ...(a?.at ? { actAt: a.at } : {}), res: "nodata" };
    if (GIVEN.includes(p.src)) { out.push({ ...base, res: "given" }); continue; }
    if (s.type === "num") out.push({ ...base, ...cmpNum(typeof p.v === "number" ? p.v : null, typeof a?.v === "number" ? a.v : null, s.unit ?? "count") });
    else if (s.type === "cat") out.push({ ...base, res: cmpCat(p.v, a?.v ?? null, s.norm) });
    else {
      const toSet = (v: Val) => (Array.isArray(v) ? Object.fromEntries(v.map((x) => { const m = /^(.*) x(\d+)$/.exec(x); return m ? [m[1], Number(m[2])] : [x, 1]; })) : null);
      out.push({ ...base, ...cmpSet(toSet(p.v), toSet(a?.v ?? null)) });
    }
  }
  return out;
}

// ---------- Picking jobs (pure) ----------
export type Brief = { id: number; company: Account; jobId: string; jobNumber: number; client: string; title: string; kind: string | null; open: boolean | null; dates: string[]; checkedAt: string | null; hasPred: boolean };
export type JlBrief = { id: number; company: Account; jobId: string; final: boolean; nextAt: string | null; status: string | null; checkedAt: string | null };
/** The jobs to look at this run: one company (the other one than last time when both have some), at most 2. Never a test
 * job or one with nothing predicted. Jobs never looked at, newest last visit first (keeping up), then the rest, the one
 * looked at longest ago first (backfill). Pure. */
export function pickDone(briefs: Brief[], jls: JlBrief[], now: number, lastCo?: Account, n = 2): Brief[] {
  const by = new Map(jls.map((x) => [`${x.company}|${x.jobId}`, x]));
  const yesterday = pDate(new Date(now - DAY).toISOString());
  const due = briefs.filter((b) => {
    if (!b.hasPred || !b.kind || isTestJob(b.client, b.title)) return false;
    const r = by.get(`${b.company}|${b.jobId}`);
    if (r?.final) return false;
    if (r?.nextAt && Date.parse(r.nextAt) > now) return false;
    const pastDates = b.dates.length > 0 && b.dates.every((d) => d < yesterday);
    const stale = !!b.checkedAt && now - Date.parse(b.checkedAt) > 3 * DAY;
    return b.open === false || pastDates || stale || !!r;
  });
  const last = (b: Brief) => b.dates[b.dates.length - 1] ?? "";
  const seenAt = (b: Brief) => by.get(`${b.company}|${b.jobId}`)?.checkedAt ?? "";
  due.sort((a, b) => {
    const na = !by.has(`${a.company}|${a.jobId}`), nb = !by.has(`${b.company}|${b.jobId}`);
    if (na !== nb) return na ? -1 : 1;
    if (na) return last(b).localeCompare(last(a)) || b.jobNumber - a.jobNumber;
    return seenAt(a).localeCompare(seenAt(b));
  });
  const cos = [...new Set(due.map((b) => b.company))];
  const co = cos.length > 1 ? (lastCo === "dunzo" ? "lights" : "dunzo") : cos[0];
  return due.filter((b) => b.company === co).slice(0, n);
}

// ---------- Lessons (pure) ----------
const BUCKET: Record<string, string> = { photo: "photo or estimate", estimate: "photo or estimate", suggested: "photo or estimate", default: "default", quote: "written", clark: "written", customer: "written", call: "written", written: "written" };
export const srcBucket = (s: string | null | undefined) => BUCKET[s ?? ""] ?? "not found";
const FEET = ["gutterFt", "rooflineFt", "permanentFt", "guardFt"];
/** company|kind|field|source bucket|stories (for feet only). Pure. */
export function groupKey(company: Account, kind: JlKind | string, f: Pick<FieldCmp, "field" | "predSrc">, ctx: { stories: number | null; est?: boolean }): string {
  const src = company === "lights" && FEET.includes(f.field) && ctx.est ? "photo or estimate" : srcBucket(f.predSrc);
  const c = FEET.includes(f.field) ? String(ctx.stories ?? "?") : "";
  return [company, kindGroup(kind), f.field, src, c].join("|");
}
const median = (xs: number[]) => { if (!xs.length) return undefined; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
const COUNTED: Res[] = ["match", "over", "under", "wrong", "missed"];
/** Every group's numbers, from comparisons that are not weak, not inputs and not without an actual. One job counts once. Pure. */
/** One row per job, the last one given (callers pass rows oldest first): a duplicate row never outvotes the newest. Pure. */
export function latestPerJob<T extends Pick<JlRec, "company" | "jobId">>(recs: T[]): T[] {
  const m = new Map<string, T>();
  for (const r of recs) m.set(`${r.company}|${r.jobId}`, r);
  return [...m.values()];
}
export function groupStats(recs: JlRec[]): Stat[] {
  const g = new Map<string, { s: Stat; pcts: number[]; offs: number[]; pairs: Map<string, number>; jobs: Set<string> }>();
  for (const r of latestPerJob(recs)) {
    if (r.weak || r.status !== "compared") continue;
    for (const f of r.fields) {
      if (!COUNTED.includes(f.res)) continue;
      const key = groupKey(r.company, r.kind, f, r.ctx);
      // A prediction already shifted by this group's own lesson is not counted for it.
      if (r.lessons?.includes(hashOf(key))) continue;
      const [, kind, field, src, ctx] = key.split("|");
      let x = g.get(key);
      if (!x) { x = { s: { key, company: r.company, kind, field, src, ctx, type: f.type, ...(f.unit ? { unit: f.unit } : {}), jobs: 0, match: 0, over: 0, under: 0, wrong: 0, missed: 0, examples: [] }, pcts: [], offs: [], pairs: new Map(), jobs: new Set() }; g.set(key, x); }
      if (x.jobs.has(r.jobId)) continue;
      x.jobs.add(r.jobId);
      x.s[f.res as "match"]++;
      if (typeof f.pct === "number") x.pcts.push(f.pct);
      if (typeof f.off === "number" && f.type === "num") x.offs.push(f.off);
      if (f.type === "cat" && (f.res === "wrong" || f.res === "missed")) { const k = `${f.pred ?? "not found"}\u0000${f.actual}`; x.pairs.set(k, (x.pairs.get(k) ?? 0) + 1); }
      if (x.s.examples.length < 6) x.s.examples.push(r.jobNumber);
    }
  }
  return [...g.values()].map(({ s, pcts, offs, pairs, jobs }) => {
    s.jobs = jobs.size;
    const mp = median(pcts), mo = median(offs);
    if (mp !== undefined) s.medianPct = mp;
    if (mo !== undefined) s.medianOff = mo;
    if (pairs.size) s.pairs = [...pairs.entries()].map(([k, n]) => { const [from, to] = k.split("\u0000"); return { from, to, n }; }).sort((a, b) => b.n - a.n).slice(0, 3);
    return s;
  }).sort((a, b) => b.jobs - a.jobs || a.key.localeCompare(b.key));
}
/** A lesson: at least 3 jobs; a number off by 8% or more in the same direction on at least 60% of jobs; a category wrong or
 * not found on at least a third of jobs. Pure. */
export function isLesson(s: Stat): boolean {
  // Nothing found before the job (end caps and miters stay "?" by the owner's rule): never a lesson for a read.
  if (s.jobs < MIN_JOBS || s.src === "not found") return false;
  if (s.type === "num") {
    if (s.medianPct === undefined || Math.abs(s.medianPct) < 8) return false;
    return (s.medianPct > 0 ? s.over : s.under) / s.jobs >= 0.6;
  }
  return (s.wrong + s.missed) / s.jobs >= 0.34;
}
export const statusOfStat = (s: Stat): Lesson["status"] => (s.jobs < MIN_JOBS ? "too few" : isLesson(s) ? "used" : s.src === "not found" && (s.wrong + s.missed) / s.jobs >= 0.34 ? "not used" : "on track");
/** A lesson's text is kept while its numbers stay in the same band: jobs crossing 3, 5, 10, 20, 40; the median rounded to 5;
 * the direction; for categories the share wrong in tenths and the top pair. Pure. */
export function bandOf(s: Stat): string {
  const jb = [3, 5, 10, 20, 40].filter((x) => s.jobs >= x).length;
  if (s.type === "num") return `${jb}|${Math.round((s.medianPct ?? 0) / 5)}|${Math.sign(s.medianPct ?? 0)}`;
  return `${jb}|${Math.round(((s.wrong + s.missed) / Math.max(1, s.jobs)) * 10)}|${s.pairs?.[0] ? s.pairs[0].from + ">" + s.pairs[0].to : ""}`;
}
const SRC_WORDS: Record<string, string> = { "photo or estimate": "from photos or estimates", default: "from the owner's defaults", written: "from what was written", "not found": "when nothing was found" };
const storyWords = (c: string) => (c === "1" ? " on single story homes" : c === "2" ? " on two story homes" : c === "3" ? " on three story homes" : "");
const unitWord = (s: Stat) => (s.unit === "ft" ? "ft" : "");
/** The plain fallback text, from the numbers only. Pure. */
export function templateText(s: Stat): string {
  const label = SPECS[s.field]?.label ?? s.field;
  const from = `${SRC_WORDS[s.src] ?? s.src}${storyWords(s.ctx)}`;
  if (s.type === "num") {
    const p = Math.abs(s.medianPct ?? 0), o = Math.abs(s.medianOff ?? 0);
    const dir = (s.medianPct ?? 0) < 0 ? (s.unit === "ft" ? "short" : "low") : (s.unit === "ft" ? "long" : "high");
    return `${label} ${from} ran about ${p}% ${dir}, median ${o}${unitWord(s) ? " " + unitWord(s) : ""} off (${s.jobs} jobs).`;
  }
  const bad = s.wrong + s.missed;
  const top = s.pairs?.[0];
  const pair = top ? `, most often ${top.from === "not found" ? "not found" : `"${top.from}"`} when it was really "${top.to}"` : "";
  return `${label} ${from} was wrong or not found on ${bad} of ${s.jobs}${pair} (${s.jobs} jobs).`;
}
/** A written lesson is taken only when short, ends with its job count and every number in it is one of the group's own. Pure. */
export function lessonTextOk(t: string, s: Stat): boolean {
  if (!t || t.length > 200 || !t.includes(`${s.jobs} job`) || /[$–—]/.test(t)) return false;
  const ok = new Set<number>([s.jobs, s.match, s.over, s.under, s.wrong, s.missed, s.wrong + s.missed, Math.abs(s.medianPct ?? 0), Math.abs(s.medianOff ?? 0)]);
  if (s.ctx) ok.add(Number(s.ctx));
  for (const p of s.pairs ?? []) { ok.add(p.n); for (const m of `${p.from} ${p.to}`.matchAll(/\d+/g)) ok.add(Number(m[0])); }
  return [...t.matchAll(/\d+(?:\.\d+)?/g)].every((m) => ok.has(Number(m[0])));
}
/** Builds the lessons from the stats, keeping each old text while its band holds; `written` holds the model's new texts. Pure. */
export function buildLessons(stats: Stat[], old: Lesson[], written: Record<string, string>, nowIso: string): Lesson[] {
  const prev = new Map(old.map((l) => [l.id, l]));
  return stats.map((s) => {
    const id = hashOf(s.key);
    const was = prev.get(id);
    const band = bandOf(s);
    const keep = was && was.band === band && was.text;
    const w = written[id];
    const text = keep ? was!.text : w && lessonTextOk(w, s) ? w.trim() : templateText(s);
    return { ...s, id, text, status: statusOfStat(s), band, updatedAt: keep ? was!.updatedAt : nowIso };
  });
}
/** The stats whose lesson needs a new text (used, and new or out of its band): at most 30 for the writer. Pure. */
export function needText(stats: Stat[], old: Lesson[]): Stat[] {
  const prev = new Map(old.map((l) => [l.id, l]));
  return stats.filter((s) => isLesson(s) && (prev.get(hashOf(s.key))?.band !== bandOf(s))).slice(0, 30);
}

// ---------- Into the reads (pure) ----------
export const LEARN_HEADER = "WHAT PAST JOBS TAUGHT US (earlier checklists compared with what the crew really found). Use it only to adjust your own estimates and photo reads; it never overrides anything written, a team update, Clark's form or the owner's defaults. Say so in sources when it changed an estimate:";
/** The section for one kind of job: used lessons of that company and kind, not switched off, most jobs first, at most 6
 * lines and `max` characters. "" when there are none. Pure. */
/** The lessons a read of this kind gets, with their lines. A read gets the code's own text (templateText), never the
 * model's wording, which is shown on the dashboard only. Pure. */
function sectionLessons(lessons: Lesson[], off: Record<string, unknown>, company: Account, kind: JlKind, max: number): { l: Lesson; line: string }[] {
  const fields = FIELD_KINDS[kind] ?? [];
  const use = lessons.filter((l) => l.status === "used" && isLesson(l) && !off[l.id] && l.company === company && l.kind === kindGroup(kind) && fields.includes(l.field)).sort((a, b) => b.jobs - a.jobs);
  const out: { l: Lesson; line: string }[] = [];
  let len = LEARN_HEADER.length;
  for (const l of use) {
    if (out.length >= 6) break;
    const line = `- ${templateText(l)}`;
    if (len + 1 + line.length > max) continue;
    out.push({ l, line }); len += 1 + line.length;
  }
  return out;
}
export function promptSection(lessons: Lesson[], off: Record<string, unknown>, company: Account, kind: JlKind, max = 700): string {
  const lines = sectionLessons(lessons, off, company, kind, max).map((x) => x.line);
  return lines.length ? [LEARN_HEADER, ...lines].join("\n") : "";
}
/** The ids of the lessons in that section (kept on the record with the read). Pure. */
export const sectionIds = (lessons: Lesson[], off: Record<string, unknown>, company: Account, kind: JlKind, max = 700) => sectionLessons(lessons, off, company, kind, max).map((x) => x.l.id);
const KINDS_OF: Record<Account, JlKind[]> = { dunzo: ["install", "clean", "parts"], lights: ["seasonal", "permanent"] };
/** The hash of everything a company's reads would get. Pure. */
export const companySig = (s: Pick<LessonStore, "lessons" | "off">, company: Account) => { const t = KINDS_OF[company].map((k) => promptSection(s.lessons, s.off, company, k)).join("\n"); return t.trim() ? hashOf(t) : ""; };
/** The version in the read hash changes at most once a day per company: a new set on a new day bumps it; on the same day it
 * waits as pending for the next day. Pure. */
export function nextVersion(cur: Ver, sig: string, today: string): Ver {
  if (sig === cur.sig) return cur.pending ? { ver: cur.ver, sig: cur.sig } : cur;
  if (cur.ver !== today) return { ver: today, sig };
  return { ...cur, pending: sig };
}
/** Applies nextVersion to both companies from the lessons as they are now. Pure. */
export function applyVersions(s: LessonStore, today: string): LessonStore {
  const ver = { ...s.ver };
  for (const c of ["dunzo", "lights"] as Account[]) ver[c] = nextVersion(s.ver[c] ?? { ver: "", sig: "" }, companySig(s, c), today);
  return { ...s, ver };
}
/** What goes into a read's hash: the company's version whenever it has one, whatever the section text is now, so switching
 * a lesson off or on (or a store that cannot be read) never makes every job read again; only a version move does, at most
 * once a day. Pure. */
export const learnHashPart = (ver: string) => (ver ? "\nLEARN:" + ver : "");
export type Learn = { text: (kind: JlKind) => string; hash: (kind: JlKind) => string; ids: (kind: JlKind) => string[] };
export const NO_LEARN: Learn = { text: () => "", hash: () => "", ids: () => [] };
/** The lessons as a reader gets them, from a store. Pure. */
export function learnOf(s: LessonStore, company: Account): Learn {
  const ver = s.ver[company]?.ver ?? "";
  return { text: (k) => promptSection(s.lessons, s.off, company, k), hash: () => learnHashPart(ver), ids: (k) => sectionIds(s.lessons, s.off, company, k) };
}

/**
 * Lines for a draft quote's team note and Kristina's email: used lessons with a number off by 10% or more, for gutter
 * feet, downspouts, filters or stories, only when this lead's fact comes from the same kind of source. At most 3. Never a
 * price, and prices are never changed. Pure.
 */
export function quoteHints(lessons: Lesson[], off: Record<string, unknown>, from: { kind?: "install" | "clean"; gutterFt?: string; downspouts?: string; filters?: string; stories?: string; storiesN?: number | null }): string[] {
  const FIELDS = ["gutterFt", "downspouts", "filters", "stories"] as const;
  // A feet lesson is kept per stories: it goes only on a lead with the same stories ("?" lessons on any lead).
  const storiesOk = (l: Lesson) => !FEET.includes(l.field) || !l.ctx || l.ctx === "?" || String(from.storiesN ?? "") === l.ctx;
  const out = lessons.filter((l) => l.status === "used" && isLesson(l) && !off[l.id] && l.company === "dunzo" && l.type === "num" && Math.abs(l.medianPct ?? 0) >= 10
    && (FIELDS as readonly string[]).includes(l.field) && (!from.kind || l.kind === from.kind) && from[l.field as (typeof FIELDS)[number]] === l.src && storiesOk(l))
    .sort((a, b) => b.jobs - a.jobs).slice(0, 3)
    .map((l) => `Past jobs: ${templateText(l)}${l.field === "gutterFt" ? " Clark to check the length." : " Clark to check."}`);
  return out.filter((x) => !/\$/.test(x));
}
/** Which source kind each of a Quote draft lead's facts comes from, for quoteHints. Pure. */
export function qbHintFrom(f: { services?: string[]; lf?: number | null; lfUnknown?: boolean; downspouts?: number | null; stories?: number | null; fromPhotos?: string | null }): Parameters<typeof quoteHints>[2] {
  const big = (f.services ?? []).some((s) => ["install", "guards", "repair", "downspouts", "fascia"].includes(s));
  const photoSays = (re: RegExp) => !!f.fromPhotos && re.test(f.fromPhotos);
  return {
    kind: big ? "install" : "clean",
    gutterFt: !f.lf || f.lfUnknown ? "photo or estimate" : photoSays(/\bft\b|feet|length/i) ? "photo or estimate" : "written",
    downspouts: f.downspouts ? (photoSays(/downspout/i) ? "photo or estimate" : "written") : undefined,
    filters: f.downspouts ? "written" : undefined,
    stories: f.stories ? (photoSays(/stor/i) ? "photo or estimate" : "written") : undefined,
    storiesN: f.stories ?? null,
  };
}

// ---------- The dashboard words (pure) ----------
const SRC_SHORT: Record<string, string> = { photo: "photo", estimate: "estimate", suggested: "suggested from photos", default: "default", quote: "quote line", clark: "Clark's note", customer: "the customer", call: "a call", written: "written", unknown: "not found", clark_form: "Clark's form", team: "team note" };
const ACT_SHORT: Record<string, string> = { line: "final line items", invoice: "invoice", form: "Clark's form", team: "team note", cc: "CompanyCam note", card: "report card" };
const md = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric" }) : "");
const show = (v: Val, unit?: string) => (v === null ? "not found" : Array.isArray(v) ? v.join(", ") || "none" : `${v}${unit === "ft" ? " ft" : ""}`);
/** "#312 Smith: predicted 140 ft (estimate), really 162 ft (Sam's team note, Dec 14), 22 ft short (14%)". Pure. */
export function cmpLine(r: Pick<JlRec, "jobNumber" | "client">, f: FieldCmp): string {
  const who = f.actBy ? `${f.actBy}'s ${ACT_SHORT[f.actSrc ?? ""] ?? f.actSrc}` : ACT_SHORT[f.actSrc ?? ""] ?? "nothing";
  const where = `${who}${f.actAt ? ", " + md(f.actAt) : ""}`;
  const last = r.client.trim().split(/\s+/).pop() ?? "";
  let tail = "";
  if (f.res === "match") tail = "right";
  else if (f.res === "given") tail = "given, not predicted";
  else if (f.res === "missed") tail = "not predicted";
  else if (f.res === "nodata") tail = "nothing to compare with";
  else if (f.type === "num" && typeof f.off === "number") tail = `${Math.abs(f.off)}${f.unit === "ft" ? " ft" : ""} ${f.off < 0 ? (f.unit === "ft" ? "short" : "low") : (f.unit === "ft" ? "long" : "high")}${typeof f.pct === "number" ? ` (${Math.abs(f.pct)}%)` : ""}`;
  else if (f.type === "set") tail = [f.missing?.length ? "missing " + f.missing.join(", ") : "", f.extra?.length ? "extra " + f.extra.join(", ") : ""].filter(Boolean).join("; ") || "counts differ";
  else tail = "wrong";
  return `#${r.jobNumber} ${last}: ${SPECS[f.field]?.label ?? f.field} predicted ${show(f.pred, f.unit)} (${SRC_SHORT[f.predSrc ?? ""] ?? f.predSrc ?? "?"}), really ${show(f.actual, f.unit)} (${where}), ${tail}`;
}

// ---------- Storage ----------
type StoreRow = { id: number | null; s: LessonStore };
type OffBody = { off: Record<string, { at: string }>; log?: { at: string; did: string }[] };
/** The lessons (kind `jlessons`) and, in a row of its own that only the Switch off button writes (kind `jloff`), which are
 * switched off: a minute run saving the store can never bring a switched off lesson back (2 reads). */
export async function loadStore(env: Env): Promise<StoreRow> {
  const [rows, offs] = await Promise.all([
    sb<{ id: number; body: Partial<LessonStore> }[]>(env, "GET", "library?kind=eq.jlessons&select=id,body&order=id.desc&limit=1"),
    sb<{ id: number; body: OffBody }[]>(env, "GET", "library?kind=eq.jloff&select=id,body&order=id.desc&limit=1"),
  ]);
  const s = rows[0] ? ({ ...emptyStore(), ...rows[0].body } as LessonStore) : emptyStore();
  // An older store kept `off` in its own body: used until the first switch writes the row of its own.
  s.off = offs[0] ? offs[0].body.off ?? {} : s.off ?? {};
  return { id: rows[0]?.id ?? null, s };
}
/** Reads the store again just before saving, applies only this run's changes to that fresh copy, and saves it without
 * `off` (2 reads and 1 write): a rebuild or a minute run never writes back what another one changed meanwhile. */
async function updateStore(env: Env, apply: (s: LessonStore) => LessonStore): Promise<LessonStore> {
  const fresh = await loadStore(env);
  const s = apply(fresh.s);
  s.log = (s.log ?? []).slice(-30);
  const { off: _off, ...body } = s;
  void _off;
  if (fresh.id) await sb(env, "PATCH", `library?id=eq.${fresh.id}`, { body }, "return=minimal");
  else await sb(env, "POST", "library", { company: "all", kind: "jlessons", body }, "return=minimal");
  return s;
}
async function saveJl(env: Env, id: number | null, r: JlRec): Promise<void> {
  if (id) await sb(env, "PATCH", `library?id=eq.${id}`, { body: r }, "return=minimal");
  else await sb(env, "POST", "library", { company: r.company, kind: "jl", body: r }, "return=minimal");
}
/** The lessons for one company's reads (one Supabase read). Empty when JOB_LEARN is off or the store cannot be read. */
/** NO_LEARN when JOB_LEARN is off. A store that cannot be read THROWS: the caller then skips its model re-reads for that
 * run rather than hashing without the lessons (which would make every job read again, twice). */
export async function learnFor(env: Env, company: Account): Promise<Learn> {
  if (jlMode(env) === "off") return NO_LEARN;
  return learnOf((await loadStore(env)).s, company);
}
/** The store for Quote draft and the card emails (one read), or null. */
export async function lessonsNow(env: Env): Promise<LessonStore | null> {
  if (jlMode(env) === "off") return null;
  return (await loadStore(env).catch(() => null))?.s ?? null;
}

const pacHour = (now: number) => Number(new Date(now).toLocaleString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", hour12: false })) % 24;
/** Is the daily lesson build due: after 2am Pacific, not built today, and a job compared since. Or a version waiting from yesterday. Pure. */
export function lessonsDue(s: LessonStore, jls: JlBrief[], now: number): boolean {
  const today = pDate(new Date(now).toISOString());
  if ((["dunzo", "lights"] as Account[]).some((c) => s.ver[c]?.pending && s.ver[c].ver !== today)) return true;
  if (pacHour(now) < 2 || s.builtDay === today) return false;
  if (s.lastComparedAt && (!s.builtAt || s.lastComparedAt > s.builtAt)) return true;
  return jls.some((j) => j.status === "compared" && (!s.builtAt || (j.checkedAt ?? "") > s.builtAt));
}

const WRITER = [
  "You write short internal lessons for the Dunzo Gutters and Santa's Lights team. Each group compares what the app predicted before jobs with what the crew really found.",
  "For each group write ONE plain sentence from its numbers only: which value, from which source, how far off and in which direction, or how often it was wrong and what it really was.",
  "Use only numbers given in the group. No advice beyond the data. No dashes. At most 180 characters. End with \"(N jobs)\" where N is the group's jobs.",
  "Answer with ONLY JSON: [{\"id\": \"...\", \"text\": \"...\"}]",
].join("\n");
async function writeTexts(env: Env, stats: Stat[], recs: JlRec[]): Promise<Record<string, string>> {
  if (!stats.length) return {};
  const ex = (s: Stat) => recs.filter((r) => !r.weak && r.status === "compared").flatMap((r) => r.fields.filter((f) => groupKey(r.company, r.kind, f, r.ctx) === s.key && COUNTED.includes(f.res)).map((f) => cmpLine(r, f))).slice(0, 2);
  const input = stats.map((s) => ({ id: hashOf(s.key), company: s.company, kind: s.kind, value: SPECS[s.field]?.label ?? s.field, source: SRC_WORDS[s.src] ?? s.src, homes: storyWords(s.ctx).trim() || null, jobs: s.jobs, right: s.match, over: s.over, under: s.under, wrong: s.wrong, notFound: s.missed, medianPct: s.medianPct ?? null, medianOff: s.medianOff ?? null, unit: s.unit ?? null, pairs: s.pairs ?? [], examples: ex(s) }));
  const { runAgent } = await import("./agents");
  const raw = await runAgent(env, { name: "playbook", system: WRITER, maxTokens: 1500 }, [{ role: "user", content: JSON.stringify(input) }]);
  const a = raw.indexOf("["), b = raw.lastIndexOf("]");
  if (a < 0 || b <= a) return {};
  try {
    const arr = JSON.parse(raw.slice(a, b + 1)) as { id?: unknown; text?: unknown }[];
    return Object.fromEntries(arr.filter((x) => typeof x?.id === "string" && typeof x?.text === "string").map((x) => [x.id as string, (x.text as string).replace(/\s+/g, " ").trim()]));
  } catch { return {}; }
}
/** The daily build: every comparison added up, new texts written (at most one model call), versions moved. */
async function rebuild(env: Env, st: StoreRow, now: number, model = true): Promise<string> {
  const nowIso = new Date(now).toISOString(), today = pDate(nowIso);
  const recs = latestPerJob((await sbAll<{ id: number; body: JlRec }>(env, "library?kind=eq.jl&select=id,body&order=id.asc")).map((r) => r.body));
  const stats = groupStats(recs);
  const sig = hashOf(JSON.stringify(stats.map((s) => [s.key, bandOf(s)])));
  let written: Record<string, string> = {};
  const need = needText(stats, st.s.lessons);
  if (model && need.length) written = await writeTexts(env, need, recs).catch(() => ({}));
  const lessons = buildLessons(stats, st.s.lessons, written, nowIso);
  const basedOn = recs.filter((r) => r.status === "compared" && !r.weak).length;
  const did = `built ${lessons.filter((l) => l.status === "used").length} lessons in use from ${basedOn} jobs${need.length ? `, ${need.length} texts written` : ""}`;
  // Only this build's keys go onto a fresh copy of the store; `off` comes from its own row.
  await updateStore(env, (s) => applyVersions({ ...s, lessons, statSig: sig, basedOn, builtDay: today, builtAt: nowIso, log: [...(s.log ?? []), { at: nowIso, did }] }, today));
  return did;
}

// ---------- Reading Jobber and CompanyCam ----------
const BY = "createdBy { __typename ... on User { name { first } } }";
const INV = "invoices(first: 3) { nodes { invoiceNumber invoiceStatus issuedDate lineItems(first: 40) { nodes { name quantity } } } }";
const doneFields = (inv: boolean) => `id jobNumber title jobStatus completedAt client { name } property { address { street1 } } lineItems(first: 40) { nodes { name description quantity } } ${inv ? INV : ""} visits(first: 10) { nodes { startAt completedAt isComplete } } notes(first: 30) { nodes { __typename ... on JobNote { message createdAt ${BY} } } }`;
async function readDone(env: Env, company: Account, ids: string[], inv: boolean): Promise<{ jobs: Record<string, DoneJob | null>; inv: boolean }> {
  const { gql, isThrottled } = await import("./jobber");
  const q = (i: boolean) => `query { ${ids.map((id, k) => `j${k}: job(id: "${id.replace(/"/g, "")}") { ${doneFields(i)} }`).join(" ")} }`;
  try {
    const r = await gql<Record<string, DoneJob | null>>(env, company, q(inv), {});
    return { jobs: Object.fromEntries(ids.map((id, k) => [id, r[`j${k}`] ?? null])), inv };
  } catch (e) {
    // Invoices on a job were not checked against Jobber's schema before this was written: a schema error is read once more
    // without them, and the store remembers it for a week so the next runs skip them.
    // Only a schema error about the invoice part counts (not any error that happens to say "field" or "undefined").
    const m = String((e as Error)?.message ?? e);
    if (!inv || isThrottled(e) || !/cannot query field|doesn'?t exist on type|undefined field|unknown (?:field|argument)/i.test(m) || !/invoice|issuedDate/i.test(m)) throw e;
    const r = await gql<Record<string, DoneJob | null>>(env, company, q(false), {});
    return { jobs: Object.fromEntries(ids.map((id, k) => [id, r[`j${k}`] ?? null])), inv: false };
  }
}
/** Words that mark a note (or a CompanyCam project name) as the other company's (kept in src/companycam.ts, where Tinsel's
 * walkthrough filter uses it too). */
const OTHER: Record<Account, RegExp> = OTHER_COMPANY;
/** Keeps only the notes that belong to this company. Pure. */
export const ownNotes = (company: Account, notes: CcNote[]) => notes.filter((n) => !OTHER[company].test(n.t));
/**
 * A CompanyCam walkthrough as notes: one note a section ("Heading: item; item"), each with the walkthrough's time and its
 * maker's first name, so the company filter (`ownNotes`) drops only the other company's sections of a walk round a house
 * both companies work on. Pure.
 */
export function walkCcNotes(walks: { at: string; by: string | null; text: string; video?: unknown }[]): CcNote[] {
  // A video's transcript is one paragraph: one note a sentence, so the company filter drops only the other company's sentences.
  return walks.filter((w) => w.text && w.at).flatMap((w) => w.text.split(w.video ? /\n+|(?<=[.!?])\s+/ : /\n+/).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean).map((t) => ({ at: w.at, t, ...(w.by ? { by: w.by.split(/\s+/)[0] } : {}) })));
}
/** CompanyCam photo notes at the address (1 call, plus 1 for each of at most 2 projects): every project at the street that is
 * not plainly the other company's, their photos' descriptions with their time, the other company's notes left out. Their
 * walkthroughs too (owner, 2026-12-12), within `walkCalls` more calls; `used` counts the calls they took. */
async function ccNotes(env: Env, street: string, company: Account, walkCalls = 0, used: { calls: number } = { calls: 0 }): Promise<CcNote[]> {
  const C = await import("./companycam");
  if (!C.ccToken(env) || !street.trim()) return [];
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const ps = (await C.ccSearchProjects(env, street)).filter((x) => key(C.addressLine(x)).includes(key(street)) && !OTHER[company].test(x.name ?? "")).slice(0, 2);
  const out: CcNote[] = [];
  for (const p of ps) {
    const photos = await C.ccProjectPhotos(env, p.id, 60);
    for (const x of photos) {
      const at = x.captured_at as unknown;
      const iso = typeof at === "number" ? new Date(at * 1000).toISOString() : typeof at === "string" ? (/^\d+$/.test(at) ? new Date(Number(at) * 1000).toISOString() : at) : "";
      const n = { at: iso, t: String(x.description?.plain_text_content ?? "").replace(/\s+/g, " ").trim(), by: (x.creator_name ?? "").split(/\s+/)[0] || undefined };
      if (n.t && n.at) out.push(n);
    }
  }
  if (walkCalls > 0 && ps.length) {
    // Videos heard with speech to text (owner, 2026-12-12) only with calls to spare beyond the walkthroughs' 4.
    const w = await C.projectWalks(env, ps.map((p) => String(p.id)), { maxFetch: 1, maxCalls: Math.min(4, walkCalls), videos: Math.max(0, Math.min(3, walkCalls - 4)) }).catch(() => ({ walks: [], calls: 0 }));
    used.calls += w.calls;
    out.push(...walkCcNotes(w.walks));
  }
  return ownNotes(company, out);
}
/** The crew's report card on the street made on or after the visit day: its stories (1 call). */
async function cardStories(env: Env, street: string, day: string): Promise<number | null> {
  const words = street.trim().split(/\s+/).slice(0, 2).join(" ");
  if (words.length < 6) return null;
  const rc = await sb<{ card: { home?: { stories?: number | null } } }[]>(env, "GET", `report_cards?address=ilike.*${encodeURIComponent(words)}*&created_at=gte.${encodeURIComponent(dayStart(day))}&select=card&order=created_at.asc&limit=1`).catch(() => []);
  const n = Number(rc[0]?.card?.home?.stories);
  return n >= 1 && n <= 3 ? n : null;
}

// ---------- The minute run ----------
const BRIEF = "id,company,jobId:body->>jobId,jobNumber:body->jobNumber,client:body->>client,title:body->>title,kind:body->>kind,open:body->open,dates:body->dates,checkedAt:body->>checkedAt";
type BriefRow = Omit<Brief, "hasPred" | "company"> & { company: string; preAt: string | null; predKind: string | null };
async function briefs(env: Env): Promise<Brief[]> {
  const [m, l] = await Promise.all([
    sbAll<BriefRow>(env, `library?kind=eq.mat&company=eq.dunzo&select=${BRIEF},preAt:body->pre->>at,predKind:body->list->>kind&order=id.asc`),
    sbAll<BriefRow>(env, `library?kind=eq.ll&company=eq.lights&select=${BRIEF},preAt:body->pre->>at,predKind:body->load->>kind&order=id.asc`),
  ]);
  return [...m, ...l].map((r) => ({ id: r.id, company: r.company as Account, jobId: r.jobId, jobNumber: Number(r.jobNumber), client: r.client ?? "", title: r.title ?? "", kind: r.kind ?? r.predKind ?? null, open: r.open ?? null, dates: Array.isArray(r.dates) ? r.dates : [], checkedAt: r.checkedAt ?? null, hasPred: !!(r.preAt || r.predKind) }));
}
const JLB = "id,company,jobId:body->>jobId,final:body->final,nextAt:body->>nextAt,status:body->>status,checkedAt:body->>checkedAt";

/** The "before the job" snapshot on a `mat` or `ll` record: the prediction, the job's lines it read, and the lessons it was read with. */
export type PreSnap = { at: string; list?: Checklist; load?: Load; lines?: JLine[]; learnIds?: string[] };
/** One job's look: what to save. The prediction, Jobber's job and the extra reads are given; nothing here reads. Pure. */
export function workDone(company: Account, rec: { body: Record<string, unknown> }, j: DoneJob | null, prev: JlRec | null, now: number, extra: { cc: CcNote[]; card: number | null } | null, invRead: boolean): JlRec {
  const nowIso = new Date(now).toISOString();
  const b = rec.body as { jobId: string; jobNumber: number; client: string; kind?: string; list?: Checklist | null; load?: Load | null; pre?: PreSnap; readAt?: string; learnIds?: string[]; form?: { values: FormValues } | null };
  // Lights: the kind Tinsel read (seasonal or permanent) decides the fields, so the record and the actuals always agree.
  const lightsKind = company === "lights" ? (b.pre?.load ?? b.load)?.kind : undefined;
  const kind = (lightsKind ?? b.kind ?? (company === "lights" ? "seasonal" : "install")) as JlKind;
  const base: JlRec = { company, jobId: b.jobId, jobNumber: b.jobNumber, client: b.client ?? "", kind, ctx: prev?.ctx ?? { stories: null }, status: "not done", checkedAt: nowIso, final: false, looks: (prev?.looks ?? 0) + 1, fields: prev?.fields ?? [], sources: [], v: 1 };
  if (!j) return { ...base, status: "gone", final: true };
  const d = doneOf(j);
  if (d.never) return { ...base, status: "never done", final: true, fields: [] };
  if (!d.done || !d.doneAt) return { ...base, nextAt: new Date(now + DAY).toISOString() };
  const inv = invRead ? latestInvoice(j) : null;
  const hasInv = !!inv;
  const plan = lookPlan(d.doneAt, hasInv, now, company);
  const withDone: JlRec = { ...base, doneAt: d.doneAt, nextAt: plan.nextAt, ...(inv?.invoiceNumber ? { invoice: inv.invoiceNumber } : {}) };
  if (!plan.compare || !extra) return { ...withDone, status: "settling" };
  const day = visitDayOf(j, d.doneAt);
  const from = predFrom(b.pre, b.readAt, d.doneAt, day);
  // The lessons that prediction was read with, and the lines it read (what is not news on the job and the invoice).
  const used = b.pre?.at ? b.pre.learnIds : b.learnIds;
  const readLines = b.pre?.lines ?? null;
  let pred: Record<string, Pred>, act: Record<string, Act>, ctx: JlRec["ctx"];
  if (company === "dunzo") {
    const list = b.pre?.list ?? b.list;
    if (!list) return { ...withDone, status: "no prediction", final: true };
    pred = dzPred(list);
    act = dzActuals(j, day, b.form?.values ?? null, extra.cc, extra.card, readLines);
    const actSt = typeof act.stories?.v === "number" ? act.stories.v : Number(act.stories?.v) || null;
    const st = actSt || (typeof pred.stories?.v === "number" ? pred.stories.v : null);
    ctx = { stories: st || null, ...(actSt ? { storiesAct: true } : {}) };
  } else {
    const load = b.pre?.load ?? b.load;
    if (!load) return { ...withDone, status: "no prediction", final: true };
    pred = llPred(load);
    act = llActuals(j, day, load.kind, extra.cc, readLines, load.rooflineColour ?? null);
    const ls = llStories(load);
    ctx = { stories: ls ?? extra.card, est: !!(load.rooflineEst || load.permanentEst), ...(!ls && extra.card ? { storiesAct: true } : {}) };
  }
  const fields = compareFields(kind, pred, act);
  const sources = [...new Set(fields.map((f) => f.actSrc).filter((x): x is ActSrc => !!x).map((x) => ACT_SHORT[x]))];
  return { ...withDone, status: "compared", predFrom: from, weak: from === "late", predAt: b.pre?.at ?? b.readAt, ctx, fields, sources, final: plan.final, ...(used?.length ? { lessons: used } : {}) };
}

/**
 * On minutes 20 and 50 (UTC): the daily lesson build when due (one model call at most), else up to 2 finished jobs of one
 * company compared. Calls are counted and kept to JL_BUDGET (24 at most: 2 store, 1 rows, 2 lists, 2 records, Jobber 1 to 3,
 * 5 a job, 3 to save the store). When nothing was due the next 2 hours cost 2 reads a run. True when it read Jobber or called
 * the model. From the dashboard (force) one job, reads only.
 */
export async function jlTick(env: Env, now = Date.now(), o: { force?: boolean; only?: string; co?: Account; rebuild?: boolean } = {}): Promise<boolean | Record<string, unknown>> {
  if (jlMode(env) === "off" && !o.force) return false;
  if (!o.force && !jlSlot(new Date(now).getUTCMinutes())) return false;
  let calls = 0;
  const st = await loadStore(env); calls += 2;
  // Nothing was due a short while ago: the lists are not read again yet (the daily build still runs when due).
  if (!o.force && !o.rebuild && st.s.idleUntil && now < Date.parse(st.s.idleUntil) && !lessonsDue(st.s, [], now)) return false;
  const jls = await sbAll<JlBrief>(env, `library?kind=eq.jl&select=${JLB}&order=id.asc`); calls += 1;
  if (o.rebuild || (!o.force && lessonsDue(st.s, jls, now))) {
    const did = await rebuild(env, st, now);
    return o.force ? { did } : true;
  }
  const all = await briefs(env); calls += 2;
  const pool = o.only ? all.filter((b) => b.jobId === o.only || String(b.jobNumber) === o.only) : o.co ? all.filter((b) => b.company === o.co) : all;
  const pick = o.only ? pool.slice(0, 1) : pickDone(pool, jls, now, st.s.lastCo, o.force ? 1 : 2);
  if (!pick.length) {
    if (!o.force && !o.only && !o.co) await updateStore(env, (s) => ({ ...s, idleUntil: new Date(now + 2 * HOUR).toISOString() }));
    return o.force ? { did: "no finished job is due a look" } : false;
  }
  const company = pick[0].company;
  const full = await sb<{ id: number; body: Record<string, unknown> }[]>(env, "GET", `library?id=in.(${pick.map((p) => p.id).join(",")})&select=id,body`); calls += 1;
  // No catch: when the job's existing row cannot be looked up, the run stops rather than adding a second row for the job.
  const ids = pick.map((p) => `"${encodeURIComponent(p.jobId.replace(/"/g, ""))}"`).join(",");
  const jlFull = await sb<{ id: number; body: JlRec }[]>(env, "GET", `library?kind=eq.jl&company=eq.${company}&body->>jobId=in.(${ids})&select=id,body&order=id.asc`); calls += 1;
  const invOn = !st.s.noInvoices || now - Date.parse(st.s.noInvoices) > 7 * DAY;
  let got: { jobs: Record<string, DoneJob | null>; inv: boolean };
  try { got = await readDone(env, company, pick.map((p) => p.jobId), invOn); calls += invOn ? 2 : 1; }
  catch (e) {
    const { isThrottled } = await import("./jobber");
    if (isThrottled(e)) return o.force ? { did: "Jobber is busy, try again in a minute" } : false;
    throw e;
  }
  const noInv = invOn && !got.inv;
  const out: { job: number; did: string }[] = [];
  let compared = false;
  for (const p of pick) {
    // Each job may cost PER_JOB more, and saving the store 3: stop before the budget, the rest wait for the next run.
    if (calls + PER_JOB + 3 > JL_BUDGET) { out.push({ job: p.jobNumber, did: "left for the next run (call budget)" }); continue; }
    const rec = full.find((r) => r.id === p.id);
    if (!rec) continue;
    // The newest row for the job (an older duplicate is never updated or counted).
    const prevRow = [...jlFull].reverse().find((r) => r.body.jobId === p.jobId) ?? null;
    const j = got.jobs[p.jobId] ?? null;
    let extra: { cc: CcNote[]; card: number | null } | null = null;
    try {
      const d = j ? doneOf(j) : null;
      if (j && d?.done && d.doneAt && lookPlan(d.doneAt, false, now, company).compare) {
        const street = j.property?.address.street1 ?? "";
        const day = visitDayOf(j, d.doneAt);
        // Walkthroughs only with calls to spare beyond this job's usual cost and the store save (at most 4), then videos (3 more).
        const used = { calls: 0 };
        extra = { cc: await ccNotes(env, street, company, Math.min(7, JL_BUDGET - calls - PER_JOB - 3), used).catch(() => []), card: await cardStories(env, street, day) };
        calls += 4 + used.calls;
      }
      const r = workDone(company, rec, j, prevRow?.body ?? null, now, extra, got.inv);
      await saveJl(env, prevRow?.id ?? null, r); calls += 1;
      if (r.status === "compared") compared = true;
      out.push({ job: p.jobNumber, did: r.status + (r.status === "compared" ? `: ${r.fields.filter((f) => COUNTED.includes(f.res)).length} fields${r.weak ? " (late, not counted)" : ""}` : "") });
    } catch (e) {
      const r: JlRec = { company, jobId: p.jobId, jobNumber: p.jobNumber, client: p.client, kind: (p.kind ?? "install") as JlKind, ctx: { stories: null }, status: "error", checkedAt: new Date(now).toISOString(), nextAt: new Date(now + DAY).toISOString(), final: false, looks: (prevRow?.body.looks ?? 0) + 1, fields: prevRow?.body.fields ?? [], sources: [], error: String((e as Error).message).slice(0, 200), v: 1 };
      await saveJl(env, prevRow?.id ?? null, r).catch(() => undefined); calls += 1;
      out.push({ job: p.jobNumber, did: `problem: ${r.error}` });
    }
  }
  const nowIso = new Date(now).toISOString();
  // Only this run's keys, on a fresh copy of the store; a switch made meanwhile (its own row) moves the version here, at most once a day.
  await updateStore(env, (s) => applyVersions({ ...s, lastCo: company, idleUntil: undefined, ...(noInv ? { noInvoices: nowIso } : {}), ...(compared ? { lastComparedAt: nowIso } : {}) }, pDate(nowIso)));
  return o.force ? { jobs: out } : true;
}

// ---------- The dashboard ----------
/** Switches one lesson off (or on again). Only the `jloff` row is written, so it never races the minute runs' store saves.
 * The prompt changes at once; the read hash version moves with the next run's save, at most once a day. */
export async function setLessonOff(env: Env, id: string, off: boolean, now = Date.now()): Promise<{ ok: boolean; ver: LessonStore["ver"] }> {
  const st = await loadStore(env);
  if (!st.s.lessons.some((l) => l.id === id)) return { ok: false, ver: st.s.ver };
  const rows = await sb<{ id: number; body: OffBody }[]>(env, "GET", "library?kind=eq.jloff&select=id,body&order=id.desc&limit=1");
  const o = { ...(rows[0]?.body.off ?? st.s.off ?? {}) };
  if (off) o[id] = { at: new Date(now).toISOString() }; else delete o[id];
  const body: OffBody = { off: o, log: [...(rows[0]?.body.log ?? []), { at: new Date(now).toISOString(), did: `lesson ${id} switched ${off ? "off" : "on"}` }].slice(-30) };
  if (rows[0]) await sb(env, "PATCH", `library?id=eq.${rows[0].id}`, { body }, "return=minimal");
  else await sb(env, "POST", "library", { company: "all", kind: "jloff", body }, "return=minimal");
  return { ok: true, ver: st.s.ver };
}
/** What the Nest has learned for one company: lessons with their comparisons, and the latest jobs compared. */
export async function jlSummary(env: Env, co: Account) {
  const st = await loadStore(env);
  const rows = latestPerJob((await sbAll<{ id: number; body: JlRec }>(env, `library?kind=eq.jl&company=eq.${co}&select=id,body&order=id.asc`)).map((r) => r.body)).reverse();
  const lessons = st.s.lessons.filter((l) => l.company === co).map((l) => ({
    ...l, off: !!st.s.off[l.id],
    lines: rows.filter((r) => !r.weak && r.status === "compared").flatMap((r) => r.fields.filter((f) => COUNTED.includes(f.res) && groupKey(r.company, r.kind, f, r.ctx) === l.key).map((f) => cmpLine(r, f))).slice(0, 12),
  }));
  lessons.sort((a, b) => (a.status === "used" ? 0 : 1) - (b.status === "used" ? 0 : 1) || b.jobs - a.jobs);
  const count = (s: string) => rows.filter((r) => r.status === s).length;
  const jobs = rows.sort((a, b) => (b.doneAt ?? b.checkedAt).localeCompare(a.doneAt ?? a.checkedAt)).slice(0, 80).map((r) => ({
    job: r.jobNumber, client: r.client.trim().split(/\s+/).pop() ?? "", kind: r.kind, status: r.status, doneAt: r.doneAt ?? null, predFrom: r.predFrom ?? null, weak: !!r.weak, final: r.final,
    lines: r.fields.filter((f) => f.res !== "nodata").map((f) => cmpLine(r, f)),
  }));
  return { on: jlMode(env) === "on", builtAt: st.s.builtAt, ver: st.s.ver[co], counts: { compared: rows.filter((r) => r.status === "compared" && !r.weak).length, weak: rows.filter((r) => r.weak).length, settling: count("settling"), notDone: count("not done"), noPrediction: count("no prediction") }, lessons, jobs, min: MIN_JOBS, log: (st.s.log ?? []).slice(-5).reverse() };
}
