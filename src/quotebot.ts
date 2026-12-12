// Quote draft (Roheeni, 2026-12-11). Dunzo Gutters only, never Santa's Lights.
//
// When a new lead comes in (the web form, a lead the team adds in GoHighLevel, or a Quo call where Clark said "send pics"
// or "we'll get you a quote") and nobody has done anything about a quote within 5 minutes, the app gathers what it needs
// by text, the way Clark would, and then makes the quote as a DRAFT in Jobber. Clark checks it and sends it himself.
// Clark's rule (owner, 2026-12-11): photos only for repairs, replacements, installs, guards, damage and roofs. A plain clean
// needs no photos, just the questions. Solar: how many panels and how many stories.
// Every price comes from the price book (src/pricebook.ts), through priceCard and the report card's product lines. No model
// ever sets a price, and no customer text ever states one. Photos alone never trigger the draft: it keeps asking short
// questions until the price book has what it needs (owner, 2026-12-11), at most 5 asks, then drafts with what it has and
// tells Clark what is missing. Replacements, installs, repairs, guards, downspouts and fascia (owner, 2026-12-11: "once you
// have the photos, ask them all of the right questions"): after the photos, the crew facts too (whole house or part, where
// the trouble is, guards on now, roughly how many downspouts, colour, access, anything else), one question per text, at
// most 8 asks. Technical things (profile, size, footage, roof type) are read from the photos, never demanded, and the
// customer is never asked for the gutter length.
// Every quote it makes is a DRAFT that Kristina checks and sends herself (owner, 2026-12-11): nothing here sends a quote
// or moves one to awaiting response.
// QUOTE_BOT: off, preview (the default: works out what it would text and what the draft would be, writes it down, sends
// nothing and changes nothing), approve (texts wait on Approvals, drafts are made in Jobber) or live (texts send by
// themselves through the agents' sender, drafts are made in Jobber).
import { runAgent, type Turn } from "./agents";
import { plainPunctuation, replyProblems } from "./bot";
import { CONSULT, consultBlock, takeBooking, wantsConsult } from "./consult";
import { alertTeam } from "./convo";
import { sb } from "./db";
import { credsFor, getContact, ghlRaw, sendSms, upsertByPhone, type GhlContactFull } from "./ghl";
import { gql, listProducts, type JobberProduct } from "./jobber";
import type { JClient } from "./check";
import { BUSINESS_KNOWLEDGE } from "./knowledge";
import { livePlaybook, salesInsights } from "./library";
import { HOUSE_VOICE } from "./playbook";
import { PRICE_BOOK, priceCard, type PricedCard, type QuoteFacts } from "./pricebook";
import { productLines, spreadExtras, type QuoteLineIn } from "./cardquote";
import type { CardData, Recommendation } from "./reportcard";
import { normalizePhone } from "./safety";
import { voiceBlock } from "./voice";
import type { Account, Env } from "./types";

const E = (env: Env) => env as unknown as Record<string, string | undefined>;
const enc = encodeURIComponent;
const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;
const TEAM_SIGN = "The Dunzo Gutters team";
export const MAX_ASKS = 5;
/** The ask cap for replacements, installs, repairs, guards, downspouts and fascia, where the crew facts are asked too. */
export const MAX_ASKS_BIG = 8;
export const WAIT_MS = 5 * MIN;

// ---------- Modes ----------
export type QbMode = "off" | "preview" | "approve" | "live";
export const qbMode = (env: Env): QbMode => {
  const m = (E(env).QUOTE_BOT ?? "preview").trim();
  return m === "off" || m === "approve" || m === "live" ? m : "preview";
};
/** Does Quote draft text customers and write drafts in this mode? Pure. */
export const qbActs = (m: QbMode): boolean => m === "approve" || m === "live";

// ---------- The lead record ----------
export type QbStatus = "waiting" | "team" | "gathering" | "drafted" | "handed" | "stopped" | "skipped";
export const OPEN_STATUSES: QbStatus[] = ["waiting", "gathering"];
export type QbSource = "web" | "internal" | "call" | "text" | "lead";
export type Service = "cleaning" | "solar" | "guards" | "install" | "repair" | "downspouts" | "roof" | "fascia" | "pressure";
export const SERVICES: Service[] = ["cleaning", "solar", "guards", "install", "repair", "downspouts", "roof", "fascia", "pressure"];

export interface QbFacts {
  services?: Service[];
  street1?: string | null; city?: string | null; zip?: string | null;
  stories?: 1 | 2 | 3 | null;
  homeSqft?: number | null; roofSqft?: number | null; footprintSqft?: number | null;
  lf?: number | null;
  /** They do not know the gutter length. With photos in, the team measures it from them. */
  lfUnknown?: boolean;
  gutterSize?: 5 | 7 | null;
  lockOn?: boolean;
  /** Guards on the house now. */
  guardsOn?: "yes" | "no" | null;
  /** Downspouts on the house. */
  downspouts?: number | null;
  downspoutJob?: { kind: "replace" | "add" | "repair"; count: number | null } | null;
  downspoutSize?: "2x3" | "3x4" | null;
  trees?: boolean | null;
  clogging?: boolean | null;
  lastClean?: string | null;
  /** They asked for a thorough (deep, everything by hand) clean. Then the thorough line goes on ticked. */
  thorough?: boolean;
  extras?: string[];
  panels?: number | null;
  nests?: boolean;
  pressureAreas?: ("Driveway" | "Walkway" | "Patio" | "House")[];
  condition?: string | null;
  /** What the photos showed, in plain words, so the team knows which facts came from photos. */
  fromPhotos?: string | null;
  notes?: string | null;
  /** Crew facts on bigger work (owner, 2026-12-11), in their words. Whole house or part of it, which sides. */
  scope?: string | null;
  /** Where the leaks, sagging or damage are. */
  trouble?: string | null;
  /** The gutter colour they would like (or "match the trim"). */
  colour?: string | null;
  /** Getting in: gate code, locked side gate, dogs, parking. */
  access?: string | null;
  /** Anything else the crew should know. */
  crewNotes?: string | null;
  /** Read from the photos or said: gutter profile (K style or OG, fascia, half round) and roof type. Never asked for. */
  profile?: string | null;
  roofType?: string | null;
  /** The keys of the nice to know questions already asked, so none is asked twice. */
  askedKeys?: string[];
  /** How many times each must have (guards on, downspout count) has been asked, so one the customer does not know is
   * asked once more at most and then left for Clark. */
  askedRequired?: Record<string, number>;
}

export interface QbLog { at: string; what: string }
export interface QbText { at: string; segment: string; text: string; status: "would send" | "pending approval" | "approved" | "held" }
export interface QbLead {
  source: QbSource;
  contactId: string | null;
  phone: string | null;
  name: string;
  leadAt: string;
  status: QbStatus;
  facts: QbFacts;
  photos: string[];
  otherPhotos?: number;
  missing: string[];
  asks: number;
  log: QbLog[];
  texts?: QbText[];
  wouldSend?: string | null;
  quote?: { id: string; quoteNumber: string; jobberWebUri: string; total: number; options: number; lines: { name: string; qty: number; price: number; recommended: boolean }[]; preview?: boolean } | null;
  oppId?: string | null;
  callId?: string | null;
  callNote?: string | null;
  transcript?: string | null;
  lastAskAt?: string | null;
  lastInboundAt?: string | null;
  /** Their newest message, kept with lastInboundAt (from the qbin rows). */
  lastInboundBody?: string | null;
  lastStepAt?: string | null;
  draftDue?: boolean;
  errors?: { at: string; what: string; n: number }[];
  lastErrorAt?: string | null;
  /** Which mode the last step ran in. */
  ranAs?: QbMode;
  /** What Kristina was emailed (or, in preview, would have been), once per moment. */
  emails?: QbEmail[];
}
export type QbRow = { id: number; body: QbLead; created_at: string };

const nowIso = (now = Date.now()) => new Date(now).toISOString();
/** Adds a line to the lead's log, newest last, at most 40 kept. Pure. */
export function logIt(l: QbLead, what: string, now = Date.now()): QbLead {
  l.log = [...(l.log ?? []), { at: nowIso(now), what: what.slice(0, 400) }].slice(-40);
  return l;
}
/** Records an error, counting repeats of the same one instead of adding it again. Pure. */
export function errorIt(l: QbLead, what: string, now = Date.now()): QbLead {
  const errs = l.errors ?? [];
  const same = errs.find((e) => e.what === what.slice(0, 200));
  if (same) { same.n++; same.at = nowIso(now); } else errs.push({ at: nowIso(now), what: what.slice(0, 200), n: 1 });
  l.errors = errs.slice(-8);
  l.lastErrorAt = nowIso(now);
  return l;
}

// ---------- Status ----------
export type QbEvent = "actioned" | "asked" | "drafted" | "handoff" | "noreply" | "unsafe" | "notours";
/** Where a lead goes next. Done leads (team, drafted, handed, stopped, skipped) never move again. Pure. */
export function nextStatus(cur: QbStatus, ev: QbEvent): QbStatus {
  if (!OPEN_STATUSES.includes(cur)) return cur;
  switch (ev) {
    case "actioned": return "team";
    case "asked": return "gathering";
    case "drafted": return "drafted";
    case "handoff": return "handed";
    case "noreply": case "unsafe": return "stopped";
    case "notours": return "skipped";
  }
}
/** Does Quote draft have this lead, so the other agents stay out of it? Only when it actually texts (approve or live). Pure. */
export const qbOwns = (mode: QbMode, status: QbStatus | null | undefined): boolean => qbActs(mode) && !!status && OPEN_STATUSES.includes(status);

/** Was the lead already worked (texts, asks or a draft planned), in a mode that texts or in one that does not? Pure. */
const workedIn = (l: QbLead): boolean | null => (l.ranAs && ((l.texts?.length ?? 0) > 0 || (l.asks ?? 0) > 0 || !!l.draftDue || !!l.quote) ? qbActs(l.ranAs) : null);
/**
 * May a lead be stepped in this mode? A lead worked in preview has asks and "would send" texts the customer never got, so
 * it is never carried into approve or live (it is closed as skipped). A lead worked in approve or live is left alone by a
 * preview run. A lead nobody has worked yet is fine either way. Pure.
 */
export function qbMayStep(mode: QbMode, l: QbLead): boolean {
  const w = workedIn(l);
  return w === null || w === qbActs(mode);
}
/**
 * Does Quote draft answer this customer's message itself (so the usual answer is not written)? Only in approve or
 * live, only while it is gathering (a lead still waiting on its first text gets the usual answer), only for a lead it may
 * step, and not while it is backing off after an error. Pure.
 */
export function qbAnswers(mode: QbMode, l: QbLead, now = Date.now()): boolean {
  if (!qbActs(mode) || l.status !== "gathering" || !qbMayStep(mode, l)) return false;
  return now - (Date.parse(l.lastErrorAt ?? "") || 0) >= 15 * MIN;
}

/** Is this lead Quote draft's to take (so the photo agent must not ask for photos)? Dunzo, not promo, not the AI visualizer, approve or live. Pure. */
export function qbTakesLead(mode: QbMode, a: Account, tags: string[], promo: boolean): boolean {
  if (!qbActs(mode) || a !== "dunzo" || promo) return false;
  return !tags.map((t) => t.toLowerCase().replace(/-/g, " ").trim()).includes("ai visualizer");
}
/**
 * The morning photo reminder and Quote draft (approve or live, Dunzo): "skip" today while Quote draft is
 * gathering for the lead, "stop" for good once it has made the draft, null (remind as usual) otherwise, including leads
 * the team took over or that were handed to them. Pure.
 */
export function qbBlocksReminder(mode: QbMode, a: Account, status: QbStatus | null | undefined): "skip" | "stop" | null {
  if (!qbActs(mode) || a !== "dunzo" || !status) return null;
  if (OPEN_STATUSES.includes(status)) return "skip";
  return status === "drafted" ? "stop" : null;
}

// ---------- The 5 minute check ----------
export interface ActionedIn {
  leadAt: number;
  /** When each of the client's Jobber quotes was made (drafts too). */
  quotes: (string | null | undefined)[];
  /** Times of outbound texts, emails or calls to them in GoHighLevel from anyone other than the app's own agents. */
  outbound: number[];
  /** Times the team texted them from Quo. */
  quoOut: number[];
  /** The stage the lead is in now, by name, or null when there is no lead. */
  stage: string | null;
  /** The lead's own opportunity status (open, won, lost, abandoned), or null. */
  oppStatus?: string | null;
  /** Times of Quo calls with them since the lead (answered, 20 seconds or more), not the call that made the lead. */
  calls?: number[];
  /** When Jobber jobs and requests for them were made. */
  jobs?: (string | null | undefined)[];
  requests?: (string | null | undefined)[];
}
/** Has someone already done something about the quote? The reason, or null. Pure. */
export function actionedWhy(i: ActionedIn): string | null {
  const q = i.quotes.find((x) => (Date.parse(x ?? "") || 0) > i.leadAt);
  if (q) return "a quote was made in Jobber after the lead came in";
  if (i.outbound.some((t) => t > i.leadAt)) return "someone on the team has been in touch since the lead came in";
  if (i.quoOut.some((t) => t > i.leadAt)) return "the team has texted them from Quo";
  if ((i.calls ?? []).some((t) => t > i.leadAt)) return "the team has talked with them on the phone";
  if ((i.jobs ?? []).some((x) => (Date.parse(x ?? "") || 0) > i.leadAt)) return "a job was made in Jobber after the lead came in";
  // A web form can make a Jobber request at the same moment as the lead: only one made a couple of minutes later counts.
  if ((i.requests ?? []).some((x) => (Date.parse(x ?? "") || 0) > i.leadAt + 2 * MIN)) return "a request was made in Jobber after the lead came in";
  if (i.oppStatus && i.oppStatus !== "open") return `the lead was marked ${i.oppStatus}`;
  if (i.stage && !["new lead", "photos received"].includes(i.stage.trim().toLowerCase())) return `the lead has moved on to ${i.stage}`;
  return null;
}
/** The lead's own opportunity: the one it was found from, or (for a call) one in the pipeline made since the lead. Pure. */
export function leadOpp<T extends { id: string; pipelineId?: string; createdAt?: string }>(opps: T[], oppId: string | null | undefined, leadAt: number, pipeline: string): T | null {
  if (oppId) return opps.find((o) => o.id === oppId) ?? null;
  return opps.find((o) => o.pipelineId === pipeline && (Date.parse(o.createdAt ?? "") || 0) >= leadAt - 10 * MIN) ?? null;
}
/** Has the lead waited the full 5 minutes? Pure. */
export const fiveMinutesUp = (leadAt: string, now = Date.now()): boolean => now - (Date.parse(leadAt) || now) >= WAIT_MS;

// ---------- What it needs to know ----------
/** Photos are only needed for repairs, replacements, installs, guards, damage and roofs (Clark, 2026-12-11). Pure. */
export function photosNeeded(services: Service[] | undefined, condition?: string | null): boolean {
  const s = services ?? [];
  if (s.some((x) => ["repair", "install", "guards", "roof", "fascia"].includes(x))) return true;
  if (s.includes("downspouts")) return true;
  return /damag|broken|leak|sag|pull(ing)? away|fall(ing|en)? (off|down)|rot|bent|crack|hole|detach/i.test(condition ?? "");
}

