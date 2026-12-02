import { ccProject } from "./companycam";
import { findClientsByPhones, gql, listProducts } from "./jobber";
import { addressKey, pickClient } from "./quote";
import { priceCard, type PricedCard } from "./pricebook";
import { cleanFacts, type CardData, type JobPhoto, type ReportCard } from "./reportcard";
import { normalizePhone } from "./safety";
import { sb } from "./db";
import type { Env } from "./types";

/**
 * A Jobber DRAFT quote from a priced report card. One line per part of the home, every line optional so the
 * customer picks, and every line starts ticked (owner's decision, 2026-12-02): the customer unticks what they do not want. The card's flags and the chosen photos go in an
 * internal note for the team. Only an existing Jobber client is used. Nothing is ever sent: the quote stays a draft
 * until a person sends it from Jobber.
 */

export interface QuoteLineIn { name: string; description: string; quantity: number; unitPrice: number; saveToProductsAndServices: false; optional: true; recommended: boolean; productOrServiceId?: string }

const GROUP_AREA: Record<string, string> = { "Gutter cleaning": "gutters", "Gutter guards": "gutters", "New seamless gutters": "gutters", "Gutter repair": "gutters", Downspouts: "downspouts", "Roof care": "roofCleaning", "Solar panels": "solarPanels" };
/** Customer facing text in Jobber: no dashes or hyphens. */
const clean = (s: string) => s.replace(/\s*[‒-―]\s*/g, ", ").replace(/(\w)-(\w)/g, "$1 $2");

/** The customer message on the quote. Text has no dashes or hyphens; the link is left exactly as it is. Pure. */
export function quoteMessage(when: string, link: string | null): string {
  return clean(`Here are your options from the home checkup on ${when}. Tick the ones you want and approve the quote. Nothing is booked until you say yes.`) + (link ? ` See your full checkup with photos: ${link}` : "");
}

