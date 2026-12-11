import type { CardData } from "./reportcard";

/**
 * Dunzo Gutters price book (Internal Price Book 2026 Revised, version 2026.1, effective September 2026).
 * Selling prices only: the internal cost and margin section is deliberately left out.
 * Prices are worked out here in code from the card and a few facts a person fills in. No model ever sets a price.
 */
export const PRICE_BOOK = {
  version: "2026.1",
  gutter5: 15, gutter7: 18, installMin: 750, removalPerLf: 1.5,
  downspout: { "2x3": { 1: 199, 2: 229 }, "3x4": { 1: 219, 2: 269 } } as Record<string, Record<1 | 2, number>>,
  downspoutStandaloneMin: 250,
  leafBlaster: { 1: 13, 2: 16 } as Record<1 | 2, number>,
  lockOn: { 1: 12, 2: 14 } as Record<1 | 2, number>,
  guardMin: 750,
  cleaning: { 1: 0.14, 2: 0.16 } as Record<1 | 2, number>,
  cleaningMin: 249,
  repairFirstHour: 300, repairExtraHour: 250, seamReseal: 200,
  fasciaPerLf: 16,
  roofTreatment: { 1: 0.4, 2: 0.5 } as Record<1 | 2, number>,
  mossWalkable: 0.5, mossNonWalkable: 0.75, roofMin: 500,
  solarPerPanel: 12, solarStandaloneMin: 200,
  filter: 60, splashGuard: 75,
  /** Thorough hand clean, on top of the standard clean (owner, 2026-12-11: "about $200 more"). An option, never in the standard price. */
  thoroughClean: 200, extension: 150,
  complexAccess: 0.3, recurring: 0.1,
};

/** What a person fills in, because the card does not say. */
export interface QuoteFacts {
  stories?: 1 | 2 | null;
  homeSqft?: number | null;
  roofSqft?: number | null;
  walkable?: boolean | null;
  complexAccess?: boolean;
  recurring?: boolean;
  extraTravelHours?: number | null;
}

export interface QuoteLine { group: string; item: string; qty: number; unit: string; rate: number; amount: number; note?: string; optional?: boolean }
export interface QuoteGroup { group: string; lines: QuoteLine[]; subtotal: number; minimumApplied?: string; later?: boolean }
export interface PricedCard { groups: QuoteGroup[]; total: number; needs: string[]; management: string[]; notes: string[] }

const money = (n: number) => Math.round(n * 100) / 100;
const PB = PRICE_BOOK;

function firstNumber(re: RegExp, text: string | null | undefined): number | null {
  const m = re.exec(text ?? "");
  return m ? Number(m[1]) : null;
}