/** The card and facts the price book prices, made from what the customer said. Pure. */
export function cardFromFacts(f: QbFacts): { card: CardData; facts: QuoteFacts; notes: string[] } {
  const s = new Set(f.services ?? []);
  const notes: string[] = [];
  const recs: Recommendation[] = [];
  const gut: string[] = [];
  if (s.has("cleaning")) gut.push("Clean");
  if (s.has("guards")) gut.push("Guards");
  if (s.has("install")) gut.push("Replace");
  if (s.has("repair")) gut.push("Repair");
  // Only words the code writes go in "why": the price book reads it (7" gutters, lock on guards).
  const gwhy = [f.gutterSize === 7 ? '7" gutters' : "", f.lockOn ? "lock on guards" : ""].filter(Boolean).join(", ");
  if (gut.length) recs.push({ area: "Gutters", actions: gut, feet: f.lf ?? null, count: null, why: gwhy || null });
  const dact: string[] = [], dwhy: string[] = [];
  const job = f.downspoutJob;
  if (s.has("downspouts") || job) {
    const kind = job?.kind ?? "replace";
    if (kind === "repair") dact.push("Repair");
    else { dact.push(kind === "add" ? "Add new" : "Replace"); if (job?.count) dwhy.push(`${kind === "add" ? "add" : "replace"} ${job.count}`); }
  }
  // Downspout filters, offered as an option when trees or clogging came up and we know how many downspouts there are.
  const filters = filterCount(f);
  if (filters) { dact.push("Filters"); dwhy.push(`${filters} filters`); }
  // The count is the replacements or new ones when that is the job (never the filter count, which would price every
  // downspout as a replacement); only filters alone take the filter count.
  const dcount = s.has("downspouts") || job ? (job?.kind === "repair" ? null : job?.count ?? null) : (filters || null);
  if (dact.length) { if (f.downspoutSize === "3x4") dwhy.push("3x4"); recs.push({ area: "Downspouts", actions: dact, feet: null, count: dcount, why: dwhy.join(", ") || null }); }
  if (s.has("roof")) recs.push({ area: "Roof Cleaning", actions: ["Full roof"], feet: null, count: null, why: /moss/i.test(f.condition ?? "") ? "moss" : null });
  if (s.has("solar")) recs.push({ area: "Solar Panels", actions: ["Clean", ...(f.nests ? ["Remove nests"] : [])], feet: null, count: f.panels ?? null, why: null });
  if (s.has("fascia")) recs.push({ area: "Wood Fascia", actions: ["Repair"], feet: null, count: null, why: null });
  if (s.has("pressure")) {
    const areas = f.pressureAreas?.length ? f.pressureAreas : ["Driveway" as const];
    if (!f.pressureAreas?.length) notes.push("Pressure washing: which areas was not said, Driveway is on the draft.");
    recs.push({ area: "Pressure Washing", actions: areas, feet: null, count: null, why: null });
  }
  let stories: 1 | 2 | null = f.stories === 1 || f.stories === 2 ? f.stories : null;
  let complexAccess = false;
  if (f.stories === 3) { stories = 2; complexAccess = true; notes.push("Three stories: priced as two story plus the 30% complex access. Clark to check."); }
  let roofSqft = f.roofSqft ?? null;
  if (!roofSqft && f.footprintSqft && s.has("roof")) { roofSqft = f.footprintSqft; notes.push("Roof size taken as the home footprint they gave. Clark to check."); }
  const card: CardData = { date: null, tech: null, servicedToday: [], bucketsRemoved: null, grades: {}, nextVisit: null, recommendations: recs, photoOfBothSidesTaken: null, unclear: [], home: { stories, homeSqft: f.homeSqft ?? null, roofSqft } };
  return { card, facts: { stories, homeSqft: f.homeSqft ?? null, roofSqft, walkable: null, complexAccess, recurring: false }, notes };
}
/**
 * No gutter guards on the house now and none being fitted: downspout filters go on every quote by default, one per
 * downspout (owner, 2026-12-11: "$60 a pop", sell as many as possible). Pure.
 */
export function filtersByDefault(f: QbFacts): boolean {
  const s = f.services ?? [];
  return f.guardsOn === "no" && s.includes("cleaning") && !s.includes("guards");
}
/** Is whether guards are on a must have? Any cleaning lead, unless they are buying guards or new gutters. Pure. */
export const guardsQuestion = (f: QbFacts): boolean => { const s = f.services ?? []; return s.includes("cleaning") && !s.includes("guards") && !s.includes("install"); };
/**
 * How many downspout filters to offer, 0 for none. No guards on: one per downspout, whatever was said about trees.
 * Otherwise (guards on, or not known): one per downspout only when trees or clogging came up. Pure.
 */
export function filterCount(f: QbFacts): number {
  if (!f.downspouts || f.downspouts < 1 || f.downspouts > 40) return 0;
  if (filtersByDefault(f)) return f.downspouts;
  if (!(f.trees || f.clogging)) return 0;
  return (f.services ?? []).some((x) => x === "cleaning" || x === "guards" || x === "install") ? f.downspouts : 0;
}

export type NeedKey = "service" | "address" | "photos" | "stories" | "homeSqft" | "lf" | "gutterSize" | "downspouts" | "downspoutReplace" | "roofSqft" | "panels" | "fascia" | "guardsOn" | "trees" | "lastClean"
  | "scope" | "trouble" | "colour" | "access" | "crewNotes";
/** Plain questions for each thing still needed, for the writer. */
export const QUESTION: Record<NeedKey, string> = {
  service: "what they need done (a clean, a repair, guards, new gutters, solar panels and so on)",
  address: "the address of the home, with the zip code",
  photos: "a few photos: each side of the house and close ups of the problem areas",
  stories: "how many stories the home is",
  homeSqft: "roughly how many square feet the home is",
  // Never asked of the customer (owner, 2026-12-11): the team measures it from the photos. Kept for the notes.
  lf: "the gutter length (the team measures it from the photos)",
  gutterSize: "whether they have a preference for 5 inch or 7 inch gutters, saying plainly it is no worries if they are not sure because we can tell from their photos",
  downspouts: "how many downspouts there are",
  downspoutReplace: "how many downspouts need replacing",
  roofSqft: "roughly how big the roof is in square feet (or the home's footprint)",
  panels: "how many solar panels there are",
  fascia: "how much fascia board is damaged",
  guardsOn: "whether there are gutter guards on now",
  trees: "whether there are trees over or near the roof",
  lastClean: "when the gutters were last cleaned",
  scope: "whether it is the whole house or just part of it, and which sides",
  trouble: "where the leaks, sagging or damage are",
  colour: "what colour gutters they would like, or whether to match the trim (no worries if they are not sure yet)",
  access: "anything about getting in: a gate code, a locked side gate, dogs in the yard",
  crewNotes: "anything else the crew should know before they come",
};
/** Technical things read from the photos: if asked at all, the question says it is fine not to know. */
export const TECH_KEYS: NeedKey[] = ["gutterSize"];
/**
 * Replacements, installs, repairs, guards, downspouts and fascia: the bigger work where, after the photos, the crew facts
 * are asked too, one question per text, up to MAX_ASKS_BIG asks (owner, 2026-12-11). Cleans, solar, roof and pressure
 * washing keep their own flow. Pure.
 */
export function bigWork(f: Pick<QbFacts, "services">): boolean {
  return (f.services ?? []).some((x) => ["install", "repair", "guards", "downspouts", "fascia"].includes(x));
}
/** How many asks this lead may get. Pure. */
export const maxAsks = (f: Pick<QbFacts, "services">): number => (bigWork(f) ? MAX_ASKS_BIG : MAX_ASKS);
/** Which fact a price book need is about. Pure. */
export function needKey(need: string): NeedKey | null {
  if (/stories/i.test(need)) return "stories";
  if (/home square footage/i.test(need)) return "homeSqft";
  if (/gutter length/i.test(need)) return "lf";
  if (/downspouts to replace/i.test(need)) return "downspoutReplace";
  if (/downspout filters/i.test(need)) return "downspouts";
  if (/roof square footage/i.test(need)) return "roofSqft";
  if (/solar panels/i.test(need)) return "panels";
  if (/fascia/i.test(need)) return "fascia";
  return null;
}

export interface Needed { required: NeedKey[]; helpful: NeedKey[]; clark: string[]; priced: PricedCard | null; gaveUp?: NeedKey[] }
/** The must haves on a clean that are asked twice at most (the first ask and one more), then left for Clark. */
export const ASK_TWICE: NeedKey[] = ["guardsOn", "downspouts", "photos"];
/**
 * What is still needed before the quote can be priced: the price book's needs (priceCard), plus the service, the address,
 * and photos only for repairs, replacements, installs, guards, damage and roofs. Then the nice to know questions Clark asks
 * on a clean (guards on, trees, last clean), each asked once. clark: what the team prices or measures, not the customer. Pure.
 */
export function stillNeeded(f: QbFacts, photos: number): Needed {
  const s = f.services ?? [];
  const required: NeedKey[] = [], helpful: NeedKey[] = [], clark: string[] = [];
  if (!s.length) return { required: ["service", ...(f.street1 && f.zip ? [] : ["address" as const])], helpful: [], clark, priced: null };
  const { card, facts } = cardFromFacts(f);
  const priced = priceCard(card, facts);
  if (!(f.street1 && f.zip)) required.push("address");
  if (photosNeeded(s, f.condition) && photos === 0) required.push("photos");
  for (const n of priced.needs) {
    const k = needKey(n);
    if (k === "fascia") { clark.push("Wood fascia length: Clark to measure and price."); continue; }
    // The customer is never asked for the gutter length (owner, 2026-12-11): the team measures it from the photos, so
    // photos are asked for instead, and once they are in (or were asked twice) the length is Clark's.
    if (k === "lf") {
      if (f.lf) continue;
      if (photos > 0) clark.push("Gutter length: measure it from the photos.");
      else if (!required.includes("photos")) required.push("photos");
      continue;
    }
    if (k && !required.includes(k)) required.push(k);
  }
  // Gutter size, profile and roof type are read from the photos, never demanded (owner, 2026-12-11).
  if (s.includes("install") && !f.gutterSize) clark.push("Gutter size (5 or 7 inch): not said, read it from the photos.");
  if (s.includes("install") && !f.profile) clark.push("Gutter profile (K style or fascia): not said, read it from the photos.");
  // Must haves on a clean (owner, 2026-12-11): whether guards are on, and with none on, the downspout count, because a
  // filter goes on for each downspout. Asked together (guards first) while it is not known whether guards are on, so
  // one ask covers both; a "yes, guards" drops the count again.
  if (guardsQuestion(f)) {
    if (f.guardsOn == null && !required.includes("guardsOn")) required.push("guardsOn");
    if (f.guardsOn !== "yes" && !f.downspouts && !required.includes("downspouts")) required.push("downspouts");
  }
  // Asked twice and still not known (many people do not know their downspout count): left for Clark, never asked again.
  const gaveUp = ASK_TWICE.filter((k) => required.includes(k) && (f.askedRequired?.[k] ?? 0) >= 2);
  for (const k of gaveUp) {
    required.splice(required.indexOf(k), 1);
    if (k === "photos") { clark.push(`No photos came after two asks: Clark to see the job${priced.needs.some((n) => needKey(n) === "lf") && !f.lf ? " and measure the gutter length" : ""} (a quick video call with him, or the photos when they come).`); continue; }
    clark.push(k === "guardsOn" ? `Whether guards are on now: asked twice, they did not say. Check the photos; with none on, one $${PRICE_BOOK.filter} filter per downspout goes on.` : "Number of downspouts: asked twice, they did not say. Count them from the photos or on site for the filters.");
  }
  for (const m of priced.management) clark.push(m + " Clark to price.");
  const asked = new Set(f.askedKeys ?? []);
  if (s.includes("cleaning")) {
    if (f.guardsOn == null && !guardsQuestion(f) && !asked.has("guardsOn")) helpful.push("guardsOn");
    if (f.trees == null && !asked.has("trees")) helpful.push("trees");
    if (!f.lastClean && !asked.has("lastClean")) helpful.push("lastClean");
    if ((f.trees || f.clogging) && !f.downspouts && !asked.has("downspouts") && !required.includes("downspouts")) helpful.push("downspouts");
  }
  // Bigger work: after the photos and the price needs, every crew fact that adds something to the quote or Sam's
  // material checklist, each asked once, in the order Clark would ask it (owner, 2026-12-11).
  if (bigWork(f)) {
    const add = (k: NeedKey, when: boolean) => { if (when && !asked.has(k) && !required.includes(k) && !helpful.includes(k)) helpful.push(k); };
    const replaceOrGuards = s.includes("install") || s.includes("guards");
    const fixing = s.includes("repair") || s.includes("downspouts") || s.includes("fascia");
    add("scope", replaceOrGuards && !f.scope);
    add("trouble", fixing && !f.trouble && !f.condition);
    add("stories", !f.stories);
    add("guardsOn", f.guardsOn == null);
    add("downspouts", (replaceOrGuards || s.includes("downspouts")) && !f.downspouts && !f.downspoutJob?.count);
    add("colour", (s.includes("install") || s.includes("downspouts")) && !f.colour);
    add("gutterSize", s.includes("install") && !f.gutterSize);
    add("access", !f.access);
    add("crewNotes", !f.crewNotes);
  }
  return { required, helpful, clark, priced, gaveUp };
}

export type Next = "ask" | "video" | "draft" | "handoff" | "wait";
export interface DecideIn { required: NeedKey[]; helpful: NeedKey[]; asks: number; wantsCall: boolean; wantsInPerson: boolean; upset: boolean; notInterested: boolean; outside: boolean; videoOffered: boolean; /** The ask cap (maxAsks), MAX_ASKS when not given. */ max?: number }
/**
 * The next move. A person if they are upset, out of the area, or want someone to come out in person (never offered, only
 * handed over). A video call with Clark when they ask for one, or when the only thing left is the gutter length and they
 * do not know it and have sent no photos. Draft once the price book has everything (and the nice to knows are asked),
 * or after 5 asks. Photos alone never draft: the price needs come first. Pure.
 */
export function decideNext(i: DecideIn, lfUnknown = false): Next {
  if (i.notInterested) return "handoff";
  if (i.upset || i.outside || i.wantsInPerson) return "handoff";
  const max = i.max ?? MAX_ASKS;
  if (!i.required.length && !i.helpful.length) return "draft";
  if (i.asks >= max) return i.required.includes("service") || i.required.includes("address") ? "handoff" : "draft";
  // The video call is offered once. After that the questions carry on (they may book it or answer by text).
  if (i.wantsCall && !i.videoOffered) return "video";
  if (lfUnknown && i.required.length === 1 && i.required[0] === "lf" && !i.videoOffered) return "video";
  if (!i.required.length && i.helpful.length && i.asks >= max - 1 && max === MAX_ASKS) return "draft";
  return "ask";
}
/** The one or two things to ask about this time: required ones first, then the nice to knows. Pure. */
export function nextAsk(n: { required: NeedKey[]; helpful: NeedKey[] }, one = false): NeedKey[] {
  // Bigger work: one question per text (owner, 2026-12-11), required first (photos before the questions they inform).
  if (one) return [...n.required, ...n.helpful].slice(0, 1);
  if (n.required.length) {
    const r = n.required.slice(0, 2);
    // Photos go on their own, or with the address: a question and a photo ask together read as a list.
    if (r[0] === "photos" || r[1] === "photos") return r.includes("address") ? ["address", "photos"] : r[0] === "photos" ? ["photos"] : [r[0]];
    return r;
  }
  return n.helpful.slice(0, 2);
}

// ---------- The draft ----------
/**
 * The title, short and vague in Clark's style ("Gutter cleaning"). The customer reads it, so no stories, sizes or other
 * measurements (owner, 2026-12-11: "as vague as possible"). Pure.
 */
export function quoteTitle(f: QbFacts): string {
  const s = f.services ?? [];
  if (s.includes("install")) return "Gutter installation";
  if (s.includes("guards")) return "Gutter guards";
  if (s.includes("repair")) return "Gutter repair";
  if (s.includes("cleaning")) return "Gutter cleaning";
  if (s.includes("roof")) return "Roof soft wash";
  if (s.includes("solar")) return "Solar panel cleaning";
  if (s.includes("downspouts")) return "Downspout work";
  if (s.includes("pressure")) return "Pressure washing";
  if (s.includes("fascia")) return "Fascia repair";
  return "Quote";
}
/** 50% deposit for a new client, none for a client with jobs in Jobber already (Clark's way). Pure. */
export const depositRate = (pastJobs: number): number => (pastJobs > 0 ? 0 : 50);

const tidy = (s: string) => s.replace(/\s*[\u2013\u2014]\s*/g, ", ").replace(/(\w)-(\w)/g, "$1 $2").replace(/\s+/g, " ").trim();
/** tidy for a description: the same, but the line breaks are kept. */
const tidyLines = (s: string) => s.split("\n").map(tidy).filter(Boolean).join("\n");

