import { sb } from "./db";
import { agentMode, AGENT_KEYS } from "./agentlive";
import { liveSet } from "./flowlive";
import { ALL_FLOWS, STAGES, quoteValue, planClient, planJob, planNewLead, planPhotos, planQuoCall, planQuoMessage, planQuote, type JClientEvent, type JJob, type JQuote, type Person, type Plan } from "./flows";
import { credsFor, ghlRaw } from "./ghl";
import { gql } from "./jobber";
import { ghlOpportunities } from "./profile";
import { takedownWords } from "./takedown";
import { quoGet, quoKey, type QuoCall, type QuoMessage } from "./quo";
import type { Account, Env } from "./types";

/**
 * Watch mode for the flows. Every few minutes this looks at what has just happened in Jobber, GoHighLevel and Quo, the same
 * events the Zaps react to, and writes down what each flow WOULD do. It never changes anything in any of those systems.
 * A little later it looks at where the lead actually ended up, to see whether the Zap did the same thing.
 */
const ACCOUNTS: Account[] = ["dunzo", "lights"];
export const QUO_LINE: Record<string, Account> = { PNoFRrHMiM: "dunzo", PN2d58Mbjk: "lights" };
interface State { since: string; jobs: Record<string, string>; problems?: { at: string; what: string }[] }

const C = "id firstName lastName jobberWebUri phones { number primary } emails { address primary }";
type JC = { id: string; firstName: string; lastName: string; phones?: { number: string; primary: boolean }[]; emails?: { address: string; primary: boolean }[]; billingAddress?: Addr | null };
type Addr = { street1?: string | null; city?: string | null; province?: string | null; postalCode?: string | null };
const addr = (a?: Addr | null) => (a ? [a.street1, a.city, a.province, a.postalCode].filter(Boolean).join(", ") : "");
const person = (c: (JC & { jobberWebUri?: string | null }) | null | undefined, a?: Addr | null): Person => ({ name: [c?.firstName, c?.lastName].filter(Boolean).join(" ").trim(), firstName: c?.firstName ?? "", lastName: c?.lastName ?? "", phone: c?.phones?.find((p) => p.primary)?.number ?? c?.phones?.[0]?.number ?? null, email: c?.emails?.find((e) => e.primary)?.address ?? c?.emails?.[0]?.address ?? null, address: addr(a) || null, street: a?.street1 ?? null, city: a?.city ?? null, province: a?.province ?? null, postalCode: a?.postalCode ?? null, jobberId: c?.id ?? null, jobberUrl: c?.jobberWebUri ?? null });

async function jobberPlans(env: Env, a: Account, st: State): Promise<Plan[]> {
  const since = st.since;
  const d = await gql<{
    quotes: { nodes: { id: string; quoteNumber: string; quoteStatus: string; sentAt: string | null; createdAt: string; updatedAt: string; title: string | null; amounts: { total: number }; lineItems: { nodes: { name: string; description: string | null; totalPrice: number | null; optional?: boolean; recommended?: boolean | null; textOnly?: boolean }[] }; client: JC | null; property: { address: Addr } | null }[] };
    jobs: { nodes: { id: string; jobNumber: number; title: string | null; jobStatus: string; createdAt: string; updatedAt: string; completedAt: string | null; startAt: string | null; total: number; client: JC; property: { address: Addr } | null }[] };
    clients: { nodes: (JC & { createdAt: string; updatedAt: string })[] };
  }>(env, a, `query($r: Iso8601DateTimeRangeInput!) {
    quotes(filter: { updatedAt: $r }, first: 40) { nodes { id quoteNumber quoteStatus sentAt createdAt updatedAt title amounts { total } lineItems(first: 12) { nodes { name description totalPrice optional recommended textOnly } } client { ${C} } property { address { street1 city province postalCode } } } }
    jobs(sort: [{ key: UPDATED_AT, direction: DESCENDING }], first: 30) { nodes { id jobNumber title jobStatus createdAt updatedAt completedAt startAt total client { ${C} } property { address { street1 city province postalCode } } } }
    clients(filter: { updatedAt: $r }, first: 50) { nodes { ${C} createdAt updatedAt billingAddress { street1 city province postalCode } } }
  }`, { r: { after: since } });
  const plans: Plan[] = [];
  const words = takedownWords(env);
  for (const q of d.quotes.nodes) plans.push(...planQuote(a, { id: q.id, quoteNumber: q.quoteNumber, quoteStatus: q.quoteStatus, sentAt: q.sentAt, createdAt: q.createdAt, updatedAt: q.updatedAt, title: q.title, total: quoteValue({ total: q.amounts?.total, items: q.lineItems.nodes }), items: q.lineItems.nodes, person: person(q.client, q.property?.address) } satisfies JQuote, since));
  for (const j of d.jobs.nodes) {
    const k = `${a}:${j.id}`;
    const ev: JJob = { id: j.id, jobNumber: j.jobNumber, title: j.title, jobStatus: j.jobStatus, createdAt: j.createdAt, updatedAt: j.updatedAt, completedAt: j.completedAt, startAt: j.startAt, total: j.total, person: person(j.client, j.property?.address) };
    if (j.updatedAt > since || st.jobs[k] !== undefined) plans.push(...planJob(a, ev, since, st.jobs[k], words));
    st.jobs[k] = j.jobStatus;
  }
  for (const c of d.clients.nodes) plans.push(...planClient(a, { id: c.id, createdAt: c.createdAt, updatedAt: c.updatedAt, person: person(c, c.billingAddress) } satisfies JClientEvent, since));
  return plans;
}

