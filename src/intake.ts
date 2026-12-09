/**
 * The front door: what happens to a brand new lead, whether it came from the website or from the team's own lead form.
 * It replaces the GoHighLevel workflows "New Web Lead" / "Quote Requested From Website Or Internal Lead" and
 * "Internal Lead Capture" (read from the owner's screenshots, docs/ghl-workflows). Owner's rules, 2026-12-08:
 * every new lead gets Clark as owner and assigned user, and the app never changes that back once a person has changed it;
 * an internal lead goes to Photos Received when the form has photos on it, otherwise to New Lead.
 */
import type { Account } from "./types";
import type { Plan } from "./flows";

export const INTAKE_STAGES = ["new lead", "photos received", "internal lead capture - trigger"];
export const COMPANY: Record<Account, string> = { dunzo: "Dunzo Gutters", lights: "Santa's Lights" };
/** The contact field that holds the quote request, per company. */
export const SUMMARY_FIELD: Record<Account, string> = { dunzo: "quote_request_summary", lights: "latest_quote_summary" };

export type IOpp = { id: string; contactId?: string; createdAt?: string; contact?: { id?: string; name?: string; phone?: string; email?: string; tags?: string[] } };
/** One intake run and one details text per lead, for leads created since the last look. Keyed by the lead, so it happens once. Pure. */
export function planIntake(a: Account, opps: IOpp[], stage: string, since: string): Plan[] {
  const out: Plan[] = [];
  for (const o of opps) {
    const contactId = o.contactId ?? o.contact?.id;
    if (!contactId || !(o.createdAt ?? "") || o.createdAt! <= since) continue;
    const internal = stage === "internal lead capture - trigger";
    const data = { id: o.id, contactId, createdAt: o.createdAt, stage, person: { name: o.contact?.name ?? "", phone: o.contact?.phone, email: o.contact?.email } };
    const base = { account: a, subject: o.contact?.name || "A new lead", at: o.createdAt!, data };
    out.push({ ...base, flow: "lead_intake", key: `lead_intake:${a}:${o.id}`, summary: internal ? "New lead from the team's lead form" : "New lead",
      steps: ["Make Clark the owner and the assigned user", ...(internal ? ["Add the service and lead source from the form as tags, plus internal lead", "Move it to Photos Received if the form has photos, otherwise to New Lead", "Write the quote request summary on the contact"] : ["Add the tags from the team's lead form, if they filled one in"]), "Text the team that a lead has come in"] });
    out.push({ ...base, flow: "ag_details", key: `ag_details:${a}:${o.id}`, summary: "New lead: send them their quote details",
      steps: ["Check it is safe to text them", "Stop if the same details have already gone out", "Text and email the details of the quote they asked for, signed as the team"] });
  }
  return out;
}

