import type { Env } from "../types";
import type { Handler, Row } from "./data";
import { body, cfgAll, cfgGet, cfgSet, dailyRows, events, fromDay, sb, sbAll, today } from "./data";
import { computeScoreboard } from "./scoreboard";
import { daysBetween, mondayOf } from "./dates";
import { addDays, shiftYear } from "./trends";
import { jobTime, median } from "./jobtime";
import { mergeShortNames } from "./names";
import { leftTeam } from "./sales";
import { laborView, lastSeasonLabor, production, salesWeek, sellingGap, yearOverYear } from "./warehouse";
import { monthRange, slipTable, slipTone } from "./slips";
import { isStatusTag, parseTagRules, productForTag, sourceForTag } from "./tagRules";
import { clientIdsSince, quoteNumbersSince, tagSurvey } from "./sync";
import type { Gql } from "./sync";
import { sbdGql } from "./run";
import { reviewsNow } from "./reviews";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const num = (v: unknown): number => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const isDay = (v: unknown): v is string => typeof v === "string" && DATE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

// ---------------------------------------------------------------- Warehouse screen

export type SlipInfo = { count: number; threshold: number; over: string[]; near: string[] };

/** Slips this month and anyone at, or within two of, the escalation limit (the old scoreboard's useSlipSummary). Pure. */
export function slipSummary(slips: { employee: string }[], threshold: unknown): SlipInfo {
  const limit = Number(threshold) || 8;
  const by: Record<string, number> = {};
  for (const r of slips) by[r.employee] = (by[r.employee] ?? 0) + 1;
  const list = Object.entries(by);
  return { count: slips.length, threshold: limit, over: list.filter(([, n]) => n >= limit).map(([n]) => n), near: list.filter(([, n]) => n >= limit - 2 && n < limit).map(([n]) => n) };
}

export interface WarehouseInput {
  settings: Row; rows: Row[]; marketing: Row[]; payroll: Row[]; today: string;
  /** Finished jobs since labor tracking began: occurred_at, labor_hours, labor_hours_per_person, job_kind. */
  jobs: Row[];
  /** Finished jobs with hours per person over the same days last year. */
  lastYearJobs: Row[];
  /** sbd_sales_daily from one year before the season start. */
  salesRows: Row[];
  lastSeason: Row[]; plan: Row | null; people: Row[];
  /** New clients since the season start, and how many of them have no lead source. Null when they could not be read. */
  leads: { total: number; missing: number } | null;
  slipInfo: SlipInfo | null;
}

