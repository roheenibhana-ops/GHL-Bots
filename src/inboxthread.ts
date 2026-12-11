import type { Account } from "./types";
import type { TMsg } from "./agentlive";

/**
 * The dashboard Inbox for every customer the bots text, not only Gus's promo customers, and the whole conversation
 * as GoHighLevel has it (texts the team sent from GoHighLevel or Quo, calls, emails, photos), merged with the app's
 * own texts that GoHighLevel does not have yet (waiting for approval, approved, waiting for sending hours, failed).
 * Everything here is pure so it can be tested; the routes in dash.ts do the reading.
 */

/** Campaigns the app's agents (not the promo sender) write to the messages table. "bot" is Gus, "human" is the dashboard. */
export const AGENT_CAMPAIGNS = ["agent", "followup", "thanks", "checkup", "report", "otw"];

/** A row of our own messages table as the dashboard reads it. */
export interface OurMsg {
  contact_id: string;
  direction: "inbound" | "outbound";
  status: string;
  campaign: string;
  body: string | null;
  created_at: string;
  sent_at?: string | null;
  segment?: string | null;
  account?: Account | null;
  contact_name?: string | null;
}

/** Who wrote one of our own outbound texts, in the names the owner knows from the team page. */
export function botLabel(m: Pick<OurMsg, "campaign" | "segment" | "account">): string {
  const seg = m.segment ?? "";
  const lights = m.account === "lights";
  switch (m.campaign) {
    case "human": return "You";
    case "bot": return "Gus";
    case "followup": return "Dash follow up";
    case "thanks": return "Thank you";
    case "checkup": return "Check up";
    case "report": return "Report";
    case "otw": return "On our way";
    case "agent": break;
    default: return "Promo";
  }
  if (seg === "photos:thanks") return lights ? "Rudolph photo thanks" : "Flash photo thanks";
  if (seg.startsWith("photos")) return lights ? "Rudolph photo request" : "Flash photo request";
  if (seg === "followup:answer") return "Echo answer";
  if (seg.startsWith("followup")) return lights ? "Dasher quote follow up" : "Dash quote follow up";
  if (seg === "approved") return "Thank you on approval";
  if (seg === "details") return "Quote details";
  if (seg === "requote") return "Repeat quote";
  if (seg.startsWith("resend")) return "Quote resend";
  if (seg.startsWith("qb")) return "Quote draft";
  if (seg.startsWith("rebook")) return "Cal rebook";
  if (seg === "clean") return "Sunny clean reminder";
  if (seg === "upgrade") return "Sunny upgrades";
  return "Agent";
}

/** What the last agent text was about, for the Inbox stage tag. */
export function agentStage(m: Pick<OurMsg, "campaign" | "segment"> | undefined): string {
  if (!m) return "Agent texts";
  const seg = m.segment ?? "";
  if (m.campaign === "followup") return "Dash follow up";
  if (m.campaign === "thanks") return "Thank you";
  if (m.campaign === "checkup") return "Check up";
  if (m.campaign === "report") return "Report";
  if (m.campaign === "otw") return "On our way";
  if (m.campaign !== "agent") return "Agent texts";
  if (seg.startsWith("photos")) return "Photo request";
  if (seg === "followup:answer") return "Answered";
  if (seg.startsWith("followup") || seg.startsWith("resend") || seg === "requote" || seg === "details") return "Quote sent";
  if (seg === "approved") return "Approved";
  if (seg.startsWith("qb")) return "Quote draft";
  if (seg.startsWith("rebook")) return "Rebook";
  if (seg === "clean" || seg === "upgrade") return "Aftercare";
  return "Agent texts";
}

export type ThreadKind = "sms" | "call" | "email" | "other";

/** One line of the conversation as the dashboard draws it. */
export interface ThreadItem {
  direction: "inbound" | "outbound";
  body: string;
  at: string;
  label: string;
  /** sent, received, or one of ours that has not gone yet: pending_approval, approved, sending, queued_hours, failed. */
  status: string;
  kind: ThreadKind;
  attachments: string[];
  from: "ghl" | "app" | "both";
  /** Kept so the old thread code (campaign === 'human') still reads right. */
  campaign?: string;
}

const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
const sameBody = (a: string, b: string) => {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  return x === y || (x.length >= 40 && y.length >= 40 && x.slice(0, 60) === y.slice(0, 60));
};
/** Texts the app stored as sent (or failed after GoHighLevel logged them) can be matched to GoHighLevel's copy; the rest have not reached GoHighLevel. */
const MATCHABLE = new Set(["sent", "received", "sending", "approved", "failed"]);
/** How far apart the app's time and GoHighLevel's time for the same text may be. */
export const MATCH_WINDOW_MS = 30 * 60_000;

