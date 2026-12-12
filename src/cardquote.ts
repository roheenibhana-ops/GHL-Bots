import { reportOrigin } from "./links";
import { ccProject } from "./companycam";
import { findClientsByPhones, gql, listProducts } from "./jobber";
import { addressKey, nameCompatible, pickClient } from "./quote";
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

const AREA_KEY: Record<string, string> = { Gutters: "gutters", Downspouts: "downspouts", "Roof Cleaning": "roofCleaning", "Wood Fascia": "woodFascia", "Solar Panels": "solarPanels", "Pressure Washing": "pressureWashing" };
const GROUP_AREA: Record<string, string> = { "Gutter cleaning": "gutters", "Gutter guards": "gutters", "New seamless gutters": "gutters", "Gutter repair": "gutters", Downspouts: "downspouts", "Roof care": "roofCleaning", "Solar panels": "solarPanels" };
/** Customer facing text in Jobber: no dashes or hyphens. */
const clean = (s: string) => s.replace(/\s*[‒-―]\s*/g, ", ").replace(/(\w)-(\w)/g, "$1 $2");

/** The customer message on the quote. Text has no dashes or hyphens; the link is left exactly as it is. Pure. */
export function quoteMessage(when: string, link: string | null): string {
  return clean(`Here are your options from the Dunzo Health Report Card on ${when}. Tick the ones you want and approve the quote. Nothing is booked until you say yes.`) + (link ? ` See your full Dunzo Health Report Card with photos: ${link}` : "");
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
 * A minimum, a free item or a discount is folded into the group's first line. Work with no matching product goes on as a plain
 * line at the price book price and is named in `unmatched`; work with a product but no price goes on at $0 and is named in `unpriced`. Pure.
 */
export function productLines(priced: PricedCard, card: Pick<CardData, "recommendations">, products: ProductIn[]): { lines: QuoteLineIn[]; areas: (string | null)[]; unmatched: string[]; unpriced: string[] } {
  const find = (name: string) => products.find((p) => same(p.name, name));
  const out: QuoteLineIn[] = [], areas: (string | null)[] = [], unmatched: string[] = [], unpriced: string[] = [];
  const line = (p: ProductIn, quantity: number, unitPrice: number, detail: string): QuoteLineIn => ({ name: p.name, description: [detail, p.description ?? ""].filter(Boolean).join("\n"), quantity, unitPrice, saveToProductsAndServices: false as const, optional: true as const, recommended: false, productOrServiceId: p.id });
  // Work with no item on the Jobber list still goes on the draft, named and priced from the price book (owner, 2026-12-05).
  // No hyphens or dashes: the customer reads it.
  const tidy = (s: string) => s.replace(/\s*[\u2013\u2014]\s*/g, ", ").replace(/-/g, " ").replace(/\s+/g, " ").trim();
  const plain = (group: string, l: { item: string; qty: number; unit?: string; amount: number }): QuoteLineIn => ({ name: tidy(group), description: tidy(l.item) + (l.unit && l.qty ? `\n${l.qty} ${l.unit}.` : ""), quantity: 1, unitPrice: cents(l.amount), saveToProductsAndServices: false as const, optional: true as const, recommended: false });
  for (const g of priced.groups) {
    if (g.group === "Access" || g.group === "Travel" || g.subtotal <= 0) continue;
    const first = out.length;
    let quoted = 0, skipped = 0;
    for (const l of g.lines) {
      const map = PRODUCT_FOR.find((m) => m.test.test(l.item));
      if (!map) {
        // A minimum, a free item or a discount is not work: it is folded into the first line below.
        if (/minimum|free|plan, 10%/i.test(l.item) || l.amount <= 0) continue;
        // An item Clark has since added to the Jobber list under the same name as the work ("Gutter Repair") is used as soon as it is there.
        const own = find(g.group);
        if (own) { out.push(line(own, 1, cents(l.amount), l.unit && l.qty ? `${l.qty} ${l.unit}.` : "")); areas.push(GROUP_AREA[g.group] ?? null); quoted += l.amount; continue; }
        { unmatched.push(`${l.item} (${g.group}), $${l.amount}`); out.push(plain(g.group, l)); areas.push(GROUP_AREA[g.group] ?? null); quoted += l.amount; }
        continue;
      }
      const p = find(map.product);
      if (!p) { unmatched.push(`${l.item} (${g.group}), $${l.amount}: the product "${map.product}" is not on the Jobber list any more`); out.push(plain(g.group, l)); areas.push(GROUP_AREA[g.group] ?? null); quoted += l.amount; continue; }
      const whole = !!l.unit && l.unit !== "sq ft" && Number.isInteger(l.qty) && Math.abs(l.qty * l.rate - l.amount) < 0.005;
      out.push(whole ? line(p, l.qty, l.rate, "") : line(p, 1, cents(l.amount), l.unit ? `${l.qty} ${l.unit}.` : ""));
      areas.push(GROUP_AREA[g.group] ?? null);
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
      areas.push(r.area === "Pressure Washing" ? "pressureWashing" : r.area === "Wood Fascia" ? "woodFascia" : null);
      unpriced.push(p.name);
    }
  }
  // Recommended work the price book could not price because a number is missing (gutter feet, stories) still goes on the
  // draft at $0 for Clark to price, so every card with work on it gets its draft quote in Jobber (owner, 2026-12-12; Armando
  // Barrazo Jr and Patrick Daniel had guards recommended and got no quote at all).
  const AT_ZERO: Record<string, Record<string, string>> = {
    Gutters: { Guards: "Gutter Guard - LeafBlaster Pro Micro-Mesh", Replace: '5" Seamless Gutter Replacement', Clean: "Gutter Cleaning - One time", Repair: "Gutter Repair" },
    Downspouts: { Filters: "Downspout Filter", Replace: "2x3 Square Downspout", "Add new": "2x3 Square Downspout", Repair: "Downspout Repair" },
    "Roof Cleaning": { "Full roof": "Roof Soft Wash Cleaning", "Half roof": "Roof Soft Wash Cleaning", "Spot treatment": "Roof Soft Wash Cleaning" },
    "Solar Panels": { Clean: "One-Time Solar Panel Cleaning" },
  };
  for (const r of card.recommendations) {
    const area = AREA_KEY[r.area];
    if (!AT_ZERO[r.area] || !area || areas.includes(area)) continue; // already priced for that part of the home
    for (const a of r.actions) {
      const name = AT_ZERO[r.area][a];
      if (!name) continue;
      const p = find(name);
      if (p && out.some((l) => l.productOrServiceId === p.id)) continue;
      out.push(p ? line(p, 1, 0, "") : { name: clean(`${r.area}, ${a.toLowerCase()}`), description: "", quantity: 1, unitPrice: 0, saveToProductsAndServices: false as const, optional: true as const, recommended: false });
      areas.push(area);
      unpriced.push(p ? p.name : `${r.area}, ${a.toLowerCase()}`);
    }
  }
  // Broken roof tiles the crew wrote about go on at $0 for a person to price, one per tile counted (Kozue Shimabukuro, 2026-12-04).
  for (const r of card.recommendations) {
    if (r.area !== "Roof Cleaning" || !/\btiles?\b/i.test(r.why ?? "") || !/brok|crack|replac|missing|damag/i.test(r.why ?? "")) continue;
    const p = find("Roof tile replacement");
    if (!p || out.some((l) => l.productOrServiceId === p.id)) continue;
    out.push(line(p, r.count && r.count > 0 && r.count <= 200 ? Math.round(r.count) : 1, 0, ""));
    areas.push("roofCleaning");
    unpriced.push(p.name);
  }
  return { lines: out, areas, unmatched, unpriced };
}

export interface CardQuotePlan {
  ok: boolean;
  problems: string[];
  /** Work with no matching product on the Jobber list: left off the quote. */
  unmatched?: string[];
  /** Lines on the quote at $0, for a person to price. */
  unpriced?: string[];
  /** Work the card recommended that the customer has already bought, so it was left off. */
  alreadyHad?: string[];
  /** Once-only work on the quote that an approved quote (not a job yet) may already cover: for a person to check. */
  mayHave?: string[];
  /** What the price still needs, worked out after any bought work was taken off. */
  needs?: string[];
  /** Set when what the customer bought could not be read, so nothing was taken off. */
  boughtCheck?: string;
  client: { id: string; name: string } | null;
  matches: { id: string; name: string }[];
  property: { id: string; street: string } | null;
  lines: QuoteLineIn[];
  total: number;
  notIncluded: string[];
  photos: number;
}

/**
 * Work a customer buys once, as the card's ticks: a card never re-offers one of these when it is already bought
 * (owner, 2026-12-11, after Armando Barrazo Jr's guard install made draft #1166 offering him guards). Cleans, repairs,
 * fascia and downspouts can be bought again, partly, so they are never taken off.
 */
const ONCE: { kind: string; area: string; action: string; label: string; test: RegExp }[] = [
  { kind: "guards", area: "Gutters", action: "Guards", label: "gutter guards", test: /^gutter guard\b|leaf ?blaster|micro.?mesh|lock.?on guard/i },
  { kind: "filters", area: "Downspouts", action: "Filters", label: "downspout filters", test: /clog ?hog|downspout filter/i },
  { kind: "gutters", area: "Gutters", action: "Replace", label: "new gutters", test: /seamless gutter replacement|gutter replacement|new seamless gutters|gutter install/i },
];
/** Lines that only mention the work: taking old guards off, cleaning them, a section repair. Pure. */
const NOT_BOUGHT = /remov|take off|clean|repair|section|flush|inspect/i;
/** The kind of once-only work a bought line is, or null. Pure. */
export function boughtKind(name: string): string | null {
  if (NOT_BOUGHT.test(name)) return null;
  return ONCE.find((k) => k.test.test(name))?.kind ?? null;
}
/** Kept for the tests and the dashboard: true when a quote line is once-only work the customer already bought. Pure. */
export function alreadyBought(name: string, bought: string[]): boolean {
  const k = boughtKind(name);
  return !!k && bought.some((b) => boughtKind(b) === k);
}
/**
 * Takes the ticks for work already bought off the card, before it is priced, so the rest prices as if those were never
 * ticked (a clean ticked with guards is charged again; access is worked out on what is left). Pure.
 */
export function stripBought(card: CardData, bought: string[]): { card: CardData; had: string[] } {
  return stripKinds(card, new Set(bought.map(boughtKind).filter((k): k is string => !!k)));
}
/** The same, from the labels saved on a quote record (alreadyHad), so a later step rebuilds the very lines that were made. Pure. */
export function stripLabels(card: CardData, labels: string[]): CardData {
  return stripKinds(card, new Set(ONCE.filter((k) => labels.includes(k.label)).map((k) => k.kind))).card;
}
function stripKinds(card: CardData, kinds: Set<string>): { card: CardData; had: string[] } {
  const had: string[] = [];
  const recommendations = card.recommendations.map((r) => {
    const drop = ONCE.filter((k) => kinds.has(k.kind) && k.area === r.area && r.actions.includes(k.action));
    if (!drop.length) return r;
    had.push(...drop.map((k) => k.label));
    return { ...r, actions: r.actions.filter((a) => !drop.some((k) => k.action === a)) };
  });
  return { card: had.length ? { ...card, recommendations } : card, had };
}
/** The labels of once-only work a list of lines names, for the "check this" note. Pure. */
export function kindsNamed(names: string[]): string[] {
  return [...new Set(names.map(boughtKind).filter((k): k is string => !!k))].map((k) => ONCE.find((o) => o.kind === k)?.label ?? k);
}
/**
 * What the customer has bought lately: every line on their jobs from the last 90 days. An approved quote that is not a job
 * yet cannot say which options were picked (Jobber keeps no record of it), so its once-only lines come back as `maybe`.
 */
export async function boughtWork(env: Env, clientId: string, now = Date.now()): Promise<{ bought: string[]; maybe: { quote: string; names: string[] }[] }> {
  type L = { nodes: { name: string }[] };
  const d = await gql<{ client: { jobs: { nodes: { createdAt: string; completedAt: string | null; lineItems: L }[] }; quotes: { nodes: { quoteNumber: string; quoteStatus: string; createdAt: string; lineItems: L }[] } } | null }>(env, "dunzo",
    `query($id: EncodedId!) { client(id: $id) { jobs(first: 25) { nodes { createdAt completedAt lineItems(first: 30) { nodes { name } } } } quotes(first: 20) { nodes { quoteNumber quoteStatus createdAt lineItems(first: 30) { nodes { name } } } } } }`, { id: clientId });
  const since = now - 90 * 86400_000;
  const recent = (...at: (string | null)[]) => at.some((a) => !!a && Date.parse(a) >= since);
  const bought: string[] = [];
  for (const j of d.client?.jobs.nodes ?? []) if (recent(j.createdAt, j.completedAt)) bought.push(...j.lineItems.nodes.map((l) => l.name));
  const maybe = (d.client?.quotes.nodes ?? []).filter((q) => q.quoteStatus.toLowerCase() === "approved" && recent(q.createdAt))
    .map((q) => ({ quote: q.quoteNumber, names: q.lineItems.nodes.map((l) => l.name).filter((n) => !!boughtKind(n)) })).filter((q) => q.names.length);
  return { bought, maybe };
}

/**
 * Jobber often holds an empty lead made seconds before or after the real client (same name, phone and street). When
 * several clients fit, the one with jobs or quotes is the customer and the empty leads are ignored (owner, 2026-12-11:
 * Nadene Uys and Vijay Singh's cards made no quote because of this). Null unless exactly one has any work. Pure.
 */
export function pickReal<T extends { id: string }>(rows: (T & { work: number })[]): T | null {
  const real = rows.filter((r) => r.work > 0);
  return real.length === 1 ? real[0] : null;
}
async function realClient<T extends { id: string }>(env: Env, cands: T[]): Promise<T | null> {
  if (cands.length < 2 || cands.length > 6) return null;
  const rows = await Promise.all(cands.map(async (c) => {
    const d = await gql<{ client: { jobs: { nodes: { id: string }[] }; quotes: { nodes: { id: string }[] } } | null }>(env, "dunzo", `query($id: EncodedId!) { client(id: $id) { jobs(first: 1) { nodes { id } } quotes(first: 1) { nodes { id } } } }`, { id: c.id });
    return { ...c, work: (d.client?.jobs.nodes.length ?? 0) + (d.client?.quotes.nodes.length ?? 0) };
  }));
  return pickReal(rows);
}

/** Works out the draft quote for a card, and with create=true makes it in Jobber as a draft. */
export { personName } from "./reportcard";
import { personName } from "./reportcard";

export async function cardQuote(env: Env, id: string, create: boolean, origin: string, opts: { partial?: boolean; pick?: { clientId: string; propertyId: string }; into?: { id: string; quoteNumber: string; jobberWebUri: string } } = {}): Promise<{ plan: CardQuotePlan; quote?: { id: string; quoteNumber: string; jobberWebUri: string } }> {
  const [rc] = await sb<(ReportCard & { quote?: { id: string; quoteNumber: string } | null; shared?: boolean; share_id?: string | null })[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(id)}&limit=1`);
  if (!rc) throw new Error("Card not found");
  const problems: string[] = [];
  if (rc.quote?.id && !opts.into) problems.push(`A draft quote was already made from this card (#${rc.quote.quoteNumber}).`);
  if (rc.status !== "checked") problems.push("Mark the card as checked first, so a person has looked over what was read.");
  let priced = priceCard(rc.card, cleanFacts(rc.quote_facts ?? {}));
  // partial: quote what can be priced and leave the rest off, named in the team note (used when no person is in the loop).
  // Every line comes from the company's own Products and Services list in Jobber.
  const products = await listProducts(env, "dunzo");
  let built = productLines(priced, rc.card, products);

  // The customer: the CompanyCam job's contact, matched to an existing Jobber client by phone and name.
  const project = await ccProject(env, rc.project_id);
  const phone = normalizePhone(project.primary_contact?.phone_number ?? "");
  const fullName = personName(project.primary_contact?.name ?? rc.project_name ?? "");
  let client: CardQuotePlan["client"] = null, matches: CardQuotePlan["matches"] = [];
  const street = project.address?.street_address_1 ?? (rc.address ?? "").split(",")[0] ?? "";
  if (opts.pick) {
    // A person named the Jobber client and property, for a job the app could not match by itself.
    const d = await gql<{ client: { id: string; name: string } | null }>(env, "dunzo", `query($id: EncodedId!) { client(id: $id) { id name } }`, { id: opts.pick.clientId });
    if (d.client) client = { id: d.client.id, name: d.client.name };
    else problems.push("The Jobber client that was picked could not be found.");
  } else if (!phone) {
    // No phone on the job: search Jobber by name, and accept only one client whose name fits and who has a property at this street.
    const name = fullName;
    if (!name || !street) problems.push("The CompanyCam job has no contact phone, name or street, so the Jobber client cannot be found safely.");
    else {
      type C = { id: string; name: string; clientProperties: { nodes: { address: { street1: string } }[] } };
      const q = `query($q: String!) { clients(searchTerm: $q, first: 10) { nodes { id name clientProperties(first: 25) { nodes { address { street1 } } } } } }`;
      const last = name.split(/\s+/).slice(-1)[0] ?? "";
      const found = new Map<string, C>();
      // The street is searched too: a name the crew spelled differently from Jobber still finds its client there.
      const streetTerm = street.trim().split(/\s+/).slice(0, 3).join(" ");
      for (const term of [...new Set([name, last, streetTerm].filter((t) => t.length >= 3))]) for (const c of (await gql<{ clients: { nodes: C[] } }>(env, "dunzo", q, { q: term })).clients.nodes) found.set(c.id, c);
      const want = addressKey(street, "").split("|")[0];
      const atStreet = [...found.values()].filter((c) => c.clientProperties.nodes.some((p) => addressKey(p.address.street1, "").split("|")[0] === want));
      matches = atStreet.map((h) => ({ id: h.id, name: h.name }));
      const pick = pickClient(atStreet, name.split(/\s+/)[0] ?? "", name);
      // A household: exactly one client at this street with the same surname (a partner or family member on the account).
      const family = atStreet.filter((c) => last.length >= 3 && c.name.toLowerCase().split(/\s+/).includes(last.toLowerCase()));
      // A spelling slip: the only client at this street, same first name, surname a letter or two out (Mcarty for McCarty).
      const near = atStreet.length === 1 && nearName(atStreet[0].name, name) ? atStreet[0] : null;
      // Several clients with this name at this street: the one with jobs or quotes, not an empty duplicate lead.
      const real = pick.client || atStreet.length < 2 ? null : await realClient(env, atStreet.filter((c) => nameCompatible(c.name, name))).catch(() => null);
      const chosen = pick.client ?? real ?? (atStreet.length === 1 && family.length === 1 ? family[0] : null) ?? near;
      if (chosen) client = { id: chosen.id, name: pick.client || chosen === real ? chosen.name : chosen === near ? `${chosen.name} (same street, spelled ${name} in CompanyCam)` : `${chosen.name} (same surname and street as ${name})` };
      else problems.push(atStreet.length > 1 ? "More than one Jobber client fits this name and street: a person needs to pick." : `No Jobber client called ${name}, or with that surname, has a property at ${street}. Check the client in Jobber.`);
    }
  } else {
    const hits = (await findClientsByPhones(env, "dunzo", [phone])).get(phone) ?? [];
    matches = hits.map((h) => ({ id: h.id, name: h.name }));
    const pick = pickClient(hits, fullName.split(/\s+/)[0] ?? "", fullName);
    const real = pick.client || hits.length < 2 ? null : await realClient(env, hits.filter((h) => nameCompatible(h.name, fullName))).catch(() => null);
    if (pick.client ?? real) client = { id: (pick.client ?? real)!.id, name: (pick.client ?? real)!.name };
    else problems.push(hits.length ? "More than one Jobber client fits this phone, or the name does not match: a person needs to pick." : "No Jobber client has this phone number. Add the client in Jobber first.");
  }
  // The property: the one at the job's street address.
  let property: CardQuotePlan["property"] = null;
  if (client) {
    const d = await gql<{ client: { clientProperties: { nodes: { id: string; address: { street1: string; postalCode: string } }[] } } }>(env, "dunzo", `query($id: EncodedId!) { client(id: $id) { clientProperties(first: 25) { nodes { id address { street1 postalCode } } } } }`, { id: client.id });
    const props = d.client.clientProperties.nodes;
    const zip = project.address?.postal_code ?? "";
    const want = addressKey(street, zip).split("|")[0];
    const hit = (opts.pick ? props.find((p) => p.id === opts.pick?.propertyId) : undefined) ?? props.find((p) => addressKey(p.address.street1, p.address.postalCode).split("|")[0] === want && (!zip || p.address.postalCode.slice(0, 5) === zip.slice(0, 5))) ?? (props.length === 1 && !street ? props[0] : undefined);
    if (hit) property = { id: hit.id, street: hit.address.street1 };
    else problems.push(`The Jobber client has no property at ${street || "the job address"}. Add it in Jobber first.`);
  }
  // Work the customer has already bought is never quoted again, and anything they may have bought is flagged. Only when
  // the quote is really being made: the learning page rebuilds old drafts with create=false and needs them as they were.
  let alreadyHad: string[] = [], mayHave: string[] = [], boughtCheck: string | undefined;
  if (create && client) {
    const b = await boughtWork(env, client.id).catch((e) => { boughtCheck = (e as Error).message.slice(0, 120); return null; });
    if (b) {
      const st = stripBought(rc.card, b.bought);
      alreadyHad = st.had;
      if (st.had.length) { priced = priceCard(st.card, cleanFacts(rc.quote_facts ?? {})); built = productLines(priced, st.card, products); }
      const named = built.lines.map((l) => l.name);
      mayHave = b.maybe.flatMap((q) => kindsNamed(q.names).filter((k) => kindsNamed(named).includes(k)).map((k) => `${k} (approved quote #${q.quote})`));
    }
  }
  // Checked on the card as it is quoted, after any bought work came off.
  if (priced.needs.length && !opts.partial) problems.push("The price is not finished: " + priced.needs.join(" "));
  const lines = spreadExtras(built.lines, priced);
  if (!lines.length) problems.push(alreadyHad.length ? `Nothing left to quote: the customer already bought ${alreadyHad.join(", ")}.` : "Nothing on the card to quote.");
  // One photo per line, the best one for that part of the home. They ride in on the note and are moved to their lines a minute later.
  const linePick = pickLinePhotos(built.areas, (rc as { job_photos?: JobPhoto[] }).job_photos ?? []);
  const photos = [...new Map(linePick.filter((p): p is JobPhoto => !!p).map((p) => [p.id, p])).values()];
  const plan: CardQuotePlan = { ok: !problems.length, problems, client, matches, property, lines, total: Math.round(lines.reduce((t, l) => t + l.quantity * l.unitPrice, 0) * 100) / 100, notIncluded: priced.management, photos: photos.length, unmatched: built.unmatched, unpriced: built.unpriced, alreadyHad, mayHave, boughtCheck, needs: priced.needs };
  if (!create || !plan.ok || !client || !property) return { plan };

  const link = rc.shared && rc.share_id ? `${reportOrigin(env)}/c/${rc.share_id}` : null;
  const when = rc.card.date ? new Date(rc.card.date + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" }) : "your visit";
  // The link is added after the clean up: web addresses keep their hyphens.
  const message = quoteMessage(when, link);
  // The note on the quote is only the link to the report card (Clark, 2026-12-02). Everything else goes in the email to the team.
  const team = rc.card.fromNotes ? "Made from the crew's photos and notes. No paper report card was photographed. The customer gets a report made from the photos one hour after the job is closed, unless the paper card comes in first." : link ? `Dunzo Health Report Card: ${link}` : "Dunzo Health Report Card: the link is not ready yet.";
  const noteFiles = photos.slice(0, 10).map((p) => ({ url: p.full }));
  let made: { id: string; quoteNumber: string; jobberWebUri: string };
  let lineItems: { nodes: { id: string; sortOrder: number | null }[] } | undefined;
  if (opts.into) {
    // Rewriting a draft quote that is already in Jobber (made earlier from photo notes): same quote number, new contents.
    const E = (r: { userErrors: { message: string }[] }, what: string) => { if (r.userErrors.length) throw new Error(`Jobber did not ${what}: ` + r.userErrors.map((e) => e.message).join("; ")); };
    const cur = await gql<{ quote: { quoteStatus: string; lineItems: { nodes: { id: string }[] }; notes: { nodes: { id?: string; fileAttachments?: { nodes: { id: string }[] } }[] } } | null }>(env, "dunzo",
      `query($id: EncodedId!) { quote(id: $id) { quoteStatus lineItems(first: 60) { nodes { id } } notes(first: 5) { nodes { ... on QuoteNote { id fileAttachments(first: 20) { nodes { id } } } } } } }`, { id: opts.into.id });
    if (cur.quote?.quoteStatus !== "draft") throw new Error("The quote is no longer a draft in Jobber, so it was not changed.");
    // New lines go on before the old ones come off, so the quote is never empty.
    const add = await gql<{ quoteCreateLineItems: { createdLineItems: { id: string }[] | null; userErrors: { message: string }[] } }>(env, "dunzo",
      `mutation($q: EncodedId!, $l: [QuoteCreateLineItemAttributes!]!) { quoteCreateLineItems(quoteId: $q, lineItems: $l) { createdLineItems { id } userErrors { message } } }`, { q: opts.into.id, l: lines });
    E(add.quoteCreateLineItems, "add the new lines");
    const old = cur.quote.lineItems.nodes.map((n) => n.id);
    if (old.length) E((await gql<{ quoteDeleteLineItems: { userErrors: { message: string }[] } }>(env, "dunzo", `mutation($q: EncodedId!, $l: [EncodedId!]!) { quoteDeleteLineItems(quoteId: $q, lineItemIds: $l) { userErrors { message } } }`, { q: opts.into.id, l: old })).quoteDeleteLineItems, "take the old lines off");
    E((await gql<{ quoteEdit: { userErrors: { message: string }[] } }>(env, "dunzo", `mutation($id: EncodedId!, $a: QuoteEditAttributes!) { quoteEdit(quoteId: $id, attributes: $a) { userErrors { message } } }`, { id: opts.into.id, a: { message } })).quoteEdit, "change the message");
    const note = cur.quote.notes.nodes.find((n) => n.id);
    if (note) E((await gql<{ quoteEditNote: { userErrors: { message: string }[] } }>(env, "dunzo", `mutation($i: QuoteEditNoteInput!) { quoteEditNote(input: $i) { userErrors { message } } }`, { i: { noteId: note.id, message: team, pinned: true, attachmentsToDelete: (note.fileAttachments?.nodes ?? []).map((f) => f.id), ...(noteFiles.length ? { attachmentsToAdd: noteFiles } : {}) } })).quoteEditNote, "change the note");
    else E((await gql<{ quoteCreateNote: { userErrors: { message: string }[] } }>(env, "dunzo", `mutation($q: EncodedId!, $i: QuoteCreateNoteInput!) { quoteCreateNote(quoteId: $q, input: $i) { userErrors { message } } }`, { q: opts.into.id, i: { message: team, pinned: true, ...(noteFiles.length ? { attachments: noteFiles } : {}) } })).quoteCreateNote, "add the note");
    // Only the quote itself is carried over: the old record also says its line photos are done, which is no longer true.
    made = { id: opts.into.id, quoteNumber: opts.into.quoteNumber, jobberWebUri: opts.into.jobberWebUri };
    lineItems = { nodes: (add.quoteCreateLineItems.createdLineItems ?? []).map((n, i) => ({ id: n.id, sortOrder: i })) };
  } else {
    const q = await gql<{ quoteCreate: { quote: { id: string; quoteNumber: string; jobberWebUri: string; lineItems?: { nodes: { id: string; sortOrder: number | null }[] } } | null; userErrors: { message: string }[] } }>(env, "dunzo",
      `mutation($a: QuoteCreateAttributes!) { quoteCreate(attributes: $a) { quote { id quoteNumber jobberWebUri lineItems(first: 40) { nodes { id sortOrder } } } userErrors { message } } }`,
      { a: { clientId: client.id, propertyId: property.id, title: "Dunzo Health Report Card", message, lineItems: lines,
        notes: [{ message: team, pinned: true, ...(noteFiles.length ? { attachments: noteFiles } : {}) }] } });
    if (!q.quoteCreate.quote) throw new Error("Jobber did not make the quote: " + q.quoteCreate.userErrors.map((e) => e.message).join("; "));
    ({ lineItems, ...made } = q.quoteCreate.quote);
  }
  const ids = [...(lineItems?.nodes ?? [])].sort((x, y) => (x.sortOrder ?? 0) - (y.sortOrder ?? 0)).map((n) => n.id);
  const linePhotos = ids.length === lines.length ? linePick.map((p, i) => (p ? { lineId: ids[i], url: p.full } : null)).filter((x) => !!x) : [];
  await sb(env, "PATCH", `report_cards?id=eq.${encodeURIComponent(id)}`, { quote: { ...made, total: plan.total, at: new Date().toISOString(), clientId: client.id, clientName: client.name, linePhotos, ...(alreadyHad.length ? { alreadyHad } : {}), draft: lines.map((l) => ({ name: l.name, quantity: l.quantity, unitPrice: l.unitPrice, recommended: l.recommended })) } }, "return=minimal");
  if (linePhotos.length) await (await import("./cardauto")).queueLinePhotos(env, id).catch(() => undefined);
  return { plan, quote: made };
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

// ---------- One photo on each quote line (owner, 2026-12-03) ----------
// Jobber only takes a photo on a line once the file is in its own storage, and the one way in is a note attachment.
// So the photos ride in on the note when the quote is made, are put on their lines a minute later, and then come off the note.

/**
 * The photo for each quote line: the best photo of that line's part of the home (ones a person or the app chose first), or
 * failing that one of the part beside it. A line with no fitting photo gets none. A photo is not used twice while a fresh one
 * will do. Photos the app could not place on the home at all are left out, so the paper card never lands on a line. Pure.
 */
export function pickLinePhotos(areas: (string | null)[], photos: JobPhoto[]): (JobPhoto | null)[] {
  const rank = (p: JobPhoto) => (p.chosen ? 1000 : 0) + (p.kind === "problem" ? 300 : p.kind === "before" ? 200 : p.kind === "work" ? 100 : p.kind === "after" ? 50 : 0) + (p.quality ?? 0);
  const ok = photos.filter((p) => p.full && p.area !== "none").sort((x, y) => rank(y) - rank(x));
  const used = new Set<string>();
  const take = (pool: JobPhoto[]) => pool.find((p) => !used.has(p.id));
  // A line only ever gets a photo of its own part of the home, or of the part right beside it (gutters and downspouts).
  // With neither, the line has no photo: a roof moss photo on a downspout line is worse than none (owner, 2026-12-03).
  const NEXT_TO: Record<string, string> = { downspouts: "gutters", gutters: "downspouts" };
  return areas.map((a) => {
    if (!a) return null;
    const mine = ok.filter((p) => p.area === a);
    const beside = ok.filter((p) => p.area === NEXT_TO[a]);
    const pick = take(mine) ?? mine[0] ?? take(beside) ?? beside[0] ?? null;
    if (pick) used.add(pick.id);
    return pick;
  });
}

/** Which note file is which photo. Jobber names an attached file after the last part of the address it was fetched from. Pure. */
export function fileForUrl<T extends { fileName: string }>(files: T[], url: string): T | undefined {
  const last = (() => { try { return decodeURIComponent(new URL(url).pathname.split("/").pop() ?? ""); } catch { return ""; } })();
  const stem = (x: string) => x.replace(/\.[a-z0-9]+$/i, "");
  return last ? files.find((f) => f.fileName === last) ?? files.find((f) => stem(f.fileName) === stem(last)) : undefined;
}

type QuoteRec = { id: string; quoteNumber: string; linePhotos?: { lineId: string; url: string }[]; linePhotosDone?: string };
/**
 * Puts each waiting photo on its quote line, then takes the photos off the note so the note is just the link.
 * Returns "waiting" while Jobber is still fetching the files.
 */
export async function finishLinePhotos(env: Env, cardId: string): Promise<{ state: "done" | "waiting" | "nothing"; detail: string }> {
  const [rc] = await sb<{ quote?: QuoteRec | null }[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(cardId)}&select=quote&limit=1`);
  const rec = rc?.quote;
  if (!rec?.id || !rec.linePhotos?.length || rec.linePhotosDone) return { state: "nothing", detail: "no line photos waiting" };
  type F = { id: string; fileName: string; contentType: string; fileSize: number; url: string };
  const q = await gql<{ quote: { notes: { nodes: { id?: string; fileAttachments?: { nodes: F[] } }[] } } | null }>(env, "dunzo", `query($id: EncodedId!) { quote(id: $id) { notes(first: 5) { nodes { ... on QuoteNote { id fileAttachments(first: 20) { nodes { id fileName contentType fileSize url } } } } } } }`, { id: rec.id });
  const notes = (q.quote?.notes.nodes ?? []).filter((n) => n.id && n.fileAttachments?.nodes.length);
  const files = notes.flatMap((n) => n.fileAttachments!.nodes);
  const pairs = rec.linePhotos.map((lp) => ({ lp, f: fileForUrl(files, lp.url) }));
  if (pairs.some((x) => !x.f?.url || !x.f.fileSize)) return { state: "waiting", detail: `${pairs.filter((x) => x.f).length} of ${pairs.length} photos are in Jobber so far` };
  const items = pairs.map(({ lp, f }) => ({ lineItemId: lp.lineId, image: { fileName: "photo." + (f!.contentType.split("/")[1] || "jpeg"), contentType: f!.contentType, fileSize: f!.fileSize, fileableType: "QuoteLineItem", s3Key: new URL(f!.url).pathname.slice(1) } }));
  const r = await gql<{ quoteEditLineItems: { userErrors: { message: string }[] } }>(env, "dunzo", `mutation($q: EncodedId!, $l: [QuoteEditLineItemAttributes!]!) { quoteEditLineItems(quoteId: $q, lineItems: $l) { userErrors { message } } }`, { q: rec.id, l: items });
  if (r.quoteEditLineItems.userErrors.length) throw new Error("Jobber did not take the line photos: " + r.quoteEditLineItems.userErrors.map((e) => e.message).join("; "));
  // The note keeps only the link.
  let tidy = "the note still holds the photos";
  if ((env as unknown as Record<string, string | undefined>).CARD_NOTE_PHOTOS !== "keep") {
    for (const n of notes) await gql(env, "dunzo", `mutation($i: QuoteEditNoteInput!) { quoteEditNote(input: $i) { userErrors { message } } }`, { i: { noteId: n.id, attachmentsToDelete: n.fileAttachments!.nodes.map((f) => f.id) } }).catch(() => undefined);
    tidy = "photos taken off the note";
  }
  await sb(env, "PATCH", `report_cards?id=eq.${encodeURIComponent(cardId)}`, { quote: { ...rec, linePhotosDone: new Date().toISOString() } }, "return=minimal");
  return { state: "done", detail: `${items.length} line photo${items.length === 1 ? "" : "s"} set on quote ${rec.quoteNumber}, ${tidy}` };
}

/**
 * For a quote that was made before its job photos were sorted: picks a photo for each line now and sends them the usual way
 * (on to the note first, then moved to the lines a minute later by finishLinePhotos).
 */
export async function addLinePhotos(env: Env, cardId: string): Promise<{ added: number; detail: string }> {
  const [rc] = await sb<(ReportCard & { quote?: QuoteRec | null })[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(cardId)}&limit=1`);
  if (!rc?.quote?.id) throw new Error("No quote on this card yet");
  if (rc.quote.linePhotos?.length) return { added: 0, detail: "this quote already has its line photos" };
  // Work the customer already had was taken off the card before the quote was made, so it is taken off here too and the
  // photos still line up with the lines.
  const card = stripLabels(rc.card, (rc.quote as { alreadyHad?: string[] }).alreadyHad ?? []);
  const built = productLines(priceCard(card, cleanFacts(rc.quote_facts ?? {})), card, await listProducts(env, "dunzo"));
  const q = await gql<{ quote: { lineItems: { nodes: { id: string; sortOrder: number | null }[] }; notes: { nodes: { id?: string }[] } } | null }>(env, "dunzo", `query($id: EncodedId!) { quote(id: $id) { lineItems(first: 40) { nodes { id sortOrder } } notes(first: 5) { nodes { ... on QuoteNote { id } } } } }`, { id: rc.quote.id });
  const ids = [...(q.quote?.lineItems.nodes ?? [])].sort((x, y) => (x.sortOrder ?? 0) - (y.sortOrder ?? 0)).map((n) => n.id);
  if (ids.length !== built.lines.length) throw new Error(`The quote has ${ids.length} lines and the card now makes ${built.lines.length}, so the photos cannot be matched to lines`);
  const noteId = q.quote?.notes.nodes.find((n) => n.id)?.id;
  if (!noteId) throw new Error("The quote has no note to carry the photos in");
  const pick = pickLinePhotos(built.areas, (rc as { job_photos?: JobPhoto[] }).job_photos ?? []);
  const linePhotos = pick.map((x, i) => (x ? { lineId: ids[i], url: x.full } : null)).filter((x): x is { lineId: string; url: string } => !!x);
  if (!linePhotos.length) return { added: 0, detail: "no job photos to use" };
  const urls = [...new Set(linePhotos.map((x) => x.url))].slice(0, 10);
  const e = await gql<{ quoteEditNote: { userErrors: { message: string }[] } }>(env, "dunzo", `mutation($i: QuoteEditNoteInput!) { quoteEditNote(input: $i) { userErrors { message } } }`, { i: { noteId, attachmentsToAdd: urls.map((url) => ({ url })) } });
  if (e.quoteEditNote.userErrors.length) throw new Error("Jobber did not take the photos: " + e.quoteEditNote.userErrors.map((x) => x.message).join("; "));
  const { linePhotosDone: _done, ...rest } = rc.quote;
  await sb(env, "PATCH", `report_cards?id=eq.${encodeURIComponent(cardId)}`, { quote: { ...rest, linePhotos } }, "return=minimal");
  await (await import("./cardauto")).queueLinePhotos(env, cardId);
  return { added: linePhotos.length, detail: `${linePhotos.length} photos sent to quote ${rc.quote.quoteNumber}; they go on the lines within a few minutes` };
}

/** Two full names that are the same person bar a spelling slip: same first name, surnames at most two letters apart. Pure. */
export function nearName(a: string, b: string): boolean {
  const w = (x: string) => x.toLowerCase().replace(/[^a-z\s]/g, "").split(/\s+/).filter(Boolean);
  const x = w(a), y = w(b);
  if (x.length < 2 || y.length < 2 || x[0] !== y[0]) return false;
  const s = x[x.length - 1], t = y[y.length - 1];
  if (s.length < 4 || t.length < 4 || Math.abs(s.length - t.length) > 2) return false;
  let row = Array.from({ length: t.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s.length; i++) { const next = [i]; for (let j = 1; j <= t.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1)); row = next; }
  return row[t.length] <= 2;
}