async function ghlPlans(env: Env, a: Account, since: string): Promise<Plan[]> {
  const creds = credsFor(env, a);
  const stageId = await newLeadStage(env, a);
  if (!stageId) return [];
  const d = await ghlRaw<{ opportunities?: { id: string; contactId?: string; lastStageChangeAt?: string; updatedAt?: string; contact?: { id?: string; name?: string; email?: string; phone?: string; tags?: string[] } }[] }>(creds, "GET", `/opportunities/search?location_id=${creds.locationId}&pipeline_id=${STAGES[a].pipeline}&pipeline_stage_id=${stageId}&limit=50`);
  const plans = (d.opportunities ?? []).filter((o) => (o.lastStageChangeAt ?? o.updatedAt ?? "") > since).flatMap((o) => { const ev = { id: o.id, contactId: o.contactId ?? o.contact?.id, changedAt: o.lastStageChangeAt ?? o.updatedAt ?? since, person: { name: o.contact?.name ?? "", phone: o.contact?.phone, email: o.contact?.email }, tags: o.contact?.tags ?? [] }; return [planNewLead(a, ev), planPhotos(a, ev)]; });
  return [...plans, ...(await movedOnPlans(env, a, since))];
}

type Opp = { id: string; contactId?: string; createdAt?: string; contact?: { id?: string; name?: string; email?: string; phone?: string; tags?: string[] } };
/** New leads that had already left New Lead when the watcher looked. Keyed by when they were created, so one seen in New Lead first is not done twice. Pure. */
export function movedOn(a: Account, opps: Opp[], since: string): Plan[] {
  return opps.filter((o) => (o.createdAt ?? "") > since).map((o) => planNewLead(a, { id: o.id, contactId: o.contactId ?? o.contact?.id, changedAt: o.createdAt!, person: { name: o.contact?.name ?? "", phone: o.contact?.phone, email: o.contact?.email }, tags: o.contact?.tags ?? [] }));
}
/**
 * A lead who sends photos straight away is moved to Photos Received within seconds, before the watcher's next look at New Lead.
 * The Zap fired the instant they entered New Lead, so they still have to reach Jobber (found 2026-12-03).
 * A lead who books a walkthrough from the website chat is created straight into Appointment Set and never sits in New Lead at all,
 * so those never reached Jobber either (owner, 2026-12-08). Both stages are read here.
 */
export const MOVED_ON_STAGES = ["photos received", "appointment set"];
async function movedOnPlans(env: Env, a: Account, since: string): Promise<Plan[]> {
  const ids = await stageIds(env, a);
  const creds = credsFor(env, a);
  const out: Plan[] = [];
  for (const name of MOVED_ON_STAGES) {
    if (!ids[name]) continue;
    const d = await ghlRaw<{ opportunities?: Opp[] }>(creds, "GET", `/opportunities/search?location_id=${creds.locationId}&pipeline_id=${STAGES[a].pipeline}&pipeline_stage_id=${ids[name]}&order=added_desc&limit=20`);
    out.push(...movedOn(a, d.opportunities ?? [], since).map((x) => (name === "appointment set" ? { ...x, summary: "Booked a walkthrough before reaching New Lead" } : x)));
  }
  return out;
}

