// Unhappy customers: what the job and the customer are worth, and how big the gesture to make it right should be
// (owner, 2026-12-12: "the over the top gesture suggestions must look at the value of the job and the customer's total
// spend"). The budgets are the owner's for now, to change once Clark confirms: settings GESTURE_AB, GESTURE_C, GESTURE_DF,
// GESTURE_TOP_SPEND and GESTURE_CLARK_OVER on the Settings page. Read only: Jobber is only read, nothing is written there,
// and nothing here goes to a customer. The budget and the ideas are for the team.
import type { Account, Env } from "./types";
import type { Grade } from "./complaints";

// ---------- Budgets: the rules, from settings ----------
export interface Band { pctLo: number; pctHi: number; min: number; max: number }
export interface GestureRules { ab: Band; c: Band; df: Band; topSpend: number; clarkOver: number }

/** The owner's budgets (2026-12-12). "About 5%" and "about 10%" are kept as 4 to 6 and 8 to 12 percent. */
export const GESTURE_DEFAULTS = { GESTURE_AB: "4-6,25,75", GESTURE_C: "8-12,50,200", GESTURE_DF: "15-25,100,500", GESTURE_TOP_SPEND: "5000", GESTURE_CLARK_OVER: "500" } as const;
export const GESTURE_KEYS = Object.keys(GESTURE_DEFAULTS) as (keyof typeof GESTURE_DEFAULTS)[];

/**
 * One band as written in its setting: percent of the job value (one number, or a range like 15-25), then the smallest and
 * the biggest dollar amount, separated by commas ("15-25,100,500"; a % and $ are allowed). Null when it does not read. Pure.
 */
export function parseBand(s: string | undefined | null): Band | null {
  const m = String(s ?? "").trim().match(/^(\d+(?:\.\d+)?)\s*%?\s*(?:(?:-|to)\s*(\d+(?:\.\d+)?)\s*%?)?\s*,\s*\$?\s*(\d{1,6})\s*,\s*\$?\s*(\d{1,6})$/i);
  if (!m) return null;
  const pctLo = Number(m[1]), pctHi = m[2] !== undefined ? Number(m[2]) : pctLo, min = Number(m[3]), max = Number(m[4]);
  if (!(pctLo >= 0 && pctHi >= pctLo && pctHi <= 100 && min >= 0 && max >= min && max > 0 && max <= 100_000)) return null;
  return { pctLo, pctHi, min, max };
}
const parseDollars = (s: string | undefined | null): number | null => {
  const m = String(s ?? "").trim().match(/^\$?\s*(\d{1,7})$/);
  return m ? Number(m[1]) : null;
};

/** What the dashboard says when a budget setting does not read, or null when it is fine. Pure. */
export function validGesture(key: string, value: string): string | null {
  if (value.trim() === "") return null; // empty: the owner's default
  if (key === "GESTURE_TOP_SPEND" || key === "GESTURE_CLARK_OVER") { const n = parseDollars(value); return n !== null && n > 0 ? null : "Use a whole dollar amount, like 5000"; }
  return parseBand(value) ? null : "Use percent, smallest $, biggest $, like 8-12,50,200";
}

/** The rules from settings; a setting missing or bad falls back to the owner's default for that one. Pure. */
export function gestureRules(src: Record<string, string | undefined> | Env): GestureRules {
  const e = src as Record<string, string | undefined>;
  const band = (k: "GESTURE_AB" | "GESTURE_C" | "GESTURE_DF") => parseBand(e[k]) ?? parseBand(GESTURE_DEFAULTS[k])!;
  const dollars = (k: "GESTURE_TOP_SPEND" | "GESTURE_CLARK_OVER") => { const n = parseDollars(e[k]); return n !== null && n > 0 ? n : Number(GESTURE_DEFAULTS[k]); };
  return { ab: band("GESTURE_AB"), c: band("GESTURE_C"), df: band("GESTURE_DF"), topSpend: dollars("GESTURE_TOP_SPEND"), clarkOver: dollars("GESTURE_CLARK_OVER") };
}

