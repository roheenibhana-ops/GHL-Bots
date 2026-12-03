import { sb } from "./db";
import { gql } from "./jobber";
import { priceCard } from "./pricebook";
import { cleanFacts, type JobPhoto, type ReportCard } from "./reportcard";
import type { Env } from "./types";

/**
 * Iceman's operations report: where every report card is up to, what is stuck and why, the quotes in Jobber,
 * and what needs a manager or the team. Built in code from the real records, no model, so every number is exact.
 */

type Card = ReportCard & { quote?: { id: string; quoteNumber: string; jobberWebUri?: string; total?: number; at?: string } | null; shared?: boolean };
export const STEPS = ["Checked", "Photos", "Priced", "Link approved", "Draft quote"] as const;

/** The next step a card is waiting on, or null when every step is done. Pure. */
export function nextStep(c: Card): { step: (typeof STEPS)[number] | null; why: string } {
  const priced = priceCard(c.card, cleanFacts(c.quote_facts ?? {}));
  if (c.status !== "checked") return { step: "Checked", why: c.flags?.length ? `${c.flags.length} thing${c.flags.length === 1 ? "" : "s"} to check on the card` : "Waiting for a person to check what was read" };
  if (!((c.job_photos ?? []) as JobPhoto[]).some((p) => p.chosen)) return { step: "Photos", why: "No job photos picked for the customer yet" };
  if (priced.needs.length) return { step: "Priced", why: priced.needs[0].replace(/\.$/, "") };
  if (!c.shared) return { step: "Link approved", why: "The customer report card link is not approved" };
  if (!c.quote) return { step: "Draft quote", why: "No draft quote made in Jobber yet" };
  return { step: null, why: "" };
}

const days = (iso: string | null | undefined, now: number) => (iso ? Math.max(0, Math.floor((now - Date.parse(iso)) / 86_400_000)) : null);

export async function opsReport(env: Env, now = Date.now()) {
  const cards = await sb<Card[]>(env, "GET", "report_cards?select=*&order=created_at.desc&limit=300");
  const weekAgo = now - 7 * 86_400_000;
  const inWeek = (iso?: string | null) => !!iso && Date.parse(iso) >= weekAgo;

  const atStep: Record<string, number> = Object.fromEntries([...STEPS, "Done"].map((s) => [s, 0]));
  const stuck: { id: string; job: string; date: string | null; step: string; why: string; waitingDays: number | null }[] = [];
  const manager: { job: string; date: string | null; item: string }[] = [];
  const team: { job: string; date: string | null; note: string }[] = [];
  for (const c of cards) {
    const n = nextStep(c);
    atStep[n.step ?? "Done"]++;
    if (n.step) stuck.push({ id: c.id, job: c.project_name ?? "Untitled job", date: c.card?.date ?? null, step: n.step, why: n.why, waitingDays: days(c.updated_at ?? c.created_at, now) });
    for (const item of priceCard(c.card, cleanFacts(c.quote_facts ?? {})).management) manager.push({ job: c.project_name ?? "Untitled job", date: c.card?.date ?? null, item });
    for (const p of (c.job_photos ?? []) as JobPhoto[]) if (p.notice && !team.some((t) => t.job === (c.project_name ?? "") && t.note === p.notice)) team.push({ job: c.project_name ?? "Untitled job", date: c.card?.date ?? null, note: p.notice });
  }
  stuck.sort((a, b) => STEPS.indexOf(a.step as never) - STEPS.indexOf(b.step as never) || (b.waitingDays ?? 0) - (a.waitingDays ?? 0));

  // Quotes in Jobber: read each one's status now, so drafts that were never sent stand out.
  const withQuote = cards.filter((c) => c.quote?.id).slice(0, 25);
  let statuses: Record<string, { status: string; total: number | null }> = {};
  if (withQuote.length) {
    const q = withQuote.map((c, i) => `q${i}: quote(id: "${c.quote!.id.replace(/"/g, "")}") { quoteStatus amounts { total } }`).join("\n");
    const d = await gql<Record<string, { quoteStatus: string; amounts: { total: number } } | null>>(env, "dunzo", `{ ${q} }`).catch(() => ({} as Record<string, null>));
    statuses = Object.fromEntries(withQuote.map((c, i) => [c.id, { status: d[`q${i}`]?.quoteStatus ?? "unknown", total: d[`q${i}`]?.amounts?.total ?? null }]));
  }
  const quotes = withQuote.map((c) => ({ job: c.project_name ?? "Untitled job", number: c.quote!.quoteNumber, link: c.quote!.jobberWebUri ?? null, status: statuses[c.id]?.status ?? "unknown", ifAll: c.quote!.total ?? null, jobberTotal: statuses[c.id]?.total ?? null, madeDaysAgo: days(c.quote!.at, now) }));

  // Santa's Lights design previews (Twinkle).
  const previews = await sb<{ status: string; created_at: string; sent_at: string | null }[]>(env, "GET", "reports?kind=eq.lights&select=status,created_at,sent_at&limit=500").catch(() => []);

  return {
    week: {
      cardsRead: cards.filter((c) => inWeek(c.created_at)).length,
      checked: cards.filter((c) => c.status === "checked" && inWeek(c.updated_at)).length,
      linksApproved: cards.filter((c) => c.shared && inWeek(c.updated_at)).length,
      draftQuotes: cards.filter((c) => inWeek(c.quote?.at)).length,
      quotedIfAll: Math.round(cards.filter((c) => inWeek(c.quote?.at)).reduce((t, c) => t + (c.quote?.total ?? 0), 0)),
    },
    totals: { cards: cards.length, atStep, flagged: cards.filter((c) => c.status !== "checked" && (c.flags ?? []).length).length },
    stuck, quotes, manager, team,
    lights: { drafts: previews.filter((r) => r.status === "draft").length, approved: previews.filter((r) => r.status === "approved").length, sent: previews.filter((r) => r.status === "sent").length },
  };
}
