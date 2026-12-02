import { sb } from "./db";
import { credsFor, ghlRaw } from "./ghl";
import { inSendWindow } from "./safety";
import type { Account, Env } from "./types";

/**
 * One last email to customers whose Jobber quote is still waiting on them (owner asked for this send, 2026-12-02).
 * Jobber cannot send a quote email through its API, so the email goes from GoHighLevel and carries the customer's own
 * Jobber quote link. Email only, never a text. Once per customer: who was sent is kept, so a second run skips them.
 */
export interface QuoteMailIn { email: string; first?: string | null; link: string; number: string | number }

const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const BRAND: Record<Account, { team: string; subject: string; line: string }> = {
  lights: { team: "The Santa's Lights team", subject: "Your Santa's Lights quote is still here", line: "your quote for holiday lights is still open and we have a few install spots left." },
  dunzo: { team: "The Dunzo Gutters team", subject: "Your Dunzo Gutters quote is still here", line: "your quote is still open." },
};

/** The email. House style: no dashes or hyphens, signed by the team. Pure. */
export function quoteMailHtml(account: Account, first: string | null | undefined, link: string): string {
  const b = BRAND[account];
  const name = (first ?? "").trim().split(/\s+/)[0];
  const p = (x: string) => `<p style="margin:0 0 14px">${x}</p>`;
  return `<div style="font:16px/1.5 Arial,Helvetica,sans-serif;color:#111">${p(`Hi${name ? " " + esc(name) : ""}, ${b.line}`)}${p("You can look it over and approve it here:")}${p(`<a href="${link}" style="display:inline-block;background:#b3261e;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none">See my quote</a>`)}${p("If you want to go ahead, approve it there or just reply and say so. If you are not interested, let us know and we will close it off.")}${p(b.team)}</div>`;
}

type Sent = Record<string, string>;
export async function quoteMailBatch(env: Env, account: Account, items: QuoteMailIn[], dryRun: boolean): Promise<{ results: string[]; sent: number }> {
  if (!dryRun && !inSendWindow(new Date(), "America/Los_Angeles", Number(env.BOT_END_HOUR), Number(env.BOT_START_HOUR))) throw new Error("It is outside 8am to 8pm in Sacramento.");
  const creds = credsFor(env, account);
  const rows = await sb<{ id: number; body: { sent: Sent } }[]>(env, "GET", `library?kind=eq.quotemail&company=eq.${account}&select=id,body&order=id.desc&limit=1`);
  const done: Sent = { ...(rows[0]?.body.sent ?? {}) };
  const results: string[] = [];
  const ready: { it: QuoteMailIn; id: string }[] = [];
  for (const it of items.slice(0, 12)) {
    const email = it.email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !/^https:\/\//.test(it.link)) { results.push(`${it.number}: skipped, bad email or link`); continue; }
    if (done[email]) { results.push(`${it.number}: skipped, already emailed`); continue; }
    try {
      const up = await ghlRaw<{ contact?: { id: string; dnd?: boolean; tags?: string[]; dndSettings?: { Email?: { status?: string } } } }>(creds, "POST", "/contacts/upsert", { locationId: creds.locationId, email });
      const c = up.contact;
      if (!c?.id) throw new Error("no contact");
      if (c.dnd || /active|permanent/i.test(c.dndSettings?.Email?.status ?? "") || (c.tags ?? []).some((t) => t.toLowerCase() === "bot-opted-out")) { results.push(`${it.number}: skipped, opted out`); continue; }
      ready.push({ it: { ...it, email }, id: c.id });
    } catch (e) { results.push(`${it.number}: failed (${(e as Error).message.slice(0, 80)})`); }
  }
  const stopped = ready.length ? new Set((await sb<{ contact_id: string }[]>(env, "GET", `optouts?contact_id=in.(${ready.map((r) => encodeURIComponent(r.id)).join(",")})&select=contact_id`)).map((r) => r.contact_id)) : new Set<string>();
  let sent = 0;
  for (const r of ready) {
    if (stopped.has(r.id)) { results.push(`${r.it.number}: skipped, opted out`); continue; }
    if (dryRun) { results.push(`${r.it.number}: would email ${r.it.email}`); continue; }
    try {
      await ghlRaw(creds, "POST", "/conversations/messages", { type: "Email", contactId: r.id, subject: BRAND[account].subject, html: quoteMailHtml(account, r.it.first, r.it.link) });
      done[r.it.email] = `${r.it.number} ${new Date().toISOString()}`;
      sent++;
      results.push(`${r.it.number}: emailed ${r.it.email}`);
    } catch (e) { results.push(`${r.it.number}: failed (${(e as Error).message.slice(0, 80)})`); }
  }
  if (sent) {
    if (rows[0]) await sb(env, "PATCH", `library?id=eq.${rows[0].id}`, { body: { sent: done } }, "return=minimal");
    else await sb(env, "POST", "library", { company: account, kind: "quotemail", body: { sent: done } }, "return=minimal");
  }
  return { results, sent };
}
