import type { JClient } from "./check";
import { normalizePhone } from "./safety";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const when = (iso: string, now: Date) => { const d = new Date(iso); return MONTHS[d.getUTCMonth()] + (d.getUTCFullYear() === now.getUTCFullYear() ? "" : " " + d.getUTCFullYear()); };

/**
 * Who should still get the promo, and the line that reminds them why they are hearing from us. Pure.
 * Keep: past customers (a finished job) and anyone we quoted in the last 12 months. Everyone else is parked:
 * people who never dealt with Dunzo are the ones who say STOP and report spam.
 */
export function requalify(clients: JClient[], phone: string, now = new Date(), quoteDays = 365): { keep: boolean; kind: "customer" | "recent_quote" | "none"; line: string } {
  const mine = clients.filter((c) => c.phones.some((p) => normalizePhone(p.normalizedPhoneNumber || p.number) === phone));
  const done = mine.flatMap((c) => c.jobs.nodes ?? []).map((j) => j.completedAt).filter((x): x is string => !!x).sort().pop();
  if (done) return { keep: true, kind: "customer", line: `We were out at your place back in ${when(done, now)}.` };
  const quoted = mine.flatMap((c) => c.quotes.nodes).map((q) => q.sentAt || q.createdAt).filter((x): x is string => !!x).sort().pop();
  if (quoted && now.getTime() - Date.parse(quoted) < quoteDays * 86_400_000) return { keep: true, kind: "recent_quote", line: `You asked us about your gutters back in ${when(quoted, now)}.` };
  return { keep: false, kind: "none", line: "" };
}

export const PROMO_V3 = "Hi {firstName}, it's Clark from Dunzo Gutters. {history} We're running a gutter cleaning Winter Ready special through Dec 15.\n1 story: $219\n2 story: $319\nJust reply 1 or 2 and we'll text you the quote you can approve online. It's that easy.\nReply STOP to opt out.";