// ---------- The budget for one customer ----------
/** 1: A or B, 2: C, 3: D or F, 4: D or F and a top customer (bumped past the top band). */
export type Level = 1 | 2 | 3 | 4;
export interface Budget { lo: number; hi: number; level: Level; bumped: boolean; clarkDecides: boolean; why: string; known: boolean; /** The grade's percent of the job went past the band and over the Clark amount: lo and hi are that raw range. */ over?: boolean }

const LEVEL_OF: Record<Grade, Level> = { A: 1, B: 1, C: 2, D: 3, F: 3 };
const LEVEL_NAME: Record<Level, string> = { 1: "A or B", 2: "C", 3: "D or F", 4: "D or F, top customer" };
export const usd = (n: number): string => "$" + Math.round(n).toLocaleString("en-US");
const round5 = (n: number) => Math.round(n / 5) * 5;

/** The band for a level. Level 4 is the D or F band with its biggest amount doubled, so a top customer can go past it. Pure. */
export function bandFor(level: Level, r: GestureRules): Band {
  if (level === 1) return r.ab;
  if (level === 2) return r.c;
  if (level === 3) return r.df;
  return { ...r.df, max: r.df.max * 2 };
}

/**
 * How much the gesture should cost: the grade's percent of the job value, kept inside the band's dollars (rounded to $5).
 * With no job value known, the band's dollar range. Lifetime spend over the top spend (both companies) moves the customer
 * up one level. Anything over the Clark amount is "Clark to decide" (owner: "anything over $500 is flagged"): that is
 * judged on the grade's percent of the job BEFORE it is kept inside the band, and then the raw range is shown (a D on a
 * $4,000 job is $600 to $1,000, Clark to decide), not the band's top. `byName`: the customer was found in Jobber by name
 * only, so the reason says to check it is the same person. Pure.
 */
export function gestureBudget(o: { grade: Grade; jobValue?: number | null; lifetime?: number | null; rules: GestureRules; byName?: boolean }): Budget {
  const r = o.rules;
  const base = LEVEL_OF[o.grade] ?? 2;
  const bumped = (o.lifetime ?? 0) > r.topSpend;
  const level = (bumped ? Math.min(4, base + 1) : base) as Level;
  const b = bandFor(level, r);
  const v = typeof o.jobValue === "number" && isFinite(o.jobValue) && o.jobValue > 0 ? o.jobValue : null;
  const clamp = (n: number) => Math.min(b.max, Math.max(b.min, n));
  let lo: number, hi: number, over = false;
  if (v === null) { lo = b.min; hi = b.max; }
  else {
    const rawLo = round5(v * b.pctLo / 100), rawHi = round5(v * b.pctHi / 100);
    lo = clamp(rawLo); hi = clamp(rawHi);
    // Past the band's top and over the Clark amount: Clark decides, and he sees what the percent really comes to.
    if (rawHi > b.max && rawHi > r.clarkOver) { over = true; lo = Math.max(b.min, rawLo); hi = rawHi; }
  }
  if (lo > hi) [lo, hi] = [hi, lo];
  const clarkDecides = over || hi > r.clarkOver;
  const pct = b.pctLo === b.pctHi ? `about ${b.pctLo}%` : `${b.pctLo} to ${b.pctHi}%`;
  const why = [
    `Grade ${o.grade}${bumped ? `, moved up to the ${LEVEL_NAME[level]} band (spent ${usd(o.lifetime ?? 0)} with us, over ${usd(r.topSpend)})` : ""}`,
    v === null ? `job value not known, so the band's ${usd(b.min)} to ${usd(b.max)}`
      : over ? `${pct} of the ${usd(v)} job comes to ${budgetText({ lo, hi })}, past the band's ${usd(b.max)}`
      : `${pct} of the ${usd(v)} job, kept between ${usd(b.min)} and ${usd(b.max)}`,
    clarkDecides ? `over ${usd(r.clarkOver)}: Clark to decide` : "",
    o.byName ? "found in Jobber by name, not phone: check it is the same person" : "",
  ].filter(Boolean).join("; ");
  return { lo, hi, level, bumped, clarkDecides, why, known: v !== null, ...(over ? { over } : {}) };
}

/** "$50 to $120", or "about $60" when both ends are the same. Pure. */
export const budgetText = (b: { lo: number; hi: number }): string => (b.lo === b.hi ? `about ${usd(b.lo)}` : `${usd(b.lo)} to ${usd(b.hi)}`);

