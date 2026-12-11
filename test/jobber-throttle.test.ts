import { afterEach, describe, expect, it, vi } from "vitest";
import { JOBBER_BUSY, errorText, gql, isThrottled, throttleWait } from "../src/jobber";
import { friendlyBody } from "../src/dash";
import type { Env } from "../src/types";

const RAW = 'Jobber GraphQL 200: [{"message":"Throttled","extensions":{"code":"THROTTLED","documentation":"https://developer.getjobber.com/docs/build_with_jobber/api_rate_limits"}}]';

describe("Jobber throttling", () => {
  it("recognises the throttle error and gives the friendly line", () => {
    expect(isThrottled(new Error(RAW))).toBe(true);
    expect(isThrottled(RAW)).toBe(true);
    expect(isThrottled(new Error("Jobber GraphQL 200: [{\"message\":\"Field 'x' doesn't exist\"}]"))).toBe(false);
    expect(errorText(new Error(RAW))).toBe(JOBBER_BUSY);
    expect(isThrottled(new Error("Jobber job 429: visit not found"))).toBe(false);
    expect(isThrottled(new Error('Jobber GraphQL 200: [{"message":"Quote 429 not found"}]'))).toBe(false);
    expect(isThrottled(new Error("Jobber GraphQL 429: {}"))).toBe(true);
    expect(errorText(new Error("Supabase GET x -> 500: boom"))).toBe("Supabase GET x -> 500: boom");
    expect(errorText(new Error("a".repeat(400)))).toHaveLength(300);
  });
  it("the dashboard routes answer the friendly line instead of the raw JSON", () => {
    expect(friendlyBody({ error: RAW })).toEqual({ error: JOBBER_BUSY });
    expect(friendlyBody({ error: "Nothing to save" })).toEqual({ error: "Nothing to save" });
    expect(friendlyBody({ rows: [1] })).toEqual({ rows: [1] });
    expect(friendlyBody([1])).toEqual([1]);
  });
  it("waits for the refill, capped", () => {
    expect(throttleWait([{ message: "Throttled", extensions: { cost: { requestedQueryCost: 1200, throttleStatus: { currentlyAvailable: 1000, restoreRate: 500 } } } }])).toBe(650);
    expect(throttleWait([{ message: "Throttled", extensions: { cost: { requestedQueryCost: 9000, throttleStatus: { currentlyAvailable: 0, restoreRate: 500 } } } }])).toBe(2500);
    expect(throttleWait(undefined)).toBe(1500);
  });
});

describe("gql retries a throttled read once", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  const env = { SUPABASE_URL: "https://sb.test", SUPABASE_SERVICE_KEY: "k", JOBBER_API_VERSION: "2025-01-20" } as unknown as Env;
  const token = new Response(JSON.stringify([{ provider: "jobber:dunzo", access_token: "t", refresh_token: "r", expires_at: new Date(Date.now() + 3_600_000).toISOString() }]), { status: 200 });
  const throttled = () => new Response(JSON.stringify({ errors: [{ message: "Throttled", extensions: { code: "THROTTLED", cost: { requestedQueryCost: 10, throttleStatus: { currentlyAvailable: 0, restoreRate: 500 } } } }] }), { status: 200 });
  it("succeeds on the second try", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { calls.push(url); if (url.startsWith("https://sb.test")) return token.clone(); return calls.filter((u) => u.includes("graphql")).length === 1 ? throttled() : new Response(JSON.stringify({ data: { ok: 1 } }), { status: 200 }); }));
    await expect(gql<{ ok: number }>(env, "dunzo", "query { ok }")).resolves.toEqual({ ok: 1 });
    expect(calls.filter((u) => u.includes("graphql")).length).toBe(2);
  });
  it("throws the throttle error after one retry, and never retries a mutation", async () => {
    let n = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.startsWith("https://sb.test") ? token.clone() : (n++, throttled()))));
    const e = await gql(env, "dunzo", "query { ok }").catch((x) => x);
    expect(isThrottled(e)).toBe(true);
    expect(n).toBe(2);
    n = 0;
    await gql(env, "dunzo", "mutation { x }").catch(() => undefined);
    expect(n).toBe(1);
  });
});