/** Spreads access and travel across the priced lines, so they are built into the prices as the price book asks. Pure. */
export function spreadExtras(lines: QuoteLineIn[], priced: PricedCard): QuoteLineIn[] {
  const extra = priced.groups.filter((g) => g.group === "Access" || g.group === "Travel").reduce((t, g) => t + g.subtotal, 0);
  const tot = (l: QuoteLineIn) => l.quantity * l.unitPrice;
  const paid = lines.filter((l) => tot(l) > 0);
  const base = paid.reduce((t, l) => t + tot(l), 0);
  if (!extra || !base) return lines;
  let left = Math.round(extra * 100) / 100;
  return lines.map((l) => {
    if (!(tot(l) > 0)) return l;
    const add = l === paid[paid.length - 1] ? left : Math.round((extra * tot(l)) / base * 100) / 100;
    left = Math.round((left - add) * 100) / 100;
    if (!add) return l;
    // A line with a quantity becomes one price, so the extra lands to the cent.
    return { ...l, quantity: 1, unitPrice: Math.round((tot(l) + add) * 100) / 100, description: [l.quantity > 1 ? `Quantity ${l.quantity}.` : "", l.description].filter(Boolean).join("\n") };
  });
}
/** Which product on the company's Jobber Products and Services list each kind of work is quoted as (Clark's list, read 2026-12-02). */
const PRODUCT_FOR: { test: RegExp; product: string }[] = [
  { test: /7" seamless/i, product: '7" Seamless Gutter Replacement' },
  { test: /5" seamless/i, product: '5" Seamless Gutter Replacement' },
  { test: /lock on guard/i, product: "Gutter Guard - Heavy-Duty Lock-On" },
  { test: /leafblaster/i, product: "Gutter Guard - LeafBlaster Pro Micro-Mesh" },
  { test: /^gutter cleaning/i, product: "Gutter Cleaning - One time" },
  { test: /3x4 aluminum downspout/i, product: "3x4 Square Downspout" },
  { test: /2x3 aluminum downspout/i, product: "2x3 Square Downspout" },
  { test: /downspout filter/i, product: "Downspout Filter" },
  { test: /moss removal|roof treatment|roof spot treatment/i, product: "Roof Soft Wash Cleaning" },
  { test: /solar panel cleaning/i, product: "One-Time Solar Panel Cleaning" },
];
/** Work the price book has no price for, but the list has a product for: it goes on the draft at $0 for a person to price. */
const UNPRICED: Record<string, Record<string, string>> = {
  "Pressure Washing": { Driveway: "Driveway Cleaning", Walkway: "Walkway & Sidewalk Cleaning", Patio: "Patio Cleaning", House: "One-Time Exterior House Wash" },
  "Wood Fascia": { "*": "Fascia Board Replacement" },
};
export interface ProductIn { id: string; name: string; description: string | null }
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * The quote lines, every one chosen from the Jobber Products and Services list, so the name and wording on the quote are
 * the company's own. One line per priced piece of work, none ticked: the customer ticks what they want.
 * A minimum, a free item or a discount is folded into the group's first line. Work with no matching product is left off
 * and named in `unmatched`; work with a product but no price goes on at $0 and is named in `unpriced`. Pure.
 */
export function productLines(priced: PricedCard, card: Pick<CardData, "recommendations">, products: ProductIn[]): { lines: QuoteLineIn[]; unmatched: string[]; unpriced: string[] } {
  const find = (name: string) => products.find((p) => same(p.name, name));
  const out: QuoteLineIn[] = [], unmatched: string[] = [], unpriced: string[] = [];
  const line = (p: ProductIn, quantity: number, unitPrice: number, detail: string): QuoteLineIn => ({ name: p.name, description: [detail, p.description ?? ""].filter(Boolean).join("\n"), quantity, unitPrice, saveToProductsAndServices: false as const, optional: true as const, recommended: false, productOrServiceId: p.id });
  for (const g of priced.groups) {
    if (g.group === "Access" || g.group === "Travel" || g.subtotal <= 0) continue;
    const first = out.length;
    let quoted = 0, skipped = 0;
    for (const l of g.lines) {
      const map = PRODUCT_FOR.find((m) => m.test.test(l.item));
      if (!map) {
        // A minimum, a free item or a discount is not work: it is folded into the first line below.
        if (!/minimum|free|plan, 10%/i.test(l.item) && l.amount > 0) { unmatched.push(`${l.item} (${g.group}), $${l.amount}`); skipped += l.amount; }
        continue;
      }
      const p = find(map.product);
      if (!p) { unmatched.push(`${l.item}: the product "${map.product}" is not on the Jobber list any more`); skipped += l.amount; continue; }
      const whole = !!l.unit && l.unit !== "sq ft" && Number.isInteger(l.qty) && Math.abs(l.qty * l.rate - l.amount) < 0.005;
      out.push(whole ? line(p, l.qty, l.rate, "") : line(p, 1, cents(l.amount), l.unit ? `${l.qty} ${l.unit}.` : ""));
      quoted += l.amount;
    }
    // Whatever the group came to beyond its product lines (a minimum, a discount) sits on its first line, as one price.
    const extra = cents(g.subtotal - quoted - skipped);
    if (extra && out[first]) {
      const l = out[first];
      const min = g.minimumApplied && !/shown until/.test(g.minimumApplied) ? `Price includes the ${g.minimumApplied.replace(/^\$\d+ /, "")}.` : "";
      out[first] = { ...l, quantity: 1, unitPrice: cents(l.quantity * l.unitPrice + extra), description: [l.quantity > 1 ? `Quantity ${l.quantity}.` : "", min, l.description].filter(Boolean).join("\n") };
    }
  }
  for (const r of card.recommendations) {
    const m = UNPRICED[r.area];
    if (!m) continue;
    for (const a of m["*"] ? ["*"] : r.actions) {
      const p = m[a] ? find(m[a]) : undefined;
      if (!p || out.some((l) => l.productOrServiceId === p.id)) continue;
      out.push(line(p, 1, 0, ""));
      unpriced.push(p.name);
    }
  }
  return { lines: out, unmatched, unpriced };
}

export interface CardQuotePlan {
  ok: boolean;
  problems: string[];
  /** Work with no matching product on the Jobber list: left off the quote. */
  unmatched?: string[];
  /** Lines on the quote at $0, for a person to price. */
  unpriced?: string[];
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
  // Every line comes from the company's own Products and Services list in Jobber.
  const built = productLines(priced, rc.card, await listProducts(env, "dunzo"));
  const lines = spreadExtras(built.lines, priced);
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
  const plan: CardQuotePlan = { ok: !problems.length, problems, client, matches, property, lines, total: Math.round(lines.reduce((t, l) => t + l.quantity * l.unitPrice, 0) * 100) / 100, notIncluded: priced.management, photos: photos.length, unmatched: built.unmatched, unpriced: built.unpriced };
  if (!create || !plan.ok || !client || !property) return { plan };

  const link = rc.shared && rc.share_id ? `${origin}/c/${rc.share_id}` : null;
  const when = rc.card.date ? new Date(rc.card.date + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" }) : "your visit";
  // The link is added after the clean up: web addresses keep their hyphens.
  const message = quoteMessage(when, link);
  // The note on the quote is only the link to the report card (Clark, 2026-12-02). Everything else goes in the email to the team.
  const team = link ? `Home checkup report card: ${link}` : "Home checkup report card: the link is not ready yet.";
  const q = await gql<{ quoteCreate: { quote: { id: string; quoteNumber: string; jobberWebUri: string } | null; userErrors: { message: string }[] } }>(env, "dunzo",
    `mutation($a: QuoteCreateAttributes!) { quoteCreate(attributes: $a) { quote { id quoteNumber jobberWebUri } userErrors { message } } }`,
    { a: { clientId: client.id, propertyId: property.id, title: "Home checkup options", message, lineItems: lines,
      notes: [{ message: team, pinned: true, ...(photos.length ? { attachments: photos.slice(0, 10).map((p) => ({ url: p.full })) } : {}) }] } });
  if (!q.quoteCreate.quote) throw new Error("Jobber did not make the quote: " + q.quoteCreate.userErrors.map((e) => e.message).join("; "));
  await sb(env, "PATCH", `report_cards?id=eq.${encodeURIComponent(id)}`, { quote: { ...q.quoteCreate.quote, total: plan.total, at: new Date().toISOString(), clientId: client.id, clientName: client.name } }, "return=minimal");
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