/** The bands in words, for the reader's rules (the full scan reads many customers at once and does not know their jobs). Pure. */
export function rulesText(r: GestureRules): string {
  const line = (name: string, b: Band) => `${name}: ${b.pctLo === b.pctHi ? `about ${b.pctLo}` : `${b.pctLo} to ${b.pctHi}`}% of the job value, between ${usd(b.min)} and ${usd(b.max)}.`;
  return [
    "Gesture budgets (the cost of the gesture, on top of fixing the problem properly):",
    line("Grade A or B", r.ab), line("Grade C", r.c), line("Grade D or F", r.df),
    `A customer who has spent over ${usd(r.topSpend)} with the two companies moves up one band. Anything over ${usd(r.clarkOver)} is for Clark to decide.`,
    "When a budget is given for a customer, every gesture idea fits inside it and says roughly what it costs. Still personal, still for the team only.",
  ].join("\n");
}

/** One line for the reader about one customer's budget. Pure. */
export function budgetLine(v: UhValue | null | undefined, b: Budget): string {
  const bits = [v?.job ? `the job was ${usd(v.job.value)}` : "", v && v.lifetime.total > 0 ? `they have spent ${usd(v.lifetime.total)} with us in all` : ""].filter(Boolean);
  return `GESTURE BUDGET for this customer: ${budgetText(b)}${bits.length ? ` (${bits.join(", ")})` : ""}${b.clarkDecides ? ". Over the usual limit: say Clark decides" : ""}. Fit the gesture ideas to it.`;
}

/**
 * For the live watch, which grades the new message itself: this customer's budget at each grade, from their value. Empty
 * when nothing is known about the job or their spend. Pure.
 */
export function watchBudgetLine(v: UhValue, r: GestureRules, company?: Account | "unknown"): string {
  // The job counts only when it is with the company the message came to (the two share customers); unknown: either.
  const job = v.job && (!company || company === "unknown" || v.job.company === company) ? v.job : undefined;
  if (!job && !(v.lifetime?.total > 0)) return "";
  const at = (g: Grade) => budgetText(gestureBudget({ grade: g, jobValue: job?.value, lifetime: v.lifetime.total, rules: r }));
  const top = v.lifetime.total > r.topSpend;
  const known = [job ? `their last job was ${usd(job.value)}` : "the job value is not known", v.lifetime.total > 0 ? `they have spent ${usd(v.lifetime.total)} with us in all${top ? " (a top customer, so one band up)" : ""}` : ""].filter(Boolean).join(", ");
  return `GESTURE BUDGET for this customer (${known}): grade A or B ${at("A")}, grade C ${at("C")}, grade D or F ${at("D")}, by the grade you give. Anything over ${usd(r.clarkOver)} is for Clark to decide. Fit the gesture ideas to it.`;
}

// ---------- What the customer is worth, from Jobber (read only) ----------
export interface ValJob { value: number; company: Account; number?: number; title?: string; at?: string; kind: "job" | "quote"; parts?: number }
export interface UhValue {
  ck: string; at: string;
  job?: ValJob;
  lifetime: { dunzo: number; lights: number; total: number };
  /** Jobber clients matched in each company, and how (phone or name). */
  matched: Partial<Record<Account, number>>; by?: "phone" | "name";
  /** What was left out and why (by name: more than one client with that name in a company). */
  note?: string;
  error?: string;
  /** "Suggest gestures again": ideas asked for this customer with the budget. */
  ideas?: { at: string; fix: string[]; budget: string };
}
export const UV_KIND = "uhvalue";
/**
 * A customer's value is read once when they first appear, again when a newer complaint comes in, and otherwise at most
 * once a week (job totals and spend change slowly; the reads must not starve the conversation refresh).
 */
export const UV_FRESH_MS = 7 * 86_400_000;

type JJob = { jobNumber?: number; title?: string | null; total?: number | null; jobStatus?: string; createdAt?: string | null; completedAt?: string | null };
type JQuote = { quoteNumber?: number; title?: string | null; quoteStatus?: string; createdAt?: string | null; amounts?: { total?: number | null } | null };
export type JValClient = { id: string; name?: string | null; phones?: { number: string }[]; jobs?: { nodes: JJob[] }; quotes?: { nodes: JQuote[] } };