const stageCache = new Map<string, Record<string, string>>();
/** Stage names to ids for the company's main pipeline, read from GoHighLevel so nothing is hard coded wrongly. */
export async function stageIds(env: Env, a: Account): Promise<Record<string, string>> {
  if (stageCache.has(a)) return stageCache.get(a)!;
  const creds = credsFor(env, a);
  const d = await ghlRaw<{ pipelines?: { id: string; stages?: { id: string; name: string }[] }[] }>(creds, "GET", `/opportunities/pipelines?locationId=${creds.locationId}`);
  const p = (d.pipelines ?? []).find((x) => x.id === STAGES[a].pipeline);
  const map = Object.fromEntries((p?.stages ?? []).map((s) => [s.name.trim().toLowerCase(), s.id]));
  stageCache.set(a, map);
  return map;
}
const newLeadStage = async (env: Env, a: Account) => (await stageIds(env, a))["new lead"];

async function quoPlans(env: Env, since: string): Promise<Plan[]> {
  if (!quoKey(env)) return [];
  const plans: Plan[] = [];
  const msgs = await quoGet<{ data: QuoMessage[] }>(env, "/messages", { "createdAt[gt]": since, limit: 50 });
  for (const m of msgs.data) {
    const a = QUO_LINE[m.phoneNumberId ?? ""];
    if (!a || (!m.text?.trim() && !((m as { media?: unknown[] }).media ?? []).length)) continue;
    if (m.direction === "outgoing" && m.status && m.status !== "delivered" && m.status !== "sent") continue;
    plans.push(planQuoMessage(a, { id: m.id, direction: m.direction, text: m.text, other: m.direction === "outgoing" ? m.to?.[0] ?? "" : m.from, createdAt: m.createdAt, media: ((m as { media?: { url?: string }[] }).media ?? []).map((x) => x.url ?? "").filter(Boolean) }));
  }
  const calls = await quoGet<{ data: (QuoCall & { phoneNumberId?: string | null })[] }>(env, "/calls", { "createdAt[gte]": since, limit: 30 });
  for (const c of calls.data) {
    const a = QUO_LINE[c.phoneNumberId ?? ""];
    if (!a || c.duration < 20 || ["missed", "no-answer", "abandoned", "busy", "failed", "canceled"].includes(c.status)) continue;
    plans.push(planQuoCall(a, { id: c.id, other: c.participants?.map((p) => p.phoneNumber).find((n) => n) ?? "", duration: c.duration, createdAt: c.createdAt }));
  }
  return plans;
}

async function getState(env: Env): Promise<{ id: number | null; body: State }> {
  const rows = await sb<{ id: number; body: State }[]>(env, "GET", "library?kind=eq.flowstate&select=id,body&order=id.desc&limit=1");
  // The first look goes back two days, so there is something to see straight away.
  return rows[0] ? { id: rows[0].id, body: { since: rows[0].body.since, jobs: rows[0].body.jobs ?? {}, problems: rows[0].body.problems ?? [] } } : { id: null, body: { since: new Date(Date.now() - 2 * 86_400_000).toISOString(), jobs: {} } };
}