// ---------- Vague quotes (owner, 2026-12-11) ----------
// "You do not put the square footage in, you do not put how many solar panels ... We need to be as vague as possible ...
// just put the price ... otherwise they go and compare quotes." Every number stays internal (the pinned note, Kristina's
// email, the Clark list). The product size the customer buys (5" or 7" gutters, a 2x3 downspout) is the product, not a
// measurement of their home, so it stays.
const MEASURE: RegExp[] = [
  // A line that is only a quantity: "Quantity 150.", "150 LF.", "1800 sq ft.", "20 panel.", "6 each."
  /^\s*quantity\s*[\d.,]+\.?\s*$/gim,
  /^\s*[\d.,]+\s*(lf|ft|feet|sq\.?\s*ft|panels?|each)\.?\s*$/gim,
  // Feet and square feet, with "about", "approx" or a "+ 20" in front or after.
  /,?\s*\b(about|approx(imately)?|around|roughly|~)?\s*\d[\d,]*(\.\d+)?\s*(\+\s*\d+\s*)?(linear\s+)?(lf|l\.f\.|ft|feet|foot|sq\.?\s*ft\.?|sqft|square\s+f(ee|oo)t)\b\.?(\s*\+\s*\d+\b)?/gi,
  // Stories: "1 story", "two story home", "single story".
  /,?\s*\b(\d+|one|two|three|single|double)[\s]*(story|stories|storey|storeys)\b(\s+(home|house))?/gi,
  // Counts of panels, downspouts, filters and parts.
  /,?\s*\b\d+\s*(solar\s+)?(panels?|downspouts?|filters?|elbows?|miters?|mitres?|end\s*caps?|hangers?|outlets?|gutters?)\b/gi,
  // "x5" on its own, and "3 free (buy 10 get 1 free)".
  /(^|\s)x\s?\d+\b/gi,
  /,?\s*\d+\s+free(\s*\(buy 10 get 1 free\))?/gi,
];
/** Takes every measurement out of words the customer reads (title, line names, descriptions). Pure. */
export function vagueText(text: string): string {
  let t = text ?? "";
  for (const re of MEASURE) t = t.replace(re, (m, a) => (typeof a === "string" && /^\s$/.test(a) ? " " : ""));
  return t.split("\n").map((x) => x.replace(/\s+,/g, ",").replace(/,\s*,+/g, ",").replace(/^[\s,.;:]+/, "").replace(/[\s,;:]+$/, "").replace(/\s{2,}/g, " ").replace(/\(\s*\)/g, "").trim()).filter((x) => x && x !== ".").join("\n");
}
/** Words the customer reads that still hold a measurement, for the tests and a last check. Pure. */
export function measureProblems(text: string): string[] {
  const t = text ?? "";
  const out: string[] = [];
  if (/\d[\d,]*\s*(lf|ft|feet|foot|sq\.?\s*ft|sqft|square\s+feet)\b/i.test(t)) out.push("feet or square feet");
  if (/\b(\d+|one|two|three|single)\s*(story|stories|storey)\b/i.test(t)) out.push("stories");
  if (/\b\d+\s*(solar\s+)?(panels?|downspouts?|filters?)\b/i.test(t)) out.push("a count");
  if (/^\s*quantity\s*\d/im.test(t)) out.push("a quantity");
  return out;
}
/** Lines whose quantity is the price (filters, downspouts: "x 5" at the unit price). Everything else is one price. */
const KEEP_QTY = /filter|downspout/i;
/**
 * Makes a draft line safe for the customer: no measurements in the words, and a per foot, per square foot or per panel
 * line becomes one price (a quantity of 150 at $13 tells them the footage). Pure.
 */
export function vagueLine(l: QuoteLineIn): QuoteLineIn {
  const one = l.quantity !== 1 && !KEEP_QTY.test(l.name);
  return {
    ...l,
    name: l.productOrServiceId ? vagueText(l.name) || l.name : tidy(vagueText(l.name)) || tidy(l.name),
    description: tidyLines(vagueText(l.description)),
    ...(one ? { quantity: 1, unitPrice: cents(l.quantity * l.unitPrice) } : {}),
  };
}
/** A short, vague line name for work the price book and the Jobber list do not cover, in Clark's style ("Bird proofing"). Pure. */
export function ownLineName(what: string): string {
  // Our own words, so no number of any kind stays in them ("bird proofing on 3 vents" is "Bird proofing on vents").
  const t = tidy(vagueText(what).replace(/\b\d[\d,.]*\b\s*/g, "")).replace(/[.!?,;:]+$/, "").slice(0, 40).trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "";
}
const cents = (n: number) => Math.round(n * 100) / 100;
const MAINT = ["Gutter cleaning", "Roof care", "Solar panels"];
/** The product to use for a $0 "Clark to price" line, for a need the customer could not answer. */
const CLARK_PRODUCT: Partial<Record<NeedKey, (f: QbFacts) => string | null>> = {
  downspouts: (f) => (filtersByDefault(f) ? "Downspout Filter" : null),
  lf: (f) => (f.services ?? []).includes("install") ? (f.gutterSize === 7 ? '7" Seamless Gutter Replacement' : '5" Seamless Gutter Replacement') : (f.services ?? []).includes("guards") ? (f.lockOn ? "Gutter Guard - Heavy-Duty Lock-On" : "Gutter Guard - LeafBlaster Pro Micro-Mesh") : null,
  downspoutReplace: (f) => (f.downspoutSize === "3x4" ? "3x4 Square Downspout" : "2x3 Square Downspout"),
};

export interface DraftPlan { title: string; lines: QuoteLineIn[]; total: number; options: number; deposit: number; clark: string[]; notes: string[]; missing: string[]; priced: string[];
  /** What past jobs taught us (src/joblearn.ts quoteHints), for the team only. Never changes a price. */
  learned?: string[];
  /** What similar finished jobs really had (src/similar.ts simHints), for the team only: never in the facts, the asks, the
   * lines or a price, never to the customer. */
  similar?: string[] }
