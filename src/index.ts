import { offLimits } from "./links";
import { APP_HTML } from "./app";
import { DASH_HTML } from "./dashboard";
import { handleDash } from "./dash";
import { applySettings } from "./settings";
import { runDash } from "./chaser";
import { propagateOptOut } from "./lights";
import { botTurn, type BotFacts } from "./bot";
import { SIM_HTML } from "./sim";
import { AGENTS, runAgent } from "./agents";
import { sb } from "./db";
import { addNote, addTags, conversationMessages, credsFor, getContact, removeTags, searchConversations, searchContacts, sendSms, setDnd, upsertByPhone } from "./ghl";
import { authorizeUrl, checkState, describeType, exchangeCode, describeField, findClientsByPhones, gql, listClientPhones, listMutations, listQuoteTemplates, makeState } from "./jobber";
import { assess } from "./check";
import { handleInbound, sendQueuedReplies, type InboundPayload } from "./convo";
import { approveBatch, runDailyBatch, unapproveAll } from "./batch";
import { syncApprovals } from "./stages";
import { resetTestContact } from "./reset";
import { buildStats, STATS_HTML } from "./stats";
import { createGutterQuote } from "./quote";
import { overlapStats, type Sources } from "./overlap";
import { createPilot } from "./pilot";
import { dedupe, inSendWindow, isSmsDnd, isStopMessage, normalizePhone } from "./safety";
import { ACCOUNTS, type Account, type Env } from "./types";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data, null, 2), { status, headers: { "content-type": "application/json" } });

/** A second, limited token (AGENT_TOKEN) for testing tools only: simulator, dry runs and read-only views. It can never send, create or change anything. */
function isTester(req: Request, env: Env): boolean {
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const tester = (env.AGENT_TOKEN ?? "").trim();
  return (tester.length >= 20 && given === tester) || isAdmin(req, env);
}