const isTest = (...names: (string | null | undefined)[]) => names.some((n) => /\btest(s|ing)?\b/i.test(n ?? ""));
const digits = (p?: string | null) => String(p ?? "").replace(/\D/g, "").slice(-10);
const normName = (s?: string | null) => String(s ?? "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
/** The Pacific day (YYYY-MM-DD) of a time; a bare date is taken as it is. Pure. */
export function pacDayOf(at?: string | null): string {
  const s = String(at ?? "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const t = Date.parse(s);
  return isFinite(t) ? new Date(t).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }) : "";
}

/** The clients that really are this customer: the same phone (Jobber's search is fuzzy), else the same full name. Pure. */
export function sameCustomer(clients: JValClient[], who: { phone?: string; name?: string }, by: "phone" | "name"): JValClient[] {
  if (by === "phone") { const d = digits(who.phone); return d.length === 10 ? clients.filter((c) => (c.phones ?? []).some((p) => digits(p.number) === d)) : []; }
  const n = normName(who.name);
  return n.split(" ").length >= 2 ? clients.filter((c) => normName(c.name) === n) : [];
}

/**
 * The job value and lifetime spend from the clients found in each company. Lifetime: every job's total, both companies;
 * test jobs, $0 jobs such as takedowns, and jobs archived with no work completed (cancelled) left out (Jobber archives a
 * finished job too, so `completedAt` decides). The job: in the complaint's company (either when unknown), the newest job
 * made on or before the complaint day (both in Pacific time), else the newest job, else the newest approved or converted
 * quote. Pure.
 */
/**
 * Which company the complaint is really about, from what was said (the two share customers, and a Lights customer can
 * text the Dunzo line: James wrote to Dunzo about his permanent lights). Undefined when the words point both ways or nowhere.
 */
export function subjectCompany(text: string): Account | undefined {
  const t = String(text ?? "").toLowerCase();
  const lights = /\b(christmas|holiday|lights?|lighting|minleon|pixel ?dancer|twinkly|c9|takedown|take down|wreath|bistro)\b/.test(t);
  const dunzo = /\b(gutters?|downspouts?|guards?|gutter clean|roof wash|solar|fascia|clog|filters?)\b/.test(t);
  return lights && !dunzo ? "lights" : dunzo && !lights ? "dunzo" : undefined;
}

export function valueFrom(found: Partial<Record<Account, JValClient[]>>, complaint: { company: Account | "unknown"; day?: string }): Pick<UhValue, "job" | "lifetime"> {
  const lifetime = { dunzo: 0, lights: 0, total: 0 };
  const jobs: ValJob[] = [], quotes: ValJob[] = [];
  for (const co of ["dunzo", "lights"] as Account[]) {
    for (const c of found[co] ?? []) {
      if (isTest(c.name)) continue;
      for (const j of c.jobs?.nodes ?? []) {
        const t = Number(j.total ?? 0);
        if (!(t > 0) || isTest(j.title)) continue;
        if (String(j.jobStatus ?? "").toLowerCase() === "archived" && !j.completedAt) continue;
        lifetime[co] += t;
        jobs.push({ value: t, company: co, number: j.jobNumber, title: j.title ?? undefined, at: j.createdAt ?? undefined, kind: "job" });
      }
      for (const q of c.quotes?.nodes ?? []) {
        const t = Number(q.amounts?.total ?? 0);
        if (t > 0 && ["approved", "converted"].includes(String(q.quoteStatus ?? "").toLowerCase()) && !isTest(q.title)) quotes.push({ value: t, company: co, number: q.quoteNumber, title: q.title ?? undefined, at: q.createdAt ?? undefined, kind: "quote" });
      }
    }
  }
  lifetime.dunzo = Math.round(lifetime.dunzo); lifetime.lights = Math.round(lifetime.lights);
  lifetime.total = lifetime.dunzo + lifetime.lights;
  const mine = (l: ValJob[]) => (complaint.company === "unknown" ? l : l.filter((x) => x.company === complaint.company));
  const newest = (l: ValJob[]) => [...l].sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""))[0];
  const cut = complaint.day ?? "";
  const js = mine(jobs);
  const job = (cut ? newest(js.filter((j) => j.at && pacDayOf(j.at) <= cut)) : undefined) ?? newest(js) ?? newest(mine(quotes)) ?? (complaint.company === "unknown" ? undefined : newest(jobs) ?? newest(quotes));
  if (!job) return { lifetime };
  // One project is often split into several jobs (a Lights purchase and its install): the jobs in the same company made
  // in the 120 days up to the chosen job count together.
  let out: ValJob = job;
  if (job.kind === "job" && job.at) {
    const end = Date.parse(job.at), from = end - 120 * 86400_000;
    const same = jobs.filter((j) => j.company === job.company && j.at && Date.parse(j.at) <= end && Date.parse(j.at) >= from);
    if (same.length > 1) {
      const rest = same.filter((j) => j !== job).sort((a, b) => b.value - a.value);
      out = { ...job, value: same.reduce((n, j) => n + j.value, 0), title: [job.title, ...rest.map((j) => j.title)].filter(Boolean).slice(0, 3).join(" + ") + (same.length > 3 ? " and more" : ""), parts: same.length };
    }
  }
  return { job: { ...out, value: Math.round(out.value) }, lifetime };
}