/** How the price book priced it, with every number, for the team only (the pinned note and Kristina's email). Pure. */
export function pricedLines(p: PricedCard): string[] {
  const m = (n: number) => "$" + (Math.round(n * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
  return p.groups.flatMap((g) => g.lines.map((l) => `${g.group}: ${l.item}${l.unit ? `, ${l.qty} ${l.unit} at ${m(l.rate)}` : ""} = ${m(l.amount)}`));
}
/**
 * The draft quote: priced from the price book through priceCard, mapped onto the Jobber products exactly as the report card
 * drafts are. Every line optional, the work they asked for ticked as recommended. Downspout filters: ticked, one per
 * downspout, whenever there are no guards on (owner, 2026-12-11); otherwise an unticked option when trees or clogging came
 * up. A cleaning gets the thorough hand clean as an unticked option at +$200 (ticked only when they asked for it). What the
 * price book cannot price goes on at $0 for Clark, in short vague words. Nothing the customer reads holds a measurement
 * (vagueLine); the numbers are in priced and the team note. Pure.
 */
/** "$70 per downspout" and the like in a product's words. */
const FILTER_PRICE = /\$\s?(\d+)(?:\.\d{2})?\s*(?:per|a|each|\/)\s*downspout/gi;
/** Does a product's own description show a filter price other than the price book's? Pure. */
export const staleFilterPrice = (d: string | null | undefined) => [...(d ?? "").matchAll(FILTER_PRICE)].some((m) => Number(m[1]) !== PRICE_BOOK.filter);
const EXTRA_STOP = ["gutter", "clean", "cleaning", "please", "also", "with", "from", "that", "this", "want", "need", "some", "their", "they", "have", "would", "like", "just", "were", "there"];
/** The main words of something asked for or a line's name: four letters or more, plurals made single. Pure. */
export const extraWords = (x: string) => x.toLowerCase().split(/[^a-z]+/).map((w) => (w.length > 4 ? w.replace(/s$/, "") : w)).filter((w) => w.length >= 4 && !EXTRA_STOP.includes(w));
/**
 * A line's words with the filter price set to the price book's ($60, owner 2026-12-11), and, when the filters are ticked
 * on the quote, the lines selling them as an optional add on taken out. Pure.
 */
export function filterWords(desc: string, filterTicked: boolean): string {
  let t = (desc ?? "").replace(FILTER_PRICE, `$${PRICE_BOOK.filter} per downspout`);
  if (filterTicked) t = t.split("\n").filter((x) => !/ask about our downspout filters|optional add.?on[^\n]*filter/i.test(x)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return t;
}
export function buildDraft(f: QbFacts, products: { id: string; name: string; description: string | null }[], o: { pastJobs: number; photos: number; learned?: string[] }): DraftPlan {
  const { card, facts, notes } = cardFromFacts(f);
  const priced = priceCard(card, facts);
  const built = productLines(priced, card, products);
  const asked = new Set(f.services ?? []);
  // By the line's name only: the cleaning product's own description talks about filters too.
  const isFilter = (l: QuoteLineIn) => /filter/i.test(l.name);
  const noGuards = filtersByDefault(f);
  let lines = spreadExtras(built.lines, priced).map((l) => ({ ...l, recommended: !(isFilter(l) && !asked.has("downspouts") && !noGuards) }));
  const need = stillNeeded(f, o.photos);
  const clark = [...need.clark];
  // Anything the customer could not tell us that has a product: on at $0 for Clark to price, named in the note.
  const find = (n: string) => products.find((p) => p.name.trim().toLowerCase() === n.trim().toLowerCase());
  // Every price book need counts, also one handed to Clark (a length they do not know, measured from the photos), so the
  // work they asked for is always on the draft.
  const keys = [...new Set([...need.required, ...(need.gaveUp ?? []), ...priced.needs.map(needKey).filter((k): k is NeedKey => !!k)])];
  for (const k of keys) {
    const pn = CLARK_PRODUCT[k]?.(f);
    const p = pn ? find(pn) : undefined;
    if (p && !lines.some((l) => l.productOrServiceId === p.id)) {
      // The customer reads the line, so it carries the product's own words only; why it is $0 goes to Clark.
      lines.push({ name: p.name, description: p.description ?? "", quantity: 1, unitPrice: 0, saveToProductsAndServices: false, optional: true, recommended: true, productOrServiceId: p.id });
      if (k === "downspouts") clark.push(`Downspout Filter: on at $0. No guards on, so one filter per downspout at $${PRICE_BOOK.filter} each, but the number of downspouts is not known. Set the quantity and price.`);
      else if (need.required.includes(k)) clark.push(`${p.name}: on at $0, ${QUESTION[k].split(" (")[0]} not known.`);
    }
  }
  // Work the price book does not cover and the Jobber list has no product for (solar nests): a plain $0 line.
  if (priced.management.some((m) => /nest/i.test(m)) && !lines.some((l) => /nest/i.test(l.name))) lines.push({ name: "Solar nest removal", description: "Nests cleared out from under the solar panels.", quantity: 1, unitPrice: 0, saveToProductsAndServices: false, optional: true, recommended: true });
  // Thorough hand clean (owner, 2026-12-11): the standard clean is in the cleaning price; thorough is about $200 more.
  const cleaned = priced.groups.some((g) => g.group === "Gutter cleaning" && g.subtotal > 0);
  const wantsThorough = !!f.thorough || (f.extras ?? []).some((e) => /thorough|deep\s*clean|by hand/i.test(e));
  if (cleaned) lines.push({ name: "Thorough hand clean", description: "An upgrade on the standard clean, which is already in the cleaning price. A slower, more detailed clean with every run cleared out fully by hand from end to end, not just the ends and the middle.", quantity: 1, unitPrice: PRICE_BOOK.thoroughClean, saveToProductsAndServices: false, optional: true, recommended: wantsThorough });
  // Repairs or anything else they asked for that nothing above covers: our own short, vague line at $0 for Clark to price.
  // Covered only when one line's NAME holds every main word of what they asked for (never its description, and never
  // with no words left), so "downspout extension" is not taken for the "Downspout Filter" line and "roof wash" is not lost.
  const covered = (e: string) => {
    if (/thorough|deep\s*clean|by hand/i.test(e)) return true;
    if (/filter/i.test(e) && lines.some(isFilter)) return true;
    const w = extraWords(e);
    return w.length > 0 && lines.some((l) => { const have = new Set(extraWords(l.name)); return w.every((x) => have.has(x)); });
  };
  for (const e of f.extras ?? []) {
    const name = ownLineName(e);
    if (!name) { clark.push(`They also asked for: ${e}. Not on the quote, Clark to check.`); continue; }
    if (covered(e) || lines.some((l) => l.name.toLowerCase() === name.toLowerCase())) {
      // Nothing they asked for is lost: a match is named for Clark too.
      if (!/thorough|deep\s*clean|by hand/i.test(e)) clark.push(`They also asked for: ${e} (taken as covered by a line on the quote, Clark to check).`);
      continue;
    }
    lines.push({ name, description: "", quantity: 1, unitPrice: 0, saveToProductsAndServices: false, optional: true, recommended: true });
    clark.push(`${name}: they asked for it and the price book does not cover it, on at $0 (they said "${e}"). Clark to price.`);
  }
  if (cleaned && wantsThorough) clark.push(`Thorough hand clean: they asked for it, ticked at $${PRICE_BOOK.thoroughClean} on top of the standard clean.`);
  if (noGuards && f.downspouts) clark.push(`Downspout filters: no guards on, so ${filterCount(f)} (one per downspout) are on the quote, ticked.`);
  // The maintenance plan, priced by the price book (recurring), as an option in place of the one time visit.
  const plan = priceCard(card, { ...facts, recurring: true });
  const oneTime = priced.groups.filter((g) => MAINT.includes(g.group)).reduce((t, g) => t + g.subtotal, 0);
  const planned = plan.groups.filter((g) => MAINT.includes(g.group)).reduce((t, g) => t + g.subtotal, 0);
  if (oneTime > 0 && planned > 0 && planned < oneTime) lines.push({ name: "Maintenance plan", description: tidy(`The same ${MAINT.filter((g) => plan.groups.some((x) => x.group === g)).map((g) => g.toLowerCase()).join(" and ")} on a yearly maintenance plan, 10% off each visit. Pick this in place of the one time visit.`), quantity: 1, unitPrice: cents(planned), saveToProductsAndServices: false, optional: true, recommended: false });
  // The filter price the customer reads is the price book's, and a ticked filter line is not "optional" in another line's words.
  const filterTicked = lines.some((l) => isFilter(l) && l.recommended);
  lines = lines.map((l) => ({ ...l, description: filterWords(l.description, filterTicked) }));
  const used = new Set(lines.map((l) => l.productOrServiceId).filter(Boolean));
  const stale = products.filter((p) => used.has(p.id) && staleFilterPrice(p.description));
  const filterCost = (products.find((p) => p.name.trim().toLowerCase() === "downspout filter") as { defaultUnitCost?: number } | undefined)?.defaultUnitCost;
  const badCost = filterCost != null && filterCost !== PRICE_BOOK.filter && lines.some(isFilter);
  if (stale.length || badCost) {
    const where = [...stale.map((p) => `the "${p.name}" description`), ...(badCost ? [`the Downspout Filter default of $${filterCost}`] : [])].join(", ");
    clark.push(`Jobber products list: the filter price there is not $${PRICE_BOOK.filter} (${where}). This quote shows $${PRICE_BOOK.filter}; please update the products in Jobber.`);
  }
  lines = lines.map((l) => vagueLine({ ...l, name: l.productOrServiceId ? l.name : tidy(l.name), description: tidyLines(l.description) }));
  const sum = (ls: QuoteLineIn[]) => cents(ls.reduce((t, l) => t + l.quantity * l.unitPrice, 0));
  const missing = need.required.map((k) => QUESTION[k].split(" (")[0]);
  return { title: vagueText(quoteTitle(f)) || "Quote", lines, total: sum(lines.filter((l) => l.recommended)), options: sum(lines.filter((l) => !l.recommended)), deposit: depositRate(o.pastJobs), clark: [...clark, ...built.unmatched.map((u) => "Not on the Jobber list: " + u), ...priced.notes], notes, missing, priced: pricedLines(priced), learned: (o.learned ?? []).slice(0, 3) };
}
/** The attributes for Jobber's quoteCreate. Always a draft: nothing here ever marks it sent. Pure. */
export function quoteAttributes(clientId: string, propertyId: string, d: DraftPlan, note: string, photos: string[]): Record<string, unknown> {
  return {
    clientId, propertyId, title: d.title, lineItems: d.lines,
    ...(d.deposit ? { deposit: { rate: d.deposit, type: "Percent" } } : {}),
    allowClientHubCreditCardPayments: true, allowClientHubAchPayments: true,
    notes: [{ message: note, pinned: true, ...(photos.length ? { attachments: photos.slice(0, 10).map((url) => ({ url })) } : {}) }],
  };
}
/** The pinned note for the team. Internal. Pure. */
export function teamNote(l: QbLead, d: DraftPlan, said: string[]): string {
  const f = l.facts;
  const facts = [
    f.services?.length ? `Service: ${f.services.join(", ")}` : "", f.street1 ? `Address: ${[f.street1, f.city, f.zip].filter(Boolean).join(", ")}` : "",
    f.stories ? `Stories: ${f.stories}` : "", f.homeSqft ? `Home: ${f.homeSqft} sq ft` : "", f.roofSqft ? `Roof: ${f.roofSqft} sq ft` : "", f.lf ? `Gutters: ${f.lf} ft` : "",
    f.gutterSize ? `Size: ${f.gutterSize} inch` : "", f.guardsOn ? `Guards on now: ${f.guardsOn}` : "", f.downspouts ? `Downspouts: ${f.downspouts}` : "",
    f.trees != null ? `Trees: ${f.trees ? "yes" : "no"}` : "", f.lastClean ? `Last cleaned: ${f.lastClean}` : "", f.panels ? `Solar panels: ${f.panels}` : "",
    f.extras?.length ? `Extras: ${f.extras.join(", ")}` : "", f.condition ? `What is going on: ${f.condition}` : "", f.fromPhotos ? `From the photos: ${f.fromPhotos}` : "",
    f.scope ? `Scope: ${f.scope}` : "", f.trouble ? `Where the trouble is: ${f.trouble}` : "", f.colour ? `Colour: ${f.colour}` : "",
    f.profile ? `Profile: ${f.profile}` : "", f.roofType ? `Roof: ${f.roofType}` : "", f.access ? `Access: ${f.access}` : "", f.crewNotes ? `For the crew: ${f.crewNotes}` : "",
  ].filter(Boolean);
  return [
    "Made by Quote draft in The Nest app. Nothing has been sent to the customer: check it and send it from Jobber.",
    `Source: ${({ web: "web form", internal: "the team's lead form", call: "a phone call", text: "a text", lead: "a new lead" } as Record<string, string>)[l.source] ?? l.source}, ${new Date(l.leadAt).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} Pacific.`,
    said.length ? "What they said:\n" + said.map((x) => "- " + x).join("\n") : "",
    facts.length ? "Facts:\n" + facts.map((x) => "- " + x).join("\n") : "",
    d.missing.length ? "Still missing (not answered):\n" + d.missing.map((x) => "- " + x).join("\n") : d.clark.length ? "Nothing left to ask the customer. What the team reads from the photos or prices is below." : "Everything the price book needs was answered.",
    d.clark.length || d.notes.length ? "Clark to check or price:\n" + [...d.notes, ...d.clark].map((x) => "- " + x).join("\n") : "",
    d.priced?.length ? "How the price book priced it (the quote shows one price per line, no measurements):\n" + d.priced.map((x) => "- " + x).join("\n") : "",
    d.learned?.length ? "What past jobs taught us:\n" + d.learned.map((x) => "- " + x).join("\n") : "",
    d.similar?.length ? "Similar finished jobs (a suggestion, check):\n" + d.similar.map((x) => "- " + x).join("\n") : "",
    `Photos: ${l.photos.length}${l.otherPhotos ? `, plus ${l.otherPhotos} the app could not open (see the conversation)` : ""}.`,
  ].filter(Boolean).join("\n\n").slice(0, 9000);
}
/** The text to the team when a draft is ready. Under 320 characters. Pure. */
export function pingText(name: string, d: { quoteNumber: string; total: number; options: number; missing: string[] }, preview = false): string {
  const t = `${preview ? "Preview: draft" : "Draft"} quote #${d.quoteNumber} ready for ${name}, ${money(d.total)}${d.options ? ` (options ${money(d.options)})` : ""}: check and send from Jobber.${d.missing.length ? " Missing: " + d.missing.join(", ") + "." : ""}`;
  return t.length <= 320 ? t : t.slice(0, 317) + "...";
}
/** The one text once the draft is made: it is being put together, the team sends it. No price, no time. Pure. */
export function doneText(first: string | null | undefined, complete: boolean): string {
  const hi = first?.trim() ? `Thanks ${first.trim()}` : "Thanks";
  return complete
    ? `${hi}, that is everything we need. We are putting your quote together now and the team will send it over shortly. ${TEAM_SIGN}`
    : `${hi}, we are putting your quote together with what we have, and the team will send it over shortly. If anything needs checking they will ask you then. ${TEAM_SIGN}`;
}

// ---------- Telling Kristina (owner, 2026-12-11) ----------
export type QbMoment = "takeover" | "draft";
export interface QbEmail { moment: QbMoment; at: string; to: string[]; subject: string; lines: string[]; status: string }
export const DRAFT_EMAILS_DEFAULT = "Kristina@thepartridgestandard.com";
const EMAIL_OK = /^[^@\s,]+@[^@\s,]+\.[^@\s,]+$/;
/** Who is emailed: QUOTE_DRAFT_EMAILS, or Kristina when it has no good address. Pure. */
export function draftEmails(env: Env): string[] {
  const l = String(E(env).QUOTE_DRAFT_EMAILS ?? DRAFT_EMAILS_DEFAULT).split(",").map((x) => x.trim()).filter((x) => EMAIL_OK.test(x));
  return l.length ? [...new Set(l)] : [DRAFT_EMAILS_DEFAULT];
}
/** First names from the addresses, for the log and the page ("Kristina"). Pure. */
export const emailNames = (to: string[]): string => to.map((x) => { const n = x.split("@")[0]; return n.charAt(0).toUpperCase() + n.slice(1); }).join(", ");
/**
 * Is this moment's email still to go? Never twice for the same moment on the same lead. In approve or live only a real
 * attempt counts (a preview "would email" was never sent); in preview any record counts, so it is written down once. Pure.
 */
export function emailDue(l: Pick<QbLead, "emails">, moment: QbMoment, acts: boolean): boolean {
  return !(l.emails ?? []).some((e) => e.moment === moment && (!acts || e.status !== "would email"));
}
const SOURCE_WORDS: Record<QbSource, string> = { web: "web form", internal: "the team's lead form", call: "a phone call", text: "a text to the Dunzo line", lead: "a new lead" };
const money = (n: number) => "$" + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
/** The email when Quote draft takes a lead over (5 minutes, nothing actioned). Internal. Pure. */
export function takeoverEmail(l: Pick<QbLead, "name" | "source" | "phone" | "callNote">): { subject: string; lines: string[] } {
  const first = `On it: ${l.name} (${SOURCE_WORDS[l.source] ?? l.source}, ${l.phone ?? "no phone"}) had no action on a quote in 5 minutes. Quote draft is getting the details.`;
  return {
    subject: `On it: ${l.name} had no action on a quote in 5 minutes`,
    lines: [first, ...(l.callNote ? [`What we know so far: ${l.callNote.slice(0, 300)}`] : []), "If one of the team replies to them or calls them, Quote draft steps back."],
  };
}
/** The email when the Jobber draft is made: the number, the total, the link, and what Clark still has to check or price. Internal. Pure. */
export function draftEmail(name: string, q: { quoteNumber: string; total: number; options: number; link: string | null }, d: { missing: string[]; clark: string[]; notes: string[]; priced?: string[]; learned?: string[]; similar?: string[] }): { subject: string; lines: string[] } {
  const subject = `Draft quote #${q.quoteNumber} ready for ${name}, ${money(q.total)}: check and send from Jobber`;
  const check = [...d.notes, ...d.clark, ...d.missing.map((m) => `Not answered by the customer: ${m}`)];
  return {
    subject,
    lines: [
      subject + ".",
      q.link ? `Open it in Jobber: ${q.link}` : "Jobber link: added once the draft is really made in Jobber (approve or live).",
      ...(q.options ? [`Options on top: ${money(q.options)}.`] : []),
      ...(check.length ? ["What Clark still needs to check or price:", ...check.map((x) => "- " + x)] : ["Nothing left for Clark to price: everything the price book needs was answered."]),
      ...(d.priced?.length ? ["How it was priced (kept off the quote, which shows one price per line):", ...d.priced.map((x) => "- " + x)] : []),
      ...(d.learned?.length ? ["What past jobs taught us:", ...d.learned.map((x) => "- " + x)] : []),
      ...(d.similar?.length ? ["Similar finished jobs (a suggestion for Clark to check):", ...d.similar.map((x) => "- " + x)] : []),
      "Nothing has been sent to the customer.",
    ],
  };
}

// ---------- Checks on every text ----------
/** Why a text must not go: a price, a date for the work, a dash or hyphen, a link that is not the booking link, too long. Pure. */
export function qbTextProblems(text: string): string[] {
  const p: string[] = [];
  if (/\$\s?\d|\b\d+\s?(dollars|bucks)\b|\bper (foot|panel|sq)/i.test(text)) p.push("it states a price");
  if (/[\u2013\u2014]|[A-Za-z]-[A-Za-z]/.test(text.replace(/https?:\/\/\S+/g, ""))) p.push("it has a dash or hyphen");
  if (/\b(linear|lineal)\s+f(ee|oo)t\b|\bhow many (linear )?feet\b|\bfeet of gutter/i.test(text)) p.push("it asks for the gutter length");
  if (/\b(come out|site visit|in person|stop by|swing by)\b/i.test(text) && !/\b(no need|without)\b[^.]{0,30}\b(come out|in person|site visit)/i.test(text)) p.push("it offers an in person visit");
  if (/\b(i'?m|this is|my name is)\s+(clark|[A-Z][a-z]+ from dunzo)\b/i.test(text)) p.push("it claims to be a named person");
  p.push(...replyProblems(text, [CONSULT.dunzo.link]));
  if (text.replace(/https?:\/\/\S+/g, "").trim().length > 360) p.push("it is too long");
  if (!text.trim()) p.push("it is empty");
  return p;
}

/** Photo links the model may look at: pictures texted in through GoHighLevel and CompanyCam's own. Pure. */
export function viewablePhoto(url: string): boolean {
  // Pictures only: a video or a PDF sent as an image makes the model refuse the whole request.
  return /^https:\/\/(links\.dunzogutters\.com\/conversations-assets\/|img\.companycam\.com\/|static\.companycam\.com\/)/i.test(url) && /\.(jpe?g|png|gif|webp)(\?.*)?$/i.test(url);
}
/** Where a lead came from, from its tags and source. Pure. */
export function leadSource(tags: string[], source: string | null | undefined): QbSource {
  const t = tags.map((x) => x.toLowerCase());
  if (t.some((x) => x.includes("internal lead"))) return "internal";
  if (/form|web|site/i.test(source ?? "") || t.some((x) => /website|web form|web lead/.test(x))) return "web";
  return "lead";
}

const num = (x: unknown, lo: number, hi: number): number | null => {
  const n = typeof x === "number" ? x : typeof x === "string" && /^\s*\d+(\.\d+)?\s*$/.test(x) ? Number(x) : NaN;
  return Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n) : null;
};
const str = (x: unknown, max = 200): string | null => (typeof x === "string" && x.trim() ? x.trim().slice(0, max) : null);
/** Lays what the model read over what was known. Only clean values; nothing known is wiped by a blank. Pure. */
export function mergeFacts(old: QbFacts, x: Record<string, unknown>): QbFacts {
  const f: QbFacts = { ...old };
  const svc = (Array.isArray(x.services) ? x.services : []).map((s) => String(s).toLowerCase().trim()).filter((s): s is Service => (SERVICES as string[]).includes(s));
  if (svc.length) f.services = [...new Set([...(old.services ?? []), ...svc])];
  const set = <K extends keyof QbFacts>(k: K, v: QbFacts[K] | null | undefined) => { if (v !== null && v !== undefined && !(Array.isArray(v) && !v.length)) f[k] = v as QbFacts[K]; };
  set("street1", str(x.street1, 120)); set("city", str(x.city, 60));
  const zip = str(x.zip, 10); if (zip && /^\d{5}/.test(zip)) set("zip", zip.slice(0, 5));
  const st = num(x.stories, 1, 3); set("stories", st as QbFacts["stories"]);
  set("homeSqft", num(x.homeSqft, 300, 15000)); set("roofSqft", num(x.roofSqft, 300, 20000)); set("footprintSqft", num(x.footprintSqft, 200, 12000));
  set("lf", num(x.lf, 5, 1500)); if (x.lfUnknown === true) f.lfUnknown = true;
  const gs = num(x.gutterSize, 5, 7); if (gs === 5 || gs === 7) f.gutterSize = gs;
  if (x.lockOn === true) f.lockOn = true;
  if (x.guardsOn === "yes" || x.guardsOn === "no") f.guardsOn = x.guardsOn;
  set("downspouts", num(x.downspouts, 1, 60));
  const dj = x.downspoutJob as { kind?: unknown; count?: unknown } | null | undefined;
  if (dj && ["replace", "add", "repair"].includes(String(dj.kind))) f.downspoutJob = { kind: dj.kind as "replace" | "add" | "repair", count: num(dj.count, 1, 60) ?? old.downspoutJob?.count ?? null };
  if (x.downspoutSize === "2x3" || x.downspoutSize === "3x4") f.downspoutSize = x.downspoutSize;
  if (typeof x.trees === "boolean") f.trees = x.trees;
  if (typeof x.clogging === "boolean") f.clogging = x.clogging;
  if (x.thorough === true) f.thorough = true;
  set("lastClean", str(x.lastClean, 80));
  const ex = (Array.isArray(x.extras) ? x.extras : []).map((e) => str(e, 60)).filter((e): e is string => !!e);
  if (ex.length) f.extras = [...new Set([...(old.extras ?? []), ...ex])].slice(0, 8);
  set("panels", num(x.panels, 1, 200)); if (x.nests === true) f.nests = true;
  const pa = (Array.isArray(x.pressureAreas) ? x.pressureAreas : []).map((a) => ["Driveway", "Walkway", "Patio", "House"].find((k) => k.toLowerCase() === String(a).toLowerCase())).filter((a): a is "Driveway" | "Walkway" | "Patio" | "House" => !!a);
  if (pa.length) f.pressureAreas = [...new Set([...(old.pressureAreas ?? []), ...pa])];
  set("condition", str(x.condition, 300)); set("fromPhotos", str(x.fromPhotos, 300));
  set("scope", str(x.scope, 160)); set("trouble", str(x.trouble, 200)); set("colour", str(x.colour, 60));
  set("access", str(x.access, 160)); set("crewNotes", str(x.crewNotes, 240));
  set("profile", str(x.profile, 40)); set("roofType", str(x.roofType, 60));
  return f;
}
/** Reads the model's JSON, even with words around it. Pure. */
export function parseObj(raw: string): Record<string, unknown> | null {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { const o = JSON.parse(m[0]); return o && typeof o === "object" ? o as Record<string, unknown> : null; } catch { return null; }
}

// ---------- Which lead to step ----------
export type Due = { id: number; why: "reply" | "draft" | "first" | "timeout" | "stale" };
/** One lead to work on now, customers waiting on an answer first. Pure. */
export function pickDue(rows: QbRow[], now = Date.now()): Due | null {
  const ts = (x?: string | null) => Date.parse(x ?? "") || 0;
  const open = rows.filter((r) => OPEN_STATUSES.includes(r.body.status) && now - ts(r.body.lastStepAt) >= MIN && now - ts(r.body.lastErrorAt) >= 15 * MIN);
  const last = (b: QbLead) => Math.max(ts(b.leadAt), ts(b.lastAskAt), ts(b.lastInboundAt));
  const stale = open.find((r) => now - last(r.body) >= 7 * DAY);
  if (stale) return { id: stale.id, why: "stale" };
  const reply = open.find((r) => r.body.status === "gathering" && ts(r.body.lastInboundAt) > ts(r.body.lastStepAt));
  if (reply) return { id: reply.id, why: "reply" };
  const draft = open.find((r) => r.body.draftDue);
  if (draft) return { id: draft.id, why: "draft" };
  const first = open.find((r) => r.body.status === "waiting" && fiveMinutesUp(r.body.leadAt, now));
  if (first) return { id: first.id, why: "first" };
  const quiet = open.find((r) => r.body.status === "gathering" && r.body.lastAskAt && now - ts(r.body.lastAskAt) >= DAY && ts(r.body.lastInboundAt) <= ts(r.body.lastAskAt) && ts(r.body.lastStepAt) < ts(r.body.lastAskAt) + DAY);
  if (quiet) return { id: quiet.id, why: "timeout" };
  return null;
}

export type QbIn = { body: { contactId: string; at: string; text: string } };
/**
 * Lays the customer's messages (the qbin rows, written by the webhook) over the leads: the newest message time and words.
 * The webhook never writes the lead itself, so a step that is running cannot save over a message that came in. Pure.
 */
export function mergeInbound(rows: QbRow[], ins: QbIn[]): QbRow[] {
  const newest = new Map<string, QbIn["body"]>();
  for (const i of ins) { const o = newest.get(i.body.contactId); if (!o || i.body.at > o.at) newest.set(i.body.contactId, i.body); }
  return rows.map((r) => {
    const i = r.body.contactId ? newest.get(r.body.contactId) : undefined;
    if (!i || (Date.parse(i.at) || 0) <= (Date.parse(r.body.lastInboundAt ?? "") || 0)) return r;
    return { ...r, body: { ...r.body, lastInboundAt: i.at, lastInboundBody: i.text } };
  });
}

// ---------- Storage ----------
async function loadOpen(env: Env, now = Date.now()): Promise<QbRow[]> {
  const rows = await sb<QbRow[]>(env, "GET", `library?kind=eq.qb&company=eq.dunzo&body->>status=in.(waiting,gathering)&select=id,body,created_at&order=id.asc&limit=100`);
  const ids = [...new Set(rows.map((r) => r.body.contactId).filter((x): x is string => !!x))];
  if (!ids.length) return rows;
  const ins = await sb<QbIn[]>(env, "GET", `library?kind=eq.qbin&company=eq.dunzo&created_at=gte.${nowIso(now - 8 * DAY)}&body->>contactId=in.(${ids.map(enc).join(",")})&select=body&order=id.desc&limit=300`);
  return mergeInbound(rows, ins);
}
/** The newest message from this customer, from the qbin rows. */
async function latestIn(env: Env, contactId: string): Promise<QbIn["body"] | null> {
  const [r] = await sb<QbIn[]>(env, "GET", `library?kind=eq.qbin&company=eq.dunzo&body->>contactId=eq.${enc(contactId)}&select=body&order=id.desc&limit=1`);
  return r?.body ?? null;
}
/** Takes the lead for this step: only if no other run stepped it since it was read. False when another run has it. */
async function claimLead(env: Env, row: QbRow, at: string): Promise<boolean> {
  const old = row.body.lastStepAt;
  const cond = old ? `body->>lastStepAt=eq.${enc(old)}` : "body->>lastStepAt=is.null";
  const got = await sb<{ id: number }[]>(env, "PATCH", `library?id=eq.${row.id}&${cond}`, { body: { ...row.body, lastStepAt: at } }, "return=representation");
  return got.length > 0;
}
async function saveLead(env: Env, id: number, l: QbLead): Promise<void> {
  await sb(env, "PATCH", `library?id=eq.${id}`, { body: l }, "return=minimal");
}
/** The newest Quote draft lead for a contact, if any. */
export async function leadFor(env: Env, contactId: string): Promise<QbRow | null> {
  const [r] = await sb<QbRow[]>(env, "GET", `library?kind=eq.qb&company=eq.dunzo&body->>contactId=eq.${enc(contactId)}&select=id,body,created_at&order=id.desc&limit=1`);
  return r ?? null;
}
/** For the dashboard: the newest leads. */
export async function qbLeads(env: Env, limit = 40): Promise<QbRow[]> {
  return sb<QbRow[]>(env, "GET", `library?kind=eq.qb&company=eq.dunzo&select=id,body,created_at&order=id.desc&limit=${limit}`);
}
function newLead(p: Partial<QbLead> & Pick<QbLead, "source" | "leadAt" | "name">): QbLead {
  return { contactId: null, phone: null, status: "waiting", facts: {}, photos: [], missing: [], asks: 0, log: [], texts: [], ...p };
}

// ---------- Finding leads ----------
type OppHit = { id: string; contactId?: string; createdAt?: string; source?: string; status?: string; contact?: { id?: string; name?: string; phone?: string; tags?: string[] } };
const isPromoTags = (env: Env, tags: string[]) => { const t = tags.map((x) => x.toLowerCase().trim()); return t.includes("winter promo") || (!!env.BOT_TAG && t.includes(env.BOT_TAG.toLowerCase().trim())); };

// Any lead, whatever was said (owner, 2026-12-11: "I don't care what was said, if no action in 5 mins you're taking over").
// The question is only whether the person wants Dunzo work quoted, never what our side promised.
const LEAD_RULES = "Decide one thing: does this person want Dunzo work quoted, a new job or extra work (gutter cleaning, solar panel cleaning, gutter guards, repairs, new gutters, downspouts, roof cleaning or moss, fascia, pressure washing and the like)? It does not matter what our side said or promised: a caller who wants work is a lead even if nobody offered a quote. NOT a lead: suppliers or vendors, spam or sales pitches, Santa's Lights (Christmas lights) business, and existing customers only asking about a job already booked or done (scheduling, payment, a complaint). Someone already a customer who asks for more or different work IS a lead.";
const LEAD_OUT = "OUTPUT one JSON object only: {\"lead\": true|false, \"about\": \"dunzo|lights|other\", \"kind\": \"new work|existing job|supplier|spam|other\", \"services\": [any of cleaning, solar, guards, install, repair, downspouts, roof, fascia, pressure], \"name\": \"their name if said, else null\", \"facts\": \"one or two sentences: what they want and what they said about the home (stories, size, guards, trees, downspouts, address), only what was said\"}";
export const CALL_READER = `You read one phone call transcript for Dunzo Gutters (gutter and exterior cleaning, Sacramento). ${LEAD_RULES} ${LEAD_OUT}`;
export const TEXT_READER = `You read the text messages one person sent to the Dunzo Gutters phone line (gutter and exterior cleaning, Sacramento). ${LEAD_RULES} ${LEAD_OUT}`;
/** The verdict from the reader's JSON: a lead only when they want Dunzo work quoted. Pure. */
export function leadVerdict(o: Record<string, unknown>): { yes: boolean; why: string } {
  if (o.lead !== true) return { yes: false, why: `not wanting work quoted${typeof o.kind === "string" && o.kind ? ` (${o.kind.slice(0, 30)})` : ""}` };
  if (o.about !== "dunzo") return { yes: false, why: o.about === "lights" ? "about Santa's Lights" : "not about Dunzo" };
  return { yes: true, why: "wants Dunzo work quoted" };
}
/** A call grade that already answers the question, or null to read the call itself. Pure. */
export function gradeVerdict(about: string | null | undefined, outcome: string | null | undefined): { yes: boolean; why: string } | null {
  if (about === "lights") return { yes: false, why: "call grade: about Santa's Lights" };
  if (outcome === "Photos requested" || outcome === "Quote to send") return { yes: true, why: `call grade: ${outcome}` };
  if (outcome === "Not interested") return { yes: false, why: `call grade: ${outcome}` };
  // Booked, call back promised, no clear next step, other: what our side said does not decide it, so the call is read.
  return null;
}
/** Is this text an opt out (never a lead, never read by the model)? Pure. */
export const isOptOut = (t: string): boolean => /^\s*(stop|stop all|unsubscribe|cancel|end|quit|opt out|remove me)\s*[.!]*\s*$/i.test(t);
/**
 * Brand new numbers texting the Dunzo Quo line: incoming texts in the window, not from the team or a number Quote draft
 * has, grouped by number, newest group first, skipping groups whose messages were all judged already. A number the team
 * has texted from the Dunzo line since their first text in the window is left out: the team is already talking with them
 * (the reader only sees the customer's side, so it could not tell). `first` is their first text in the window. Pure.
 */
export function textCandidates(msgs: { id: string; from: string; to?: string[] | null; text?: string | null; direction: string; phoneNumberId?: string | null; createdAt: string }[], o: { line: string; team: string[]; known: Set<string>; judged: Set<string> }): { phone: string; ids: string[]; texts: string[]; first: string; last: string }[] {
  const by = new Map<string, { phone: string; ids: string[]; texts: string[]; first: string; last: string }>();
  const sorted = [...msgs].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const m of sorted) {
    if (m.direction !== "incoming" || m.phoneNumberId !== o.line || !(m.text ?? "").trim()) continue;
    const ph = normalizePhone(m.from ?? "");
    if (!ph || o.team.includes(ph) || o.known.has(ph)) continue;
    const g = by.get(ph) ?? { phone: ph, ids: [], texts: [], first: m.createdAt, last: m.createdAt };
    g.ids.push(m.id); g.texts.push((m.text ?? "").trim().slice(0, 400)); g.last = m.createdAt;
    by.set(ph, g);
  }
  // The team's own texts from the Dunzo line to each number (any outgoing on the line, as the 5 minute check counts them).
  const outTo = new Map<string, string[]>();
  for (const m of sorted) {
    if (m.direction !== "outgoing" || m.phoneNumberId !== o.line) continue;
    for (const t of m.to ?? []) { const ph = normalizePhone(t ?? ""); if (ph) outTo.set(ph, [...(outTo.get(ph) ?? []), m.createdAt]); }
  }
  return [...by.values()]
    .filter((g) => !(outTo.get(g.phone) ?? []).some((at) => at > g.first))
    .filter((g) => g.ids.some((id) => !o.judged.has(id)))
    .sort((a, b) => b.last.localeCompare(a.last));
}

/** New Dunzo leads from GoHighLevel, Quo calls and texts to the Dunzo Quo line. Writes lead records only. Returns what it found. */
export async function findLeads(env: Env, now = Date.now()): Promise<{ added: string[]; calls: number; texts: number; errors: string[]; heavy: boolean; reads: number }> {
  // heavy: a call's grade or transcript, or a text, was read (a run's worth of outside calls), so the minute run stops there.
  const out = { added: [] as string[], calls: 0, texts: 0, errors: [] as string[], heavy: false, reads: 0 };
  // At most one model read a run, calls and texts together.
  let modelReads = 0;
  const known = await sb<{ body: { contactId: string | null; phone: string | null; callId?: string | null } }[]>(env, "GET", `library?kind=eq.qb&company=eq.dunzo&created_at=gte.${nowIso(now - 10 * DAY)}&select=body&limit=500`);
  const ids = new Set(known.map((k) => k.body.contactId).filter(Boolean));
  const phones = new Set(known.map((k) => k.body.phone).filter(Boolean));
  const c = credsFor(env, "dunzo");
  const add = async (l: QbLead) => {
    await sb(env, "POST", "library", { company: "dunzo", kind: "qb", body: logIt(l, `Found: ${l.source === "call" ? "a phone call" : l.source === "text" ? "a text to the Dunzo line" : "a new lead"}${l.callNote ? " (" + l.callNote.slice(0, 160) + ")" : ""}`, now) }, "return=minimal");
    if (l.contactId) ids.add(l.contactId);
    if (l.phone) phones.add(l.phone);
    out.added.push(l.name);
  };
  // (a) Leads in New Lead or Photos Received, made in the last 24 hours.
  try {
    const { stageIds } = await import("./flowwatch");
    const { STAGES } = await import("./flows");
    const st = await stageIds(env, "dunzo");
    for (const name of ["new lead", "photos received"]) {
      if (!st[name]) continue;
      const d = await ghlRaw<{ opportunities?: OppHit[] }>(c, "GET", `/opportunities/search?location_id=${c.locationId}&pipeline_id=${STAGES.dunzo.pipeline}&pipeline_stage_id=${st[name]}&order=added_desc&limit=20`);
      for (const o of d.opportunities ?? []) {
        const cid = o.contactId ?? o.contact?.id;
        const made = Date.parse(o.createdAt ?? "") || 0;
        if (!cid || ids.has(cid) || now - made > DAY || made > now || (o.status && o.status !== "open")) continue;
        const tags = o.contact?.tags ?? [];
        if (isPromoTags(env, tags) || tags.some((t) => t.toLowerCase().replace(/-/g, " ").trim() === "ai visualizer")) continue;
        await add(newLead({ source: leadSource(tags, o.source), contactId: cid, phone: normalizePhone(o.contact?.phone ?? "") ?? null, name: o.contact?.name || "A new lead", leadAt: new Date(made).toISOString(), oppId: o.id }));
      }
    }
  } catch (e) { out.errors.push("GoHighLevel: " + (e as Error).message.slice(0, 160)); }
  // (b) Quo calls on the Dunzo line, 45 seconds or more, in the last 3 hours. Calls whose transcript is not ready yet are
  // passed over (and looked at again later), so one call never holds up the rest. At most 3 transcripts and one model
  // read a run.
  try {
    const { quoGet, quoKey, quoTranscript } = await import("./quo");
    const { QUO_LINE } = await import("./flowwatch");
    if (quoKey(env)) {
      const calls = (await quoGet<{ data: { id: string; direction: string; status: string; duration: number; createdAt: string; phoneNumberId?: string | null; participants?: (string | { phoneNumber: string })[] }[] }>(env, "/calls", { "createdAt[gte]": nowIso(now - 3 * HOUR), limit: 30 })).data;
      out.reads++;
      const cands = calls.filter((k) => QUO_LINE[k.phoneNumberId ?? ""] === "dunzo" && k.duration >= 45 && !["missed", "no-answer", "abandoned", "busy", "failed", "canceled"].includes(k.status) && Date.parse(k.createdAt) + k.duration * 1000 + 3 * MIN < now);
      const done = cands.length ? new Set((await sb<{ body: { callId: string } }[]>(env, "GET", `library?kind=eq.qbcall&company=eq.dunzo&created_at=gte.${nowIso(now - 6 * HOUR)}&select=body&limit=200`)).map((x) => x.body.callId)) : new Set<string>();
      const team = [env.ALERT_PHONE, ...String(E(env).LEAD_ALERT_PHONES ?? "").split(",")].map((x) => normalizePhone(x ?? "")).filter(Boolean);
      let fetched = 0, read = 0;
      for (const call of cands.filter((k) => !done.has(k.id))) {
        if (fetched >= 3 || read >= 1 || modelReads >= 1) break;
        const other = normalizePhone((call.participants ?? []).map((p) => (typeof p === "string" ? p : p.phoneNumber)).find(Boolean) ?? "");
        const verdict = async (v: { yes: boolean; why: string; name?: string | null; facts?: string | null; services?: string[] }) => { await sb(env, "POST", "library", { company: "dunzo", kind: "qbcall", body: { callId: call.id, at: nowIso(now), ...v } }, "return=minimal"); return v; };
        let v: { yes: boolean; why: string; name?: string | null; facts?: string | null; services?: string[] } | null = null;
        let transcript = "";
        if (!other || team.includes(other)) v = await verdict({ yes: false, why: "no customer number, or one of the team" });
        else if (phones.has(other)) v = await verdict({ yes: false, why: "Quote draft already has this number" });
        else {
          fetched++;
          out.heavy = true;
          // A call already marked against the playbook says what happened: a shortcut, no transcript needed. The company is
          // the row's own column (about), not part of its body.
          const [g] = await sb<{ about?: string | null; body: { outcome?: string; summary?: string; customer?: string } }[]>(env, "GET", `call_grades?id=eq.${enc(call.id)}&select=about,body&limit=1`).catch(() => []);
          // A grade answers it only when it says they want a quote (or are not interested): what our side said never decides it.
          const gv = g ? gradeVerdict(g.about, g.body.outcome) : null;
          if (gv) v = await verdict({ ...gv, name: g?.body.customer ?? null, facts: g?.body.summary ?? null });
          else {
            const t = await quoTranscript(env, call.id).catch(() => []);
            transcript = t.flatMap((p) => p.dialogue ?? []).map((d) => `${d.identifier && normalizePhone(d.identifier) === other ? "CUSTOMER" : "TEAM"}: ${d.content.replace(/\s+/g, " ")}`).join("\n").slice(0, 9000);
            if (transcript.length < 80) { if (now - Date.parse(call.createdAt) > 2 * HOUR) v = await verdict({ yes: false, why: "Quo has no transcript" }); }
            else {
              out.calls++;
              read++;
              modelReads++;
              const raw = await runAgent(env, { name: "library", system: CALL_READER, maxTokens: 400 }, [{ role: "user", content: transcript }]);
              const o = parseObj(raw) ?? {};
              v = await verdict({ ...leadVerdict(o), name: str(o.name, 60), facts: str(o.facts, 400), services: Array.isArray(o.services) ? o.services.map(String) : [] });
            }
          }
        }
        if (v?.yes && other && !phones.has(other)) {
          const d = await ghlRaw<{ contact?: { id?: string; firstName?: string; lastName?: string; tags?: string[] } | null }>(c, "GET", `/contacts/search/duplicate?locationId=${c.locationId}&number=${enc(other)}`).catch(() => ({ contact: null }));
          const ct = d.contact;
          if (!(ct?.id && ids.has(ct.id)) && !(ct?.tags && isPromoTags(env, ct.tags))) {
            const nm = [ct?.firstName, ct?.lastName].filter(Boolean).join(" ") || v.name || "New caller";
            const l = newLead({ source: "call", contactId: ct?.id ?? null, phone: other, name: nm, leadAt: new Date(Date.parse(call.createdAt) + call.duration * 1000).toISOString(), callId: call.id, callNote: v.facts ?? v.why, transcript: transcript || null });
            if (v.services?.length) l.facts = mergeFacts({}, { services: v.services });
            await add(l);
          }
        }
      }
    }
  } catch (e) { out.errors.push("Quo: " + (e as Error).message.slice(0, 160)); }
  // (c) Texts to the Dunzo Quo line from a number Quote draft does not have, in the last 3 hours, from someone with no
  // GoHighLevel contact or with no open opportunity: one number a run, and only when no model read was used above.
  try {
    const { quoGet, quoKey } = await import("./quo");
    const { QUO_LINE } = await import("./flowwatch");
    const line = Object.keys(QUO_LINE).find((k) => QUO_LINE[k] === "dunzo");
    if (quoKey(env) && line && modelReads < 1 && !out.heavy) {
      const msgs = (await quoGet<{ data: { id: string; from: string; to?: string[] | null; text?: string | null; direction: string; phoneNumberId?: string | null; createdAt: string }[] }>(env, "/messages", { "createdAt[gte]": nowIso(now - 3 * HOUR), limit: 50 })).data ?? [];
      out.reads++;
      const pre = textCandidates(msgs, { line, team: teamPhones(env), known: phones as Set<string>, judged: new Set() });
      const judged = pre.length ? new Set((await sb<{ body: { ids?: string[] } }[]>(env, "GET", `library?kind=eq.qbtext&company=eq.dunzo&created_at=gte.${nowIso(now - 6 * HOUR)}&select=body&limit=300`)).flatMap((x) => x.body.ids ?? [])) : new Set<string>();
      const g = textCandidates(msgs, { line, team: teamPhones(env), known: phones as Set<string>, judged })[0];
      if (g) {
        out.heavy = true;
        const verdict = async (v: { yes: boolean; why: string; name?: string | null; facts?: string | null; services?: string[] }) => { await sb(env, "POST", "library", { company: "dunzo", kind: "qbtext", body: { phone: g.phone, ids: g.ids, at: nowIso(now), ...v } }, "return=minimal"); return v; };
        const d = await ghlRaw<{ contact?: { id?: string; firstName?: string; lastName?: string; tags?: string[] } | null }>(c, "GET", `/contacts/search/duplicate?locationId=${c.locationId}&number=${enc(g.phone)}`).catch(() => ({ contact: null }));
        const ct = d.contact;
        let v: { yes: boolean; why: string; name?: string | null; facts?: string | null; services?: string[] } | null = null;
        const newest = g.texts[g.texts.length - 1] ?? "";
        if (g.texts.some(isOptOut)) v = await verdict({ yes: false, why: "an opt out" });
        else if (ct?.id && ids.has(ct.id)) v = await verdict({ yes: false, why: "Quote draft already has this contact" });
        else if (ct?.tags && isPromoTags(env, ct.tags)) v = await verdict({ yes: false, why: "a promo customer: Gus has them" });
        else {
          const { STAGES } = await import("./flows");
          const { listOpportunitiesDated } = await import("./ghl");
          const open = ct?.id ? (await listOpportunitiesDated(c, ct.id).catch(() => [])).find((o) => o.pipelineId === STAGES.dunzo.pipeline && (o.status ?? "open") === "open") : undefined;
          if (open) v = await verdict({ yes: false, why: "has an open opportunity already" });
          else if (needsNoAnswerText(newest) && g.texts.length === 1) v = await verdict({ yes: false, why: "a bare ok or thanks" });
          else {
            out.texts++;
            modelReads++;
            const raw = await runAgent(env, { name: "library", system: TEXT_READER, maxTokens: 400 }, [{ role: "user", content: g.texts.map((t) => "THEM: " + t).join("\n").slice(0, 3000) }]);
            const o = parseObj(raw) ?? {};
            v = await verdict({ ...leadVerdict(o), name: str(o.name, 60), facts: str(o.facts, 400), services: Array.isArray(o.services) ? o.services.map(String) : [] });
          }
        }
        if (v?.yes && !phones.has(g.phone)) {
          const nm = [ct?.firstName, ct?.lastName].filter(Boolean).join(" ") || v.name || "New texter";
          const l = newLead({ source: "text", contactId: ct?.id ?? null, phone: g.phone, name: nm, leadAt: new Date(Date.parse(g.first) || now).toISOString(), callNote: v.facts ?? v.why, transcript: g.texts.map((t) => "CUSTOMER: " + t).join("\n").slice(0, 3000) });
          if (v.services?.length) l.facts = mergeFacts({}, { services: v.services });
          await add(l);
        }
      }
    }
  } catch (e) { out.errors.push("Quo texts: " + (e as Error).message.slice(0, 160)); }
  return out;
}
/** The names a lead gets when nobody knows theirs: never written to GoHighLevel or Jobber, never used to greet anyone. */
export const PLACEHOLDER_NAMES = ["New caller", "New texter"];
/** A bare ok or thanks (the agents' own rule), without loading the agents here. Pure. */
const needsNoAnswerText = (t: string): boolean => /^\s*(ok(ay)?|k|thanks?|thank you|thx|ty|cool|great|sounds good|perfect)\s*[.!]*\s*$/i.test(t);

// ---------- One step on one lead ----------
type Ctx = { ct: GhlContactFull | null; th: import("./agentlive").TMsg[]; notes: string[]; summary: string; history: string; grades: string[]; card: string; photos: string[]; otherPhotos: number; said: string[] };
let summaryFieldId: string | null | undefined;
const PHOTO_IN_NOTE = /share\.quo|quo share|https?:\/\/\S+\.(jpe?g|png|heic|webp|gif)\b/i;
const urlsOf = (a: unknown[] | undefined) => (a ?? []).map((x) => (typeof x === "string" ? x : (x as { url?: string })?.url ?? "")).filter(Boolean);

async function gather(env: Env, l: QbLead, ct: GhlContactFull | null, clients: JClient[]): Promise<Ctx> {
  const A = await import("./agentlive");
  const c = credsFor(env, "dunzo");
  const th = ct ? await A.thread(c, ct.id) : [];
  const notes = ct ? await A.notesFor(c, ct.id) : [];
  let summary = "";
  if (ct) {
    try {
      if (summaryFieldId === undefined) {
        const { SUMMARY_FIELD } = await import("./intake");
        const fields = await ghlRaw<{ customFields?: { id: string; fieldKey?: string }[] }>(c, "GET", `/locations/${c.locationId}/customFields`);
        summaryFieldId = (fields.customFields ?? []).find((x) => x.fieldKey === "contact." + SUMMARY_FIELD.dunzo)?.id ?? null;
      }
      const cf = (ct as unknown as { customFields?: { id: string; value?: unknown }[] }).customFields ?? [];
      summary = String(cf.find((x) => x.id === summaryFieldId)?.value ?? "").trim().slice(0, 1200);
    } catch { summary = ""; }
  }
  const history = clients.length
    ? clients.slice(0, 2).map((h) => `Jobber client ${h.name}: ${h.jobs.totalCount} job${h.jobs.totalCount === 1 ? "" : "s"} done or booked before; quotes: ${h.quotes.nodes.slice(0, 5).map((q) => `${q.title ?? "untitled"} (${q.quoteStatus}, ${(q.createdAt ?? "").slice(0, 10)})`).join("; ") || "none"}`).join("\n")
    : "Not in Jobber yet: a new customer.";
  const grades = l.phone ? (await sb<{ at: string; body: { outcome?: string; summary?: string } }[]>(env, "GET", `call_grades?phone=eq.${enc(l.phone)}&order=at.desc&limit=3&select=at,body`).catch(() => [])).map((g) => `${g.at.slice(0, 10)}: ${g.body.summary ?? ""} (${g.body.outcome ?? ""})`).filter((x) => x.length > 20) : [];
  const street = l.facts.street1 ?? ct?.address1 ?? "";
  let card = "";
  if (street.trim().length >= 6) {
    const rc = await sb<{ card: CardData; created_at: string }[]>(env, "GET", `report_cards?address=ilike.*${enc(street.trim().split(/\s+/).slice(0, 2).join(" "))}*&select=card,created_at&order=created_at.desc&limit=1`).catch(() => []);
    if (rc[0]) card = `Our crew's report card from ${rc[0].created_at.slice(0, 10)}: ${rc[0].card.recommendations.map((r) => `${r.area}: ${r.actions.join(", ")}${r.feet ? ` ${r.feet} ft` : ""}${r.count ? ` x${r.count}` : ""}${r.why ? ` (${r.why})` : ""}`).join("; ")}`.slice(0, 800);
  }
  const inbound = th.filter((m) => m.direction === "inbound");
  const all = [...new Set([...l.photos, ...inbound.flatMap((m) => urlsOf(m.attachments))])];
  const photos = all.filter(viewablePhoto);
  // Photos texted to Quo land in the notes as links (read once above, with the date in front).
  const fromNotes = notes.filter((n) => PHOTO_IN_NOTE.test(n) && !/^(\d{4}-\d{2}-\d{2}: )?text sent from quo/i.test(n.trim())).length;
  const otherPhotos = all.length - photos.length + fromNotes;
  const said = inbound.map((m) => (m.body ?? "").trim()).filter((b) => b && !/^\[sent a photo/.test(b)).slice(-6).map((b) => b.slice(0, 200));
  return { ct, th, notes, summary, history, grades, card, photos, otherPhotos, said };
}

const EXTRACT = `You read everything we know about one Dunzo Gutters customer who asked for a quote, and write down the facts the quote needs. Dunzo does gutter cleaning, repairs, guards, new seamless gutters, downspouts, roof soft wash and moss, solar panel cleaning, fascia and pressure washing, in Sacramento.
Rules:
- Only what the customer said, what is in the team's notes or the call, or what the photos plainly show. Never guess.
- Numbers that set a price (square feet, feet of gutter, number of panels, number of downspouts to replace) only when someone actually said them. Never estimate them from photos.
- From photos you may read: how many stories, whether guards are on, trees over the roof, damage, the gutter profile (K style or OG, fascia, half round), the gutter size when it is plain (5 or 7 inch) and the roof type (shingle, tile, metal, flat). Say what you read from photos in fromPhotos.
- Crew facts, only from what they or the team said: scope (whole house or which part or sides), trouble (where the leaks, sagging or damage are), colour (the gutter colour they want, or match the trim), access (gate code, locked gate, dogs, parking), crewNotes (anything else they want the crew to know). A customer who says they do not know something is fine: leave it null.
- services: what they want done now, from this list only: cleaning, solar, guards (new guards), install (new or replacement gutters), repair, downspouts, roof, fascia, pressure.
OUTPUT one JSON object and nothing else:
{"services": [], "street1": null, "city": null, "zip": null, "stories": null, "homeSqft": null, "roofSqft": null, "footprintSqft": null, "lf": null, "lfUnknown": false, "gutterSize": null, "lockOn": false, "guardsOn": null, "downspouts": null, "downspoutJob": null, "downspoutSize": null, "trees": null, "clogging": null, "lastClean": null, "thorough": false, "extras": [], "panels": null, "nests": false, "pressureAreas": [], "condition": null, "fromPhotos": null, "scope": null, "trouble": null, "colour": null, "access": null, "crewNotes": null, "profile": null, "roofType": null, "wantsCall": false, "wantsInPerson": false, "upset": false, "notInterested": false}
Where: stories 1, 2 or 3; gutterSize 5 or 7; guardsOn "yes" or "no"; downspoutJob {"kind": "replace|add|repair", "count": number or null}; downspoutSize "2x3" or "3x4"; lfUnknown true only when they said they do not know the length; thorough true only when they asked for a thorough, deep or everything by hand clean; extras: other work they asked for that is not on the services list, in two to four plain words each (for example "bird proofing", "patio cover clean"); wantsCall true when they ask to talk to Clark or for a call or walkthrough; wantsInPerson true only when they insist someone comes out in person; notInterested true when they said no, not now, or went with someone else.`;

type Flags = { wantsCall: boolean; wantsInPerson: boolean; upset: boolean; notInterested: boolean };
async function extract(env: Env, l: QbLead, x: Ctx): Promise<{ facts: QbFacts; flags: Flags }> {
  const ct = x.ct;
  const info = [
    `LEAD: ${l.name}, came in ${l.leadAt} from ${l.source}.`,
    ct ? `CONTACT: ${[ct.firstName, ct.lastName].filter(Boolean).join(" ")}; address on file: ${[ct.address1, ct.city, ct.postalCode].filter(Boolean).join(", ") || "none"}` : "",
    x.summary ? `WEB FORM OR LEAD FORM SUMMARY:\n${x.summary}` : "",
    l.callNote ? `${l.source === "text" ? "THEIR TEXTS TO OUR PHONE LINE" : "THE PHONE CALL"}: ${l.callNote}` : "", l.transcript ? `${l.source === "text" ? "THEIR TEXTS, oldest first" : "CALL TRANSCRIPT"}:\n${l.transcript.slice(0, 5000)}` : "",
    x.grades.length ? "EARLIER CALLS:\n" + x.grades.join("\n") : "",
    `JOBBER: ${x.history}`, x.card,
    x.notes.length ? "TEAM NOTES, oldest first:\n" + x.notes.join("\n") : "",
    `FACTS SO FAR: ${JSON.stringify(l.facts)}`,
    "CONVERSATION:\n" + ((await import("./agentlive")).lines(x.th).join("\n") || "none yet"),
    x.photos.length ? `PHOTOS: ${x.photos.length} attached below (newest ${Math.min(6, x.photos.length)}).` : "PHOTOS: none we can look at.",
  ].filter(Boolean).join("\n\n");
  const content: Turn["content"] = [{ type: "text", text: info }, ...x.photos.slice(-6).map((url) => ({ type: "image" as const, source: { type: "url" as const, url } }))];
  // A picture the model cannot open fails the whole request: then once more without the pictures.
  const raw = await runAgent(env, { name: "sales", system: EXTRACT, maxTokens: 900 }, [{ role: "user", content }])
    .catch((e) => (content.length > 1 ? runAgent(env, { name: "sales", system: EXTRACT, maxTokens: 900 }, [{ role: "user", content: info + "\n\n(The photos could not be opened.)" }]) : Promise.reject(e)));
  const o = parseObj(raw);
  if (!o) throw new Error("the fact reader's answer was not readable");
  const facts = mergeFacts(l.facts, o);
  // The address on the contact counts too.
  if (ct && !facts.street1 && ct.address1) facts.street1 = ct.address1;
  if (ct && !facts.city && ct.city) facts.city = ct.city;
  if (ct && !facts.zip && /^\d{5}/.test(ct.postalCode ?? "")) facts.zip = (ct.postalCode ?? "").slice(0, 5);
  const flags: Flags = { wantsCall: o.wantsCall === true, wantsInPerson: o.wantsInPerson === true, upset: o.upset === true, notInterested: o.notInterested === true };
  return { facts, flags };
}

async function writeAsk(env: Env, l: QbLead, x: Ctx, ask: NeedKey[], how: "first" | "reply" | "video" | "followup", latest: string): Promise<{ text: string | null; slot: string | null; why: string }> {
  const A = await import("./agentlive");
  const pb = await livePlaybook(env, "dunzo").catch(() => null);
  const recent = x.th.slice(-4).map((m) => ({ role: m.direction === "inbound" ? "user" as const : "assistant" as const, content: m.body ?? "" }));
  let consult: { block: string; offer: string[] } | undefined;
  if (how === "video" || wantsConsult(latest, recent)) {
    const offer = await (await import("./booking")).consultOffer(env, "dunzo").catch(() => [] as string[]);
    consult = { block: consultBlock("dunzo", offer), offer };
  }
  const system = [
    "You write ONE short text message for Dunzo Gutters, a Sacramento gutter and exterior cleaning company, to one customer who asked us for a quote.",
    HOUSE_VOICE,
    voiceBlock(pb?.voice ?? E(env).VOICE_PROFILE),
    salesInsights(pb),
    "WHAT THE BUSINESS DOES. Background so you understand what they are asking about. The fixed rules below still decide what you may say:\n" + BUSINESS_KNOWLEDGE,
    "YOUR JOB: we put the quote together by text, the way Clark does on the phone, so nobody has to come out. Get what we still need, warmly and quickly, and sell like our best person: show you heard them by naming what they actually told us or showed us, and always say what happens next (once we have that, we put their quote together, with options, and the team sends it over). Ask only about what is under ASK ABOUT: one question, or two short ones. Never ask for something they already told us, that is in the notes, or that the photos already show.",
    "TECHNICAL THINGS: many people have no idea what profile, size or roof they have, and that is fine. We read the gutter profile, size, length and roof type from their photos. Never ask how many feet of gutter they have or for any measurement. If ASK ABOUT names something technical, say plainly that it is no worries if they are not sure, because we can tell from their photos.",
    "FIXED RULES: one text, one to three short sentences, under 300 characters not counting a link. Write as the team (we), never as a named person, and never say who is typing. No em dashes and no hyphens. Never state a price, a discount, a deadline or a date for the work. Never offer to come out or a site visit: if eyes are needed, it is a quick video call with Clark. Never mention automation, notes or anything internal. No link unless CLARK'S CALENDAR below gives one. Output only the text.",
    A.FACTS.dunzo,
    consult?.block ?? "",
  ].filter(Boolean).join("\n");
  const sit = {
    first: `SITUATION: ${x.ct?.firstName || (PLACEHOLDER_NAMES.includes(l.name) ? "They (we do not know their name, so no name in the greeting)" : l.name)} asked us for a quote (${l.source === "call" ? "on a phone call with us" : l.source === "text" ? "by texting our phone line" : l.source === "internal" ? "the team took their details" : "through our website or a new lead"}). This is our first text to them: say hi by first name, thank them, name what they asked about if we know it, and ask. End the text with exactly: ${TEAM_SIGN}`,
    reply: "SITUATION: they just wrote back (their message is the last line of the conversation). Thank them for what they sent or said, naming it, then ask.",
    followup: "SITUATION: we are still putting their quote together. Pick up from the conversation and ask.",
    video: "SITUATION: this one is best seen. Offer a quick video call with Clark so he can see it and price it without anyone coming out, and help them book it with CLARK'S CALENDAR.",
  }[how];
  const user = `${sit}\n\nASK ABOUT: ${ask.length ? ask.map((k) => QUESTION[k]).join("; and ") : "nothing more: just the next step"}\n\nWHAT WE KNOW ALREADY (do not ask again): ${JSON.stringify(l.facts)}\n\n${x.notes.length ? "THE TEAM'S NOTES (internal, never quote them):\n" + x.notes.slice(-12).join("\n") + "\n\n" : ""}THE CONVERSATION SO FAR:\n${(await import("./agentlive")).lines(x.th).concat(latest && how === "reply" && !x.th.some((m) => m.direction === "inbound" && (m.body ?? "").trim() === latest.trim()) ? [`CUSTOMER: ${latest.slice(0, 600)}`] : []).slice(-30).join("\n") || "There has been no conversation yet."}\n\nWrite the text.`;
  const raw = await runAgent(env, { name: "sales", system, maxTokens: 500 }, [{ role: "user", content: user }]);
  if (/^\W*skip\W*$/i.test(raw)) return { text: null, slot: null, why: "the writer chose to send nothing" };
  const picked = consult ? takeBooking(raw.trim(), consult.offer) : { text: raw.trim(), check: raw.trim(), slot: null as string | null, problem: undefined as string | undefined };
  let text = plainPunctuation(picked.text.replace(/^["'\s]+|["'\s]+$/g, ""));
  if (how === "first" && !text.endsWith(TEAM_SIGN)) text = `${text.replace(/\s*the dunzo gutters team\.?$/i, "")} ${TEAM_SIGN}`;
  // The checks read the writer's own words: Clark's times are put in by the code afterwards, so a date it typed itself is still caught.
  const probs = [...(picked.problem ? [picked.problem] : []), ...qbTextProblems(plainPunctuation(picked.check))];
  if (probs.length) return { text: null, slot: null, why: "the text broke a rule: " + [...new Set(probs)].join("; ") };
  return { text, slot: picked.slot, why: "" };
}

type StepState = { stepAt: string; answered: boolean; deferred: boolean };
/**
 * Puts a text in the agents' queue (approve: Approvals; live: sends through sendAgentTexts), or records it in preview.
 * Null when the customer wrote again while this step was running: the text no longer fits, so nothing is queued and their
 * message is answered on the next run.
 */
async function sendIt(env: Env, mode: QbMode, l: QbLead, ct: GhlContactFull | null, segment: string, text: string, slot: string | null, now: number, st?: StepState): Promise<string | null> {
  const entry: QbText = { at: nowIso(now), segment, text, status: "would send" };
  if (!qbActs(mode) || !ct) { l.texts = [...(l.texts ?? []), entry].slice(-20); l.wouldSend = text; return "would send (preview, nothing sent)"; }
  if (st) {
    const late = await latestIn(env, ct.id);
    if (late && (Date.parse(late.at) || 0) > (Date.parse(st.stepAt) || 0)) { st.deferred = true; return null; }
  }
  l.texts = [...(l.texts ?? []), entry].slice(-20);
  const A = await import("./agentlive");
  const id = crypto.randomUUID();
  // A time they picked with Clark is booked when this text actually goes, never before (the same way as an answer).
  if (slot) await sb(env, "POST", "library", { company: "dunzo", kind: "consultpick", body: { msg: id, contactId: ct.id, slot } }, "return=minimal");
  const res = await A.queue(env, "dunzo", ct, segment, text, mode === "live" ? "auto" : "approve", false, id);
  entry.status = mode === "live" ? "approved" : "pending approval";
  l.wouldSend = null;
  if (st) st.answered = true;
  return res;
}

/** The optional extra text to QUOTE_BOT_PING when a draft is ready (the email is the main word). False when none is set. */
async function teamPing(env: Env, text: string): Promise<boolean> {
  const to = normalizePhone(E(env).QUOTE_BOT_PING ?? "");
  if (!to) return false;
  const c = credsFor(env, "dunzo");
  const { contact } = await upsertByPhone(c, to);
  await sendSms(c, contact.id, text.slice(0, 320));
  return true;
}

/**
 * Tells Kristina (QUOTE_DRAFT_EMAILS) by email, once per moment per lead. Approve or live: emailed through GoHighLevel
 * (emailTeam, internal only; it texts the team alert number if no email went), and the lead is saved at once so a retry
 * never emails twice. Preview: only written down on the lead. A failure never stops the step.
 */
async function tellKristina(env: Env, rowId: number, l: QbLead, moment: QbMoment, mail: { subject: string; lines: string[] }, acts: boolean, now: number): Promise<void> {
  if (!emailDue(l, moment, acts)) return;
  const to = draftEmails(env);
  const e: QbEmail = { moment, at: nowIso(now), to, subject: mail.subject, lines: mail.lines, status: "would email" };
  if (acts) {
    try { e.status = (await (await import("./cardauto")).emailTeam(env, mail.subject, mail.lines, to)).join("; ").slice(0, 200) || "no address"; }
    catch (err) { e.status = "failed: " + (err as Error).message.slice(0, 120); }
  }
  l.emails = [...(l.emails ?? []), e].slice(-6);
  logIt(l, `${acts ? "Emailed" : "Would email"} ${emailNames(to)}: ${mail.lines[0]}${acts ? ` (${e.status})` : ""}`, now);
  if (acts) await saveLead(env, rowId, l).catch(() => undefined);
}

/** The re-check before every text and before the draft. The reason someone else has it, or null. */
async function actionedNow(env: Env, l: QbLead, x: { ct: GhlContactFull | null; th: import("./agentlive").TMsg[] }, clients: JClient[]): Promise<string | null> {
  const leadAt = Date.parse(l.leadAt) || 0;
  let ours = new Set<string>();
  if (x.ct) ours = new Set((await sb<{ body: string }[]>(env, "GET", `messages?contact_id=eq.${enc(x.ct.id)}&campaign=eq.agent&direction=eq.outbound&select=body&limit=200`)).map((m) => m.body.trim()));
  const A = await import("./agentlive");
  const outbound = x.th.filter((m) => m.direction === "outbound" && !/ACTIVITY/i.test(m.messageType ?? "") && (m.body ?? "").trim() && !ours.has((m.body ?? "").trim())).map((m) => A.at(m));
  const quoOut = l.phone ? (await sb<{ created_at: string }[]>(env, "GET", `flow_runs?flow=eq.quo_out&subject=eq.${enc(l.phone)}&created_at=gte.${nowIso(leadAt)}&select=created_at&limit=5`)).map((r) => Date.parse(r.created_at)) : [];
  // Clark may ring a web lead back from Quo: a call with them since the lead (not the call that made it) counts.
  let calls: number[] = [];
  if (l.phone) {
    const { quoGet, quoKey } = await import("./quo");
    if (quoKey(env)) {
      const d = await quoGet<{ data: { id: string; status: string; duration: number; createdAt: string; participants?: (string | { phoneNumber: string })[] }[] }>(env, "/calls", { participant: l.phone, "createdAt[gte]": nowIso(leadAt), limit: 30 }).catch(() => ({ data: [] }));
      // Matched by number here too, in case Quo does not filter by participant.
      const withThem = (k: { participants?: (string | { phoneNumber: string })[] }) => (k.participants ?? []).some((p) => normalizePhone(typeof p === "string" ? p : p.phoneNumber) === l.phone);
      calls = (d.data ?? []).filter((k) => k.id !== l.callId && withThem(k) && k.duration >= 20 && !["missed", "no-answer", "abandoned", "busy", "failed", "canceled"].includes(k.status)).map((k) => Date.parse(k.createdAt) || 0);
    }
  }
  // Jobber lists only the first 20 quotes and 10 jobs: a client with more is read again from the newest end.
  let quotes = clients.flatMap((h) => h.quotes.nodes.map((q) => q.createdAt));
  let jobs = clients.flatMap((h) => (h.jobs.nodes ?? []).map((j) => j.createdAt));
  for (const h of clients.filter((h) => h.quotes.nodes.length >= 20 || h.jobs.totalCount > (h.jobs.nodes ?? []).length).slice(0, 2)) {
    const d = await gql<{ client: { quotes: { nodes: { createdAt: string | null }[] }; jobs: { nodes: { createdAt: string | null }[] } } | null }>(env, "dunzo", `query($id: EncodedId!) { client(id: $id) { quotes(last: 20) { nodes { createdAt } } jobs(last: 10) { nodes { createdAt } } } }`, { id: h.id });
    quotes = quotes.concat((d.client?.quotes.nodes ?? []).map((q) => q.createdAt));
    jobs = jobs.concat((d.client?.jobs.nodes ?? []).map((j) => j.createdAt));
  }
  let stage: string | null = null, oppStatus: string | null = null;
  if (x.ct) {
    const { stageIds } = await import("./flowwatch");
    const { STAGES } = await import("./flows");
    const { listOpportunitiesDated } = await import("./ghl");
    const opps = await listOpportunitiesDated(credsFor(env, "dunzo"), x.ct.id).catch(() => []);
    // Only the lead's own opportunity counts: an old one sitting in Quote Sent is not the team acting on this lead.
    const opp = leadOpp(opps, l.oppId, leadAt, STAGES.dunzo.pipeline);
    if (opp) {
      oppStatus = opp.status ?? null;
      const names = Object.fromEntries(Object.entries(await stageIds(env, "dunzo")).map(([n, i]) => [i, n]));
      stage = names[opp.pipelineStageId ?? ""] ?? null;
    }
  }
  return actionedWhy({ leadAt, quotes, outbound, quoOut, stage, oppStatus, calls, jobs, requests: clients.flatMap((h) => (h.requests?.nodes ?? []).map((r) => r.createdAt)) });
}

/** The holding reply when a safe answer could not be written: checked like every other text, plainer if it fails. Pure. */
export function holdText(first: string | null | undefined): string {
  const t = plainPunctuation(`Thanks ${first?.trim() || "for your message"}, we have got this and someone from the team will come back to you shortly. ${TEAM_SIGN}`);
  return qbTextProblems(t).length ? `Thanks for your message, we have got this and someone from the team will come back to you shortly. ${TEAM_SIGN}` : t;
}
const pacificDay = (now: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date(now));
const teamPhones = (env: Env): string[] => [env.ALERT_PHONE, ...String(E(env).LEAD_ALERT_PHONES ?? "").split(",")].map((x) => normalizePhone(x ?? "")).filter((x): x is string => !!x);

/**
 * One step on one lead: checks, reads what is known, works out what is still needed and the next move, and does it
 * (in preview: writes down what it would do). Returns a short note of what happened.
 * In approve and live a customer message Quote draft took over is always answered: if the step ends without a text
 * to them (the team has it now, it was handed over, an error), the usual answer is written for it instead.
 */
export async function stepLead(env: Env, row: QbRow, mode: QbMode, why: Due["why"], now = Date.now(), dry = false, anyHour = false): Promise<string> {
  const l: QbLead = JSON.parse(JSON.stringify(row.body));
  if (!OPEN_STATUSES.includes(l.status)) return "nothing to do";
  // A lead worked in another mode: a preview lead is never carried into approve or live (the customer never got those texts).
  if (!qbMayStep(mode, l)) {
    if (!qbActs(mode)) return "worked in approve or live: preview leaves it alone";
    l.status = nextStatus(l.status, "notours");
    logIt(l, "Worked in preview, so Quote draft leaves it to the team now that it texts for real.", now);
    if (!dry) await saveLead(env, row.id, l);
    return "worked in preview: skipped";
  }
  const stepAt = nowIso(now);
  const save = async (what: string) => { logIt(l, what, now); if (!dry) await saveLead(env, row.id, l); return what; };
  if (why === "stale") { l.lastStepAt = stepAt; l.ranAs = mode; l.status = nextStatus(l.status, "noreply"); return save("No reply for 7 days: stopped."); }
  const A = await import("./agentlive");
  const look = anyHour && !qbActs(mode);
  // A preview run from the dashboard may look at any hour: it sends nothing.
  if (!A.inWindow(env) && !look) return "outside sending hours";
  // Days off: nothing new is started and no draft is made; an answer to a customer who wrote in still goes.
  if (why !== "reply" && !look && (await import("./batch")).isBlackout(env.BLACKOUT_DATES, pacificDay(now))) return "day off";
  // Only one run works a lead at a time.
  if (!dry && !(await claimLead(env, row, stepAt))) return "another run has this lead";
  l.lastStepAt = stepAt;
  l.ranAs = mode;
  const st: StepState = { stepAt, answered: false, deferred: false };
  const what = await stepCore(env, row, l, mode, why, now, dry, st, save);
  // The customer's message must not go unanswered (owner, 2026-12-09).
  const open = OPEN_STATUSES.includes(l.status);
  if (qbActs(mode) && !dry && l.contactId && !st.answered && (!st.deferred || !open)) {
    try {
      const late = await latestIn(env, l.contactId);
      const lateNew = !!late && (Date.parse(late.at) || 0) > (Date.parse(stepAt) || 0);
      // Unanswered: the message this step was for (unless the draft it planned answers it on the next run), a message
      // they sent before a draft step that ended without the closing text, or one sent while this step ran on a lead the
      // Quote draft no longer has.
      const wroteSinceAsk = (Date.parse(l.lastInboundAt ?? "") || 0) > (Date.parse(l.lastAskAt ?? "") || 0);
      const msg = lateNew && !open ? late!.text
        : why === "reply" && !(open && l.draftDue) ? l.lastInboundBody ?? late?.text ?? null
        : why === "draft" && !open && wroteSinceAsk ? l.lastInboundBody ?? null
        : null;
      if (msg) {
        await A.agentInbound(env, "dunzo", l.contactId, msg, false, { stored: true, noQb: true });
        logIt(l, "Their message was passed to the usual answer, as Quote draft sent nothing back.", now);
        await saveLead(env, row.id, l);
      }
    } catch (e) { logIt(l, "Could not pass their message on: " + (e as Error).message.slice(0, 120), now); await saveLead(env, row.id, l).catch(() => undefined); }
  }
  return what;
}

async function stepCore(env: Env, row: QbRow, l: QbLead, mode: QbMode, why: Due["why"], now: number, dry: boolean, st: StepState, save: (what: string) => Promise<string>): Promise<string> {
  const A = await import("./agentlive");
  const c = credsFor(env, "dunzo");
  const acts = qbActs(mode) && !dry;
  // A failure that keeps coming back is handed to the team instead of being tried for days.
  const failed = async (what: string) => {
    errorIt(l, what, now);
    // Tried again in 15 minutes. A message they sent is answered by the usual answer instead (see stepLead), so it is used up.
    if (!(why === "reply" && acts)) l.lastStepAt = row.body.lastStepAt ?? null;
    if ((l.errors ?? []).some((x) => x.n >= 4)) {
      l.status = nextStatus(l.status, "handoff");
      if (acts) await alertTeam(env, `Quote draft: kept hitting a problem with ${l.name} (${what.slice(0, 100)}). Over to you.`).catch(() => undefined);
      return true;
    }
    return false;
  };
  if (why === "reply") {
    if (l.lastInboundBody) logIt(l, `They wrote: "${l.lastInboundBody.slice(0, 120)}"`, now);
    // Something new from them: anything planned before it is worked out again (they may have said never mind).
    l.draftDue = false;
  }
  try {
    // The contact. A brand new caller is added to GoHighLevel only when Quote draft is really texting.
    if (!l.contactId && l.phone) {
      const d = await ghlRaw<{ contact?: { id?: string } | null }>(c, "GET", `/contacts/search/duplicate?locationId=${c.locationId}&number=${enc(l.phone)}`).catch(() => ({ contact: null }));
      if (d.contact?.id) l.contactId = d.contact.id;
      else if (acts) l.contactId = await (await import("./flowlive")).upsertContact(c, { name: PLACEHOLDER_NAMES.includes(l.name) ? "" : l.name, phone: l.phone }, { source: l.source === "text" ? "Quo Text" : "Quo Call" });
    }
    const ct = l.contactId ? await getContact(c, l.contactId) : null;
    if (ct) {
      if (A.isPromo(env, (ct.tags ?? []).map((t) => t.toLowerCase().trim()))) { l.status = nextStatus(l.status, "notours"); return save("Promo customer: Gus has them."); }
      const bad = await A.unsafe(env, ct);
      if (bad) { l.status = nextStatus(l.status, "unsafe"); return save(`Stopped: ${bad}.`); }
      if (!l.phone) l.phone = normalizePhone(ct.phone) ?? null;
    }
    // The team's own numbers (a test lead, someone on the team filling in the form) get nothing.
    if (l.phone && teamPhones(env).includes(l.phone)) { l.status = nextStatus(l.status, "notours"); return save("One of the team's own numbers: skipped."); }
    const { findClientsByPhones } = await import("./jobber");
    const clients = l.phone ? ((await findClientsByPhones(env, "dunzo", [l.phone])).get(l.phone) ?? []) : [];
    const x = await gather(env, l, ct, clients);
    // The 5 minute check, again before every text and right before the draft.
    const taken = await actionedNow(env, l, x, clients);
    if (taken) { l.status = nextStatus(l.status, "actioned"); return save(`The team has it: ${taken}. Hands off.`); }
    // Nobody has actioned it in 5 minutes: Quote draft takes it over, and Kristina is told (owner, 2026-12-11).
    if (l.status === "waiting") await tellKristina(env, row.id, l, "takeover", takeoverEmail(l), acts, now);
    l.photos = [...new Set([...l.photos, ...x.photos])].slice(-30);
    l.otherPhotos = x.otherPhotos;
    const pastJobs = clients.reduce((n, h) => n + (h.jobs?.totalCount ?? 0), 0);
    if (!l.draftDue) {
      const { facts, flags } = await extract(env, l, x);
      l.facts = facts;
      const need = stillNeeded(facts, l.photos.length + (l.otherPhotos ?? 0));
      l.missing = [...need.required, ...need.helpful].map((k) => QUESTION[k].split(" (")[0]);
      const outside = !!facts.zip && !/^(942|956|957|958|959)/.test(facts.zip);
      let next = decideNext({ required: need.required, helpful: need.helpful, asks: l.asks, max: maxAsks(facts), ...flags, outside, videoOffered: (l.texts ?? []).some((t) => t.segment === "qb:video") }, !!facts.lfUnknown);
      // They went quiet for a day after our last ask: draft with what we have (if we know the job), never pretend it is complete.
      if (why === "timeout" && (next === "ask" || next === "video")) next = need.required.includes("service") || need.required.includes("address") ? "handoff" : "draft";
      if (next === "handoff") {
        l.status = nextStatus(l.status, "handoff");
        const reason = flags.notInterested ? "they said no or not now" : flags.upset ? "they sound unhappy" : outside ? `the zip ${facts.zip} looks outside the area` : flags.wantsInPerson ? "they want someone to come out in person" : "Quote draft could not get the job or the address";
        if (acts) await alertTeam(env, `Quote draft: ${l.name} is over to you (${reason}). Nothing more will be texted by the app.`).catch(() => undefined);
        return save(`Handed to the team: ${reason}.`);
      }
      if (next === "draft") { l.draftDue = true; return save(`Ready to draft${need.required.length ? " with gaps: " + need.required.join(", ") : ""}. The draft is made on the next run.`); }
      // ask or video
      const ask = next === "video" ? [] : nextAsk(need, bigWork(facts));
      const how = next === "video" ? "video" : why === "first" || !(l.texts ?? []).length ? "first" : why === "reply" ? "reply" : "followup";
      const latest = [...x.th].reverse().find((m) => m.direction === "inbound")?.body ?? l.lastInboundBody ?? "";
      const w = await writeAsk(env, l, x, ask, how, why === "reply" && l.lastInboundBody ? l.lastInboundBody : latest);
      if (!w.text) {
        // A reply that could not be written safely: a short holding reply, and over to the team.
        if (why === "reply") {
          const r = await sendIt(env, mode, l, ct, "qb:reply", holdText(ct?.firstName), null, now, st);
          if (r === null) return save("They wrote again while this was being written: answered on the next run.");
          l.status = nextStatus(l.status, "handoff");
          if (acts) await alertTeam(env, `Quote draft: could not write a safe reply to ${l.name} (${w.why}). A holding reply ${r}. Over to you.`).catch(() => undefined);
          return save(`Holding reply, then handed to the team (${w.why}).`);
        }
        const gaveUp = await failed(w.why);
        return save(gaveUp ? `No text: ${w.why}. The same problem kept coming back: handed to the team.` : `No text: ${w.why}. Tried again later.`);
      }
      const seg = next === "video" ? "qb:video" : why === "reply" ? "qb:reply" : "qb:ask";
      const r = await sendIt(env, mode, l, ct, seg, w.text, w.slot, now, st);
      if (r === null) return save("They wrote again while this was being written: answered on the next run.");
      l.asks++;
      l.lastAskAt = nowIso(now);
      l.facts.askedKeys = [...new Set([...(l.facts.askedKeys ?? []), ...ask.filter((k) => need.helpful.includes(k))])];
      for (const k of ask.filter((k) => need.required.includes(k) && ASK_TWICE.includes(k))) l.facts.askedRequired = { ...(l.facts.askedRequired ?? {}), [k]: (l.facts.askedRequired?.[k] ?? 0) + 1 };
      l.status = nextStatus(l.status, "asked");
      return save(`${next === "video" ? "Offered a video call with Clark" : `Asked about ${ask.join(" and ") || "the next step"}`} (ask ${l.asks} of ${maxAsks(l.facts)}): ${r}.`);
    }
    // The draft.
    const products: JobberProduct[] = await listProducts(env, "dunzo");
    // What past jobs taught us (one read): a line in the team note and the email where this lead's facts carry a known bias.
    const JL = await import("./joblearn");
    const ls = await JL.lessonsNow(env).catch(() => null);
    const learned = ls ? JL.quoteHints(ls.lessons, ls.off, JL.qbHintFrom(l.facts)) : [];
    const d = buildDraft(l.facts, products, { pastJobs, photos: l.photos.length + (l.otherPhotos ?? 0), learned });
    // What similar finished jobs really had (one read, code only): team lines only. Added after the draft is built, so the
    // facts, the questions, the lines and the prices are exactly as without it.
    const SJ = await import("./similar");
    const hist = await SJ.histFor(env, "dunzo").catch(() => null);
    if (hist) { const sl = SJ.simHints(hist, SJ.probeOfFacts(l.facts), SJ.fieldsForFacts(l.facts), pacificDay(now)).slice(0, 3); if (sl.length) d.similar = sl; }
    if (!d.lines.length) { l.status = nextStatus(l.status, "handoff"); if (acts) await alertTeam(env, `Quote draft: nothing to quote for ${l.name} yet. Over to you.`).catch(() => undefined); return save("Nothing to quote: handed to the team."); }
    const note = teamNote(l, d, x.said);
    const summaryLines = d.lines.map((x2) => ({ name: x2.name, qty: x2.quantity, price: x2.unitPrice, recommended: x2.recommended }));
    if (!acts) {
      l.quote = { id: "", quoteNumber: "preview", jobberWebUri: "", total: d.total, options: d.options, lines: summaryLines, preview: true };
      l.wouldSend = doneText(ct?.firstName, !d.missing.length);
      l.texts = [...(l.texts ?? []), { at: nowIso(now), segment: "qb:done", text: l.wouldSend, status: "would send" as const }].slice(-20);
      l.status = nextStatus(l.status, "drafted");
      l.draftDue = false;
      await tellKristina(env, row.id, l, "draft", draftEmail(l.name, { quoteNumber: "N", total: d.total, options: d.options, link: null }, d), false, now);
      return save(`Preview: would make draft "${d.title}" for $${d.total}${d.options ? ` (options $${d.options})` : ""}, deposit ${d.deposit}%.`);
    }
    const street1 = l.facts.street1 ?? "", zip = l.facts.zip ?? "";
    if (!street1 || !zip || !ct) { l.status = nextStatus(l.status, "handoff"); await alertTeam(env, `Quote draft: ${l.name} has no full address, so no draft was made. Over to you.`).catch(() => undefined); return save("No full address: handed to the team."); }
    const Q = await import("./quote");
    const r = { phone: l.phone ?? "", firstName: ct.firstName?.trim() || (PLACEHOLDER_NAMES.includes(l.name) ? "" : l.name.split(/\s+/)[0]) || "Customer", lastName: ct.lastName?.trim() || undefined, email: (ct as { email?: string }).email || undefined, address: { street1, city: l.facts.city ?? ct.city ?? "", province: "CA", postalCode: zip } };
    const m = await Q.findClientProperty(env, r);
    if (m.pick.ambiguous) { l.status = nextStatus(l.status, "handoff"); await alertTeam(env, `Quote draft: ${l.name}'s phone matches a Jobber client whose name does not fit, so no draft was made. Over to you.`).catch(() => undefined); return save("Jobber client unclear: handed to the team."); }
    const { clientId, propertyId } = await Q.makeClientProperty(env, r, m.clientId, m.propertyId);
    const q = await gql<{ quoteCreate: { quote: { id: string; quoteNumber: string; jobberWebUri: string } | null; userErrors: { message: string }[] } }>(env, "dunzo",
      `mutation($a: QuoteCreateAttributes!) { quoteCreate(attributes: $a) { quote { id quoteNumber jobberWebUri } userErrors { message } } }`,
      { a: quoteAttributes(clientId, propertyId, d, note, l.photos) });
    if (!q.quoteCreate.quote) throw new Error("Jobber did not make the quote: " + q.quoteCreate.userErrors.map((e) => e.message).join("; "));
    const made = q.quoteCreate.quote;
    l.quote = { ...made, total: d.total, options: d.options, lines: summaryLines };
    l.status = nextStatus(l.status, "drafted");
    l.draftDue = false;
    await tellKristina(env, row.id, l, "draft", draftEmail(l.name, { quoteNumber: made.quoteNumber, total: d.total, options: d.options, link: made.jobberWebUri || null }, d), true, now);
    const pinged = await teamPing(env, pingText(l.name, { quoteNumber: made.quoteNumber, total: d.total, options: d.options, missing: d.missing })).catch(() => false);
    const t = doneText(ct.firstName, !d.missing.length);
    const res = qbTextProblems(t).length ? "the closing text broke a rule, not sent" : (await sendIt(env, mode, l, ct, "qb:done", t, null, now, st)) ?? "not sent, they wrote again meanwhile (their message gets the usual answer)";
    return save(`Draft quote #${made.quoteNumber} made in Jobber ($${d.total}${d.options ? `, options $${d.options}` : ""}, deposit ${d.deposit}%). ${emailNames(draftEmails(env))} emailed${pinged ? ", extra text sent" : ""}. Closing text: ${res}.`);
  } catch (e) {
    const gaveUp = await failed((e as Error).message);
    return save(`Problem: ${(e as Error).message.slice(0, 200)}${gaveUp ? ". The same problem kept coming back: handed to the team." : ""}`);
  }
}

// ---------- The minute run ----------
/**
 * Which job this minute has: finding leads on even minutes (the Quo and GoHighLevel reads), a step on odd ones. Minutes
 * that belong to runs further down the minute chain are left to them: the call marker (:x1, :x6), Dunzo's scoreboard
 * (:10, :25, :40, :55), the booking calendars (:x8) and the material checklists (:x9, Rivet's only minute). Pure.
 */
export function qbSlot(minute: number): "find" | "step" | null {
  if (minute % 5 === 1 || minute % 15 === 10 || minute % 10 === 8 || minute % 10 === 9) return null;
  if (minute % 2 === 0) return "find";
  return minute % 2 === 1 ? "step" : null;
}

/** Every minute: finds new leads or steps one lead, by qbSlot. True when it did work (the minute run then stops). */
export async function qbTick(env: Env, now = Date.now(), o: { mode?: QbMode; force?: boolean } = {}): Promise<boolean | Record<string, unknown>> {
  const real = qbMode(env);
  const mode = o.mode ?? real;
  if (mode === "off") return false;
  const out: Record<string, unknown> = { mode };
  const slot = o.force ? "both" : qbSlot(new Date(now).getUTCMinutes());
  if (!slot) return false;
  if (slot !== "step") {
    const f = await findLeads(env, now).catch((e) => ({ added: [] as string[], calls: 0, errors: [(e as Error).message], heavy: false, reads: 0 }));
    out.found = f;
    // A find that read a call or added a lead has used a run's share of outside calls: the minute run stops there. A plain
    // look (about six reads) leaves the rest to the flow watcher.
    if (!o.force) return f.heavy || f.added.length > 0;
    // From the dashboard: a run that read a call has used its share, so the step waits for the next press.
    if (f.heavy) return { ...out, step: "a call or text was read: press again to step a lead" };
  }
  let rows = await loadOpen(env, now);
  // Leads worked in preview are closed (a few a run) once Quote draft texts for real; they are never carried over.
  if (qbActs(mode) && !(o.force && mode === "preview")) {
    const carried = rows.filter((r) => !qbMayStep(mode, r.body)).slice(0, 3);
    for (const r of carried) await stepLead(env, r, mode, "first", now).catch(() => undefined);
    if (carried.length) { rows = rows.filter((r) => !carried.includes(r)); if (!o.force) return true; }
  }
  const due = pickDue(rows.filter((r) => qbMayStep(mode, r.body)), now);
  if (!due) return o.force ? { ...out, step: "nothing due" } : false;
  const row = rows.find((r) => r.id === due.id)!;
  // A forced preview run on a lead the live Quote draft has: works it out, saves nothing.
  const dry = !!o.force && mode === "preview" && qbActs(real);
  const what = await stepLead(env, row, mode, due.why, now, dry, !!o.force).catch((e) => `Problem: ${(e as Error).message}`);
  out.step = { lead: row.body.name, why: due.why, what };
  return o.force ? out : !["outside sending hours", "day off", "another run has this lead"].includes(what);
}

/**
 * A customer wrote in. Called from the agents' inbound handler (and the photo handler). Their message is written down as
 * its own row (kind qbin), never into the lead, so a step that is running cannot save over it. Returns true when the
 * Quote draft answers it itself (approve or live, while it is gathering: see qbAnswers), so the usual answer is not
 * written. In preview it is only written down, and the usual answer still goes.
 */
export async function qbInbound(env: Env, a: Account, contactId: string, body: string, now = Date.now()): Promise<boolean> {
  if (a !== "dunzo") return false;
  const mode = qbMode(env);
  if (mode === "off") return false;
  const row = await leadFor(env, contactId);
  if (!row || !OPEN_STATUSES.includes(row.body.status)) return false;
  const { needsNoAnswer } = await import("./agentlive");
  if (!needsNoAnswer(body) || /^\[sent a photo/.test(body)) {
    await sb(env, "POST", "library", { company: "dunzo", kind: "qbin", body: { contactId, at: nowIso(now), text: body.slice(0, 600) } }, "return=minimal");
  }
  return qbAnswers(mode, row.body, now);
}
