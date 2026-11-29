import { sb, sbAll } from "./db";
import { promoSources } from "./dash";
import { quoteStatuses } from "./stats";
import { DASH_CAMPAIGN } from "./chaser";
import { brakeSince } from "./batch";
import type { BotFacts } from "./bot";
import type { Env } from "./types";

/**
 * Maverick's sales and marketing report: the promo, the funnel from text to approved quote, where the leads came
 * from, quotes in Jobber, follow ups and what needs a person. Built in code from the real records, no model.
 */

type Msg = { contact_id: string; status: string; account: string; segment: string | null; sent_at: string | null };
type Conv = { contact_id: string; status: string; facts: (BotFacts & { approvedAt?: string }) | null; updated_at: string };
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

export async function salesReport(env: Env, campaign: string, now = Date.now()) {
  const enc = encodeURIComponent(campaign);
  const week = new Date(now - 7 * 86_400_000).toISOString();
  const three = brakeSince(new Date(now), env.BRAKE_FROM);
  const [promo, inbound, convs, optouts, followups] = await Promise.all([
    sbAll<Msg>(env, `messages?campaign=eq.${enc}&direction=eq.outbound&select=contact_id,status,account,segment,sent_at&order=id.asc`),
    sbAll<{ contact_id: string; created_at: string }>(env, `messages?direction=eq.inbound&campaign=eq.bot&select=contact_id,created_at&order=id.asc`),
    sbAll<Conv>(env, "conversations?select=contact_id,status,facts,updated_at&order=contact_id.asc"),
    sbAll<{ contact_id: string; created_at: string }>(env, "optouts?select=contact_id,created_at&order=contact_id.asc"),
    sb<{ status: string; sent_at: string | null; created_at: string }[]>(env, "GET", `messages?campaign=eq.${DASH_CAMPAIGN}&select=status,sent_at,created_at&limit=1000`).catch(() => []),
  ]);
  const sent = promo.filter((m) => m.status === "sent");
  const sentIds = new Set(sent.map((m) => m.contact_id));
  const stopIds = new Set(optouts.map((o) => o.contact_id));
  const replied = new Set(inbound.filter((i) => sentIds.has(i.contact_id)).map((i) => i.contact_id));
  const repliedNotStop = [...replied].filter((id) => !stopIds.has(id)).length;
  const stops = sent.filter((m) => stopIds.has(m.contact_id)).length;

  // The opt out brake looks at the last 3 days of promo texts.
  const recent = sent.filter((m) => m.sent_at && m.sent_at >= three);
  const recentStops = recent.filter((m) => stopIds.has(m.contact_id)).length;

  // The funnel: everyone the sales agent talked to, from any campaign.
  const withQuote = convs.filter((c) => c.facts?.quoteId);
  const statuses = withQuote.length ? await quoteStatuses(env, withQuote.map((c) => c.facts!.quoteId!)) : {};
  const jobber: Record<string, number> = {};
  for (const c of withQuote) { const s = statuses[c.facts!.quoteId!] ?? "unknown"; jobber[s] = (jobber[s] ?? 0) + 1; }
  const approved = (jobber.approved ?? 0) + (jobber.converted ?? 0);

  return {
    campaign,
    week: {
      promoSent: sent.filter((m) => m.sent_at && m.sent_at >= week).length,
      replies: new Set(inbound.filter((i) => i.created_at >= week).map((i) => i.contact_id)).size,
      stops: optouts.filter((o) => o.created_at >= week).length,
      approvedThisWeek: convs.filter((c) => c.facts?.approvedAt && c.facts.approvedAt >= week).length,
    },
    promo: {
      sent: sent.length,
      toSend: promo.filter((m) => m.status === "approved" || m.status === "sending").length,
      waiting: promo.filter((m) => m.status === "pending_approval").length,
      heldBack: promo.filter((m) => ["held", "parked", "failed", "skipped"].includes(m.status)).length,
      replied: replied.size,
      replyRate: pct(replied.size, sent.length),
      repliedNotStop,
      stops,
      stopRate: pct(stops, sent.length),
      brake: { sent: recent.length, stops: recentStops, rate: pct(recentStops, recent.length), limit: Number(env.OPTOUT_BRAKE ?? 0.04) * 100 },
    },
    funnel: [
      { step: "Promo texts sent", n: sent.length },
      { step: "Replied", n: replied.size },
      { step: "Chose home size", n: convs.filter((c) => c.facts?.stories).length },
      { step: "Confirmed address", n: convs.filter((c) => c.facts?.addressConfirmed).length },
      { step: "Gave email", n: convs.filter((c) => c.facts?.email).length },
      { step: "Quote sent", n: withQuote.length },
      { step: "Quote approved", n: approved },
    ],
    jobber,
    sources: promoSources(promo, new Set(convs.map((c) => c.contact_id)), stopIds),
    people: {
      withTeam: convs.filter((c) => c.status === "handed_off").length,
      talking: convs.filter((c) => c.status === "active").length,
      followupsSentWeek: followups.filter((f) => f.status === "sent" && f.sent_at && f.sent_at >= week).length,
      followupsWaiting: followups.filter((f) => f.status === "pending_approval").length,
    },
  };
}
