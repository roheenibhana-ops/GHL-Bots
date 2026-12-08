/** Shared reads and writes for the scoreboard pages inside the app. Everything goes through the service key in the Worker. */
import type { Env } from "../types";
import { sb as rawSb, sbAll as rawSbAll } from "../db";

/**
 * Which company's scoreboard a request is for. Santa's Lights keeps its numbers in the sbd_ tables and Dunzo Gutters in sbz_.
 * The pages all read "sbd_..." and this swaps the name on the way to the database, so the two can never mix.
 */
export type Unit = "lights" | "dunzo";
export const unitOf = (env: Env): Unit => ((env as unknown as { SBD_UNIT?: string }).SBD_UNIT === "dunzo" ? "dunzo" : "lights");
export const forUnit = (env: Env, unit: string | null | undefined): Env => (unit === "dunzo" ? ({ ...env, SBD_UNIT: "dunzo" } as unknown as Env) : env);
const tbl = (env: Env, path: string) => (unitOf(env) === "dunzo" ? path.replace(/\bsbd_/g, "sbz_") : path);
export const sb = (<T>(env: Env, method: string, path: string, ...rest: unknown[]) => (rawSb as unknown as (...a: unknown[]) => Promise<T>)(env, method, tbl(env, path), ...rest)) as typeof rawSb;
export const sbAll = (<T>(env: Env, path: string, ...rest: unknown[]) => (rawSbAll as unknown as (...a: unknown[]) => Promise<T[]>)(env, tbl(env, path), ...rest)) as typeof rawSbAll;
import { todayLA } from "./dates";
import { shiftYear } from "./trends";

export type Handler = (env: Env, req: Request, url: URL) => Promise<unknown>;
export type Row = Record<string, any>;

/** Today's date in Sacramento, YYYY-MM-DD. */
export const today = (): string => todayLA();

/** Every hand-kept table of the old scoreboard, by name (settings, sales_people, payroll_labor, marketing_spend, marketing_budget, last_season, kpi_plan, sales_comp, sales_pay, org_goals, slip_settings, slip_employees, review_snapshots). One call. */
export async function cfgAll(env: Env): Promise<Record<string, any>> {
  const rows = await sb<{ key: string; body: unknown }[]>(env, "GET", "sbd_config?select=key,body");
  return Object.fromEntries(rows.map((r) => [r.key, r.body]));
}
export async function cfgGet<T>(env: Env, key: string, fallback: T): Promise<T> {
  const rows = await sb<{ body: T }[]>(env, "GET", `sbd_config?key=eq.${encodeURIComponent(key)}&select=body`);
  return rows[0]?.body ?? fallback;
}
export async function cfgSet(env: Env, key: string, body: unknown): Promise<void> {
  await sb(env, "POST", "sbd_config?on_conflict=key", { key, body, updated_at: new Date().toISOString() }, "resolution=merge-duplicates,return=minimal");
}

/** The day by day totals (the old scoreboard's daily_totals view), two years back, oldest first. */
export const dailyRows = (env: Env, day = today()): Promise<Row[]> => sbAll<Row>(env, `sbd_daily_totals?select=*&date=gte.${shiftYear(day, -2)}&order=date`);

/** Midnight Pacific at the start of a day, ready to put in a query (the old scoreboard writes it the same way, at -08:00). */
export const fromDay = (day: string): string => encodeURIComponent(`${day}T00:00:00-08:00`);

/** Rows of sbd_events. `query` is the PostgREST filter after the select, e.g. "stage=eq.lead&status=eq.active&occurred_at=gte." + fromDay(d). */
export const events = (env: Env, select: string, query: string): Promise<Row[]> => sbAll<Row>(env, `sbd_events?select=${select}&${query}&order=occurred_at`);

/** The LA calendar day of a timestamp. */
export const dayOf = (iso: string): string => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

export async function body<T = Row>(req: Request): Promise<T> {
  return (await req.json().catch(() => ({}))) as T;
}
