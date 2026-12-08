/**
 * The scoreboard's own Jobber sync, inside the app. It reads Santa's Lights Jobber with the same code as the standalone
 * scoreboard (./sync.ts is a copy) and stores the rows in the sbd_ tables, so the two can be compared number for number.
 * Read only on the Jobber side.
 */
import type { Env } from "../types";
import { sb, sbAll } from "../db";
import { accessToken } from "../jobber";
import { collect, SYNC_TYPES } from "./sync";
import type { EventRow, SalesRow, SyncType, Gql } from "./sync";

const GRAPHQL_URL = "https://api.getjobber.com/api/graphql";

/** Jobber, answering with data and errors side by side the way the scoreboard's sync expects (it never throws on a GraphQL error). */
export function sbdGql(env: Env, account: "lights" | "dunzo" = (env as unknown as { SBD_UNIT?: string }).SBD_UNIT === "dunzo" ? "dunzo" : "lights"): Gql {
  return async (query, variables) => {
    const res = await fetch(GRAPHQL_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${await accessToken(env, account)}`, "Content-Type": "application/json", "X-JOBBER-GRAPHQL-VERSION": env.JOBBER_API_VERSION },
      body: JSON.stringify({ query, variables }),
    });
    const body = (await res.json().catch(() => ({ errors: [{ message: `Jobber answered ${res.status}` }] }))) as { data?: unknown; errors?: unknown };
    return { data: body.data, errors: (body.errors as unknown[] | undefined)?.length ? body.errors : undefined };
  };
}

export type SbdSettings = Record<string, string | number | null>;
/** Each company's scoreboard has its own tables: sbd_ for Santa's Lights, sbz_ for Dunzo Gutters. */
export const sbdPrefix = (account?: "lights" | "dunzo") => (account === "dunzo" ? "sbz_" : "sbd_");
export async function sbdConfig<T>(env: Env, key: string, fallback: T, account?: "lights" | "dunzo"): Promise<T> {
  const rows = await sb<{ body: T }[]>(env, "GET", `${sbdPrefix(account)}config?key=eq.${key}&select=body`);
  return rows[0]?.body ?? fallback;
}

/** Rows with the same set of columns go up together, so a column one row lacks is never blanked on another. */
async function upsert(env: Env, table: string, conflict: string, rows: object[]): Promise<void> {
  const groups = new Map<string, object[]>();
  for (const r of rows) {
    const k = Object.keys(r).sort().join(",");
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  for (const list of groups.values()) {
    for (let i = 0; i < list.length; i += 500) await sb(env, "POST", `${table}?on_conflict=${conflict}`, list.slice(i, i + 500), "resolution=merge-duplicates,return=minimal");
  }
}

const pacificMidnight = (day: string) => new Date(`${day}T00:00:00-08:00`);

export interface SbdSyncOptions { since?: string; until?: string; types?: SyncType[]; write?: boolean; maxPages?: number; byUpdated?: boolean; skipCancelledJobs?: boolean; account?: "lights" | "dunzo" }

/** One read of Jobber for the given days and record types. Stores nothing unless write is set, and nothing when Jobber gave an error. */
export async function sbdSync(env: Env, o: SbdSyncOptions): Promise<Record<string, unknown>> {
  const now = Date.now();
  const s = await sbdConfig<SbdSettings>(env, "settings", {}, o.account);
  const pre = sbdPrefix(o.account);
  const since = o.since ? pacificMidnight(o.since) : new Date(now - 3 * 86_400_000);
  const until = o.until ? pacificMidnight(o.until) : null;
  const rb = pacificMidnight(String(s.sales_start ?? s.season_start ?? "2026-09-01"));
  const types = o.types?.length ? o.types : [...SYNC_TYPES];
    const result = await collect(sbdGql(env, o.account), {
    excludedPeople: String(s.labor_excluded ?? "").split(",").map((n) => n.trim()).filter(Boolean),
    laborRates: String(s.labor_rates ?? ""), tagRules: String(s.lead_tag_rules ?? ""),
    since: since.toISOString(), until: until?.toISOString(), byUpdated: o.byUpdated, returningBefore: rb.toISOString(),
    types, maxPages: o.maxPages ?? 18, deadline: now + 80_000, skipCancelledJobs: o.skipCancelledJobs,
  });
  let stored = 0;
  if (o.write && result.errors.length === 0) {
    await upsert(env, pre + "events", "external_id,stage", result.rows as EventRow[]);
    await upsert(env, pre + "sales_activity", "external_id,stage", (result.sales as SalesRow[]).map((r) => ({ ...r, updated_at: new Date().toISOString() })));
    stored = result.rows.length;
  }
  // How complete the rows are, by stage: what share carry a value, a lead source, labour hours and costs.
  const quality: Record<string, Record<string, number>> = {};
  for (const r of result.rows as EventRow[]) {
    if (r.status && r.status !== "active") continue;
    const q = (quality[r.stage] ??= { rows: 0, value: 0, with_value: 0, with_lead_source: 0, returning: 0, with_hours: 0, with_labor_cost: 0, with_materials: 0, with_expenses: 0 });
    q.rows++; q.value += Number(r.value) || 0;
    if (Number(r.value) > 0) q.with_value++;
    if (r.lead_source) q.with_lead_source++;
    if (r.returning_customer) q.returning++;
    if (Number(r.labor_hours) > 0) q.with_hours++;
    if (Number(r.labor_cost) > 0) q.with_labor_cost++;
    if (Number(r.material_cost) > 0) q.with_materials++;
    if (Number(r.expense_cost) > 0) q.with_expenses++;
  }
  const sources: Record<string, number> = {};
  for (const r of result.rows as EventRow[]) if (r.stage === "lead") sources[r.lead_source ?? r.source ?? "(none)"] = (sources[r.lead_source ?? r.source ?? "(none)"] ?? 0) + 1;
  return {
    account: o.account ?? "lights", quality, sources,
    mode: o.write ? (result.errors.length ? "write skipped (errors)" : "write") : "dry run, nothing stored",
    since: since.toISOString(), until: until?.toISOString(), types, counts: result.counts, breakdown: result.breakdown,
    total_rows: result.rows.length, sales_rows: result.sales.length, stored, errors: result.errors,
  };
}

/** The hourly turn: one kind of record each quarter hour, the last three days of changes, the way the scoreboard's nightly sync reads them. */
export async function sbdCron(env: Env, minute: number, account: "lights" | "dunzo" = "lights"): Promise<void> {
  const types: SyncType[] = minute < 15 ? ["clients", "requests"] : minute < 30 ? ["quotes"] : minute < 45 ? ["jobs"] : ["payments"];
  const r = await sbdSync(env, { types, write: true, account }).catch((e) => ({ errors: [(e as Error).message] }));
  await sb(env, "POST", `${sbdPrefix(account)}config?on_conflict=key`, { key: `last_sync_${types[0]}`, body: { at: new Date().toISOString(), ...r }, updated_at: new Date().toISOString() }, "resolution=merge-duplicates,return=minimal").catch(() => undefined);
}

export { sbAll };
