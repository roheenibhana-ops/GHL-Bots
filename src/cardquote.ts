import { ccProject } from "./companycam";
import { findClientsByPhones, gql } from "./jobber";
import { addressKey, pickClient } from "./quote";
import { priceCard, type PricedCard } from "./pricebook";
import { cleanFacts, type JobPhoto, type ReportCard } from "./reportcard";
import { normalizePhone } from "./safety";
import { sb } from "./db";
import type { Env } from "./types";

/**
 * A Jobber DRAFT quote from a priced report card. One line per part of the home, every line optional so the
 * customer picks, and every line starts ticked (owner's decision, 2026-12-02): the customer unticks what they do not want. The card's flags and the chosen photos go in an
 * internal note for the team. Only an existing Jobber client is used. Nothing is ever sent: the quote stays a draft
 * until a person sends it from Jobber.
 */

export interface QuoteLineIn { name: string; description: string; quantity: number; unitPrice: number; saveToProductsAndServices: false; optional: true; recommended: boolean }

const GROUP_AREA: Record<string, string> = { "Gutter cleaning": "gutters", "Gutter guards": "gutters", "New seamless gutters": "gutters", "Gutter repair": "gutters", Downspouts: "downspouts", "Roof care": "roofCleaning", "Solar panels": "solarPanels" };
/** Customer facing text in Jobber: no dashes or hyphens. */
const clean = (s: string) => s.replace(/\s*[‒-―]\s*/g, ", ").replace(/(\w)-(\w)/g, "$1 $2");

/** The customer message on the quote. Text has no dashes or hyphens; the link is left exactly as it is. Pure. */
export function quoteMessage(when: string, link: string | null): string {
  return clean(`Here are your options from the home checkup on ${when}. Tick the ones you want and approve the quote. Nothing is booked until you say yes.`) + (link ? ` See your full checkup with photos: ${link}` : "");
}

/** The Jobber line items for a priced card. Each group becomes one optional line with the minimum folded in. Pure. */
export function quoteLines(priced: PricedCard, grades: Record<string, string | null | undefined>): QuoteLineIn[] {
  return priced.groups.filter((g) => g.subtotal > 0 && g.group !== "Access" && g.group !== "Travel").map((g) => {
    const detail = g.lines.filter((l) => !/minimum/i.test(l.item) && l.amount >= 0).map((l) => (l.unit ? `${l.item}: ${l.qty} ${l.unit}` : l.item));
    const min = g.minimumApplied && !/shown until/.test(g.minimumApplied) ? ` Price includes the ${g.minimumApplied.replace(/^\$\d+ /, "")}.` : "";
    const grade = grades[GROUP_AREA[g.group] ?? ""];
    return { name: g.group, description: clean(detail.join(". ") + "." + min + (g.later ? " Our tech suggested this for later." : "")), quantity: 1, unitPrice: g.subtotal, saveToProductsAndServices: false as const, optional: true as const, recommended: true };
  });
}

/** Spreads access and travel across the lines, so they are built into the prices as the price book asks. Pure. */
export function spreadExtras(lines: QuoteLineIn[], priced: PricedCard): QuoteLineIn[] {
  const extra = priced.groups.filter((g) => g.group === "Access" || g.group === "Travel").reduce((t, g) => t + g.subtotal, 0);
  const base = lines.reduce((t, l) => t + l.unitPrice, 0);
  if (!extra || !base) return lines;
  let left = Math.round(extra * 100) / 100;
  return lines.map((l, i) => {
    const add = i === lines.length - 1 ? left : Math.round((extra * l.unitPrice) / base * 100) / 100;
    left = Math.round((left - add) * 100) / 100;
    return { ...l, unitPrice: Math.round((l.unitPrice + add) * 100) / 100 };
  });
}

export interface CardQuotePlan {
  ok: boolean;
  problems: string[];
  client: { id: string; name: string } | null;
  matches: { id: string; name: string }[];
  property: { id: string; street: string } | null;
  lines: QuoteLineIn[];
  total: number;
  notIncluded: string[];
  photos: number;
}