/** Does this form submission carry an uploaded file? GoHighLevel stores an upload as an object with a url. Pure. */
export function formHasPhotos(others: Record<string, unknown>): boolean {
  return Object.values(others).some((v) => v !== null && typeof v === "object" && /"url":"https?:/.test(JSON.stringify(v)));
}

/** The summary written for a lead the team took themselves. Internal wording, kept on the contact and in Jobber. Pure. */
export function internalSummary(first: string, bits: { service?: string; source?: string; by?: string; address?: string }): string {
  return [`Quote request from ${first || "a customer"} (internal).`, bits.service ? `Service: ${bits.service}.` : "", bits.address ? `Address: ${bits.address}.` : "", bits.source ? `Lead source: ${bits.source}.` : "", bits.by ? `Captured by: ${bits.by}.` : ""].filter(Boolean).join(" ");
}

/** (916) 519-4603 from +19165194603. Pure. */
export function usPhone(p?: string): string {
  const d = (p ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : (p ?? "");
}
const title = (t: string) => t.replace(/\b\w/g, (x) => x.toUpperCase());
/** The services on the contact's tags, by name, e.g. "Residential Christmas Lights". Pure. */
export function serviceFromTags(a: Account, tags: string[] = []): string {
  const known = [...CHAT_SERVICES[a].map(([t]) => t), ...(a === "lights" ? ["residential holiday lights", "permanent smart lights", "commercial lights"] : [])];
  const low = tags.map((t) => t.toLowerCase().trim());
  return [...new Set(known.filter((k) => low.includes(k)))].map(title).join(", ");
}

/**
 * The text to the team. Internal only: it never goes to a customer. The same words as the "New lead" email from the
 * GoHighLevel workflow it replaces (owner, 2026-12-10: the text has to carry everything the email does). Pure.
 */
export function alertText(a: Account, p: { name: string; phone?: string; address?: string; summary?: string; internal: boolean; by?: string; service?: string }): string {
  const who = p.name || "a customer with no name";
  const head = p.internal
    ? `New internal lead${p.by ? " captured by " + p.by : ""} for ${who}${p.service ? " (" + p.service + ")" : ""}`
    : `New Quote Request from ${who}${p.service ? " for " + p.service : ""}`;
  const parts = [`${head}${p.phone ? " - " + usPhone(p.phone) : ""}.`, p.address?.trim() ? `${p.address.trim()} -` : "", (p.summary ?? "").trim().slice(0, 1400)];
  return `${COMPANY[a]}: ${parts.filter(Boolean).join(" ")}`.replace(/ -$/, "");
}

/** The customer's quote details, signed as the team. Fixed wording: no price, no date, no link of our own. Pure. */
export function detailsText(a: Account, first: string | undefined, summary: string): string {
  const hi = `Hi${first?.trim() ? " " + first.trim() : ""}, `;
  const got = summary.trim() ? `thanks for your quote request. Here is what we have: ${summary.trim().replace(/\s+/g, " ")}` : "thanks for your quote request, we have it.";
  return `${hi}${got}${/[.!?]$/.test(got) ? "" : "."} We will be in touch shortly. If you have any questions in the meantime feel free to reach out. The ${COMPANY[a]} team`;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export function detailsEmailHtml(a: Account, first: string | undefined, summary: string): string {
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#222"><p>Hi${first?.trim() ? " " + esc(first.trim()) : ""},</p><p>Thanks for your quote request.${summary.trim() ? " Here is what we have:" : ""}</p>${summary.trim() ? `<p>${esc(summary.trim()).replace(/\n/g, "<br>")}</p>` : ""}<p>We will be in touch shortly. If you have any questions in the meantime feel free to reach out.</p><p>The ${esc(COMPANY[a])} team</p></div>`;
}

/** The phone numbers that get the new lead text, from the setting. Pure. */
export const alertPhones = (v: string | undefined) => [...new Set((v ?? "").split(/[,\n;]/).map((x) => x.trim()).filter((x) => x.replace(/\D/g, "").length >= 10))].slice(0, 5);

/**
 * The services a website chat lead asked about, read from what they typed. The GoHighLevel workflow "Chat Widget Lead" tags
 * every chat lead "residential christmas lights" whatever they asked for (owner, 2026-12-08). Plain word rules, so the same
 * chat always gives the same tags. Pure.
 */
const CHAT_SERVICES: Record<Account, [string, RegExp][]> = {
  lights: [
    ["permanent smart lighting", /permanent|year.?round|all year|trimlight|gemstone|jellyfish|govee|smart light/],
    ["commercial lighting", /commercial|business|storefront|shop front|office|restaurant|hoa\b|shopping cent/],
    ["bistro and patio lighting", /bistro|patio|string lights?|backyard|pergola|market lights?/],
    ["event lighting", /wedding|\bevent|party|reception|quincea/],
    ["residential christmas lights", /christmas|xmas|holiday|roofline|santa|wreath|garland/],
  ],
  dunzo: [
    ["gutter guards", /gutter guards?|leaf ?(guard|filter)|gutter (screen|cover)|\bguards?\b/],
    ["gutter replacement", /(replace|replacement|replacing|new|install\w*) (\w+ ){0,3}gutters?(?! (guard|screen|cover))|gutters? (?!guard|screen|cover)(\w+ ){0,3}(replace|replacement|replacing|install)/],
    ["gutter repair", /(repair|fix|leak\w*|sagging|loose|broken|fall\w* off) (\w+ ){0,4}(gutter|downspout)|(gutter|downspout)s? (\w+ ){0,4}(repair|fix|leak|sagging|loose|broken|fall)/],
    ["gutter cleaning", /(clean\w*|clear\w*|clog\w*|unclog\w*|overflow\w*|flush\w*) (\w+ ){0,4}(gutter|downspout)|(gutter|downspout)s? (\w+ ){0,4}(clean|clear|clog|overflow|full|blocked)/],
    ["roof wash", /roof (\w+ ){0,2}(wash|clean|moss|treatment)|moss|(wash|clean)\w* (\w+ ){0,3}roof/],
    ["solar clean", /solar/],
    ["window washing", /window/],
    ["pressure washing", /pressure|power ?wash|driveway|house wash|soft ?wash/],
  ],
};
export function chatServiceTags(a: Account, said: string[]): { add: string[]; remove: string[] } {
  const text = said.join(" \n ").toLowerCase().replace(/[^a-z0-9\s]/g, " ");
  const add = CHAT_SERVICES[a].filter(([, re]) => re.test(text)).map(([t]) => t);
  // The blanket Christmas tag comes off only when the chat was clearly about something else.
  const remove = a === "lights" && add.length && !add.includes("residential christmas lights") ? ["residential christmas lights"] : [];
  return { add, remove };
}