/** One look. Reads only. Returns how many new events were written down. */
export async function watchFlows(env: Env): Promise<{ seen: number; errors: string[]; since: string }> {
  if (env.FLOWS_WATCH === "off") return { seen: 0, errors: [], since: "" };
  const { id, body: st } = await getState(env);
  const started = new Date(Date.now() - 60_000).toISOString(); // a minute of overlap, so nothing slips between looks
  const plans: Plan[] = [];
  const errors: string[] = [];
  const tryIt = async (label: string, fn: () => Promise<Plan[]>) => { try { plans.push(...(await fn())); } catch (e) { errors.push(`${label}: ${(e as Error).message.slice(0, 160)}`); } };
  for (const a of ACCOUNTS) {
    await tryIt(`Jobber ${a}`, () => jobberPlans(env, a, st));
    // New leads are looked for over the last 30 minutes every time, not just since the last look: GoHighLevel can take a while
    // to show a new lead in its search, and one failed call must not lose a lead. Each lead is only ever queued once (by its key).
    await tryIt(`GoHighLevel ${a}`, () => ghlPlans(env, a, new Date(Math.min(Date.parse(st.since) || Date.now(), Date.now() - 30 * 60_000)).toISOString()));
  }
  await tryIt("Quo", () => quoPlans(env, st.since));
  let seen = 0;
  if (plans.length) {
    const live = liveSet(env);
    const rows = plans.map((p) => ({ flow: p.flow, account: p.account, key: p.key, subject: p.subject.slice(0, 120), summary: p.summary.slice(0, 200), plan: { steps: p.steps, stage: p.stage ?? null, at: p.at, data: p.data ?? null }, mode: live.has(p.flow) || agentMode(env, p.flow) !== "off" ? "pending" : "watch" }));
    const saved = await sb<{ id: number }[]>(env, "POST", "flow_runs?on_conflict=key", rows, "resolution=ignore-duplicates,return=representation").catch((e) => { errors.push("save: " + (e as Error).message.slice(0, 160)); return []; });
    seen = saved.length;
  }
  // Keep the job memory from growing for ever.
  const keys = Object.keys(st.jobs);
  if (keys.length > 400) for (const k of keys.slice(0, keys.length - 400)) delete st.jobs[k];
  // Keep the last few problems, so a missed event can be traced afterwards.
  const problems = [...(st.problems ?? []), ...errors.map((what) => ({ at: started, what }))].slice(-30);
  const next: State = { since: errors.some((e) => e.startsWith("Jobber")) ? st.since : started, jobs: st.jobs, problems };
  if (id) await sb(env, "PATCH", `library?id=eq.${id}`, { body: next }, "return=minimal");
  else await sb(env, "POST", "library", { company: "all", kind: "flowstate", body: next }, "return=minimal");
  return { seen, errors, since: st.since };
}

/**
 * Checks a few earlier events against reality: where is that lead in GoHighLevel now? If it is in the stage the flow planned,
 * the Zap and the flow agree. Reads only.
 */
export async function checkFlows(env: Env, max = 4): Promise<number> {
  const cutoff = new Date(Date.now() - 20 * 60_000).toISOString();
  const rows = await sb<{ id: number; flow: string; account: Account; subject: string; plan: { stage?: string | null } }[]>(env, "GET", `flow_runs?verdict=is.null&created_at=lt.${cutoff}&plan->>stage=not.is.null&flow=in.(quote_sent,quote_approved,job_created,job_schedule,archived_lost)&order=created_at.desc&limit=${max}`);
  let done = 0;
  for (const r of rows) {
    let verdict = "unknown", note = "";
    try {
      const creds = credsFor(env, r.account);
      const found = await ghlRaw<{ contacts?: { id: string }[] }>(creds, "POST", "/contacts/search", { locationId: creds.locationId, pageLimit: 1, page: 1, query: r.subject });
      const cid = found.contacts?.[0]?.id;
      if (!cid) { verdict = "unknown"; note = "No matching contact was found in GoHighLevel."; }
      else {
        const opps = await ghlOpportunities(creds, cid);
        const stages = opps.map((o) => String((o as { stage?: string }).stage ?? "")).filter(Boolean);
        const want = (r.plan.stage ?? "").toLowerCase();
        if (stages.some((s) => s.toLowerCase().startsWith(want.split(" ")[0]) && s.toLowerCase().includes(want.split(" ").slice(-1)[0]))) { verdict = "match"; note = `The lead is in ${stages[0]}, the same as the flow planned.`; }
        else if (stages.length) { verdict = "moved"; note = `The flow planned ${r.plan.stage}. The lead is now in ${stages.join(", ")}, which can simply mean it has moved on since.`; }
        else { verdict = "unknown"; note = "The contact has no open lead in GoHighLevel."; }
      }
    } catch (e) { note = (e as Error).message.slice(0, 160); }
    await sb(env, "PATCH", `flow_runs?id=eq.${r.id}`, { verdict, verdict_note: note }, "return=minimal").catch(() => undefined);
    done++;
  }
  return done;
}