/** Works out the draft quote for a card, and with create=true makes it in Jobber as a draft. */
export async function cardQuote(env: Env, id: string, create: boolean, origin: string, opts: { partial?: boolean } = {}): Promise<{ plan: CardQuotePlan; quote?: { id: string; quoteNumber: string; jobberWebUri: string } }> {
  const [rc] = await sb<(ReportCard & { quote?: { id: string; quoteNumber: string } | null; shared?: boolean; share_id?: string | null })[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(id)}&limit=1`);
  if (!rc) throw new Error("Card not found");
  const problems: string[] = [];
  if (rc.quote?.id) problems.push(`A draft quote was already made from this card (#${rc.quote.quoteNumber}).`);
  if (rc.status !== "checked") problems.push("Mark the card as checked first, so a person has looked over what was read.");
  const priced = priceCard(rc.card, cleanFacts(rc.quote_facts ?? {}));
  // partial: quote what can be priced and leave the rest off, named in the team note (used when no person is in the loop).
  if (priced.needs.length && !opts.partial) problems.push("The price is not finished: " + priced.needs.join(" "));
  const lines = spreadExtras(quoteLines(priced, rc.card.grades), priced);
  if (!lines.length) problems.push("Nothing on the card to quote.");

  // The customer: the CompanyCam job's contact, matched to an existing Jobber client by phone and name.
  const project = await ccProject(env, rc.project_id);
  const phone = normalizePhone(project.primary_contact?.phone_number ?? "");
  const fullName = project.primary_contact?.name ?? rc.project_name ?? "";
  let client: CardQuotePlan["client"] = null, matches: CardQuotePlan["matches"] = [];
  const street = project.address?.street_address_1 ?? (rc.address ?? "").split(",")[0] ?? "";
  if (!phone) {
    // No phone on the job: search Jobber by name, and accept only one client whose name fits and who has a property at this street.
    const name = (project.primary_contact?.name ?? rc.project_name ?? "").trim();
    if (!name || !street) problems.push("The CompanyCam job has no contact phone, name or street, so the Jobber client cannot be found safely.");
    else {
      type C = { id: string; name: string; clientProperties: { nodes: { address: { street1: string } }[] } };
      const q = `query($q: String!) { clients(searchTerm: $q, first: 10) { nodes { id name clientProperties(first: 25) { nodes { address { street1 } } } } } }`;
      const last = name.split(/\s+/).slice(-1)[0] ?? "";
      const found = new Map<string, C>();
      for (const term of [...new Set([name, last].filter((t) => t.length >= 3))]) for (const c of (await gql<{ clients: { nodes: C[] } }>(env, "dunzo", q, { q: term })).clients.nodes) found.set(c.id, c);
      const want = addressKey(street, "").split("|")[0];
      const atStreet = [...found.values()].filter((c) => c.clientProperties.nodes.some((p) => addressKey(p.address.street1, "").split("|")[0] === want));
      matches = atStreet.map((h) => ({ id: h.id, name: h.name }));
      const pick = pickClient(atStreet, name.split(/\s+/)[0] ?? "", name);
      // A household: exactly one client at this street with the same surname (a partner or family member on the account).
      const family = atStreet.filter((c) => last.length >= 3 && c.name.toLowerCase().split(/\s+/).includes(last.toLowerCase()));
      const chosen = pick.client ?? (atStreet.length === 1 && family.length === 1 ? family[0] : null);
      if (chosen) client = { id: chosen.id, name: pick.client ? chosen.name : `${chosen.name} (same surname and street as ${name})` };
      else problems.push(atStreet.length > 1 ? "More than one Jobber client fits this name and street: a person needs to pick." : `No Jobber client called ${name}, or with that surname, has a property at ${street}. Check the client in Jobber.`);
    }
  } else {
    const hits = (await findClientsByPhones(env, "dunzo", [phone])).get(phone) ?? [];
    matches = hits.map((h) => ({ id: h.id, name: h.name }));
    const pick = pickClient(hits, fullName.split(/\s+/)[0] ?? "", fullName);
    if (pick.client) client = { id: pick.client.id, name: pick.client.name };
    else problems.push(hits.length ? "More than one Jobber client fits this phone, or the name does not match: a person needs to pick." : "No Jobber client has this phone number. Add the client in Jobber first.");
  }
  // The property: the one at the job's street address.
  let property: CardQuotePlan["property"] = null;
  if (client) {
    const d = await gql<{ client: { clientProperties: { nodes: { id: string; address: { street1: string; postalCode: string } }[] } } }>(env, "dunzo", `query($id: EncodedId!) { client(id: $id) { clientProperties(first: 25) { nodes { id address { street1 postalCode } } } } }`, { id: client.id });
    const props = d.client.clientProperties.nodes;
    const zip = project.address?.postal_code ?? "";
    const want = addressKey(street, zip).split("|")[0];
    const hit = props.find((p) => addressKey(p.address.street1, p.address.postalCode).split("|")[0] === want && (!zip || p.address.postalCode.slice(0, 5) === zip.slice(0, 5))) ?? (props.length === 1 && !street ? props[0] : undefined);
    if (hit) property = { id: hit.id, street: hit.address.street1 };
    else problems.push(`The Jobber client has no property at ${street || "the job address"}. Add it in Jobber first.`);
  }
  const photos = ((rc as { job_photos?: JobPhoto[] }).job_photos ?? []).filter((p) => p.chosen);
  const plan: CardQuotePlan = { ok: !problems.length, problems, client, matches, property, lines, total: Math.round(lines.reduce((t, l) => t + l.unitPrice, 0) * 100) / 100, notIncluded: priced.management, photos: photos.length };
  if (!create || !plan.ok || !client || !property) return { plan };

  const link = rc.shared && rc.share_id ? `${origin}/c/${rc.share_id}` : null;
  const when = rc.card.date ? new Date(rc.card.date + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" }) : "your visit";
  // The link is added after the clean up: web addresses keep their hyphens.
  const message = quoteMessage(when, link);
  const team = [
    `Made by the app from the report card dated ${rc.card.date ?? "unknown"} (CompanyCam job ${rc.project_id}). Draft only, not sent.`,
    priced.management.length ? "Not in this quote, needs a manager: " + priced.management.join(" ") : "",
    rc.flags?.length ? "Card flags: " + rc.flags.join(" ") : "",
    priced.needs.length ? "LEFT OFF this quote because a number is missing: " + priced.needs.join(" ") + " Add those lines by hand before sending." : "",
    priced.notes.length ? "Pricing notes: " + priced.notes.join(" ") : "",
    link ? "" : "The customer checkup link is not approved yet, so it is not in the quote message.",
  ].filter(Boolean).join("\n");
  const q = await gql<{ quoteCreate: { quote: { id: string; quoteNumber: string; jobberWebUri: string } | null; userErrors: { message: string }[] } }>(env, "dunzo",
    `mutation($a: QuoteCreateAttributes!) { quoteCreate(attributes: $a) { quote { id quoteNumber jobberWebUri } userErrors { message } } }`,
    { a: { clientId: client.id, propertyId: property.id, title: "Home checkup options", message, lineItems: lines,
      notes: [{ message: team, pinned: true, ...(photos.length ? { attachments: photos.slice(0, 10).map((p) => ({ url: p.full })) } : {}) }] } });
  if (!q.quoteCreate.quote) throw new Error("Jobber did not make the quote: " + q.quoteCreate.userErrors.map((e) => e.message).join("; "));
  await sb(env, "PATCH", `report_cards?id=eq.${encodeURIComponent(id)}`, { quote: { ...q.quoteCreate.quote, total: plan.total, at: new Date().toISOString() } }, "return=minimal");
  return { plan, quote: q.quoteCreate.quote };
}

/** Approves (or withdraws) the customer checkup link. Only a checked card can be shared. */
export async function shareCard(env: Env, id: string, on: boolean): Promise<{ shared: boolean; shareId: string | null }> {
  const [rc] = await sb<{ status: string; share_id: string | null }[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(id)}&select=status,share_id&limit=1`);
  if (!rc) throw new Error("Card not found");
  if (on && rc.status !== "checked") throw new Error("Mark the card as checked before approving the customer report.");
  const shareId = rc.share_id ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
  await sb(env, "PATCH", `report_cards?id=eq.${encodeURIComponent(id)}`, { shared: on, share_id: shareId }, "return=minimal");
  return { shared: on, shareId };
}