/** Everything the warehouse screen shows, worked out the way the old scoreboard's Dashboard and WarehouseScreen do. Pure. */
export function warehouseView(i: WarehouseInput) {
  const { settings, rows, today } = i;
  const sb = computeScoreboard(settings, rows, today, i.marketing as never, i.payroll as never);
  const jt = jobTime(i.jobs.filter((r) => num(r.labor_hours_per_person) > 0), today);
  const salesRows = mergeShortNames(i.salesRows);
  const costedRows = i.jobs.filter((r) => r.job_kind !== "removal" && num(r.labor_hours) > 0);
  const costed = { jobs: costedRows.length, hours: costedRows.reduce((a, r) => a + Number(r.labor_hours), 0) };
  // Last year's install speed over the same days: hours per person per finished job, where timesheets were logged.
  const kind = (k: string): number | null => {
    const list = i.lastYearJobs.filter((r) => r.job_kind === k);
    return list.length >= 3 ? median(list.map((r) => r.labor_hours_per_person)) : null;
  };
  const lastSpeed = { christmas: kind("christmas"), permanent: kind("permanent") };
  // Who is on the sales team today: everyone who has not left (the last day still counts).
  const team = i.people.filter((p) => !p.end_date || p.end_date >= today);
  const goal = Number(settings.revenue_goal) || 0;
  const prod: Row = production({ salesRows, installed: sb.revenue.installed, goal, seasonStart: settings.season_start, seasonEnd: settings.season_end, today, fallbackJob: Number(i.plan?.avg_ticket) || 2500, slips: i.slipInfo?.count ?? 0 });
  prod.expected = sb.revenue.seasonShare;
  const week = rows.filter((r) => r.date >= mondayOf(today) && r.date <= today);
  // The rate is the scoreboard's own (real payroll where there is some), so the screen and the Scoreboard always agree.
  const l = laborView({ rows, laborStart: settings.labor_tracking_start || settings.season_start, today, target: sb.labor.target / 100, costedJobs: costed.jobs, laborHours: costed.hours });
  return {
    today,
    santa: {
      progress: sb.revenue.pct, pace: sb.revenue.seasonShare, status: sb.revenue.status,
      jobsThisWeek: week.reduce((a, r) => a + Number(r.jobs_sold), 0), newThisWeek: week.reduce((a, r) => a + Number(r.leads), 0),
      daysToChristmas: Math.max(0, daysBetween(today, `${today.slice(0, 4)}-12-24`)), soldCount: sb.close.jobs, newCount: sb.strip.leads,
    },
    ...salesWeek({ rows, salesRows, people: team, left: leftTeam(i.people, today, mondayOf(today)), plan: i.plan, today, weeklyTarget: Number(settings.sales_revenue_per_week) || 0 }),
    production: prod,
    gap: sellingGap({ goal, installed: sb.revenue.installed, scheduled: sb.backlog.dollars, avgTicket: prod.avgJob, today, deadline: settings.season_end }),
    yoy: yearOverYear({ rows, salesRows, seasonStart: settings.season_start, today, lastSeason: i.lastSeason as never, speeds: { christmas: { now: jt?.christmas?.hours ?? null, then: lastSpeed.christmas }, permanent: { now: jt?.permanent?.hours ?? null, then: lastSpeed.permanent } } }),
    lastLabor: lastSeasonLabor(i.lastSeason),
    jobTime: jt,
    missing: i.leads,
    labor: sb.labor.tracked ? { ...l, rate: sb.labor.rate, ok: sb.labor.ok } : l,
    slips: i.slipInfo,
  };
}

const warehouse: Handler = async (env) => {
  const day = today();
  const cfg = await cfgAll(env);
  const settings = cfg.settings as Row | undefined;
  if (!settings) throw new Error("The scoreboard's goals and settings have not been copied in yet.");
  const rows = await dailyRows(env, day);
  const laborFrom = settings.labor_tracking_start || settings.season_start;
  const jobs = await events(env, "occurred_at,labor_hours,labor_hours_per_person,job_kind", `stage=eq.installed&status=eq.active&and=(or(labor_hours.gt.0,labor_hours_per_person.gt.0),or(job_kind.is.null,job_kind.neq.removal))&occurred_at=gte.${fromDay(laborFrom)}`);
  const lastFrom = shiftYear(settings.season_start, -1);
  const lastYearJobs = await events(env, "labor_hours_per_person,job_kind", `stage=eq.installed&status=eq.active&labor_hours_per_person=gt.0&or=(job_kind.is.null,job_kind.neq.removal)&occurred_at=gte.${fromDay(lastFrom)}&occurred_at=lt.${encodeURIComponent(`${shiftYear(day, -1)}T23:59:59-08:00`)}`);
  const salesRows = await sbAll<Row>(env, `sbd_sales_daily?select=*&date=gte.${lastFrom}&order=date,salesperson`);
  const leadRows = await events(env, "lead_source", `stage=eq.lead&status=eq.active&occurred_at=gte.${fromDay(settings.season_start)}`).catch(() => null);
  const month = monthRange(day);
  const slipRows = await sbAll<{ employee: string }>(env, `sbd_slips?select=employee,slip_date&slip_date=gte.${month.from}&slip_date=lte.${month.to}&order=slip_date,id`).catch(() => null);
  return warehouseView({
    settings, rows, today: day, marketing: cfg.marketing_spend ?? [], payroll: cfg.payroll_labor ?? [], jobs, lastYearJobs, salesRows,
    lastSeason: cfg.last_season ?? [], plan: cfg.kpi_plan ?? null, people: cfg.sales_people ?? [],
    leads: leadRows ? { total: leadRows.length, missing: leadRows.filter((r) => r.lead_source == null || r.lead_source === "").length } : null,
    slipInfo: slipRows ? slipSummary(slipRows, (cfg.slip_settings as Row | undefined)?.threshold) : null,
  });
};