/** For the dashboard: every flow with how much it has seen. */
export async function flowsOverview(env: Env) {
  const rows = await sb<{ flow: string; account: string; verdict: string | null; mode: string; created_at: string }[]>(env, "GET", "flow_runs?select=flow,account,verdict,mode,created_at&order=created_at.desc&limit=3000").catch(() => []);
  const st = await getState(env).catch(() => null);
  type S = { seen: number; match: number; checked: number; last: string | null; done: number; failed: number; skipped: number; pending: number };
  const by = new Map<string, S>();
  for (const r of rows) {
    const k = `${r.flow}:${r.account}`;
    const x = by.get(k) ?? { seen: 0, match: 0, checked: 0, last: null, done: 0, failed: 0, skipped: 0, pending: 0 };
    x.seen++; if (r.verdict === "match") x.match++; if (r.verdict === "match" || r.verdict === "moved") x.checked++; x.last = x.last ?? r.created_at;
    if (r.mode === "done") x.done++; if (r.mode === "failed") x.failed++; if (r.mode === "skipped") x.skipped++; if (r.mode === "pending" || r.mode === "running") x.pending++;
    by.set(k, x);
  }
  const live = liveSet(env);
  return { watching: env.FLOWS_WATCH !== "off", liveCount: live.size, lastLook: st?.id ? st.body.since : null, flows: ALL_FLOWS().map((f) => ({ ...f, live: live.has(f.key) || agentMode(env, f.key) !== "off", canGoLive: f.kind !== "agent", agentMode: f.kind === "agent" && AGENT_KEYS.includes(f.key) ? agentMode(env, f.key) : null, stats: by.get(`${f.key}:${f.account}`) ?? { seen: 0, match: 0, checked: 0, last: null, done: 0, failed: 0, skipped: 0, pending: 0 } })) };
}

export const flowRuns = (env: Env, flow: string, account: string) => sb<{ id: number; subject: string; summary: string; plan: { steps: string[]; stage?: string | null; at?: string }; verdict: string | null; verdict_note: string | null; mode: string; created_at: string }[]>(env, "GET", `flow_runs?flow=eq.${encodeURIComponent(flow)}&account=eq.${encodeURIComponent(account)}&select=id,subject,summary,plan->steps,plan->stage,plan->at,verdict,verdict_note,mode,created_at&order=created_at.desc&limit=40`).then((rows) => rows.map((r) => { const x = r as unknown as { steps: string[]; stage?: string | null; at?: string }; return { ...r, plan: { steps: x.steps ?? [], stage: x.stage, at: x.at } }; }));

/** Queues events for the runner, without touching any that were already done, skipped, failed or are waiting. */
async function queuePlans(env: Env, plans: Plan[]): Promise<number> {
  let n = 0;
  for (let i = 0; i < plans.length; i += 40) {
    const chunk = plans.slice(i, i + 40);
    const have = await sb<{ key: string; mode: string }[]>(env, "GET", `flow_runs?key=in.(${chunk.map((p) => `"${p.key.replace(/"/g, "")}"`).map(encodeURIComponent).join(",")})&select=key,mode`);
    const keep = new Set(have.filter((h) => h.mode !== "watch").map((h) => h.key));
    const rows = chunk.filter((p) => !keep.has(p.key)).map((p) => ({ flow: p.flow, account: p.account, key: p.key, subject: p.subject.slice(0, 120), summary: p.summary.slice(0, 200), plan: { steps: p.steps, stage: p.stage ?? null, at: p.at, data: p.data ?? null, catchUp: true }, mode: "pending" }));
    if (rows.length) await sb(env, "POST", "flow_runs?on_conflict=key", rows, "resolution=merge-duplicates,return=minimal");
    n += rows.length;
  }
  return n;
}

/**
 * Catch up: queues what happened since a date while nothing was live. One page per call, with a cursor to carry on.
 * Covers Quo texts and calls, Jobber client changes (and their CompanyCam projects), and new leads for Jobber.
 * It never queues a stage move: the team has already put leads where they belong.
 */