const FIELDS = "id name phones { number } jobs(first: 50, sort: [{ key: CREATED_AT, direction: DESCENDING }]) { nodes { jobNumber title total jobStatus createdAt completedAt } } quotes(first: 20) { nodes { quoteNumber title quoteStatus createdAt amounts { total } } }";

/**
 * Reads one customer from Jobber in both companies: one query each (by phone, else by full name). Throttled is thrown, so
 * the caller stops for this run and keeps the old value; any other problem in one company is noted and the other still counts.
 */
export async function readValue(env: Env, c: { ck: string; phone?: string; name?: string; company: Account | "unknown"; day?: string }, now = Date.now()): Promise<UhValue> {
  const { gql, isThrottled, errorText } = await import("./jobber");
  const by: "phone" | "name" | null = digits(c.phone).length === 10 ? "phone" : normName(c.name).split(" ").length >= 2 ? "name" : null;
  const base: UhValue = { ck: c.ck, at: new Date(now).toISOString(), lifetime: { dunzo: 0, lights: 0, total: 0 }, matched: {} };
  if (!by) return { ...base, error: "No phone or full name to look up in Jobber" };
  const found: Partial<Record<Account, JValClient[]>> = {};
  const errors: string[] = [], notes: string[] = [];
  for (const co of ["dunzo", "lights"] as Account[]) {
    try {
      const q = by === "phone"
        ? `query($t: String!) { clients(searchTerm: $t, searchFields: [PHONES], first: 3) { nodes { ${FIELDS} } } }`
        : `query($t: String!) { clients(searchTerm: $t, first: 3) { nodes { ${FIELDS} } } }`;
      const d = await gql<{ clients: { nodes: JValClient[] } }>(env, co, q, { t: by === "phone" ? digits(c.phone) : String(c.name).trim() });
      const same = sameCustomer(d.clients?.nodes ?? [], c, by);
      // By name, a company counts only when exactly one client there has that name (two "John Smith"s: neither).
      if (by === "name" && same.length > 1) { found[co] = []; notes.push(`${co === "dunzo" ? "Dunzo" : "Lights"}: ${same.length} clients with this name, not counted`); }
      else found[co] = same;
    } catch (e) {
      if (isThrottled(e)) throw e;
      errors.push(`${co === "dunzo" ? "Dunzo" : "Lights"}: ${errorText(e, 120)}`);
    }
  }
  const v = valueFrom(found, { company: c.company, day: c.day });
  return { ...base, ...v, by, matched: Object.fromEntries(Object.entries(found).map(([k, l]) => [k, l?.length ?? 0])), ...(errors.length ? { error: errors.join("; ") } : {}), ...(notes.length ? { note: notes.join("; ") } : {}) };
}