export function kindOf(m: TMsg): ThreadKind {
  const t = String(m.messageType ?? "").toUpperCase();
  if (t.includes("CALL") || t.includes("IVR") || t.includes("VOICEMAIL")) return "call";
  if (t.includes("EMAIL")) return "email";
  if (!t || t.includes("SMS") || t.includes("MMS") || t.includes("WHATSAPP")) return "sms";
  return "other";
}

const stripHtml = (s: string) => s.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div)>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();

/** Only plain web links are kept, so a page never draws something odd. */
export function attachmentUrls(a: unknown[] | undefined): string[] {
  const out: string[] = [];
  for (const x of a ?? []) {
    const u = typeof x === "string" ? x : x && typeof x === "object" ? String((x as { url?: unknown }).url ?? "") : "";
    if (/^https:\/\/[^\s"'<>]+$/i.test(u)) out.push(u);
  }
  return out.slice(0, 12);
}

/** The text shown for a call, an email or a text from GoHighLevel. */
function ghlBody(m: TMsg, kind: ThreadKind): string {
  if (kind === "call") {
    const call = (m.meta?.call ?? {}) as { duration?: number; status?: string };
    const secs = Number(call.duration ?? 0);
    const status = String(call.status ?? m.status ?? "").toLowerCase();
    const what = m.direction === "inbound" ? "Call from the customer" : "Call to the customer";
    const how = secs > 0 ? `, ${secs >= 60 ? Math.round(secs / 60) + " min" : secs + " sec"}` : /no-answer|missed|busy|failed|canceled|voicemail/.test(status) ? `, ${status.replace(/-/g, " ")}` : "";
    const said = (m.body ?? "").trim();
    return what + how + (said ? `\n${said}` : "");
  }
  if (kind === "email") {
    const subject = String((m.meta?.email as { subject?: string } | undefined)?.subject ?? "").trim();
    const text = stripHtml(m.body ?? "").slice(0, 1500);
    return (subject ? `Email: ${subject}\n` : "Email\n") + text;
  }
  return (m.body ?? "").trim();
}

/** Who sent an outbound message GoHighLevel has that the app did not write. */
export function ghlOutboundLabel(m: TMsg): string {
  const src = String(m.source ?? "").toLowerCase();
  if (m.userId) return "Team";
  if (/workflow|campaign|bulk|trigger|automation|ai|bot/.test(src)) return "GoHighLevel automation";
  if (src === "api") return "Sent by an app";
  // No person on it and sent through GoHighLevel's app: its own AI agent (it answers in seconds), not the team.
  if (src === "app") return "GoHighLevel AI";
  return "Team";
}

const ourAt = (m: OurMsg) => m.sent_at ?? m.created_at;

/**
 * GoHighLevel's whole conversation merged with our own rows it does not have. A text in both (same direction, same
 * words, within half an hour) is drawn once, with our name for who sent it. Oldest first. Pure.
 */
export function mergeThread(ghl: TMsg[], ours: OurMsg[]): ThreadItem[] {
  const items: ThreadItem[] = ghl.map((m) => {
    const kind = kindOf(m);
    const direction = m.direction === "inbound" ? "inbound" : "outbound";
    return {
      direction,
      body: ghlBody(m, kind),
      at: m.dateAdded ?? "",
      label: direction === "inbound" ? "Customer" : ghlOutboundLabel(m),
      status: direction === "inbound" ? "received" : kind === "sms" && /fail|undeliver/i.test(String(m.status ?? "")) ? "failed" : "sent",
      kind,
      attachments: attachmentUrls(m.attachments),
      from: "ghl" as const,
    };
  });
  const used = new Set<number>();
  for (const o of ours) {
    const label = o.direction === "inbound" ? "Customer" : botLabel(o);
    const t = Date.parse(ourAt(o));
    let hit = -1;
    if (MATCHABLE.has(o.status)) {
      let best = Infinity;
      items.forEach((g, i) => {
        if (used.has(i) || g.from !== "ghl" || g.direction !== o.direction || g.kind !== "sms") return;
        if (!sameBody(g.body, o.body ?? "")) return;
        const d = Math.abs(Date.parse(g.at) - t);
        if (!(d <= MATCH_WINDOW_MS) || d >= best) return;
        best = d; hit = i;
      });
    }
    if (hit >= 0) {
      used.add(hit);
      const g = items[hit];
      items[hit] = { ...g, label: o.direction === "outbound" ? label : g.label, from: "both", campaign: o.campaign };
    } else {
      items.push({ direction: o.direction, body: (o.body ?? "").trim(), at: ourAt(o), label, status: o.status, kind: "sms", attachments: [], from: "app", campaign: o.campaign });
    }
  }
  return items.filter((m) => m.body || m.attachments.length).sort((a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0));
}

/** Our own rows only, as thread items: what the page shows when GoHighLevel cannot be read. Pure. */
export function ourThread(ours: OurMsg[]): ThreadItem[] {
  return mergeThread([], ours);
}