export async function catchUp(env: Env, source: string, since: string, cursor?: string): Promise<{ queued: number; read: number; next: string | null }> {
  const plans: Plan[] = [];
  let next: string | null = null, read = 0;
  if (source === "quo-texts") {
    const { quoChunk } = await import("./quo");
    const r = await quoChunk<QuoMessage>(env, "/messages", { "createdAt[gt]": since }, cursor, 2);
    read = r.items.length; next = r.next;
    for (const m of r.items) {
      const a = QUO_LINE[m.phoneNumberId ?? ""];
      if (!a || !m.text?.trim()) continue;
      if (m.direction === "outgoing" && m.status && m.status !== "delivered" && m.status !== "sent") continue;
      plans.push(planQuoMessage(a, { id: m.id, direction: m.direction, text: m.text, other: m.direction === "outgoing" ? m.to?.[0] ?? "" : m.from, createdAt: m.createdAt }));
    }
  } else if (source === "quo-calls") {
    const { quoChunk } = await import("./quo");
    const r = await quoChunk<QuoCall & { phoneNumberId?: string | null }>(env, "/calls", { "createdAt[gte]": since }, cursor, 2);
    read = r.items.length; next = r.next;
    for (const c of r.items) {
      const a = QUO_LINE[c.phoneNumberId ?? ""];
      if (!a || c.duration < 20 || ["missed", "no-answer", "abandoned", "busy", "failed", "canceled"].includes(c.status)) continue;
      plans.push(planQuoCall(a, { id: c.id, other: c.participants?.map((p) => p.phoneNumber).find((n) => n) ?? "", duration: c.duration, createdAt: c.createdAt }));
    }
  } else if (source === "jobber-dunzo" || source === "jobber-lights") {
    const a: Account = source === "jobber-dunzo" ? "dunzo" : "lights";
    const d = await gql<{ clients: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: (JC & { createdAt: string; updatedAt: string })[] } }>(env, a, `query($r: Iso8601DateTimeRangeInput!, $after: String) { clients(filter: { updatedAt: $r }, first: 40, after: $after) { pageInfo { hasNextPage endCursor } nodes { ${C} createdAt updatedAt billingAddress { street1 city province postalCode } } } }`, { r: { after: since }, after: cursor ?? null });
    read = d.clients.nodes.length; next = d.clients.pageInfo.hasNextPage ? d.clients.pageInfo.endCursor : null;
    // One contact update per client, whenever they were created; new clients also get their CompanyCam project.
    for (const c of d.clients.nodes) {
      const p = person(c, c.billingAddress);
      const ev = { id: c.id, createdAt: c.createdAt, updatedAt: c.updatedAt, person: p } satisfies JClientEvent;
      plans.push(...planClient(a, { ...ev, createdAt: "0" }, since).map((x) => ({ ...x, key: `contact_update:${a}:${c.id}:catchup` })));
      if (c.createdAt > since) plans.push(...planClient(a, ev, since).filter((x) => x.flow === "cc_project"));
    }
  } else if (source === "leads-dunzo" || source === "leads-lights") {
    const a: Account = source === "leads-dunzo" ? "dunzo" : "lights";
    const creds = credsFor(env, a);
    const stageId = await newLeadStage(env, a);
    if (stageId) {
      const d = await ghlRaw<{ opportunities?: { id: string; contactId?: string; lastStageChangeAt?: string; updatedAt?: string; createdAt?: string; contact?: { id?: string; name?: string; email?: string; phone?: string; tags?: string[] } }[] }>(creds, "GET", `/opportunities/search?location_id=${creds.locationId}&pipeline_id=${STAGES[a].pipeline}&pipeline_stage_id=${stageId}&limit=100`);
      read = (d.opportunities ?? []).length;
      for (const o of d.opportunities ?? []) {
        const at = o.lastStageChangeAt ?? o.createdAt ?? o.updatedAt ?? "";
        if (at <= since) continue;
        plans.push({ ...planNewLead(a, { id: o.id, contactId: o.contactId ?? o.contact?.id, changedAt: at, person: { name: o.contact?.name ?? "", phone: o.contact?.phone, email: o.contact?.email }, tags: o.contact?.tags ?? [] }), key: `new_lead:${a}:${o.id}:catchup` });
      }
      // And the ones that went straight on to Photos Received.
      const on = await movedOnPlans(env, a, since);
      read += on.length;
      plans.push(...on.map((x) => ({ ...x, key: `new_lead:${a}:${(x.data as { id: string }).id}:catchup` })));
    }
  } else throw new Error("Unknown source");
  return { queued: await queuePlans(env, plans), read, next };
}