// ---------- The cache: library kind "uhvalue", one row per customer ----------
export async function valueMap(env: Env): Promise<Record<string, UhValue>> {
  const { sbAll } = await import("./db");
  const rows = await sbAll<{ body: UhValue }>(env, `library?kind=eq.${UV_KIND}&select=body&order=id.asc`);
  return Object.fromEntries(rows.filter((r) => r.body?.ck).map((r) => [r.body.ck, r.body]));
}
export async function valueOf(env: Env, ck: string): Promise<UhValue | null> {
  const { sb } = await import("./db");
  const [r] = await sb<{ body: UhValue }[]>(env, "GET", `library?kind=eq.${UV_KIND}&body->>ck=eq.${encodeURIComponent(ck)}&select=body&order=id.desc&limit=1`);
  return r?.body ?? null;
}
/** Saves a customer's value, keeping ideas already asked for (they are written only by suggestAgain). */
export async function saveValue(env: Env, v: UhValue, prev?: UhValue | null): Promise<void> {
  const { sb } = await import("./db");
  const body: UhValue = { ...v, ...(v.ideas ?? prev?.ideas ? { ideas: v.ideas ?? prev?.ideas } : {}) };
  const got = await sb<unknown[]>(env, "PATCH", `library?kind=eq.${UV_KIND}&body->>ck=eq.${encodeURIComponent(v.ck)}`, { body }, "return=representation");
  if (!got?.length) await sb(env, "POST", "library", { company: "all", kind: UV_KIND, body }, "return=minimal");
}

/**
 * Why a customer's value is due for a read, or null: "new" never read, "newer" a complaint came in after the last read
 * (found later and on the read's Pacific day or after, so a full scan run again over old complaints does not count),
 * "stale" the last read is `freshMs` old or more. Pure.
 */
export type ValueWhy = "new" | "newer" | "stale";
export function valueDue(c: { day?: string; newest?: string }, cached: { at?: string } | undefined, now: number, freshMs = UV_FRESH_MS): ValueWhy | null {
  if (!cached) return "new";
  const at = cached.at ?? "", t = Date.parse(at);
  if (!isFinite(t)) return "new";
  if (c.newest && c.newest > at && (c.day ?? "") >= pacDayOf(at)) return "newer";
  return now - t >= freshMs ? "stale" : null;
}
/**
 * Who to read next: open customers with a phone or full name only. Never read first (newest complaint first), then those
 * with a newer complaint, then values a week old or more (oldest first). Pure.
 */
export function pickValuesWhy(cands: { ck: string; resolved: boolean; day?: string; newest?: string; phone?: string; name?: string }[], cache: Record<string, { at?: string } | undefined>, now: number, n: number): { ck: string; why: ValueWhy }[] {
  const due = cands.filter((c) => !c.resolved && (digits(c.phone).length === 10 || normName(c.name).split(" ").length >= 2))
    .map((c) => ({ c, why: valueDue(c, cache[c.ck], now) })).filter((x): x is { c: typeof x.c; why: ValueWhy } => x.why !== null);
  const byDay = (a: { c: { day?: string } }, b: { c: { day?: string } }) => (b.c.day ?? "").localeCompare(a.c.day ?? "");
  const never = due.filter((x) => x.why === "new").sort(byDay);
  const newer = due.filter((x) => x.why === "newer").sort(byDay);
  const stale = due.filter((x) => x.why === "stale").sort((a, b) => (cache[a.c.ck]?.at ?? "").localeCompare(cache[b.c.ck]?.at ?? ""));
  return [...never, ...newer, ...stale].slice(0, n).map((x) => ({ ck: x.c.ck, why: x.why }));
}
export const pickValues = (...a: Parameters<typeof pickValuesWhy>): string[] => pickValuesWhy(...a).map((x) => x.ck);
/**
 * Customers whose value is read in one uhTick run, and the outside calls set aside for one: two Jobber reads, a throttle
 * retry each, a token read each (a token refresh can add more), and the save (PATCH, then POST when new).
 */
export const UV_MAX = 1;
export const UV_COST = 8;

// ---------- Suggest gestures again: one small model call for one customer ----------
/** Reads the model's {"fix":[...]} answer: two to four plain lines, no dashes. Pure. */
export function parseIdeas(raw: string): string[] {
  const m = raw.match(/\{[\s\S]*\}/);
  try {
    const j = JSON.parse(m ? m[0] : raw) as { fix?: unknown };
    return (Array.isArray(j.fix) ? j.fix : []).map((x) => String(x ?? "").replace(/\s*[–—]\s*/g, ", ").trim()).filter((x) => x.length > 3).slice(0, 4).map((x) => x.slice(0, 400));
  } catch { return []; }
}