// ---------------------------------------------------------------- Yellow slips

const DEFAULT_RULE = { threshold: 8, escalate_to: "the Field Operations Manager and the Director of Operations" };
const STARTING = /^starting total/i;
const reasonKey = (t: unknown) => String(t ?? "").trim().toLowerCase().replace(/[.!\s]+$/, "");
type Employee = { name: string; sort?: number };
type Slip = { id?: string; employee: string; slip_date: string; note?: string | null; created_at?: string };

const sortEmployees = (list: Employee[]) => [...list].sort((a, b) => num(a.sort) - num(b.sort) || String(a.name).localeCompare(String(b.name)));

/** The month's yellow slip page: the table per person per week, who to escalate, why slips happened, and the slips themselves. Pure. */
export function slipsView(slips: Slip[], employees: Employee[], rule: { threshold?: unknown; escalate_to?: unknown } | null, month: string) {
  const threshold = Number(rule?.threshold) || DEFAULT_RULE.threshold;
  const escalate_to = String(rule?.escalate_to ?? "") || DEFAULT_RULE.escalate_to;
  const names = sortEmployees(employees).map((e) => e.name);
  const t = slipTable(slips, names, month);
  const table = { weeks: t.weeks, total: t.total, rows: t.rows.map((r: { name: string; perWeek: number[]; total: number }) => ({ ...r, tone: slipTone(r.total, threshold) })), weekTotals: t.weeks.map((_: unknown, i: number) => t.rows.reduce((a: number, r: { perWeek: number[] }) => a + r.perWeek[i], 0)) };
  // Why the slips happened this month, most common first (the starting totals carried over from the Word tracker have no reason).
  const by = new Map<string, { text: string; n: number }>();
  for (const s of slips) {
    if (!s.note || STARTING.test(s.note)) continue;
    const k = reasonKey(s.note);
    if (!by.has(k)) by.set(k, { text: s.note.trim(), n: 0 });
    by.get(k)!.n++;
  }
  return {
    month, range: monthRange(month), threshold, escalate_to, employees: names, table,
    over: table.rows.filter((r: { total: number }) => r.total >= threshold).map((r: { name: string; total: number }) => ({ name: r.name, total: r.total })),
    why: [...by.values()].sort((a, b) => b.n - a.n),
    slips: slips.map((s) => ({ id: s.id, employee: s.employee, date: s.slip_date, note: s.note ?? "" })),
  };
}

/** What a new slip must have before it is stored (the old form's checks). Pure. */
export function checkSlip(b: { employee?: unknown; date?: unknown; note?: unknown }): { employee: string; slip_date: string; note: string } {
  const employee = String(b.employee ?? "").trim();
  if (!employee) throw new Error("Add an employee first.");
  if (!isDay(b.date)) throw new Error("Pick the date of the slip.");
  const note = String(b.note ?? "").trim();
  if (note.length < 3) throw new Error("Say why the yellow slip exists (for example: bulb out). It is needed for accountability.");
  return { employee, slip_date: b.date, note };
}