function isAdmin(req: Request, env: Env): boolean {
  // Trim both sides: a stray space or newline pasted into the secret shouldn't lock us out.
  const expected = (env.ADMIN_TOKEN ?? "").trim();
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  return expected.length > 0 && given === expected;
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    // The customer report address shows report pages and nothing else.
    if (offLimits(url.hostname, url.pathname)) return new Response("Not found.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
    // The control panel page is static. Everything else sees the settings you changed on the dashboard.
    if (url.pathname === "/dashboard/sbd.js") return new Response((await import("./sbd/page")).SBD_JS, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" } });
    // One scoreboard screen on its own link, no login: the page is the dashboard's, and the key in the link is checked on every call it makes.
    if (/^\/board\/[a-z]+\/[a-f0-9]+$/.test(url.pathname)) return new Response(DASH_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex" } });
    if (url.pathname === "/dashboard") return new Response(DASH_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    const rawEnv = env;
    if (!["/health", "/sim", "/app", "/stats"].includes(url.pathname)) env = await applySettings(env);
    if (url.pathname.startsWith("/board/api/")) {
      const [view, key, group, name] = url.pathname.slice("/board/api/".length).split("/");
      const L = await import("./sbd/links");
      try {
        if (!(await L.keyOk(env, view ?? "", key ?? ""))) return json({ error: "This link no longer works. Ask for the new one." }, 401);
        if (!L.linkAllows(view, req.method, group ?? "", name ?? "")) return json({ error: "This link cannot do that." }, 403);
        const h = await (await import("./sbd/api")).sbdHandler(group, name);
        return h ? json(await h(env, req, url)) : json({ error: "not found" }, 404);
      } catch (e) { return json({ error: (await import("./jobber")).errorText(e, 500) }, 500); }
    }
    // Yellow slips from the Word tracker (a Microsoft flow), with the key shown on the Share links tab.
    if (url.pathname === "/hooks/sbd/slip") {
      const L = await import("./sbd/links");
      try {
        if (!(await L.keyOk(env, L.FEED, req.headers.get("x-ingest-secret") ?? ""))) return json({ error: "unauthorized" }, 401);
        return json(await (await import("./sbd/api_ops")).slipIngest(env, req, url));
      } catch (e) { return json({ error: (e as Error).message }, 400); }
    }
    if (url.pathname.startsWith("/admin/dash/")) {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const r = await handleDash(req, env, url, rawEnv);
      if (r) return r;
    }
    const jobberAccount = (): Account | null => {
      const a = url.searchParams.get("account");
      return a === "lights" || a === "dunzo" ? a : null;
    };

    if (url.pathname === "/health") {
      // Presence flags only (true/false), never values. Helps debug missing secrets.
      const secrets = Object.fromEntries(
        ["GHL_TOKEN_LIGHTS", "GHL_LOCATION_LIGHTS", "GHL_TOKEN_DUNZO", "GHL_LOCATION_DUNZO", "SUPABASE_URL", "SUPABASE_SERVICE_KEY", "ANTHROPIC_API_KEY", "ADMIN_TOKEN", "WEBHOOK_SECRET", "ALERT_PHONE"].map(
          (k) => [k, !!(env as unknown as Record<string, string>)[k]],
        ),
      );
      return json({ ok: true, sending: env.SENDING_ENABLED === "true", mode: env.SEND_MODE, secrets });
    }

    // Read-only check: pulls contacts from both sub-accounts, counts and dedupes. Sends nothing.
    if (url.pathname === "/admin/dry-run") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const maxPages = Number(url.searchParams.get("pages") ?? "3");
      const only = url.searchParams.get("account"); // optional: lights or dunzo, to report on one account
      const all: Parameters<typeof dedupe>[0] = [];
      const perAccount: Record<string, number> = {};
      for (const account of ACCOUNTS.filter((a) => !only || a === only)) {
        const creds = credsFor(env, account);
        perAccount[account] = 0;
        for (let page = 1; page <= maxPages; page++) {
          const { contacts } = await searchContacts(creds, { page, pageLimit: 100 });
          if (!contacts?.length) break;
          perAccount[account] += contacts.length;
          all.push(...contacts.map((c) => ({ ...c, account })));
        }
      }
      const { keep, dropped } = dedupe(all);
      // Field names only (no values), to confirm where GHL reports DND and tags.
      const raw = all as unknown as Record<string, unknown>[];
      const fieldNames = [...new Set(raw.flatMap((c) => Object.keys(c)))].sort();
      const dndShapes = raw.filter((c) => c.dndSettings && Object.keys(c.dndSettings as object).length).length;
      const smsStatusCounts: Record<string, number> = {};
      const tagCounts: Record<string, number> = {};
      for (const c of raw) {
        const st = ((c.dndSettings as Record<string, { status?: string }> | undefined)?.SMS?.status) ?? "none";
        smsStatusCounts[st] = (smsStatusCounts[st] ?? 0) + 1;
        for (const t of (c.tags as string[] | undefined) ?? []) tagCounts[t] = (tagCounts[t] ?? 0) + 1;
      }
      const topTags = Object.entries(tagCounts).sort((a, b) => b[1] - a[1]).slice(0, 25);
      return json({ fieldNames, contactsWithDndSettings: dndShapes, smsStatusCounts, topTags, pulled: perAccount, usable: keep.length, dropped, sample: keep.slice(0, 3).map((c) => ({ id: c.id, account: c.account, phone: c.e164 })) });
    }

    // Capture mode: saves the raw body GHL sends, so we can build the real handler from a real payload.
    // Point the GHL workflow webhook at /webhooks/capture?secret=... Nothing else happens (no bot, no replies).
    if (url.pathname === "/webhooks/capture" && req.method === "POST") {
      if (url.searchParams.get("secret") !== env.WEBHOOK_SECRET) return json({ error: "unauthorized" }, 401);
      const text = await req.text();
      let payload: unknown;
      try { payload = JSON.parse(text); } catch { payload = { raw: text.slice(0, 5000) }; }
      await sb(env, "POST", "webhook_log", { payload }, "return=minimal");
      // Live complaint watch (owner, 2026-12-12): a customer message that sounds like trouble is queued for a closer read,
      // whatever the bot's mode. Two database calls at most, after GHL has its answer.
      ctx.waitUntil((async () => (await import("./uhwatch")).uwFromWebhook(env, payload as Record<string, never>))().catch(() => undefined));
      // The bot runs after we answer GHL, so a slow reply never makes GHL retry. Failures are logged for debugging.
      if (env.BOT_MODE !== "off") {
        ctx.waitUntil(handleInbound(env, payload as InboundPayload).catch((e) => sb(env, "POST", "webhook_log", { payload: { botError: (e as Error).message.slice(0, 400) } }, "return=minimal").catch(() => undefined)));
      }
      return json({ ok: true });
    }
    // A customer message the app missed, handed to the reply agent now (it answers after 5 minutes unless a person does first).
    if (url.pathname === "/admin/agent/answer" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { account?: "dunzo" | "lights"; contactId?: string; body?: string };
      if (!b.account || !b.contactId || !b.body) return json({ error: "account, contactId and body" }, 400);
      return json({ handled: await (await import("./agentlive")).agentInbound(env, b.account, b.contactId, b.body, false) });
    }
    // Runs a fake inbound reply through the whole bot pipeline WITHOUT sending, tagging or creating anything.
    if (url.pathname === "/admin/bot/dry-inbound" && req.method === "POST") {
      if (!isTester(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as InboundPayload;
      const acct = (b as { account?: string }).account;
      const loc = acct === "lights" ? env.GHL_LOCATION_LIGHTS : b.locationId ?? env.GHL_LOCATION_DUNZO;
      try { return json(await handleInbound(env, { ...b, locationId: loc, direction: "inbound" }, true)); } catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    // Sends ONE labelled test text to ALERT_PHONE so you can see alerts really arrive.
    if (url.pathname === "/admin/alert-test" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const phone = normalizePhone(env.ALERT_PHONE);
      if (!phone) return json({ error: "ALERT_PHONE is not set, or is not a valid US number" }, 400);
      try {
        const creds = credsFor(env, "dunzo");
        const { contact } = await upsertByPhone(creds, phone);
        await sendSms(creds, contact.id, "Test alert from the Dunzo lead bot. If you got this, handoff and quote alerts will reach you here.");
        return json({ ok: true, sentTo: `***${phone.slice(-4)}` });
      } catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    // Results page and numbers for a campaign (read only).
    if (url.pathname === "/stats") return new Response(STATS_HTML, { headers: { "content-type": "text/html; charset=utf-8" } });
    if (url.pathname === "/admin/stats") {
      if (!isTester(req, env)) return json({ error: "unauthorized" }, 401);
      try { return json(await buildStats(env, url.searchParams.get("campaign") ?? "pilot-2")); } catch (e) { return json({ error: (e as Error).message }, 502); }
    }

    // Puts a TEST contact (tagged bot-test) back to a clean slate for the next scenario. Admin only.
    if (url.pathname === "/admin/test/reset" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const { contactId } = (await req.json()) as { contactId?: string };
      if (!contactId) return json({ error: "contactId is required" }, 400);
      try { return json({ ok: true, ...(await resetTestContact(env, contactId)) }); } catch (e) { return json({ error: (e as Error).message }, 400); }
    }

    // Read-only: lists a GHL account's pipelines and stages (names and ids).
    if (url.pathname === "/admin/ghl/pipelines") {
      if (!isTester(req, env)) return json({ error: "unauthorized" }, 401);
      const a = url.searchParams.get("account");
      if (a !== "lights" && a !== "dunzo") return json({ error: "add ?account=lights or ?account=dunzo" }, 400);
      try {
        const c = credsFor(env, a);
        const r = await fetch(`https://services.leadconnectorhq.com/opportunities/pipelines?locationId=${c.locationId}`, { headers: { Authorization: `Bearer ${c.token}`, Version: "2021-07-28", Accept: "application/json" } });
        if (!r.ok) return json({ error: `GHL ${r.status}: ${(await r.text()).slice(0, 200)}` }, 502);
        const j = (await r.json()) as { pipelines?: { id: string; name: string; stages?: { id: string; name: string }[] }[] };
        return json({ account: a, pipelines: (j.pipelines ?? []).map((p) => ({ id: p.id, name: p.name, stages: (p.stages ?? []).map((st) => ({ id: st.id, name: st.name })) })) });
      } catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    if (url.pathname === "/admin/webhook-log") {
      if (!isTester(req, env)) return json({ error: "unauthorized" }, 401);
      return json({ entries: await sb(env, "GET", "webhook_log?order=received_at.desc&limit=5") });
    }

    // GHL inbound-message webhook. Opt-outs are handled first, always.
    // GoHighLevel tells the app the moment a lead lands in New Lead, so Jobber has the client within seconds.
    if (url.pathname === "/webhooks/new-lead" && req.method === "POST") {
      if (url.searchParams.get("secret") !== env.WEBHOOK_SECRET) return json({ error: "unauthorized" }, 401);
      const p = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const loc = String((p.location as { id?: string } | undefined)?.id ?? p.locationId ?? p.location_id ?? "");
      const contactId = String(p.contact_id ?? p.contactId ?? p.id ?? "");
      const account: Account | null = loc === env.GHL_LOCATION_DUNZO ? "dunzo" : loc === env.GHL_LOCATION_LIGHTS ? "lights" : url.searchParams.get("account") === "dunzo" ? "dunzo" : url.searchParams.get("account") === "lights" ? "lights" : null;
      if (!account || !/^[A-Za-z0-9]{10,40}$/.test(contactId)) return json({ ok: true, ignored: "no company or contact id in the request" });
      const { runNow } = await import("./flowlive");
      const name = String(p.full_name ?? [p.first_name, p.last_name].filter(Boolean).join(" ") ?? "") || "New lead";
      // One per contact per hour, so a workflow that fires twice does nothing the second time.
      ctx.waitUntil(runNow(env, { flow: "new_lead", account, key: `new_lead:${account}:hook:${contactId}:${new Date().toISOString().slice(0, 13)}`, subject: name, summary: "New lead, sent by GoHighLevel", data: { contactId, person: { name }, tags: [] } }).catch(() => undefined));
      return json({ ok: true });
    }
    if (url.pathname === "/webhooks/ghl" && req.method === "POST") {
      if (url.searchParams.get("secret") !== env.WEBHOOK_SECRET) return json({ error: "unauthorized" }, 401);
      const p = (await req.json()) as { contactId?: string; locationId?: string; body?: string; direction?: string; type?: string };
      if (!p.contactId || !p.body || p.direction === "outbound") return json({ ok: true, ignored: true });
      const account: Account = p.locationId === env.GHL_LOCATION_DUNZO ? "dunzo" : "lights";
      const creds = credsFor(env, account);
      ctx.waitUntil((async () => (await import("./uhwatch")).uwFromWebhook(env, p))().catch(() => undefined));

      if (isStopMessage(p.body)) {
        await setDnd(creds, p.contactId);
        await addTags(creds, p.contactId, ["bot-opted-out"]);
        await sb(env, "POST", "optouts", { account, contact_id: p.contactId }, "resolution=ignore-duplicates");
        const who = await getContact(creds, p.contactId).catch(() => null);
        await propagateOptOut(env, account, normalizePhone(who?.phone));
        return json({ ok: true, optedOut: true });
      }

      await sb(env, "POST", "messages", { account, contact_id: p.contactId, direction: "inbound", body: p.body, status: "received" });
      const rows = await sb<{ direction: string; body: string }[]>(
        env, "GET", `messages?contact_id=eq.${encodeURIComponent(p.contactId)}&order=created_at.asc&limit=20`,
      );
      const history = rows.map((m) => ({ role: (m.direction === "inbound" ? "user" : "assistant") as "user" | "assistant", content: m.body }));
      const draft = await runAgent(env, AGENTS.reply, history);

      if (draft === "ESCALATE" || draft === "STOP") {
        await addTags(creds, p.contactId, ["bot-needs-human"]);
        await addNote(creds, p.contactId, "Lead bot escalated this conversation to a human.");
        return json({ ok: true, escalated: true });
      }
      // Replies wait for approval unless SEND_MODE is "auto".
      const auto = env.SEND_MODE === "auto" && env.SENDING_ENABLED === "true";
      await sb(env, "POST", "messages", { account, contact_id: p.contactId, direction: "outbound", body: draft, status: auto ? "sending" : "pending_approval" });
      if (auto) await sendSms(creds, p.contactId, draft);
      return json({ ok: true, drafted: true, auto });
    }

    // Plain test send, no bot and no AI: proves GHL sending works. Admin only. Ignores the campaign switch on purpose.
    if (url.pathname === "/admin/test-send" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { account?: string; phone?: string; message?: string };
      if (b.account !== "lights" && b.account !== "dunzo") return json({ error: 'account must be "lights" or "dunzo"' }, 400);
      const phone = normalizePhone(b.phone);
      if (!phone) return json({ error: "phone must be a valid US number" }, 400);
      const message = (b.message ?? "").trim();
      if (!message || message.length > 320) return json({ error: "message required, max 320 characters" }, 400);
      try {
        const creds = credsFor(env, b.account);
        const { contact } = await upsertByPhone(creds, phone);
        if (isSmsDnd(contact)) return json({ error: "That contact is marked do-not-disturb for SMS in GHL. Not sending." }, 409);
        await addTags(creds, contact.id, ["bot-test"]);
        const sent = await sendSms(creds, contact.id, message);
        await sb(env, "POST", "messages", { account: b.account, contact_id: contact.id, direction: "outbound", body: message, status: "sent", campaign: "test", phone_e164: phone, sent_at: new Date().toISOString() }, "return=minimal");
        return json({ ok: true, contactId: contact.id, ...sent });
      } catch (e) { return json({ error: (e as Error).message }, 502); }
    }

    // Pilot safety check: hold drafts for people who already have an open quote (or jobs) in Jobber.
    // POST { campaign, apply }. Without apply=true it only reports. Held drafts can't be approved; /admin/pilot/release undoes it.
    if (url.pathname === "/admin/pilot/check" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { campaign?: string; apply?: boolean; limit?: number; offset?: number };
      const campaign = b.campaign ?? "pilot-1";
      const lim = Math.min(Math.max(Number(b.limit ?? 80), 1), 500), off = Math.max(Number(b.offset ?? 0), 0);
      try {
        const msgs = await sb<{ id: string; account: string; contact_name: string | null; phone_e164: string }[]>(
          env, "GET", `messages?campaign=eq.${encodeURIComponent(campaign)}&status=eq.pending_approval&select=id,account,contact_name,phone_e164&order=created_at.asc,id.asc&limit=${lim}&offset=${off}`);
        const phones = msgs.map((m) => m.phone_e164).filter(Boolean);
        const held: { id: string; name: string | null; jobber: string; quotes: string[]; jobs: number; recentJobs: number }[] = [];
        const heldIds = new Set<string>();
        for (const account of ACCOUNTS) {
          const found = await findClientsByPhones(env, account, phones);
          for (const m of msgs) {
            const a = assess(found.get(m.phone_e164) ?? [], m.phone_e164);
            // Open quotes always hold. Dunzo-sourced campaigns also hold unfinished jobs and jobs completed in the last 90 days;
            // past (older) jobs are exactly who we want to reach. A Santa's Lights contact who is already a Dunzo customer is held on any job.
            const hold = account === "dunzo" && m.account === "lights" ? a.openQuotes > 0 || a.jobs > 0 : account === "dunzo" ? a.openQuotes > 0 || a.recentJobs > 0 || a.cleaningQuotes > 0 || a.recentRequests > 0 : a.openQuotes > 0;
            if (a.found && hold) { held.push({ id: m.id, name: m.contact_name, jobber: account, quotes: a.quoteStatuses, jobs: a.jobs, recentJobs: a.recentJobs }); heldIds.add(m.id); }
          }
        }
        if (b.apply && heldIds.size) {
          await sb(env, "PATCH", `messages?id=in.(${[...heldIds].join(",")})&status=eq.pending_approval`, { status: "held" }, "return=minimal");
        }
        return json({ campaign, checked: msgs.length, holdCount: heldIds.size, applied: !!b.apply && heldIds.size > 0, held });
      } catch (e) { return json({ error: (e as Error).message }, 502); }
    }

    // Read only: a sample of real SMS conversations, names and numbers stripped, for learning how the team sells.
    if (url.pathname === "/admin/convo-sample") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const account = (url.searchParams.get("account") === "lights" ? "lights" : "dunzo") as Account;
      const n = Math.min(Number(url.searchParams.get("n") ?? 15), 30);
      const before = Number(url.searchParams.get("before") ?? 0) || undefined;
      try {
        const creds = credsFor(env, account);
        const convs = (await searchConversations(creds, n, before)).filter((c) => /sms|phone/i.test(c.lastMessageType ?? "") || !c.lastMessageType);
        const out: unknown[] = [];
        for (const c of convs) {
          const msgs = (await conversationMessages(creds, c.id, 60)).reverse();
          const first = (c.fullName ?? "").split(" ")[0];
          const clean = (t: string) => t.replace(/\+?\d[\d\s().-]{8,}\d/g, "[phone]").replace(/\S+@\S+/g, "[email]").replace(/[A-Za-z0-9._+-]+%40[A-Za-z0-9.-]+/g, "[email]").split(first && first.length > 1 ? first : "\u0000").join("[name]");
          out.push({ last: c.lastMessageDate, msgs: msgs.filter((m) => m.body && /sms|call|activity/i.test(m.messageType ?? "SMS") || m.body).map((m) => `${m.direction === "inbound" ? "CUSTOMER" : (m.source === "workflow" || m.source === "bulk_actions" ? "AUTO" : m.userId ? "TEAM" : "BOT/AUTO")}: ${clean(m.body ?? "")}`) });
        }
        return json({ account, count: out.length, oldest: convs.at(-1)?.lastMessageDate, conversations: out });
      } catch (e) { return json({ error: (e as Error).message }, 502); }
    }

    // Test the Dunzo to Lights referral on a contact tagged bot-test. Adds them to the Lights account with tags and a note. Sends no text.
    if (url.pathname === "/admin/lights/test-referral" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const { contactId, cleanup } = (await req.json()) as { contactId?: string; cleanup?: boolean };
      if (!contactId) return json({ error: "contactId needed" }, 400);
      try {
        const dz = await getContact(credsFor(env, "dunzo"), contactId);
        if (!(dz.tags ?? []).some((t) => t.toLowerCase() === "bot-test")) return json({ error: "Only a contact tagged bot-test can be used for this test" }, 403);
        const ph = normalizePhone(dz.phone);
        if (!ph) return json({ error: "That contact has no valid phone" }, 400);
        if (cleanup) {
          const lc = credsFor(env, "lights");
          const { contact } = await upsertByPhone(lc, ph);
          await removeTags(lc, contact.id, ["dunzo-referral", "lights interest"]);
          const after = await getContact(lc, contact.id);
          return json({ cleaned: true, tagsNow: after.tags ?? [] });
        }
        const { referToLights } = await import("./lights");
        const ref = await referToLights(env, { phone: ph, firstName: dz.firstName, lastName: dz.lastName, email: dz.email, lastMessage: "TEST: do you do christmas lights too?" });
        let lights: unknown = null;
        if (ref.contactId) { const c = await getContact(credsFor(env, "lights"), ref.contactId); lights = { id: c.id, name: [c.firstName, c.lastName].filter(Boolean).join(" "), tags: c.tags ?? [] }; }
        return json({ ...ref, lightsContact: lights });
      } catch (e) { return json({ error: (e as Error).message }, 502); }
    }

    // Read only: a contact's GHL notes and whether any of them makes the bot stay silent.
    if (url.pathname === "/admin/notes") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      try {
        const { ghlNotes, blockingNote, plainNote } = await import("./profile");
        const notes = await ghlNotes(credsFor(env, "dunzo"), url.searchParams.get("contactId") ?? "");
        return json({ blockedBy: blockingNote(notes), notes: notes.map((n) => plainNote(n.body ?? "").slice(0, 900)) });
      } catch (e) { return json({ error: (e as Error).message }, 502); }
    }

    // Read only: one contact's recent messages and conversation state.
    if (url.pathname === "/admin/convo") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const id = encodeURIComponent(url.searchParams.get("contactId") ?? "");
      try {
        const msgs = await sb<unknown[]>(env, "GET", `messages?contact_id=eq.${id}&status=neq.archived&order=created_at.asc&select=created_at,direction,status,campaign,body&limit=60`);
        const conv = await sb<unknown[]>(env, "GET", `conversations?contact_id=eq.${id}&select=status,facts,updated_at`);
        return json({ conversation: conv[0] ?? null, messages: msgs });
      } catch (e) { return json({ error: (e as Error).message }, 502); }
    }

    if (url.pathname === "/admin/pilot/dedupe" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json().catch(() => ({}))) as { campaign?: string; apply?: boolean };
      const { dedupeCampaign } = await import("./pilot");
      try { return json(await dedupeCampaign(env, b.campaign ?? "pilot-2", b.apply === true)); } catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    // Rewrites promo texts that have not gone out yet with new wording, for each person's own first name. Sent texts are never touched.
    if (url.pathname === "/admin/pilot/rewrite" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { campaign?: string; template?: string; dryRun?: boolean; limit?: number; marker?: string };
      const template = String(b.template ?? "");
      if (!template.includes("{firstName}") || !/stop/i.test(template)) return json({ error: "The wording needs {firstName} and the opt out line" }, 400);
      const { renderMessage } = await import("./pilot");
      const { plainPunctuation } = await import("./bot");
      const camp = encodeURIComponent(b.campaign ?? "pilot-2");
      const rows = await sb<{ id: string; account: Account; contact_name: string | null; body: string }[]>(env, "GET", `messages?campaign=eq.${camp}&status=in.(approved,pending_approval)&select=id,account,contact_name,body&order=id.asc&limit=${Math.min(Number(b.limit ?? 120), 200)}${b.marker ? `&body=not.ilike.${encodeURIComponent("*" + b.marker + "*")}` : ""}`);
      const todo = rows.map((r) => ({ id: r.id, body: plainPunctuation(renderMessage(template, (r.contact_name ?? "").split(" ")[0], r.account)), old: r.body })).filter((r) => r.body !== r.old);
      if (!b.dryRun) for (const r of todo) await sb(env, "PATCH", `messages?id=eq.${r.id}&status=in.(approved,pending_approval)`, { body: r.body }, "return=minimal");
      return json({ looked: rows.length, changed: b.dryRun ? 0 : todo.length, wouldChange: todo.length, sample: todo.slice(0, 2).map((r) => r.body) });
    }
    // Re-checks the queued promo texts against Jobber: keeps past customers and recent quotes (with a line saying why we are texting), parks everyone else.
    if (url.pathname === "/admin/pilot/requalify" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { campaign?: string; dryRun?: boolean; limit?: number; from?: string; quoteDays?: number; offset?: number };
      const { requalify, PROMO_V3 } = await import("./requalify");
      const { renderMessage } = await import("./pilot");
      const { plainPunctuation } = await import("./bot");
      const camp = encodeURIComponent(b.campaign ?? "pilot-2");
      const rows = await sb<{ id: string; account: Account; contact_name: string | null; phone_e164: string }[]>(env, "GET", `messages?campaign=eq.${camp}&status=eq.${b.from === "parked" ? "parked" : "approved"}${b.from === "parked" ? "" : `&body=not.ilike.${encodeURIComponent("*back in*")}`}&select=id,account,contact_name,phone_e164&order=id.asc&limit=${Math.min(Number(b.limit ?? 30), 30)}&offset=${Math.max(0, Number(b.offset ?? 0))}`);
      const phones = [...new Set(rows.map((r) => r.phone_e164).filter(Boolean))];
      const found = phones.length ? await findClientsByPhones(env, "dunzo", phones) : new Map();
      const keep: { id: string; body: string; kind: string }[] = [], park: string[] = [];
      for (const r of rows) {
        const q = requalify(found.get(r.phone_e164) ?? [], r.phone_e164, new Date(), Math.min(Math.max(Number(b.quoteDays ?? 365), 30), 1500));
        if (!q.keep) { park.push(r.id); continue; }
        keep.push({ id: r.id, kind: q.kind, body: plainPunctuation(renderMessage(PROMO_V3.replace("{history}", q.line), (r.contact_name ?? "").split(" ")[0], r.account)) });
      }
      if (!b.dryRun) {
        const st = b.from === "parked" ? "parked" : "approved";
        if (park.length && st === "approved") await sb(env, "PATCH", `messages?id=in.(${park.join(",")})&status=eq.approved`, { status: "parked" }, "return=minimal");
        for (const k of keep) await sb(env, "PATCH", `messages?id=eq.${k.id}&status=eq.${st}`, { body: k.body, status: "approved" }, "return=minimal");
      }
      return json({ looked: rows.length, kept: keep.length, parked: park.length, customers: keep.filter((k) => k.kind === "customer").length, recentQuotes: keep.filter((k) => k.kind === "recent_quote").length, sample: keep.slice(0, 2).map((k) => k.body) });
    }
    // Queues the Dunzo promo for Santa's Lights clients, to go from the Lights number. Up to 20 phones a call.
    // Finds each person in Lights GoHighLevel (never creates a contact), words the text from their Lights history,
    // and skips anyone already on the promo list, with DND on, or with no quote or job at Lights.
    if (url.pathname === "/admin/lights/queue" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { phones?: string[]; dryRun?: boolean; status?: string };
      const { lightsLine, LIGHTS_PROMO } = await import("./requalify");
      const { renderMessage } = await import("./pilot");
      const { plainPunctuation } = await import("./bot");
      const { ghlRaw } = await import("./ghl");
      const camp = env.BATCH_CAMPAIGN ?? "pilot-2";
      const phones = [...new Set((b.phones ?? []).map((x) => normalizePhone(x)).filter((x): x is string => !!x))].slice(0, 20);
      const have = phones.length ? await sb<{ phone_e164: string }[]>(env, "GET", `messages?campaign=eq.${encodeURIComponent(camp)}&status=in.(approved,pending_approval,sending,sent,held)&phone_e164=in.(${phones.map(encodeURIComponent).join(",")})&select=phone_e164`) : [];
      const onList = new Set(have.map((h) => h.phone_e164));
      // STOP carries across both companies: anyone who opted out on either number is left off.
      const known = phones.length ? await sb<{ contact_id: string; phone_e164: string }[]>(env, "GET", `messages?phone_e164=in.(${phones.map(encodeURIComponent).join(",")})&select=contact_id,phone_e164&limit=500`) : [];
      const ids = [...new Set(known.map((k) => k.contact_id))];
      const stopped = ids.length ? new Set((await sb<{ contact_id: string }[]>(env, "GET", `optouts?contact_id=in.(${ids.map(encodeURIComponent).join(",")})&select=contact_id`)).map((o) => o.contact_id)) : new Set<string>();
      for (const k of known) if (stopped.has(k.contact_id)) onList.add(k.phone_e164);
      const todo = phones.filter((x) => !onList.has(x));
      const found = todo.length ? await findClientsByPhones(env, "lights", todo) : new Map();
      const creds = credsFor(env, "lights");
      const out: { phone: string; result: string; body?: string }[] = phones.filter((x) => onList.has(x)).map((phone) => ({ phone, result: "already on the list or opted out" }));
      const rows: Record<string, unknown>[] = [];
      for (const phone of todo) {
        const h = lightsLine(found.get(phone) ?? [], phone);
        if (h.kind === "none") { out.push({ phone, result: "no quote or job at Lights" }); continue; }
        const r = await ghlRaw<{ contact?: { id: string; firstName?: string; lastName?: string; dnd?: boolean; dndSettings?: unknown; timezone?: string } | null }>(creds, "GET", `/contacts/search/duplicate?locationId=${creds.locationId}&number=${encodeURIComponent(phone)}`).catch(() => ({ contact: null }));
        const c = r.contact;
        if (!c?.id) { out.push({ phone, result: "not in Lights GoHighLevel" }); continue; }
        if (isSmsDnd(c as never)) { out.push({ phone, result: "DND on" }); continue; }
        const body = plainPunctuation(renderMessage(LIGHTS_PROMO.replace("{history}", h.line), c.firstName, "lights"));
        rows.push({ account: "lights", contact_id: c.id, direction: "outbound", body, status: b.status === "pending_approval" ? "pending_approval" : "approved", campaign: camp, segment: `lights-${h.kind}`, contact_name: [c.firstName, c.lastName].filter(Boolean).join(" ") || null, phone_e164: phone, timezone: c.timezone ?? null });
        out.push({ phone, result: `queued (${h.kind})`, body });
      }
      if (rows.length && !b.dryRun) await sb(env, "POST", "messages", rows, "return=minimal");
      return json({ queued: b.dryRun ? 0 : rows.length, wouldQueue: rows.length, out });
    }
    // Brings Jobber clients who are missing from a company's GoHighLevel across, and queues the promo for them.
    // Up to 10 phones a call. Adds the contact (tagged with where they came from), then queues the text in that
    // company's wording. Skips anyone already on the promo list, anyone who said STOP on either number or in Jobber,
    // and anyone without a quote or job at that company.
    if (url.pathname === "/admin/jobber/import" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { account?: string; phones?: string[]; dryRun?: boolean; addOnly?: boolean };
      const account: Account = b.account === "lights" ? "lights" : "dunzo";
      const { lightsLine, LIGHTS_PROMO, requalify, PROMO_V3 } = await import("./requalify");
      const { renderMessage } = await import("./pilot");
      const { plainPunctuation } = await import("./bot");
      const { ghlRaw } = await import("./ghl");
      const camp = env.BATCH_CAMPAIGN ?? "pilot-2";
      const phones = [...new Set((b.phones ?? []).map((x) => normalizePhone(x)).filter((x): x is string => !!x))].slice(0, 10);
      const inList = (col: string) => `${col}=in.(${phones.map(encodeURIComponent).join(",")})`;
      const skip = new Set((phones.length ? await sb<{ phone_e164: string }[]>(env, "GET", `messages?campaign=eq.${encodeURIComponent(camp)}&status=in.(approved,pending_approval,sending,sent,held)&${inList("phone_e164")}&select=phone_e164`) : []).map((h) => h.phone_e164));
      const known = phones.length ? await sb<{ contact_id: string; phone_e164: string }[]>(env, "GET", `messages?${inList("phone_e164")}&select=contact_id,phone_e164&limit=500`) : [];
      const ids = [...new Set(known.map((k) => k.contact_id))];
      const stopped = ids.length ? new Set((await sb<{ contact_id: string }[]>(env, "GET", `optouts?contact_id=in.(${ids.map(encodeURIComponent).join(",")})&select=contact_id`)).map((o) => o.contact_id)) : new Set<string>();
      for (const k of known) if (stopped.has(k.contact_id)) skip.add(k.phone_e164);
      // Add only: the contact goes into GoHighLevel and nothing is queued (they already get the promo from the other number).
      // Anyone who said STOP anywhere goes in with do not disturb on.
      const optedOut = new Set(known.filter((k) => stopped.has(k.contact_id)).map((k) => k.phone_e164));
      if (b.addOnly) skip.clear();
      type JC = { id: string; firstName: string | null; lastName: string | null; companyName: string | null; isCompany: boolean; emails: { address: string; primary: boolean }[]; billingAddress: { street1: string | null; city: string | null; province: string | null; postalCode: string | null } | null; phones: { number: string; normalizedPhoneNumber?: string | null; smsStopped: boolean }[]; quotes: { nodes: { quoteStatus: string; sentAt: string | null; createdAt: string | null; title: string | null }[] }; jobs: { totalCount: number; nodes: { jobStatus: string; completedAt: string | null }[] } };
      const todo = phones.filter((x) => !skip.has(x));
      const vars: Record<string, string> = {};
      const q = todo.map((ph, k) => { vars[`p${k}`] = ph.replace(/^\+1/, ""); return `c${k}: clients(searchTerm: $p${k}, searchFields: [PHONES], first: 5) { nodes { id firstName lastName companyName isCompany emails { address primary } billingAddress { street1 city province postalCode } phones { number normalizedPhoneNumber smsStopped } quotes(first: 20) { nodes { quoteStatus sentAt createdAt title } } jobs(first: 10) { totalCount nodes { jobStatus completedAt } } } }`; }).join("\n");
      const d = todo.length ? await gql<Record<string, { nodes: JC[] }>>(env, account, `query(${todo.map((_, k) => `$p${k}: String`).join(", ")}) { ${q} }`, vars) : {};
      const creds = credsFor(env, account);
      const out: { phone: string; result: string; body?: string }[] = phones.filter((x) => skip.has(x)).map((phone) => ({ phone, result: "already on the list or opted out" }));
      const rows: Record<string, unknown>[] = [];
      for (const [k, phone] of todo.entries()) {
        const mine = (d[`c${k}`]?.nodes ?? []).filter((c) => c.phones.some((p) => normalizePhone(p.normalizedPhoneNumber || p.number) === phone));
        if (!mine.length) { out.push({ phone, result: "not found in Jobber" }); continue; }
        const jobberStop = mine.some((c) => c.phones.some((p) => normalizePhone(p.normalizedPhoneNumber || p.number) === phone && p.smsStopped));
        if (jobberStop && !b.addOnly) { out.push({ phone, result: "texts stopped in Jobber" }); continue; }
        let line = "", kind = "";
        if (account === "lights") { const h = lightsLine(mine as never, phone); kind = h.kind; line = h.line; }
        else { const h = requalify(mine as never, phone, new Date(), 730); kind = h.kind; line = h.line; }
        if (!line && !b.addOnly) { out.push({ phone, result: "no quote or job in the last 2 years" }); continue; }
        const c = mine[0];
        const first = c.isCompany && !c.firstName ? "" : (c.firstName ?? "").trim();
        const email = (c.emails.find((e) => e.primary) ?? c.emails[0])?.address;
        const a = c.billingAddress;
        const body = plainPunctuation(renderMessage((account === "lights" ? LIGHTS_PROMO : PROMO_V3).replace("{history}", line), first, account));
        if (b.dryRun) { out.push({ phone, result: `would add and queue (${kind})`, body }); continue; }
        const tags = ["jobber-import", `from-jobber-${account}`];
        const up = await ghlRaw<{ contact?: { id: string } }>(creds, "POST", "/contacts/upsert", { locationId: creds.locationId, phone, firstName: c.firstName ?? undefined, lastName: c.lastName ?? undefined, companyName: c.companyName ?? undefined, email: email || undefined, address1: a?.street1 || undefined, city: a?.city || undefined, state: a?.province || undefined, postalCode: a?.postalCode || undefined, source: `Jobber import (${account === "lights" ? "Santa's Lights" : "Dunzo"})`, tags, ...(jobberStop || optedOut.has(phone) ? { dnd: true } : {}) }).catch((e) => ({ error: (e as Error).message }));
        const id = (up as { contact?: { id: string } }).contact?.id;
        if (!id) { out.push({ phone, result: "could not add to GoHighLevel: " + String((up as { error?: string }).error ?? "").slice(0, 120) }); continue; }
        if (b.addOnly) { out.push({ phone, result: jobberStop || optedOut.has(phone) ? "added, do not disturb on" : "added" }); continue; }
        rows.push({ account, contact_id: id, direction: "outbound", body, status: "approved", campaign: camp, segment: `import-${account}-${kind}`, contact_name: [c.firstName, c.lastName].filter(Boolean).join(" ") || c.companyName || null, phone_e164: phone });
        out.push({ phone, result: `added and queued (${kind})`, body });
      }
      if (rows.length) await sb(env, "POST", "messages", rows, "return=minimal");
      return json({ queued: rows.length, out });
    }
    // Contact clean up: deletes the listed spam contacts and tags others for a person to review. Up to 40 ids a call.
    // Never touches a contact the app has messages or a conversation for.
    if (url.pathname === "/admin/ghl/cleanup" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { account?: string; deleteIds?: string[]; tagIds?: string[]; tag?: string };
      const { ghlRaw } = await import("./ghl");
      const creds = credsFor(env, b.account === "lights" ? "lights" : "dunzo");
      const del = (b.deleteIds ?? []).slice(0, 40), tag = (b.tagIds ?? []).slice(0, 40 - del.length);
      const all = [...del, ...tag].filter((x) => /^[A-Za-z0-9]{10,40}$/.test(x));
      const used = all.length ? new Set([...(await sb<{ contact_id: string }[]>(env, "GET", `messages?contact_id=in.(${all.join(",")})&select=contact_id`)), ...(await sb<{ contact_id: string }[]>(env, "GET", `conversations?contact_id=in.(${all.join(",")})&select=contact_id`))].map((r) => r.contact_id)) : new Set<string>();
      const out: Record<string, string> = {};
      for (const id of del) out[id] = used.has(id) ? "kept: the app has messages for it" : await ghlRaw(creds, "DELETE", `/contacts/${id}`).then(() => "deleted", (e) => "failed: " + (e as Error).message.slice(0, 80));
      for (const id of tag) out[id] = await addTags(creds, id, [b.tag || "no-contact-details"]).then(() => "tagged", (e) => "failed: " + (e as Error).message.slice(0, 80));
      return json(out);
    }
    // Status tag look: one page of 100 contacts a call. Read only unless apply=1, which only swaps a second spelling of the lost tag for the proper one.
    if (url.pathname === "/admin/ghl/tag-look") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const { ghlRaw, removeTags } = await import("./ghl");
      const { tagLook } = await import("./tagtidy");
      const { LOST_TAGS } = await import("./flowlive");
      const a = url.searchParams.get("account") === "lights" ? "lights" : "dunzo";
      const creds = credsFor(env, a);
      const page = Number(url.searchParams.get("page") ?? "1") || 1, apply = url.searchParams.get("apply") === "1";
      const d = await ghlRaw<{ contacts?: { id: string; firstNameRaw?: string; lastNameRaw?: string; contactName?: string; tags?: string[] }[]; total?: number }>(creds, "POST", "/contacts/search", { locationId: creds.locationId, pageLimit: 100, page });
      const counts: Record<string, number> = {}, list: { id: string; name: string; issues: string[] }[] = [];
      let respelled = 0;
      for (const ct of d.contacts ?? []) {
        const look = tagLook(a, ct.tags);
        if (look.respell.length) { counts["second spelling of lost"] = (counts["second spelling of lost"] ?? 0) + 1; if (apply && respelled < 20) { await addTags(creds, ct.id, [LOST_TAGS[a][0]]); await removeTags(creds, ct.id, look.respell); respelled++; } }
        for (const i of look.issues) counts[i] = (counts[i] ?? 0) + 1;
        if (look.issues.length) list.push({ id: ct.id, name: ct.contactName ?? "", issues: look.issues });
      }
      return json({ page, read: (d.contacts ?? []).length, total: d.total ?? null, counts, respelled, list });
    }
    // Status tag fix for up to 8 contacts a call: the open lead's stage decides, and only the tags that stage has left behind come off.
    if (url.pathname === "/admin/ghl/tag-fix" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { account?: string; ids?: string[] };
      const { removeTags, listOpportunities } = await import("./ghl");
      const { staleTags } = await import("./flowlive");
      const { stageIds } = await import("./flowwatch");
      const { STAGES } = await import("./flows");
      const a = b.account === "lights" ? "lights" : "dunzo";
      const creds = credsFor(env, a);
      const st = await stageIds(env, a);
      const TAG: Record<string, string> = { "job scheduled": "job scheduled", "job unscheduled": "job unscheduled", "quote sent": "quote sent", "quote approved": "quote approved" };
      const out: Record<string, string> = {};
      for (const id of (b.ids ?? []).filter((x) => /^[A-Za-z0-9]{10,40}$/.test(x)).slice(0, 8)) {
        try {
          const open = (await listOpportunities(creds, id)).filter((o) => o.pipelineId === STAGES[a].pipeline && o.status === "open");
          const stage = open.length === 1 ? Object.keys(st).find((k) => st[k] === open[0].pipelineStageId) ?? "" : "";
          const tag = TAG[stage];
          if (!tag) { out[id] = open.length ? "left: the lead is in " + (stage || "more than one place") : "left: no open lead"; continue; }
          const tags = ((await getContact(creds, id)).tags ?? []).map((t) => t.trim().toLowerCase());
          const off = staleTags(a, tag).filter((t) => tags.includes(t));
          if (off.length) await removeTags(creds, id, off);
          if (!tags.includes(tag)) await addTags(creds, id, [tag]);
          out[id] = `${stage}: ${off.length ? "took off " + off.join(", ") : "nothing to take off"}${tags.includes(tag) ? "" : ", added " + tag}`;
        } catch (e) { out[id] = "failed: " + (e as Error).message.slice(0, 80); }
      }
      return json(out);
    }
    // Read only: which of up to 30 phones already have a contact in one company's GoHighLevel.
    if (url.pathname === "/admin/ghl/has" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { account?: string; phones?: string[] };
      const { ghlRaw } = await import("./ghl");
      const creds = credsFor(env, b.account === "lights" ? "lights" : "dunzo");
      const out: Record<string, boolean | null> = {};
      for (const ph of (b.phones ?? []).slice(0, 30)) {
        const r = await ghlRaw<{ contact?: { id: string } | null }>(creds, "GET", `/contacts/search/duplicate?locationId=${creds.locationId}&number=${encodeURIComponent(ph)}`).catch(() => undefined);
        out[ph] = r === undefined ? null : !!r.contact?.id;
      }
      return json(out);
    }
    // Read only: one page of Santa's Lights Jobber clients, counted by how well they know the business.
    if (url.pathname === "/admin/lights/count") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const after = url.searchParams.get("after") || null;
      const d = await gql<{ clients: { totalCount: number; pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: { isArchived: boolean; emails: { address: string }[]; phones: { number: string; smsStopped: boolean }[]; quotes: { nodes: { createdAt: string; sentAt: string | null; quoteStatus: string }[] }; jobs: { nodes: { completedAt: string | null; jobStatus: string }[] } }[] } }>(env, url.searchParams.get("account") === "dunzo" ? "dunzo" : "lights",
        `query($after: String) { clients(first: 50, after: $after) { totalCount pageInfo { hasNextPage endCursor } nodes { isArchived emails { address } phones { number smsStopped } quotes(first: 20) { nodes { createdAt sentAt quoteStatus } } jobs(first: 10) { nodes { completedAt jobStatus } } } } }`, { after });
      const out: { kind: string; phone: string | null; phones: string[]; emails: string[]; stopped: boolean; lastQuote: string | null; lastJob: string | null }[] = [];
      for (const c of d.clients.nodes) {
        const ph = c.phones.find((p) => !p.smsStopped) ?? c.phones[0];
        const lastJob = c.jobs.nodes.map((j) => j.completedAt).filter((x): x is string => !!x).sort().pop() ?? null;
        const lastQuote = c.quotes.nodes.map((q) => q.sentAt || q.createdAt).filter(Boolean).sort().pop() ?? null;
        out.push({ kind: lastJob ? "customer" : lastQuote ? "quoted" : "none", phone: normalizePhone(ph?.number) ?? null, phones: c.phones.map((p) => normalizePhone(p.number)).filter((x): x is string => !!x), emails: (c.emails ?? []).map((e) => e.address.trim().toLowerCase()).filter(Boolean), stopped: c.phones.length > 0 && c.phones.every((p) => p.smsStopped), lastQuote, lastJob });
      }
      return json({ total: d.clients.totalCount, next: d.clients.pageInfo.hasNextPage ? d.clients.pageInfo.endCursor : null, clients: out });
    }
    if (url.pathname === "/admin/pilot/approve-batch" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json().catch(() => ({}))) as { campaign?: string; count?: number };
      return json({ approved: await approveBatch(env, b.campaign ?? "pilot-2", Number(b.count ?? 0)) });
    }
    if (url.pathname === "/admin/pilot/unapprove" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json().catch(() => ({}))) as { campaign?: string };
      await unapproveAll(env, b.campaign ?? "pilot-2");
      return json({ ok: true });
    }

    if (url.pathname === "/admin/pilot/release" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const { campaign } = (await req.json()) as { campaign?: string };
      await sb(env, "PATCH", `messages?campaign=eq.${encodeURIComponent(campaign ?? "pilot-1")}&status=eq.held`, { status: "pending_approval" }, "return=minimal");
      return json({ ok: true });
    }

    // Self-test of Jobber phone search: takes a real client's number from the account and checks the search finds them. Returns a boolean only.
    // Read only: one customer as GoHighLevel and Jobber each see them.
    // Read only: one GET against the GoHighLevel API, to find out what it can show us.
    // Year end clean up: open Jobber quotes on leads that are lost in GoHighLevel. Reads unless apply is true. Up to 8 people a call.
    if (url.pathname === "/admin/jobber/lost-quotes" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { account?: string; people?: { name: string; phone?: string; email?: string }[]; apply?: boolean; before?: string };
      try { return json({ rows: await (await import("./flowlive")).lostQuotes(env, b.account === "lights" ? "lights" : "dunzo", Array.isArray(b.people) ? b.people : [], b.apply === true, b.before) }); } catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    if (url.pathname === "/admin/ghl/get") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const { ghlRaw } = await import("./ghl");
      const path = url.searchParams.get("path") ?? "";
      if (!path.startsWith("/") || path.includes("..")) return json({ error: "path must start with /" }, 400);
      const creds = credsFor(env, url.searchParams.get("account") === "lights" ? "lights" : "dunzo");
      try { return json({ ok: true, data: await ghlRaw(creds, "GET", path.replace("{loc}", creds.locationId)) }); } catch (e) { return json({ ok: false, error: (e as Error).message.slice(0, 400) }); }
    }
    // One write against GoHighLevel's email endpoints only, to find out what they accept. Admin only.
    if (url.pathname === "/admin/ghl/email-try" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { account?: string; method?: string; path?: string; body?: unknown };
      const path = String(b.path ?? "");
      if (!path.startsWith("/emails/") || path.includes("..") || !["POST", "PUT", "PATCH"].includes(String(b.method))) return json({ error: "only POST, PUT or PATCH under /emails/" }, 400);
      const { ghlRaw } = await import("./ghl");
      const creds = credsFor(env, b.account === "lights" ? "lights" : "dunzo");
      const body = JSON.parse(JSON.stringify(b.body ?? {}).replace(/\{loc\}/g, creds.locationId));
      try { return json({ ok: true, data: await ghlRaw(creds, String(b.method), path.replace("{loc}", creds.locationId), body) }); } catch (e) { return json({ ok: false, error: (e as Error).message.slice(0, 500) }); }
    }
    // Fills in the name on conversations that have none (people who only ever sent STOP), so the inbox shows who they are.
    if (url.pathname === "/admin/fix-names" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const rows = await sb<{ contact_id: string; account: Account; facts: Record<string, unknown> | null }[]>(env, "GET", "conversations?select=contact_id,account,facts&limit=500");
      const todo = rows.filter((r) => !r.facts?.firstName).slice(0, 30);
      let fixed = 0;
      for (const r of todo) {
        const c = await getContact(credsFor(env, r.account), r.contact_id).catch(() => null);
        const name = [c?.firstName, c?.lastName].filter(Boolean).join(" ");
        if (!name) continue;
        await sb(env, "PATCH", `conversations?contact_id=eq.${encodeURIComponent(r.contact_id)}`, { facts: { ...(r.facts ?? {}), firstName: name } }, "return=minimal");
        await sb(env, "PATCH", `messages?contact_id=eq.${encodeURIComponent(r.contact_id)}&contact_name=is.null`, { contact_name: name }, "return=minimal").catch(() => undefined);
        fixed++;
      }
      return json({ checked: todo.length, fixed, left: rows.filter((r) => !r.facts?.firstName).length - fixed });
    }
    if (url.pathname === "/admin/lookup") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const { lookupCustomer } = await import("./lookup");
      try { return json(await lookupCustomer(env, url.searchParams.get("account") === "lights" ? "lights" : "dunzo", url.searchParams.get("q") ?? "")); } catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    // Changes the customer message on a Dunzo quote, only while it is still a draft.
    if (url.pathname === "/admin/jobber/quote-message" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { id?: string; message?: string };
      try {
        const q = await gql<{ quote: { quoteStatus: string } | null }>(env, "dunzo", `query($id: EncodedId!) { quote(id: $id) { quoteStatus } }`, { id: b.id ?? "" });
        if (q.quote?.quoteStatus !== "draft") return json({ error: "Only a draft quote can be changed here" }, 400);
        const r = await gql<{ quoteEdit: { userErrors: { message: string }[] } }>(env, "dunzo", `mutation($id: EncodedId!, $a: QuoteEditAttributes!) { quoteEdit(quoteId: $id, attributes: $a) { userErrors { message } } }`, { id: b.id, a: { message: String(b.message ?? "").slice(0, 2000) } });
        return json({ ok: !r.quoteEdit.userErrors.length, errors: r.quoteEdit.userErrors });
      } catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    // How many outside calls one run may make on this Cloudflare plan (50 on free, 1000 on paid). Reads only.
    if (url.pathname === "/admin/subrequest-probe") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      let n = 0;
      try { for (let i = 0; i < 70; i++) { await sb(env, "GET", "settings?select=key&limit=1"); n++; } return json({ ok: true, calls: n, plan: "paid (more than 50 calls a run)" }); }
      catch (e) { return json({ ok: false, calls: n, plan: n < 55 ? "free (50 calls a run)" : "unknown", error: (e as Error).message.slice(0, 160) }); }
    }
    // Catch up: queue what happened since a date. One page per call. Never queues a stage move.
    if (url.pathname === "/admin/flows/catch-up" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { source?: string; since?: string; cursor?: string };
      if (!/^\d{4}-\d{2}-\d{2}T/.test(b.since ?? "")) return json({ error: "since must be an ISO time" }, 400);
      const { catchUp } = await import("./flowwatch");
      try { return json(await catchUp(env, String(b.source ?? ""), b.since!, b.cursor || undefined)); } catch (e) { return json({ error: (e as Error).message.slice(0, 300) }, 502); }
    }
    // Adds the lead source and service tags from the internal lead form to people who came in before the flow did it.
    // One person per call, found by email or phone. Tags only: the Jobber client and the GoHighLevel contact.
    if (url.pathname === "/admin/flows/form-tags" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { account?: string; find?: string; dryRun?: boolean };
      const a: Account = b.account === "dunzo" ? "dunzo" : "lights";
      const { LEAD_FORMS, formTags, jobberOnly } = await import("./flowlive");
      const { ghlRaw } = await import("./ghl");
      const f = LEAD_FORMS[a];
      if (!f || !b.find) return json({ error: "No lead form for that company, or nothing to find" }, 400);
      const creds = credsFor(env, a);
      const d = await ghlRaw<{ submissions?: { contactId?: string; name?: string; email?: string; createdAt?: string; others?: Record<string, unknown> }[] }>(creds, "GET", `/forms/submissions?locationId=${creds.locationId}&formId=${f.formId}&limit=5&q=${encodeURIComponent(b.find)}`);
      const sub = (d.submissions ?? []).sort((x, y) => String(y.createdAt ?? "").localeCompare(String(x.createdAt ?? "")))[0];
      if (!sub?.others || !sub.contactId) return json({ found: false });
      const tags = formTags(sub.others, f);
      const phone = normalizePhone(String(sub.others.phone ?? ""));
      const hits = phone ? (await findClientsByPhones(env, a, [phone])).get(phone) ?? [] : [];
      const client = hits.length === 1 ? hits[0] : null;
      if (b.dryRun || !tags.length) return json({ found: true, name: sub.name, tags, jobberClient: client?.name ?? null, changed: false });
      await addTags(creds, sub.contactId, tags.filter((t) => !jobberOnly(t)));
      if (client) await gql(env, a, `mutation($id: EncodedId!, $input: ClientEditInput!) { clientEdit(clientId: $id, input: $input) { userErrors { message } } }`, { id: client.id, input: { tagsToAdd: tags } });
      return json({ found: true, name: sub.name, tags, jobberClient: client?.name ?? null, changed: true });
    }
    // Jobber clients that carry one tag get another added. A page of 20 per call. dryRun only counts.
    if (url.pathname === "/admin/jobber/tag-add" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { account?: string; hasTag?: string; addTag?: string; cursor?: string; dryRun?: boolean };
      const a: Account = b.account === "dunzo" ? "dunzo" : "lights";
      if (!b.hasTag || !b.addTag) return json({ error: "hasTag and addTag are needed" }, 400);
      try {
        const d = await gql<{ clients: { totalCount: number; pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: { id: string; name: string; tags: { nodes: { label: string }[] } }[] } }>(env, a, `query($t: [String!], $after: String) { clients(filter: { tags: $t }, first: 20, after: $after) { totalCount pageInfo { hasNextPage endCursor } nodes { id name tags(first: 50) { nodes { label } } } } }`, { t: [b.hasTag], after: b.cursor ?? null });
        const want = b.addTag.trim().toLowerCase();
        const todo = d.clients.nodes.filter((c) => !c.tags.nodes.some((t) => t.label.trim().toLowerCase() === want));
        let added = 0;
        if (!b.dryRun) for (const c of todo) { const r = await gql<{ clientEdit: { userErrors: { message: string }[] } }>(env, a, `mutation($id: EncodedId!, $input: ClientEditInput!) { clientEdit(clientId: $id, input: $input) { userErrors { message } } }`, { id: c.id, input: { tagsToAdd: [b.addTag] } }); if (!r.clientEdit.userErrors.length) added++; }
        return json({ total: d.clients.totalCount, read: d.clients.nodes.length, missing: todo.length, added, next: d.clients.pageInfo.hasNextPage ? d.clients.pageInfo.endCursor : null, sampleTags: d.clients.nodes.slice(0, 2).map((c) => c.tags.nodes.map((t) => t.label)) });
      } catch (e) { return json({ error: (e as Error).message.slice(0, 300) }, 502); }
    }
    // The same lead form tags for everyone who filled in the internal form before. 8 submissions per call.
    if (url.pathname === "/admin/flows/form-tags-all" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { account?: string; page?: number; dryRun?: boolean };
      const a: Account = b.account === "dunzo" ? "dunzo" : "lights";
      const { LEAD_FORMS, formTags, jobberOnly } = await import("./flowlive");
      const { ghlRaw } = await import("./ghl");
      const f = LEAD_FORMS[a];
      if (!f) return json({ error: "No lead form for that company" }, 400);
      const creds = credsFor(env, a);
      const d = await ghlRaw<{ submissions?: { contactId?: string; name?: string; others?: Record<string, unknown> }[]; meta?: { total?: number; nextPage?: number | null } }>(creds, "GET", `/forms/submissions?locationId=${creds.locationId}&formId=${f.formId}&limit=8&page=${Math.max(1, Number(b.page ?? 1))}`);
      const out: { name: string; tags: string[]; jobber: string }[] = [];
      for (const sub of d.submissions ?? []) {
        const tags = sub.others ? formTags(sub.others, f) : [];
        if (!tags.length || !sub.contactId) { out.push({ name: sub.name ?? "", tags, jobber: "nothing to add" }); continue; }
        const phone = normalizePhone(String(sub.others?.phone ?? ""));
        const hits = phone ? (await findClientsByPhones(env, a, [phone])).get(phone) ?? [] : [];
        const mine = hits.filter((h) => h.phones.some((x) => normalizePhone(x.normalizedPhoneNumber || x.number) === phone));
        if (b.dryRun) { out.push({ name: sub.name ?? "", tags, jobber: mine.length === 1 ? "would tag" : mine.length ? "more than one client, skipped" : "not in Jobber" }); continue; }
        await addTags(creds, sub.contactId, tags.filter((t) => !jobberOnly(t))).catch(() => undefined);
        if (mine.length === 1) { await gql(env, a, `mutation($id: EncodedId!, $input: ClientEditInput!) { clientEdit(clientId: $id, input: $input) { userErrors { message } } }`, { id: mine[0].id, input: { tagsToAdd: tags } }); out.push({ name: sub.name ?? "", tags, jobber: "tagged" }); }
        else out.push({ name: sub.name ?? "", tags, jobber: mine.length ? "more than one client, skipped" : "not in Jobber" });
      }
      return json({ total: d.meta?.total ?? null, next: d.meta?.nextPage ?? null, out });
    }
    // Runs the live flow queue once now, as the timer would.
    if (url.pathname === "/admin/flows/run" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const { runFlowQueue } = await import("./flowlive");
      return json(await runFlowQueue(env));
    }
    // Read only: any Jobber query, for checking how the team keeps things in Jobber before the app copies it. Mutations are refused.
    if (url.pathname === "/admin/jobber/read" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { account?: string; query?: string; variables?: Record<string, unknown> };
      const q = String(b.query ?? "");
      if (!/^\s*(query\b|\{)/.test(q) || /\bmutation\b/i.test(q)) return json({ error: "read only: send a query" }, 400);
      try { return json(await gql(env, b.account === "dunzo" ? "dunzo" : "lights", q, b.variables ?? {})); } catch (e) { return json({ error: (e as Error).message.slice(0, 500) }, 502); }
    }
    // Read only: one Dunzo quote as Jobber has it, to check a draft the app made.
    if (url.pathname === "/admin/jobber/quote") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      try {
        return json(await gql(env, url.searchParams.get("account") === "lights" ? "lights" : "dunzo", `query($id: EncodedId!) { quote(id: $id) { quoteNumber quoteStatus title message client { name } property { address { street1 } } amounts { subtotal total } lineItems(first: 30) { nodes { name description unitPrice totalPrice optional recommended } } notes(first: 5) { nodes { ... on QuoteNote { message pinned fileAttachments(first: 10) { nodes { fileName url } } } } } } }`, { id: url.searchParams.get("id") ?? "" }));
      } catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    if (url.pathname === "/admin/jobber/search-selftest") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const account = jobberAccount();
      if (!account) return json({ error: "add ?account=lights or ?account=dunzo" }, 400);
      try {
        const { numbers } = await listClientPhones(env, account, 1);
        const sample = numbers.map(normalizePhone).filter((n): n is string => !!n).slice(0, 5);
        const found = await findClientsByPhones(env, account, sample);
        const all = sample.map((p) => assess(found.get(p) ?? [], p));
        return json({ account, tried: sample.length, foundByPhoneSearch: all.filter((a) => a.found).length, withRecentRequests: all.filter((a) => a.recentRequests > 0).length, requestsRead: [...found.values()].flat().every((c) => Array.isArray(c.requests?.nodes)) });
      } catch (e) { return json({ error: (e as Error).message }, 502); }
    }

    // Overlap report across GHL (2 accounts) and Jobber (2 accounts). Counts only, no personal data.
    // Free Workers allow ~50 outbound calls per request: ghlPages (100 contacts each) + jobberPages (50 clients each), per account.
    if (url.pathname === "/admin/overlap") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const ghlPages = Math.min(Number(url.searchParams.get("ghlPages") ?? "5"), 40);
      const jobberPages = Math.min(Number(url.searchParams.get("jobberPages") ?? "10"), 40);
      const src: Sources = {};
      const notes: Record<string, unknown> = {};
      try {
        for (const account of ACCOUNTS) {
          const set = new Set<string>();
          let pulled = 0;
          for (let page = 1; page <= ghlPages; page++) {
            const { contacts } = await searchContacts(credsFor(env, account), { page, pageLimit: 100 });
            if (!contacts?.length) break;
            pulled += contacts.length;
            for (const c of contacts) { const n = normalizePhone(c.phone); if (n) set.add(n); }
          }
          src[`ghl_${account}`] = set;
          notes[`ghl_${account}_contactsPulled`] = pulled;
        }
        for (const account of ACCOUNTS) {
          const r = await listClientPhones(env, account, jobberPages);
          src[`jobber_${account}`] = new Set(r.numbers.map(normalizePhone).filter((n): n is string => !!n));
          notes[`jobber_${account}`] = { clientsInAccount: r.total, clientsPulled: r.pulled, phonesSmsStopped: new Set(r.smsStopped.map(normalizePhone).filter(Boolean)).size };
        }
      } catch (e) { return json({ error: (e as Error).message }, 502); }
      return json({ ...overlapStats(src), notes });
    }

    // ---- Jobber connection (one per business: ?account=lights or ?account=dunzo) ----
    // Browser navigation can't send headers, so the connect step takes the admin token as ?key=.
    if (url.pathname === "/admin/jobber/connect") {
      const key = (url.searchParams.get("key") ?? "").trim();
      if (!env.ADMIN_TOKEN || key !== env.ADMIN_TOKEN.trim()) return json({ error: "unauthorized" }, 401);
      const account = jobberAccount();
      if (!account) return json({ error: "add &account=lights or &account=dunzo" }, 400);
      try {
        return Response.redirect(authorizeUrl(env, account, url.origin, await makeState(env.ADMIN_TOKEN.trim(), account)), 302);
      } catch (e) { return json({ error: (e as Error).message }, 500); }
    }
    if (url.pathname === "/admin/jobber/callback") {
      const account = await checkState(env.ADMIN_TOKEN.trim(), url.searchParams.get("state"));
      if (!account) return json({ error: "bad or expired state, start again from /admin/jobber/connect" }, 400);
      const code = url.searchParams.get("code");
      if (!code) return json({ error: url.searchParams.get("error") ?? "no code" }, 400);
      try { await exchangeCode(env, account, url.origin, code); } catch (e) { return json({ error: (e as Error).message }, 502); }
      return new Response(`Jobber (${account}) connected. You can close this tab.`, { headers: { "content-type": "text/plain" } });
    }
    if (url.pathname === "/admin/jobber/whoami") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const account = jobberAccount();
      if (!account) return json({ error: "add ?account=lights or ?account=dunzo" }, 400);
      try { return json({ account, jobber: await gql(env, account, "{ account { id name } }") }); } catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    // Read only: the company's Products and Services list in Jobber.
    if (url.pathname === "/admin/jobber/products") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const account = jobberAccount();
      if (!account) return json({ error: "add ?account=lights or ?account=dunzo" }, 400);
      try { return json({ account, products: await (await import("./jobber")).listProducts(env, account) }); } catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    if (url.pathname === "/admin/jobber/templates") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const account = jobberAccount();
      if (!account) return json({ error: "add ?account=lights or ?account=dunzo" }, 400);
      try { return json({ account, templates: await listQuoteTemplates(env, account) }); } catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    // Quote test: plans a Jobber client + property + quote for a phone and address. Creates nothing unless "create": true.
    // Sends no text or email. Needs real records, so use your own test details and archive them afterwards.
    if (url.pathname === "/admin/jobber/test-quote" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { phone?: string; firstName?: string; lastName?: string; street1?: string; city?: string; province?: string; postalCode?: string; stories?: number; create?: boolean };
      const phone = normalizePhone(b.phone);
      if (!phone) return json({ error: "phone must be a valid US number" }, 400);
      if (!b.firstName || !b.street1 || !b.city || !b.province || !b.postalCode || (b.stories !== 1 && b.stories !== 2)) {
        return json({ error: "need firstName, street1, city, province, postalCode and stories (1 or 2)" }, 400);
      }
      try {
        return json(await createGutterQuote(env, {
          phone, firstName: b.firstName, lastName: b.lastName,
          address: { street1: b.street1, city: b.city, province: b.province, postalCode: b.postalCode },
          stories: b.stories,
        }, b.create === true));
      } catch (e) { return json({ error: (e as Error).message }, 502); }
    }

    // Schema discovery: ?account=dunzo&mutations=quote  or  ?account=dunzo&type=QuoteCreateAttributes
    // Removes one spam contact: archives its Jobber client when that client has no quotes or jobs, then deletes the GoHighLevel contact.
    // dryRun (the default) only reports what it would do.
    if (url.pathname === "/admin/flows/spam-remove" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { account?: string; contactId?: string; apply?: boolean };
      const a: Account = b.account === "dunzo" ? "dunzo" : "lights";
      if (!b.contactId || !/^[A-Za-z0-9]{10,40}$/.test(b.contactId)) return json({ error: "contactId needed" }, 400);
      try {
        const { ghlRaw } = await import("./ghl");
        const creds = credsFor(env, a);
        const ct = (await ghlRaw<{ contact?: { firstName?: string; lastName?: string; phone?: string; email?: string } }>(creds, "GET", `/contacts/${b.contactId}`)).contact ?? {};
        const name = [ct.firstName, ct.lastName].filter(Boolean).join(" ").trim();
        const phone = normalizePhone(ct.phone ?? ""), email = (ct.email ?? "").trim().toLowerCase();
        type JC = { id: string; name: string; phones: { number: string }[]; emails: { address: string }[]; quotes: { totalCount: number }; jobs: { totalCount: number } };
        const term = phone ? phone.slice(-10) : email || name;
        const found = term ? (await gql<{ clients: { nodes: JC[] } }>(env, a, `query($q: String!) { clients(searchTerm: $q, first: 10) { nodes { id name phones { number } emails { address } quotes { totalCount } jobs { totalCount } } } }`, { q: term })).clients.nodes : [];
        // Only the same person: same phone, or same email, or (when the contact has neither) the same name on a client that has neither.
        const same = found.filter((j) => (phone && j.phones.some((x) => normalizePhone(x.number) === phone)) || (email && j.emails.some((x) => x.address.trim().toLowerCase() === email)) || (!phone && !email && name && j.name.trim().toLowerCase() === name.toLowerCase() && !j.phones.length && !j.emails.length));
        const jobber: string[] = [];
        for (const j of same) {
          if (j.quotes.totalCount || j.jobs.totalCount) { jobber.push(`${j.name}: kept, has ${j.quotes.totalCount} quotes and ${j.jobs.totalCount} jobs`); continue; }
          if (b.apply) { const r = await gql<{ clientArchive: { userErrors: { message: string }[] } }>(env, a, `mutation($id: EncodedId!) { clientArchive(clientId: $id) { userErrors { message } } }`, { id: j.id }); jobber.push(`${j.name}: ${r.clientArchive.userErrors.length ? "not archived: " + r.clientArchive.userErrors.map((e) => e.message).join("; ") : "archived"}`); }
          else jobber.push(`${j.name}: would archive`);
        }
        const keep = same.some((j) => j.quotes.totalCount || j.jobs.totalCount);
        let ghl = keep ? "kept: their Jobber client has quotes or jobs" : "would delete";
        if (b.apply && !keep) ghl = await ghlRaw(creds, "DELETE", `/contacts/${b.contactId}`).then(() => "deleted", (e) => "failed: " + (e as Error).message.slice(0, 100));
        return json({ name, jobber, ghl });
      } catch (e) { return json({ error: (e as Error).message.slice(0, 300) }, 502); }
    }
    // Corrects quote values already sent to the scoreboard, a page at a time.
    if (url.pathname === "/admin/flows/scoreboard-resend" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      try { return json(await (await import("./flowlive")).scoreboardResend(env, Number(url.searchParams.get("offset") ?? 0))); } catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    // Read only: what the website chat spam check would say about one contact.
    if (url.pathname === "/admin/flows/spam-look") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      try { return json(await (await import("./flowlive")).spamLook(env, url.searchParams.get("account") === "dunzo" ? "dunzo" : "lights", url.searchParams.get("contactId") ?? "")); } catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    // Read only: a client's properties and billing address as Jobber holds them, found by phone.
    if (url.pathname === "/admin/jobber/client-look") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const account = jobberAccount();
      const phone = normalizePhone(url.searchParams.get("phone") ?? "");
      const term = (url.searchParams.get("q") ?? "").trim();
      if (!account || (!phone && !term)) return json({ error: "add ?account= and ?phone= or ?q=" }, 400);
      try {
        // By name or street, read only: who Jobber has under these words, and their properties.
        if (term) return json(await gql(env, account, `query($q: String!) { clients(searchTerm: $q, first: 10) { nodes { id name companyName clientProperties(first: 10) { nodes { id address { street1 city } } } } } }`, { q: term }));
        const hits = (await findClientsByPhones(env, account, [phone as string])).get(phone as string) ?? [];
        const out = [];
        for (const h of hits.slice(0, 3)) out.push(await gql(env, account, `query($id: EncodedId!) { client(id: $id) { id name billingAddress { street1 city province postalCode } clientProperties(first: 5) { nodes { id address { street1 street2 city province postalCode country } } } } }`, { id: h.id }));
        return json({ hits: hits.length, clients: out });
      } catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    // Quotes still waiting on the customer, read only. One page of 40 a call; pass ?after= for the next.
    if (url.pathname === "/admin/jobber/quotes-waiting") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const account = jobberAccount();
      if (!account) return json({ error: "add ?account=lights or ?account=dunzo" }, 400);
      const { gql } = await import("./jobber");
      try {
        return json(await gql(env, account, `query($after: String) { quotes(filter: { status: ${["approved", "converted", "changes_requested"].includes(url.searchParams.get("status") ?? "") ? url.searchParams.get("status") : "awaiting_response"} }, first: 40, after: $after) { totalCount pageInfo { endCursor hasNextPage } nodes { id quoteNumber title sentAt createdAt updatedAt clientHubUri clientHubViewedAt jobberWebUri amounts { total } client { id name firstName isArchived emails { address primary } } } } }`, { after: url.searchParams.get("after") }));
      } catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    // One last email to customers with a quote still waiting, with their own Jobber quote link. Email only. The owner asked for this send.
    if (url.pathname === "/admin/jobber/quote-mail" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const account = jobberAccount();
      if (!account) return json({ error: "add ?account=lights or ?account=dunzo" }, 400);
      const b = (await req.json()) as { items?: import("./quotemail").QuoteMailIn[]; send?: boolean };
      try { return json(await (await import("./quotemail")).quoteMailBatch(env, account, Array.isArray(b.items) ? b.items : [], b.send !== true)); }
      catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    // Reads or changes one CompanyCam project, and shows exactly what CompanyCam answers. Projects only.
    if (url.pathname === "/admin/flows/cc-address-backfill" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      try { return json(await (await import("./flowlive")).ccAddressBackfill(env, Number(url.searchParams.get("offset") ?? 0))); } catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    // Stops texts and calls from one contact arriving in GoHighLevel. For a team phone that auto replies to every alert,
    // so the reply never lands and no agent answers it. Outbound alerts to that contact still go.
    if (url.pathname === "/admin/ghl/inbound-block" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { contactId?: string; on?: boolean; account?: string };
      if (!/^[A-Za-z0-9]{10,40}$/.test(String(b.contactId ?? ""))) return json({ error: "contactId needed" }, 400);
      const { ghlRaw } = await import("./ghl");
      const creds = credsFor(env, b.account === "lights" ? "lights" : "dunzo");
      try {
        const r = await ghlRaw<{ contact?: { inboundDndSettings?: unknown; dnd?: boolean } }>(creds, "PUT", `/contacts/${b.contactId}`, { inboundDndSettings: { all: { status: b.on === false ? "inactive" : "active", message: "Team phone: its auto reply is not wanted here" } } });
        return json({ ok: true, inboundDndSettings: r.contact?.inboundDndSettings, dnd: r.contact?.dnd });
      } catch (e) { return json({ ok: false, error: (e as Error).message.slice(0, 400) }); }
    }
    if (url.pathname === "/admin/flows/cc-project" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { id?: string; method?: string; body?: unknown };
      const tok = (await import("./companycam")).ccToken(env);
      if (!tok || !/^\d+$/.test(String(b.id ?? ""))) return json({ error: "not connected, or no project id" }, 400);
      const method = b.method === "PUT" ? "PUT" : "GET";
      const res = await fetch(`https://api.companycam.com/v2/projects/${b.id}`, { method, headers: { Authorization: `Bearer ${tok}`, Accept: "application/json", "content-type": "application/json" }, ...(method === "PUT" ? { body: JSON.stringify(b.body ?? {}) } : {}) });
      return json({ status: res.status, body: (await res.text()).slice(0, 3000) });
    }
    // Read only probe of CompanyCam paths under one project (or a document), to find where walkthrough transcripts live.
    if (url.pathname === "/admin/flows/cc-get" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { path?: string; v?: string };
      const tok = (await import("./companycam")).ccToken(env);
      const path = String(b.path ?? "");
      if (!tok || !/^\/(projects|documents|walkthroughs|checklists|reports|pages)(\/[A-Za-z0-9_-]+)*(\?[A-Za-z0-9_=&-]*)?$/.test(path)) return json({ error: "not connected, or path not allowed" }, 400);
      const base = b.v === "v1" ? "https://api.companycam.com/public_api/v1" : "https://api.companycam.com/v2";
      const res = await fetch(base + path, { headers: { Authorization: `Bearer ${tok}`, Accept: "application/json" } });
      return json({ status: res.status, body: (await res.text()).slice(0, 6000) });
    }
    // A trial: can a photo already on a quote's note be put on one of its lines? Shows exactly what Jobber answers.
    if (url.pathname === "/admin/jobber/line-image-try" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { quoteId?: string; image?: Record<string, unknown> };
      const { gql } = await import("./jobber");
      try {
        const q = await gql<{ quote: { lineItems: { nodes: { id: string; name: string }[] }; notes: { nodes: { fileAttachments?: { nodes: { id: string; fileName: string; contentType: string; fileSize: number; url: string }[] } }[] } } }>(env, "dunzo", `query($id: EncodedId!) { quote(id: $id) { lineItems(first: 5) { nodes { id name } } notes(first: 5) { nodes { ... on QuoteNote { fileAttachments(first: 5) { nodes { id fileName contentType fileSize url } } } } } } }`, { id: b.quoteId ?? "" });
        const file = q.quote.notes.nodes.flatMap((n) => n.fileAttachments?.nodes ?? [])[0];
        const line = q.quote.lineItems.nodes[Number((b as { line?: number }).line ?? 0)] ?? q.quote.lineItems.nodes[0];
        if (!b.image) return json({ file, line });
        const image = Object.fromEntries(Object.entries(b.image).map(([k, v]) => [k, v === "$id" ? file?.id : v === "$name" ? file?.fileName : v === "$type" ? file?.contentType : v === "$size" ? file?.fileSize : v === "$key" ? new URL(file?.url ?? "https://x/").pathname.slice(1) : v]));
        const r = await gql(env, "dunzo", `mutation($q: EncodedId!, $l: [QuoteEditLineItemAttributes!]!) { quoteEditLineItems(quoteId: $q, lineItems: $l) { userErrors { message path } } }`, { q: b.quoteId, l: [{ lineItemId: line.id, image }] }).catch((e) => ({ threw: (e as Error).message }));
        return json({ sent: image, answer: r });
      } catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    // Read only look at Jobber, for working out what is there. A mutation is refused.
    // Every lead already marked lost on this year's board, queued once for the lost flow (tag, archive in Jobber, off the board).
    if (url.pathname === "/admin/flows/lost-backfill" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json().catch(() => ({}))) as { account?: "dunzo" | "lights"; apply?: boolean };
      if (b.account !== "dunzo" && b.account !== "lights") return json({ error: "account is dunzo or lights" }, 400);
      const { planLost, STAGES } = await import("./flows");
      const { credsFor, ghlRaw } = await import("./ghl");
      const c = credsFor(env, b.account);
      const d = await ghlRaw<{ opportunities?: Parameters<typeof planLost>[1] }>(c, "GET", `/opportunities/search?location_id=${c.locationId}&pipeline_id=${STAGES[b.account].pipeline}&status=lost&limit=100`);
      const plans = planLost(b.account, d.opportunities ?? [], "");
      if (!b.apply) return json({ would: plans.length, who: plans.map((p) => p.subject) });
      const out = plans.map((p) => ({ flow: p.flow, account: p.account, key: p.key, subject: p.subject.slice(0, 120), summary: p.summary.slice(0, 200), plan: { steps: p.steps, stage: null, at: p.at, data: p.data ?? null }, mode: "pending" }));
      const made = out.length ? await sb<{ id: number }[]>(env, "POST", "flow_runs?on_conflict=key", out, "resolution=ignore-duplicates,return=representation") : [];
      return json({ queued: made.length, of: plans.length });
    }
    // Read the next pages of both websites now (the same as the overnight run), and see what the agents would pick for a question.
    if (url.pathname === "/admin/sites/read" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json().catch(() => ({}))) as { max?: number; account?: "dunzo" | "lights"; about?: string };
      const S = await import("./sitepages");
      if (b.about && b.account) return json(await S.siteBlock(env, b.account, b.about));
      return json(await S.readSitesNext(env, Math.min(Number(b.max ?? 16), 40)));
    }
    if (url.pathname === "/admin/takedown/list" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { jobs?: unknown[] };
      if (!Array.isArray(b.jobs) || !b.jobs.length) return json({ error: "jobs needed" }, 400);
      await sb(env, "DELETE", "library?kind=eq.tdlist&company=eq.lights", undefined, "return=minimal");
      await sb(env, "POST", "library", { kind: "tdlist", company: "lights", body: { jobs: b.jobs, at: new Date().toISOString() } }, "return=minimal");
      return json({ saved: b.jobs.length });
    }
    if (url.pathname === "/admin/takedown/quirks-all") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      return json(await (await import("./quirks")).quirkRows(env));
    }
    if (url.pathname === "/admin/takedown/plan" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { plan?: { days?: unknown[] } };
      if (!Array.isArray(b.plan?.days)) return json({ error: "plan.days needed" }, 400);
      await sb(env, "DELETE", "library?kind=eq.tdplan&company=eq.lights", undefined, "return=minimal");
      await sb(env, "POST", "library", { kind: "tdplan", company: "lights", body: { ...b.plan, at: new Date().toISOString() } }, "return=minimal");
      return json({ saved: b.plan!.days!.length });
    }
    if (url.pathname === "/admin/takedown/book" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json().catch(() => ({}))) as { max?: number; dry?: boolean };
      try { return json(await (await import("./takedown")).bookTakedowns(env, Math.min(20, Math.max(1, b.max ?? 1)), b.dry !== false)); } catch (e) { return json({ error: (e as Error).message.slice(0, 300) }, 502); }
    }
    if (url.pathname === "/admin/takedown/move" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json().catch(() => ({}))) as { max?: number; dry?: boolean; verify?: boolean; skip?: number };
      try { return json(await (await import("./takedown")).moveTakedowns(env, Math.min(b.verify ? 40 : 15, Math.max(1, b.max ?? 1)), b.dry !== false, !!b.verify, Math.max(0, b.skip ?? 0))); } catch (e) { return json({ error: (e as Error).message.slice(0, 300) }, 502); }
    }
    if (url.pathname === "/admin/takedown/assign" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json().catch(() => ({}))) as { users?: string[]; max?: number; dry?: boolean };
      try { return json(await (await import("./takedown")).assignTakedowns(env, (b.users ?? []).filter((x) => typeof x === "string"), Math.min(15, Math.max(1, b.max ?? 1)), b.dry !== false)); } catch (e) { return json({ error: (e as Error).message.slice(0, 300) }, 502); }
    }
    if (url.pathname === "/admin/takedown/ghl-undo" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json().catch(() => ({}))) as { apply?: boolean; max?: number };
      try { return json(await (await import("./flowlive")).undoTakedownGhl(env, b.apply === true, Math.min(5, Math.max(1, b.max ?? 3)))); } catch (e) { return json({ error: (e as Error).message.slice(0, 300) }, 502); }
    }
    if (url.pathname === "/admin/takedown/no-invoice" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json().catch(() => ({}))) as { max?: number; dry?: boolean };
      try { return json(await (await import("./takedown")).noInvoiceTakedowns(env, Math.min(20, Math.max(1, b.max ?? 1)), b.dry !== false)); } catch (e) { return json({ error: (e as Error).message.slice(0, 300) }, 502); }
    }
    if (url.pathname === "/admin/takedown/close-old" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json().catch(() => ({}))) as { max?: number; dry?: boolean };
      try { return json(await (await import("./takedown")).closeOldRemovals(env, Math.min(15, Math.max(1, b.max ?? 1)), b.dry !== false)); } catch (e) { return json({ error: (e as Error).message.slice(0, 300) }, 502); }
    }
    if (url.pathname === "/admin/takedown/quirks" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json().catch(() => ({}))) as { max?: number; write?: boolean; peek?: string; reverse?: boolean };
      if (b.peek) { const Q = await import("./quirks"); const j = (await Q.tdList(env)).find((x) => x.client.toLowerCase().includes(b.peek!.toLowerCase())); return json(j ? await Q.gather(env, j) : { error: "not on the list" }); }
      try { return json(await (await import("./quirks")).quirksNext(env, Math.min(4, b.max ?? 3), b.write !== false, !!b.reverse)); } catch (e) { return json({ error: (e as Error).message.slice(0, 300) }, 502); }
    }
    // Read only: one Santa's Lights client's notes, texts and calls (the same reading the quirks use), on the list or not.
    if (url.pathname === "/admin/takedown/gather" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json().catch(() => ({}))) as { clientId?: string };
      if (!b.clientId) return json({ error: "clientId needed" }, 400);
      try { const Q = await import("./quirks"); return json(await Q.gather(env, { clientId: b.clientId } as Parameters<typeof Q.gather>[1])); } catch (e) { return json({ error: (e as Error).message.slice(0, 300) }, 502); }
    }
    if (url.pathname === "/admin/jobber/read" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { account?: string; query?: string; variables?: Record<string, unknown> };
      if (!b.query || /\bmutation\b/i.test(b.query) || !/^\s*query\b/.test(b.query)) return json({ error: "a query only" }, 400);
      try { return json(await gql(env, b.account === "lights" ? "lights" : "dunzo", b.query, b.variables ?? {})); } catch (e) { return json({ error: (e as Error).message }, 502); }
    }
    if (url.pathname === "/admin/jobber/schema") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const account = jobberAccount();
      if (!account) return json({ error: "add ?account=lights or ?account=dunzo" }, 400);
      try {
        const m = url.searchParams.get("mutations");
        if (m !== null) return json({ mutations: await listMutations(env, account, m, url.searchParams.get("version") ?? undefined) });
        const f = url.searchParams.get("field"); // e.g. Query.clients
        if (f) { const [tn, fn] = f.split("."); return json({ field: f, args: await describeField(env, account, tn, fn) }); }
        const t = url.searchParams.get("type");
        if (t) return json({ type: t, fields: await describeType(env, account, t) });
        return json({ error: "use ?mutations=<text> or ?type=<TypeName>" }, 400);
      } catch (e) { return json({ error: (e as Error).message }, 502); }
    }

    // Simulator: page plus a stateless endpoint. No text is sent and nothing is created anywhere.
    if (url.pathname === "/sim") return new Response(SIM_HTML, { headers: { "content-type": "text/html; charset=utf-8" } });
    if (url.pathname === "/admin/sim" && req.method === "POST") {
      if (!isTester(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { facts?: BotFacts; history?: { role: "user" | "assistant"; content: string }[]; instructions?: string; dials?: Record<string, unknown> };
      const history = (b.history ?? []).slice(-30).map((m) => ({ role: m.role === "assistant" ? ("assistant" as const) : ("user" as const), content: String(m.content ?? "").slice(0, 1000) }));
      const simFacts: BotFacts = { ...(b.facts ?? {}) };
      if (!simFacts.deadline && env.PROMO_DEADLINE) simFacts.deadline = env.PROMO_DEADLINE;
      try { return json(await botTurn(env, simFacts, history, typeof b.instructions === "string" ? { instructions: b.instructions, dials: (b.dials ?? {}) as never } : undefined)); } catch (e) { return json({ error: (e as Error).message }, 502); }
    }

    // Approval page (static HTML; the admin token is typed into it).
    // A report shared with a customer. Only approved reports are shown, and the address cannot be guessed.
    if (url.pathname.startsWith("/r/")) {
      const { getReport, reportHtml } = await import("./report");
      const r = /^[a-z0-9]{12,40}$/.test(url.pathname.slice(3)) ? await getReport(env, url.pathname.slice(3)).catch(() => null) : null;
      if (!r || r.status === "draft") return new Response("This report is not available.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
      return new Response(reportHtml(r), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", "content-security-policy": "default-src 'none'; img-src https:; style-src 'unsafe-inline'" } });
    }
    // The team's checklist card for a Dunzo job (Rivet). The link is in the job's Materials block in Jobber and carries its own key.
    if (url.pathname.startsWith("/m/") && (req.method === "GET" || req.method === "HEAD")) return (await import("./matcard")).serveMatCard(env, url.pathname);
    // The approval page for a report card made from photo notes. The link is in the team's email and carries its own key.
    if (url.pathname.startsWith("/k/")) {
      const [cid, key, what] = url.pathname.slice(3).split("/");
      const N = await import("./cardnotes");
      const page = (html: string, status = 200) => new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
      if (!/^\d+-notes$/.test(cid ?? "") || !key || key !== (await N.approveKey(env, cid))) return page(N.approvePage("This link does not work", null, [], "Open the link from the email again, or approve the card from Job reports in the app."), 404);
      const [rc] = await sb<import("./reportcard").ReportCard[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(cid)}&limit=1`).catch(() => []);
      // The report as the customer would see it, for the team to look at. It has not been sent, and only this keyed link opens it.
      if (what === "report" && req.method === "GET") {
        if (!rc) return page(N.approvePage("Report card", null, [], "This draft is no longer here. The real report card has probably come in and replaced it."), 404);
        const { cardReportHtml } = await import("./cardreport");
        return new Response(cardReportHtml(rc), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", "content-security-policy": "default-src 'none'; img-src https: data:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com" } });
      }
      if (req.method === "POST") { const r = await N.approveNotes(env, cid); return page(N.approvePage(rc?.project_name ?? "Report card", rc?.address ?? null, [], r.said)); }
      if (!rc) return page(N.approvePage("Report card", null, [], "This draft is no longer here. The real report card has probably come in and replaced it."));
      if ((rc as { quote?: { quoteNumber: string } }).quote) return page(N.approvePage(rc.project_name ?? "Report card", rc.address, [], `Already done: quote #${(rc as { quote?: { quoteNumber: string } }).quote!.quoteNumber} was made from it.`));
      return page(N.approvePage(rc.project_name ?? "Report card", rc.address, N.notesLines(rc.card)));
    }
    // The customer's Dunzo Health Report Card. Only works once a person has approved it; the address is random.
    if (url.pathname.startsWith("/c/")) {
      const sid = url.pathname.slice(3);
      const rows = /^[a-z0-9]{12,40}$/.test(sid) ? await sb<import("./reportcard").ReportCard[]>(env, "GET", `report_cards?share_id=eq.${sid}&shared=eq.true&status=eq.checked&limit=1`).catch(() => []) : [];
      if (!rows.length) return new Response("This report card is not available.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
      const { cardReportHtml } = await import("./cardreport");
      return new Response(cardReportHtml(rows[0]), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", "content-security-policy": "default-src 'none'; img-src https: data:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com" } });
    }
    if (url.pathname === "/app") return new Response(APP_HTML, { headers: { "content-type": "text/html; charset=utf-8" } });

    // Create a pilot campaign: queues drafts for approval, sends nothing.
    if (url.pathname === "/admin/pilot/create" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const b = (await req.json()) as { account?: string; campaign?: string; size?: number; template?: string; pages?: number; dryRun?: boolean };
      if (b.account !== "lights" && b.account !== "dunzo") return json({ error: "account must be \"lights\" or \"dunzo\": a campaign runs from one GHL account" }, 400);
      try {
        return json(await createPilot(env, {
          account: b.account,
          campaign: b.campaign ?? "pilot-1",
          size: Math.min(Math.max(b.size ?? 100, 2), 500),
          template: b.template ?? "",
          pagesPerAccount: Math.min(b.pages ?? 8, 40),
          dryRun: b.dryRun === true,
        }));
      } catch (e) {
        return json({ error: (e as Error).message }, 400);
      }
    }

    if (url.pathname === "/admin/pending") {
      if (!isTester(req, env)) return json({ error: "unauthorized" }, 401);
      const campaign = url.searchParams.get("campaign") ?? "pilot-1";
      const messages = await sb<unknown[]>(
        env, "GET",
        `messages?status=eq.pending_approval&campaign=eq.${encodeURIComponent(campaign)}&order=created_at.asc&limit=100&select=id,account,segment,contact_name,phone_e164,body`,
      );
      return json({ messages });
    }

    if (url.pathname === "/admin/reject" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      const { id } = (await req.json()) as { id: string };
      await sb(env, "PATCH", `messages?id=eq.${id}&status=eq.pending_approval`, { status: "skipped" });
      return json({ ok: true });
    }

    // Approve one pending message: only inside the contact's send window, only when sending is enabled.
    if (url.pathname === "/admin/approve" && req.method === "POST") {
      if (!isAdmin(req, env)) return json({ error: "unauthorized" }, 401);
      if (env.SENDING_ENABLED !== "true") return json({ error: "Sending is disabled (SENDING_ENABLED is not true)" }, 403);
      const { id } = (await req.json()) as { id: string };
      const [m] = await sb<{ id: string; account: Account; contact_id: string; body: string; status: string; timezone: string | null }[]>(env, "GET", `messages?id=eq.${id}&limit=1`);
      if (!m || m.status !== "pending_approval") return json({ error: "not pending" }, 409);
      if (!inSendWindow(new Date(), m.timezone ?? undefined, Number(env.QUIET_START_HOUR), Number(env.QUIET_END_HOUR))) {
        return json({ error: "Outside the 9am to 8pm send window for this contact. Try again later." }, 409);
      }
      // Claim it first so a double click can't send twice.
      await sb(env, "PATCH", `messages?id=eq.${id}&status=eq.pending_approval`, { status: "sending" });
      try {
        await sendSms(credsFor(env, m.account), m.contact_id, m.body);
        await sb(env, "PATCH", `messages?id=eq.${id}`, { status: "sent", sent_at: new Date().toISOString() });
        // Mark them as part of the campaign, so the older GHL agents (told to skip this tag) and our bots can recognise them.
        if (env.BOT_TAG) await addTags(credsFor(env, m.account), m.contact_id, [env.BOT_TAG]).catch(() => undefined);
      } catch (e) {
        await sb(env, "PATCH", `messages?id=eq.${id}`, { status: "failed" });
        return json({ error: (e as Error).message }, 502);
      }
      return json({ ok: true });
    }

    return json({ error: "not found" }, 404);
  },

  // Outreach batches. Inert unless SENDING_ENABLED = "true". Pilot logic comes in the next step.
  async scheduled(event: ScheduledEvent, rawEnv: Env): Promise<void> {
    const env = await applySettings(rawEnv);
    // The flow watcher has its own run. It only reads, and writes down what each flow would have done.
    if (event.cron === "* * * * *") {
      // CompanyCam is checked every minute too, the same way Jobber and GoHighLevel are. Reading a card takes most of a
      // run's outside calls, so on the rare minute a card is read, the flows wait for the next minute.
      const cards = await (await import("./cardauto")).autoReadCards(env).catch(() => ({} as Record<string, unknown>));
      if (cards.read) return;
      // A card read on an earlier minute goes straight on to its draft quote and the email to the team. That takes a whole run too.
      if (await (await import("./cardauto")).autoQuoteNext(env, rawEnv).catch(() => null)) return;
      // Live complaint watch (owner, 2026-12-12): on minutes ending 2, new Quo texts and calls the app already wrote down are
      // checked in code, then up to 2 queued customer messages are read with the full scan's reader (about 13 to 20 calls each,
      // one email a run). A new complaint goes on Unhappy customers, to Kristina, and she is emailed. It runs before quote
      // learning, which shares minutes ending 2 and with many open quotes would take every one of them. When it reads someone
      // or writes to its queue, the rest of the minute waits (quote learning still has minutes ending 7; the flows and Quote
      // draft's lead search pick up on the next minute): accepted.
      if (await (await import("./uhwatch")).uwTick(env, event.scheduledTime).catch(() => false)) return;
      // Every five minutes one sent quote is read back from Jobber, to learn what a person changed and what the customer bought.
      if (new Date(event.scheduledTime).getUTCMinutes() % 5 === 2 && (await (await import("./quotelearn")).learnNext(env).catch(() => null))) return;
      // Answers to customers who wrote in go out as soon as their 5 minutes are up (owner, 2026-12-09), not only on the agents' own run.
      if (new Date(event.scheduledTime).getUTCMinutes() % 5 === 3 && ((await (await import("./agentlive")).sendAgentTexts(env, 2, true).catch(() => ({ sent: 0 }))).sent)) return;
      // The 5 minute safety net: a customer message nobody has answered gets answered (owner, 2026-12-09).
      if (new Date(event.scheduledTime).getUTCMinutes() % 5 === 1 && (await (await import("./agentlive")).answerMissed(env).catch(() => null))) return;
      // And one job that has photos but still no report card after an hour is told to the team.
      // The day's Jobber schedule is noted through the day, so a visit taken off it later still shows on the day's list, flagged.
      if (new Date(event.scheduledTime).getUTCMinutes() % 10 === 3) { const h = Number(new Date(event.scheduledTime).toLocaleString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", hour12: false })); if (h >= 6 && h < 20) await (await import("./cardauto")).daySeen(env).catch(() => null); }
      // CompanyCam videos (owner, 2026-12-12): on minutes ending 3 (only the 5 minute answers, which go first, and the day's
      // schedule note above share them; quote learning, Tinsel and the complaint watch own 2 and 7), one queued roof video is
      // heard with Workers AI speech to text (about 6 calls, 6 to 30 seconds), and on minutes 3 and 33 the projects with new
      // photos are looked at for new videos instead (up to about 11 calls). Whenever it looked, set aside a duplicate or claimed
      // a video, the rest of the minute waits (at most 6 minutes an hour, only while there is video work): accepted, as for
      // simTick. With nothing to do it costs one library read. A failure never breaks the run. A report card waiting for its
      // notes hears its own job's videos itself (autoQuoteNext), since that wait takes every minute.
      if (await (await import("./ccvideo")).ccvTick(env, event.scheduledTime, rawEnv).then((r) => !!r, () => false)) return;
      if (new Date(event.scheduledTime).getUTCMinutes() % 5 === 4 && (await (await import("./cardauto")).noCardEmail(env).catch(() => null))) return;
      // No paper card an hour after the job was closed: the report made from the photos goes to the customer. One a run.
      if (new Date(event.scheduledTime).getUTCMinutes() % 5 === 0 && (await (await import("./cardauto")).sendNotesNext(env).catch(() => null))) return;
      // Santa's Lights takedowns closed in Jobber, read on a run of their own (nothing is read before the first takedown day).
      if (new Date(event.scheduledTime).getUTCMinutes() % 10 === 6) { const t = await (await import("./takedown")).watchTakedowns(env).catch(() => null); if (t?.seen) return; }
      // On our way texts: every two minutes in the day, the next customer after a visit is marked done (Roheeni, 2026-12-11). Preview writes it down only.
      if (await (await import("./otw")).otwTick(env, event.scheduledTime).catch(() => false)) return;
      // The crew closes takedown jobs themselves, as at Dunzo (Clark, 2026-12-10): the app never closes them.
      // From 4:40pm Pacific (before Jobber's 5pm reminders): what closed and what is still open, and the rest of the takedown schedule moved to match (one step a minute).
      if (await (await import("./tdadjust")).adjustTick(env, event.scheduledTime).catch(() => false)) return;
      // Dunzo: from DZ_SCHED_AT (4:05pm) Pacific every approved job gets a day and time by route, today's unfinished app visits roll over, and nothing for tomorrow changes from 4:30pm (Roheeni, 2026-12-11). Plan mode shows it only; live books it in Jobber.
      if (await (await import("./dzsched")).schedTick(env, event.scheduledTime).catch(() => false)) return;
      // From 6:30am Pacific: the morning crew sheet, one company a minute (Roheeni, 2026-12-11). Preview mode builds it only.
      if (await (await import("./crewsheet")).sheetTick(env, event.scheduledTime).catch(() => false)) return;
      // Unhappy customers (owner, 2026-12-12): on minutes ending 4, the conversations of up to 3 open customers read again (oldest read first, about 25 calls at most, GoHighLevel without retries), so the page shows the latest happening. Reads only. When it reads someone, the flows and Quote draft's lead search skip that minute (1 flow run in 10; leads are found on the next even minute): accepted.
      if (await (await import("./complaints")).uhTick(env, event.scheduledTime).catch(() => false)) return;
      // Similar finished jobs (SIMILAR_JOBS, owner 2026-12-12): on minute 30 (UTC, no other run owns it), one step for one
      // company (Dunzo on even hours, Lights on odd): once a Pacific day the app's records are folded in (two reads), else one
      // page of 25 finished Jobber jobs' final lines (one call) until the history is back to July 2025, then one new page a day.
      // About 4 calls. Reads only. When a step ran (the fold or a page read), everything after it in this minute waits a minute
      // (once an hour). On minute 30 that means Quote draft's step and the flow watcher and runner (watchFlows, runFlowQueue);
      // Tinsel, Rivet, Kip, booking texts, joblearn and call grading own other minutes. Accepted, as for uhTick. Throttled or a problem, it returns false and the minute carries on;
      // after 3 problems in a row it rests 24 hours.
      if (await (await import("./similar")).simTick(env, event.scheduledTime).catch(() => false)) return;
      // Dunzo Quote draft: new leads nobody has picked up in 5 minutes get asked what the quote needs, then a draft in Jobber (Roheeni, 2026-12-11). One lead a run. Preview writes it down only.
      if (await (await import("./quotebot")).qbTick(env, event.scheduledTime).catch(() => false)) return;
      // Santa's Lights load (Tinsel, 2026-12-11): footage and colour onto each install job in Jobber, the colour asked when unknown, and at 5pm Pacific tomorrow's load texted to Tyler. Preview writes it down only.
      if (await (await import("./lightsload")).llTick(env, event.scheduledTime).catch(() => false)) return;
      // Dunzo material checklists (Rivet, 2026-12-11): Clark's form filled for each job into Jobber, a missing guards or downspout answer asked, and at 5pm Pacific Sam told which jobs have a new checklist. Preview writes it down only.
      if (await (await import("./materials")).matTick(env, event.scheduledTime).catch(() => false)) return;
      // Weekly check ins (Kip, 2026-12-11): on minutes ending 6 in sending hours, the waiting jobs read every 2 hours, else one customer due a check in worked. Preview writes it down only.
      if (await (await import("./checkin")).ciTick(env, event.scheduledTime).catch(() => false)) return;
      // Dunzo booking texts (DZ_BOOK_TEXT, owner 2026-12-11): a visit Atlas put on a day or moved to another day is told to the customer once the evening run is done. Odd minutes in sending hours, one customer a run.
      if (await (await import("./dzbooktext")).btTick(env, event.scheduledTime).catch(() => false)) return;
      // Learning from finished jobs (JOB_LEARN, owner 2026-12-12): on minutes 20 and 50 (UTC, no other run owns them), once a
      // day the lessons are built (one model call at most), else up to 2 finished jobs of one company are compared with what
      // Rivet or Tinsel predicted (counted, at most JL_BUDGET = 24 calls; about 12 more are spent by the steps before it on these minutes, so about 36 in all). When nothing was due it rests 2 hours at 2 reads a run. Reads only. When it read or wrote, the flows wait for the next minute
      // (2 minutes an hour at most): accepted, as for uhTick.
      if (await (await import("./joblearn")).jlTick(env, event.scheduledTime).catch(() => false)) return;
      // Every five minutes the phone calls are written down, and one sales call is marked against the playbook.
      if (new Date(event.scheduledTime).getUTCMinutes() % 5 === 1 && (await (await import("./callgrade")).gradeCallsNext(env).catch(() => null))) return;
      // Dunzo's scoreboard reads Jobber four times an hour on a run of its own, one kind of record each time.
      if (new Date(event.scheduledTime).getUTCMinutes() % 15 === 10) { await (await import("./sbd/run")).sbdCron(env, new Date(event.scheduledTime).getUTCMinutes(), "dunzo").catch(() => undefined); return; }
      // Every ten minutes the booking calendars are read on a run of their own, so the main look stays inside the call limit.
      if (new Date(event.scheduledTime).getUTCMinutes() % 10 === 8) { await (await import("./booking")).watchBookings(env).catch(() => undefined); return; }
      const { watchFlows, checkFlows } = await import("./flowwatch");
      const { liveSet, runFlowQueue } = await import("./flowlive");
      await watchFlows(env).catch(() => undefined);
      // Live flows act on what was just seen. Comparing with the Zaps is only worth the calls while nothing is live.
      const { AGENT_KEYS, agentMode } = await import("./agentlive");
      if (liveSet(env).size || AGENT_KEYS.some((k) => agentMode(env, k) !== "off")) await runFlowQueue(env).catch(() => undefined);
      else await checkFlows(env).catch(() => undefined);
      return;
    }
    // The scoreboard reads Jobber on its own run, one kind of record each quarter hour.
    // Google reviews, read once a day just before midnight Pacific.
    if (event.cron === "7,22,37,52 * * * *" && new Date(event.scheduledTime).getUTCHours() === 7 && new Date(event.scheduledTime).getUTCMinutes() === 52) await (await import("./sbd/reviews")).reviewsNow(env).catch(() => undefined);
    if (event.cron === "7,22,37,52 * * * *") { await (await import("./sbd/run")).sbdCron(env, new Date(event.scheduledTime).getUTCMinutes()).catch(() => undefined); return; }
    if (event.cron === "5,15,25,35,45,55 * * * *") { await (await import("./agentlive")).agentCron(env).catch(() => undefined); return; }
    await sendQueuedReplies(env).catch(() => undefined); // bot replies held overnight
    await syncApprovals(env).catch(() => undefined);
    await (await import("./stages")).sendThanks(env).catch(() => undefined);
    await runDailyBatch(env).catch(() => undefined);
    await runDash(env).catch(() => undefined);
  },
};