/** Prices one card from the price book. Pure. */
export function priceCard(card: CardData, f: QuoteFacts): PricedCard {
  const st = f.stories === 1 || f.stories === 2 ? f.stories : null;
  const s = st ?? 1;
  const needs = new Set<string>(), management: string[] = [], notes: string[] = [];
  if (!st) needs.add("How many stories the house is (prices below assume 1 story until set).");
  const groups: QuoteGroup[] = [];
  const rec = (area: string) => card.recommendations.find((r) => r.area === area);
  const gut = rec("Gutters"), dsp = rec("Downspouts"), roof = rec("Roof Cleaning"), fas = rec("Wood Fascia"), sol = rec("Solar Panels"), pw = rec("Pressure Washing");
  const has = (r: typeof gut, a: string) => !!r?.actions.includes(a);
  const add = (g: QuoteGroup) => { if (g.lines.length) { g.subtotal = money(g.lines.reduce((t, l) => t + l.amount, 0)); groups.push(g); } };
  const otherServices = [gut, dsp, roof, fas, pw].some((r) => r && r.actions.length);

  // Gutters: guards include normal cleaning, so cleaning is only charged when there are no guards.
  if (gut) {
    const ft = gut.feet ?? null;
    if (has(gut, "Replace")) {
      const seven = /7\s*(\"|in|inch)/i.test(gut.why ?? "");
      const g: QuoteGroup = { group: "New seamless gutters", lines: [], subtotal: 0 };
      if (!ft) needs.add("Gutter length in feet for the new gutters.");
      else g.lines.push({ group: g.group, item: `${seven ? "7" : "5"}" seamless aluminum gutter, removal and cleanup included`, qty: ft, unit: "LF", rate: seven ? PB.gutter7 : PB.gutter5, amount: ft * (seven ? PB.gutter7 : PB.gutter5) });
      add(g);
      if (g.lines.length && g.subtotal < PB.installMin) { g.lines.push({ group: g.group, item: "Installation minimum", qty: 1, unit: "", rate: PB.installMin - g.subtotal, amount: money(PB.installMin - g.subtotal) }); g.subtotal = PB.installMin; g.minimumApplied = `$${PB.installMin} installation minimum`; }
    }
    if (has(gut, "Guards")) {
      const lockOn = /lock\s*on/i.test(gut.why ?? "");
      const rate = (lockOn ? PB.lockOn : PB.leafBlaster)[s];
      const g: QuoteGroup = { group: "Gutter guards", lines: [], subtotal: 0 };
      if (!ft) needs.add("Gutter length in feet for the guards.");
      else g.lines.push({ group: g.group, item: `${lockOn ? "Lock On Guard" : "LeafBlaster Pro Micro Mesh"}, ${s} story, normal cleaning and prep included`, qty: ft, unit: "LF", rate, amount: ft * rate });
      add(g);
      if (g.lines.length && g.subtotal < PB.guardMin) { g.lines.push({ group: g.group, item: "Guard project minimum", qty: 1, unit: "", rate: money(PB.guardMin - g.subtotal), amount: money(PB.guardMin - g.subtotal) }); g.subtotal = PB.guardMin; g.minimumApplied = `$${PB.guardMin} guard minimum`; }
    }
    if (has(gut, "Clean") && !has(gut, "Guards")) {
      const g: QuoteGroup = { group: "Gutter cleaning", lines: [], subtotal: 0 };
      if (!f.homeSqft) needs.add("Home square footage for gutter cleaning.");
      const calc = f.homeSqft ? f.homeSqft * PB.cleaning[s] : 0;
      const amount = Math.max(calc, PB.cleaningMin);
      g.lines.push({ group: g.group, item: `Gutter cleaning, ${s} story`, qty: f.homeSqft ?? 1, unit: f.homeSqft ? "sq ft" : "", rate: f.homeSqft ? PB.cleaning[s] : PB.cleaningMin, amount: money(f.homeSqft ? calc : PB.cleaningMin) });
      add(g);
      if (amount > calc && f.homeSqft) { g.lines.push({ group: g.group, item: "Cleaning minimum", qty: 1, unit: "", rate: money(PB.cleaningMin - calc), amount: money(PB.cleaningMin - calc) }); g.subtotal = PB.cleaningMin; g.minimumApplied = `$${PB.cleaningMin} cleaning minimum`; }
      if (!f.homeSqft) g.minimumApplied = `$${PB.cleaningMin} minimum shown until the square footage is set`;
    }
    if (has(gut, "Clean") && has(gut, "Guards")) notes.push("Gutter cleaning is included with the guards, so it is not charged separately.");
    if (has(gut, "Repair")) { const g: QuoteGroup = { group: "Gutter repair", lines: [{ group: "Gutter repair", item: "Repair or tune up, includes the first crew hour", qty: 1, unit: "", rate: PB.repairFirstHour, amount: PB.repairFirstHour }], subtotal: 0 }; add(g); notes.push("Repairs beyond the first hour are $250 per crew hour. Over 3 hours, make it a fixed price quote."); }
  }

  // Downspouts: filters, new downspouts, replacements.
  if (dsp) {
    const g: QuoteGroup = { group: "Downspouts", lines: [], subtotal: 0 };
    const size = /3\s*x\s*4/i.test(dsp.why ?? "") ? "3x4" : "2x3";
    const addNew = has(dsp, "Add new") ? firstNumber(/add\s*(\d+)/i, dsp.why) ?? (has(dsp, "Filters") ? null : dsp.count ?? null) : null;
    const filters = has(dsp, "Filters") ? firstNumber(/(\d+)\s*filters?/i, dsp.why) ?? dsp.count ?? null : null;
    const replace = has(dsp, "Replace") ? firstNumber(/replace\s*(\d+)/i, dsp.why) ?? dsp.count ?? null : null;
    if (has(dsp, "Replace") && has(dsp, "Filters") && !/replace\s*\d|\d+\s*filters?/i.test(dsp.why ?? "")) notes.push(`The card gives one number (${dsp.count ?? "none"}) for both replacements and filters. Check it.`);
    const unit = PB.downspout[size][s];
    if (has(dsp, "Add new")) {
      // Ticked with no number: one is quoted, so the work is on the draft, and the team is told to check it (owner, 2026-12-04).
      const n = addNew || 1;
      g.lines.push({ group: g.group, item: `New ${size} aluminum downspout, ${s} story`, qty: n, unit: "each", rate: unit, amount: n * unit });
      if (!addNew) notes.push("The card does not say how many new downspouts, so one is quoted. Check it.");
    }
    if (has(dsp, "Replace")) { if (replace) g.lines.push({ group: g.group, item: `Replace ${size} aluminum downspout, ${s} story`, qty: replace, unit: "each", rate: unit, amount: replace * unit }); else needs.add("How many downspouts to replace (the card gives one number for filters and replacements)."); }
    if (has(dsp, "Filters")) {
      if (filters) { const free = Math.floor(filters / 11); g.lines.push({ group: g.group, item: "Clog Hog downspout filter" + (free ? `, ${free} free (buy 10 get 1 free)` : ""), qty: filters, unit: "each", rate: PB.filter, amount: (filters - free) * PB.filter }); }
      else needs.add("How many downspout filters.");
    }
    if (has(dsp, "Repair")) g.lines.push({ group: g.group, item: "Downspout repair, includes the first crew hour", qty: 1, unit: "", rate: PB.repairFirstHour, amount: PB.repairFirstHour });
    add(g);
    const installs = g.lines.filter((l) => /downspout,/.test(l.item)).reduce((t, l) => t + l.amount, 0);
    if (installs > 0 && installs < PB.downspoutStandaloneMin && !has(gut, "Replace")) { g.lines.push({ group: g.group, item: "Standalone downspout minimum", qty: 1, unit: "", rate: money(PB.downspoutStandaloneMin - installs), amount: money(PB.downspoutStandaloneMin - installs) }); g.subtotal = money(g.subtotal + PB.downspoutStandaloneMin - installs); g.minimumApplied = `$${PB.downspoutStandaloneMin} downspout minimum`; }
  }

  // Roof: moss removal when the card mentions moss, otherwise treatment. Half roof is half the area.
  if (roof && roof.actions.length) {
    const g: QuoteGroup = { group: "Roof care", lines: [], subtotal: 0, later: /next\s*year|later/i.test(roof.why ?? "") };
    const moss = /moss|scrub/i.test(roof.why ?? "");
    const walk = f.walkable ?? (st === 1 ? true : st === 2 ? false : null);
    const rate = moss ? (walk === false ? PB.mossNonWalkable : PB.mossWalkable) : PB.roofTreatment[s];
    const share = has(roof, "Half roof") ? 0.5 : 1;
    if (has(roof, "Spot treatment")) { g.lines.push({ group: g.group, item: "Roof spot treatment", qty: 1, unit: "", rate: PB.roofMin, amount: PB.roofMin, note: "Partial roof work is charged the $500 roof minimum." }); }
    else {
      if (!f.roofSqft) needs.add("Roof square footage for roof care.");
      const area = f.roofSqft ? Math.round(f.roofSqft * share) : 0;
      const calc = area * rate;
      g.lines.push({ group: g.group, item: `${moss ? "Moss removal and treatment" : "Roof treatment"}, ${has(roof, "Half roof") ? "half roof" : "full roof"}${moss ? (walk === false ? ", non walkable" : ", walkable") : `, ${s} story`}${moss ? ", includes gutter and downspout cleaning" : ""}`, qty: area || 1, unit: area ? "sq ft" : "", rate: area ? rate : PB.roofMin, amount: money(area ? calc : PB.roofMin) });
      if (area && calc < PB.roofMin) { g.lines.push({ group: g.group, item: "Roof minimum", qty: 1, unit: "", rate: money(PB.roofMin - calc), amount: money(PB.roofMin - calc) }); g.minimumApplied = `$${PB.roofMin} roof minimum`; }
      if (!area) g.minimumApplied = `$${PB.roofMin} minimum shown until the roof size is set`;
      if (moss && f.walkable == null) notes.push(`Roof taken as ${walk === false ? "non walkable" : "walkable"} from the number of stories. Change it if that is wrong.`);
      if (moss && has(gut, "Clean")) notes.push("Moss removal already includes gutter cleaning, so the customer should not pay for both.");
    }
    add(g);
  }

  if (fas && fas.actions.length) { needs.add("Wood fascia length in feet (the card has no feet line for fascia)."); notes.push("Wood fascia is $16 per foot, paint not included."); }

  // Solar: $12 a panel; the $200 minimum only when solar is the only service.
  if (sol && sol.actions.includes("Clean")) {
    const g: QuoteGroup = { group: "Solar panels", lines: [], subtotal: 0 };
    const n = sol.count ?? firstNumber(/(\d+)/, sol.why);
    if (!n) needs.add("How many solar panels.");
    const calc = (n ?? 0) * PB.solarPerPanel;
    g.lines.push({ group: g.group, item: "Solar panel cleaning", qty: n ?? 1, unit: n ? "panel" : "", rate: n ? PB.solarPerPanel : PB.solarStandaloneMin, amount: n ? calc : PB.solarStandaloneMin });
    add(g);
    if (!otherServices && n && calc < PB.solarStandaloneMin) { g.lines.push({ group: g.group, item: "Solar only minimum", qty: 1, unit: "", rate: PB.solarStandaloneMin - calc, amount: PB.solarStandaloneMin - calc }); g.subtotal = PB.solarStandaloneMin; g.minimumApplied = `$${PB.solarStandaloneMin} solar only minimum`; }
  }
  if (sol?.actions.includes("Remove nests")) management.push("Solar nest removal is not in the price book.");
  if (pw && pw.actions.length) management.push(`Pressure washing (${pw.actions.join(", ").toLowerCase()}) is not in the price book.`);

  // Recurring plan: 10% off maintenance (cleaning, roof, solar), never installs or guards. Minimums still apply.
  if (f.recurring) for (const g of groups) if (["Gutter cleaning", "Roof care", "Solar panels"].includes(g.group)) {
    const off = money(g.subtotal * PB.recurring);
    const min = g.group === "Gutter cleaning" ? PB.cleaningMin : g.group === "Roof care" ? PB.roofMin : 0;
    const keep = Math.max(g.subtotal - off, min);
    if (keep < g.subtotal) { g.lines.push({ group: g.group, item: "Maintenance plan, 10% off", qty: 1, unit: "", rate: money(keep - g.subtotal), amount: money(keep - g.subtotal) }); g.subtotal = money(keep); }
  }
  let total = money(groups.reduce((t, g) => t + g.subtotal, 0));
  if (f.complexAccess && total) {
    groups.push({ group: "Access", lines: [{ group: "Access", item: "Complex access, 30%", qty: 1, unit: "", rate: money(total * PB.complexAccess), amount: money(total * PB.complexAccess) }], subtotal: money(total * PB.complexAccess) });
    total = money(total * (1 + PB.complexAccess));
  }
  if (f.extraTravelHours && f.extraTravelHours > 0) {
    const t = money(f.extraTravelHours * 100 * 2);
    groups.push({ group: "Travel", lines: [{ group: "Travel", item: `Extra travel, ${f.extraTravelHours} hour each way, built into the price`, qty: 1, unit: "", rate: t, amount: t }], subtotal: t });
    total = money(total + t);
  }
  return { groups, total, needs: [...needs], management, notes };
}