const slips: Handler = async (env, req, url) => {
  if (req.method === "POST") {
    const b = await body(req);
    if (b.do === "add") {
      await sb(env, "POST", "sbd_slips", checkSlip(b), "return=minimal");
      return { ok: true };
    }
    if (b.do === "remove") {
      if (!/^[0-9a-f-]{36}$/i.test(String(b.id ?? ""))) throw new Error("That slip could not be found.");
      await sb(env, "DELETE", `sbd_slips?id=eq.${b.id}`, undefined, "return=minimal");
      return { ok: true };
    }
    if (b.do === "addEmployee") {
      const name = String(b.name ?? "").trim();
      if (!name) throw new Error("Type the employee's name.");
      const list = await cfgGet<Employee[]>(env, "slip_employees", []);
      if (list.some((e) => String(e.name).toLowerCase() === name.toLowerCase())) throw new Error(`${name} is already on the list.`);
      await cfgSet(env, "slip_employees", [...list, { name, sort: list.length + 1 }]);
      return { ok: true };
    }
    if (b.do === "removeEmployee") {
      // Their recorded slips are kept.
      const list = await cfgGet<Employee[]>(env, "slip_employees", []);
      await cfgSet(env, "slip_employees", list.filter((e) => e.name !== b.name));
      return { ok: true };
    }
    if (b.do === "rule") {
      await cfgSet(env, "slip_settings", { threshold: Math.max(1, parseInt(String(b.threshold), 10) || 8), escalate_to: String(b.escalate_to ?? "").trim() || DEFAULT_RULE.escalate_to });
      return { ok: true };
    }
    throw new Error("Unknown action.");
  }
  const day = today();
  const month = isDay(url.searchParams.get("month")) ? (url.searchParams.get("month") as string) : day;
  const range = monthRange(month);
  const cfg = await cfgAll(env);
  const list = await sbAll<Slip>(env, `sbd_slips?select=id,employee,slip_date,note,created_at&slip_date=gte.${range.from}&slip_date=lte.${range.to}&order=slip_date.desc,created_at.desc,id`);
  return { today: day, earlier: addDays(range.from, -1), later: addDays(range.to, 1), ...slipsView(list, (cfg.slip_employees ?? []) as Employee[], (cfg.slip_settings ?? null) as Row | null, month) };
};

// Intake from a form or a flow (the old slip-ingest function): the same fields, and the same de-duplication by the row's own id.

/** A date as typed in Word/Excel/SharePoint: 2026-10-16, or a full timestamp, or 10/16/2026. Returns YYYY-MM-DD. */
export function parseSlipDate(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (!s) throw new Error("date is required.");
  const iso = s.slice(0, 10);
  if (DATE.test(iso) && !Number.isNaN(Date.parse(`${iso}T00:00:00Z`))) return iso;
  const us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (us) {
    const d = `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
    if (!Number.isNaN(Date.parse(`${d}T00:00:00Z`))) return d;
  }
  throw new Error(`date "${s}" must look like 2026-10-16 or 10/16/2026.`);
}

export type SlipIntake = { remove: string } | { row: { external_id: string; employee: string; slip_date: string; note: string } };

/** Reads one posted slip: { id (or external_id), employee, date, note } to add or update it, { id, deleted: true } to remove it. Pure. */
export function slipIntake(b: unknown): SlipIntake {
  if (b === null || typeof b !== "object" || Array.isArray(b)) throw new Error("Body must be a JSON object");
  const o = b as Record<string, unknown>;
  const id = String(o.id ?? o.external_id ?? "").trim();
  if (!id) throw new Error("id is required (the row's own id in the tracker, so a resend doesn't add a second slip).");
  if (o.deleted === true || String(o.deleted).toLowerCase() === "true") return { remove: id };
  const employee = String(o.employee ?? "").trim();
  if (!employee) throw new Error("employee is required.");
  return { row: { external_id: id, employee, slip_date: parseSlipDate(o.date), note: String(o.note ?? "").trim() } };
}

/** The employee list with this person added at the end when they are not on it yet (matched without regard to case), or null when they are. Pure. */
export function withEmployee(list: Employee[], name: string): Employee[] | null {
  if (list.some((p) => String(p.name).trim().toLowerCase() === name.toLowerCase())) return null;
  return [...list, { name, sort: Math.max(0, ...list.map((p) => num(p.sort))) + 1 }];
}

/** Stores one posted slip. The caller has already checked who is asking. */
export const slipIngest: Handler = async (env, req) => {
  if (req.method !== "POST") throw new Error("Method not allowed");
  const parsed = slipIntake(await req.json().catch(() => null));
  if ("remove" in parsed) {
    await sb(env, "DELETE", `sbd_slips?external_id=eq.${encodeURIComponent(parsed.remove)}`, undefined, "return=minimal");
    return { id: parsed.remove, deleted: true };
  }
  const next = withEmployee(await cfgGet<Employee[]>(env, "slip_employees", []), parsed.row.employee);
  if (next) await cfgSet(env, "slip_employees", next);
  await sb(env, "POST", "sbd_slips?on_conflict=external_id", { ...parsed.row, created_by: "Word tracker" }, "resolution=merge-duplicates,return=minimal");
  return { id: parsed.row.external_id, employee: parsed.row.employee, date: parsed.row.slip_date };
};

// ---------------------------------------------------------------- Daily hand entry

/** The day's row for sbd_manual_daily. Reviews are always saved; labor only when a number was typed, so it is never blanked. Pure. */
export function entryRow(b: { date?: unknown; reviews?: unknown; labor?: unknown }): { date: string; reviews: number; labor?: number } {
  if (!isDay(b.date)) throw new Error("Pick a date.");
  const row: { date: string; reviews: number; labor?: number } = { date: b.date, reviews: Math.max(0, parseInt(String(b.reviews), 10) || 0) };
  if (b.labor != null && String(b.labor).trim() !== "") row.labor = Math.max(0, num(b.labor));
  return row;
}

const entry: Handler = async (env, req, url) => {
  if (req.method === "POST") {
    const row = entryRow(await body(req));
    await sb(env, "POST", "sbd_manual_daily?on_conflict=date", { ...row, updated_by: "dashboard", updated_at: new Date().toISOString() }, "resolution=merge-duplicates,return=minimal");
    return { ok: true, ...row };
  }
  const day = today();
  const date = isDay(url.searchParams.get("date")) ? (url.searchParams.get("date") as string) : day;
  const rows = await sb<{ reviews: number; labor: number }[]>(env, "GET", `sbd_manual_daily?date=eq.${date}&select=reviews,labor`);
  return { today: day, date, reviews: Number(rows[0]?.reviews) || 0, labor: Number(rows[0]?.labor) || 0 };
};

// ---------------------------------------------------------------- Refresh and upkeep

/** What the upkeep page needs to know before any button is pressed. */
const upkeep: Handler = async (env) => {
  const s = await cfgGet<Row>(env, "settings", {});
  const day = today();
  const salesStart = s.sales_start || s.season_start || null;
  const tomorrow = addDays(day, 1);
  return {
    today: day, tomorrow, weekAgo: addDays(day, -7), seasonStart: s.season_start ?? null, salesStart,
    lastFrom: s.season_start ? shiftYear(s.season_start, -1) : null, lastTo: shiftYear(tomorrow, -1),
    lockCutoff: lockCutoff(salesStart, day), placeIdSet: !!String(s.google_place_id ?? "").trim(),
  };
};

/** Jobber, but it stops answering after `max` calls, so one request stays inside the Worker's limit on outside calls. */
export function capped(gql: Gql, max: number): { gql: Gql; used: () => number; hit: () => boolean } {
  let used = 0, hit = false;
  return {
    used: () => used, hit: () => hit,
    gql: async (query, variables) => {
      if (used >= max) { hit = true; return { errors: [{ message: "page limit" }] }; }
      used++;
      return gql(query, variables);
    },
  };
}

/** Records we still count that Jobber no longer has. Nothing is concluded for more than 60 at once when writing. Pure. */
export function goneFrom(counted: string[], seen: Set<string>, write: boolean, what: string): { gone: string[]; error?: string } {
  const gone = counted.filter((id) => !seen.has(id));
  if (write && gone.length > 60) return { gone, error: `${gone.length} ${what} look deleted, which is more than expected.` };
  return { gone };
}

const inList = (ids: string[]) => encodeURIComponent(`(${ids.map((id) => `"${id.replace(/["\\]/g, "")}"`).join(",")})`);
const PAGES = 38;

/**
 * Sales and new clients we still count whose quote or client was deleted in Jobber are marked cancelled. A dry run unless write=1.
 * Only acts when every page could be read, and never on more than 60 at once. One request can read 38 pages (1,900 records) from
 * Jobber, so pass part=sales or part=clients to give each its own request, and a later since date when there is more than that.
 */
const reconcile: Handler = async (env, _req, url) => {
  const q = url.searchParams;
  const part = q.get("part") ?? "both";
  if (!["sales", "clients", "both"].includes(part)) throw new Error("part must be sales, clients or both.");
  const sinceParam = q.get("since") ?? (await cfgGet<Row>(env, "settings", {})).season_start ?? "2026-09-01";
  if (!isDay(sinceParam)) throw new Error(`since "${sinceParam}" must be YYYY-MM-DD`);
  const sinceIso = new Date(`${sinceParam}T00:00:00-08:00`).toISOString();
  const write = q.get("write") === "1";
  const jobber = capped(sbdGql(env), PAGES);
  const active = (stage: string) => events(env, "external_id", `stage=eq.${stage}&status=eq.active&occurred_at=gte.${encodeURIComponent(sinceIso)}`).then((r) => r.map((x) => String(x.external_id)));
  const unread = (what: string, error?: string) => `Could not read every ${what} from Jobber (${jobber.hit() ? `more than ${PAGES} pages since ${sinceParam}; run it again with a later date` : error}).`;
  const out: Row = { mode: write ? "write" : "dry run, nothing changed", since: sinceParam };
  if (part !== "clients") {
    const found = await quoteNumbersSince(jobber.gql, sinceIso, { deadline: Date.now() + 80_000 });
    if (!found.complete) return { ...out, error: `${unread("quote", found.error)} Nothing was changed.`, pages_read: jobber.used() };
    const counted = await active("sold");
    const { gone, error } = goneFrom(counted, found.ids, write, "sales");
    if (error) return { ...out, error: `${error} Nothing was changed.`, missing: gone.slice(0, 60) };
    if (write && gone.length) {
      await sb(env, "PATCH", `sbd_events?stage=eq.sold&external_id=in.${inList(gone)}`, { status: "cancelled" }, "return=minimal");
      await sb(env, "PATCH", `sbd_sales_activity?stage=eq.sold&external_id=in.${inList(gone)}`, { status: "cancelled", updated_at: new Date().toISOString() }, "return=minimal");
    }
    Object.assign(out, { quotes_in_jobber: found.ids.size, counted_as_sold: counted.length, deleted_in_jobber: gone.length, missing: gone, updated: write ? gone.length : 0 });
  }
  // The same check for new clients: a client deleted in Jobber would otherwise stay in the lead counts and the missing source list.
  if (part !== "sales") {
    try {
      const seen = await clientIdsSince(jobber.gql, sinceIso, { deadline: Date.now() + 80_000 });
      if (!seen.complete) out.clients_error = `${unread("client", seen.error)} No clients were changed.`;
      else {
        const counted = await active("lead");
        const { gone, error } = goneFrom(counted, seen.ids, write, "clients");
        if (error) out.clients_error = `${error} No clients were changed.`;
        else {
          if (write && gone.length) await sb(env, "PATCH", `sbd_events?stage=eq.lead&external_id=in.${inList(gone)}`, { status: "cancelled" }, "return=minimal");
          Object.assign(out, { clients_in_jobber: seen.ids.size, clients_counted: counted.length, clients_deleted_in_jobber: gone.length, clients_missing: gone.slice(0, 60), clients_updated: write ? gone.length : 0 });
        }
      }
    } catch (e) {
      out.clients_error = (e as Error).message;
    }
  }
  return { ...out, pages_read: jobber.used() };
};

/** Today's Google review count, stored the way the old scoreboard stores it. */
const reviews: Handler = async (env) => {
  try {
    return await reviewsNow(env);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
};

type Survey = Awaited<ReturnType<typeof tagSurvey>>;

/** The tag survey with what the current rules make of each tag: a lead source, a kind of lighting, a status tag, or nothing yet. Pure. */
export function readTags(survey: Survey, rulesText: unknown) {
  const rules = parseTagRules(rulesText);
  const tags = survey.tags.map((t) => {
    const source = sourceForTag(t.label, rules) as string | null, lighting = productForTag(t.label) as string | null, status = isStatusTag(t.label) as boolean;
    return { ...t, source, lighting, status, open: !source && !lighting && !status };
  });
  return { ...survey, tags, open: tags.filter((t) => t.open).length };
}

/** The tags and lead sources clients really have in Jobber since a date (default the season start). Read only. */
const tags: Handler = async (env, _req, url) => {
  const s = await cfgGet<Row>(env, "settings", {});
  const since = url.searchParams.get("since") ?? s.season_start ?? "2026-07-01";
  if (!isDay(since)) throw new Error(`since "${since}" must be YYYY-MM-DD`);
  const survey = await tagSurvey(sbdGql(env), new Date(`${since}T00:00:00-08:00`).toISOString(), { deadline: Date.now() + 80_000, maxPages: 40 });
  if (!survey.complete && !survey.error) survey.error = "there are more than 2,000 clients since that date; the counts cover the first 2,000";
  return { since, ...readTags(survey, s.lead_tag_rules) };
};

/** Lead sources are locked for every client added before 1 January after the sales year. Pure. */
export function lockCutoff(salesStart: unknown, day: string): string {
  return `${Number(String(salesStart || day).slice(0, 4)) + 1}-01-01`;
}

/** The sources to lock in one request (at most `max`, to stay inside the call limit) and how many client records they cover. Pure. */
export function lockPlan(rows: { lead_source: string | null }[], max = 30) {
  const by = new Map<string, number>();
  for (const r of rows) if (r.lead_source != null && r.lead_source !== "") by.set(r.lead_source, (by.get(r.lead_source) ?? 0) + 1);
  const all = [...by.entries()].sort((a, b) => b[1] - a[1]);
  const now = all.slice(0, max);
  return { sources: now.map(([s]) => s), clients: now.reduce((a, [, n]) => a + n, 0), left: all.slice(max).reduce((a, [, n]) => a + n, 0) };
}

/**
 * Year end: copies every client's lead source into original_source, once, for clients added before the cutoff (the old
 * lock_lead_sources function). Clients already locked are left alone. GET shows how many are waiting; POST does it.
 */
const lock: Handler = async (env, req) => {
  const s = await cfgGet<Row>(env, "settings", {});
  const cutoff = lockCutoff(s.sales_start || s.season_start, today());
  const where = `stage=eq.lead&original_source=is.null&occurred_at=lt.${fromDay(cutoff)}`;
  const plan = lockPlan((await events(env, "lead_source", `${where}&lead_source=not.is.null`)) as { lead_source: string | null }[]);
  if (req.method !== "POST") return { cutoff, waiting: plan.clients + plan.left };
  for (const source of plan.sources) await sb(env, "PATCH", `sbd_events?${where}&lead_source=eq.${encodeURIComponent(source)}`, { original_source: source }, "return=minimal");
  return { cutoff, locked: plan.clients, left: plan.left };
};

/** Endpoints under /admin/dash/sbd/ops/<name>. */
export const handlers: Record<string, Handler> = { warehouse, slips, slipIngest, entry, upkeep, reconcile, reviews, tags, lock };
