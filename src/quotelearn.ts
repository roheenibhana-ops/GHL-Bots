import { sb } from "./db";
import type { Env } from "./types";

/**
 * Learning from what happens to a draft quote after the app makes it.
 * The app writes down the lines it drafted. Later it reads the same quote back from Jobber, once a person has edited and
 * sent it, and notes every difference: a price changed, a line added or taken off, a line ticked as recommended, and,
 * once the customer approves, which lines they bought. It only reads. Nothing here changes a quote or a price.
 */
export interface QLine { name: string; quantity: number; unitPrice: number; recommended?: boolean | null; optional?: boolean; totalPrice?: number }
export interface Change { kind: "price" | "quantity" | "added" | "removed" | "ticked"; line: string; from?: number; to?: number }
export interface Learned { status: string; checkedAt: number; sentTotal?: number; changes?: Change[]; bought?: string[] | null; lines?: string[]; final?: boolean; job?: string; quoteNumber?: string }

const key = (s: string) => s.trim().toLowerCase();
const cents = (n: number) => Math.round(n * 100);

/** Every difference between the lines the app drafted and the lines now on the quote. Pure. */
export function compareQuote(draft: QLine[], sent: QLine[]): Change[] {
  const out: Change[] = [];
  const left = [...sent];
  for (const d of draft) {
    const i = left.findIndex((s) => key(s.name) === key(d.name));
    if (i < 0) { out.push({ kind: "removed", line: d.name, from: d.unitPrice }); continue; }
    const [s] = left.splice(i, 1);
    if (cents(s.unitPrice) !== cents(d.unitPrice)) out.push({ kind: "price", line: d.name, from: d.unitPrice, to: s.unitPrice });
    if (s.quantity !== d.quantity) out.push({ kind: "quantity", line: d.name, from: d.quantity, to: s.quantity });
    if (s.recommended && !d.recommended) out.push({ kind: "ticked", line: d.name });
  }
  for (const s of left) {
    out.push({ kind: "added", line: s.name, to: s.unitPrice });
    if (s.recommended) out.push({ kind: "ticked", line: s.name });
  }
  return out;
}

/**
 * Which lines the customer bought on an approved quote. Jobber does not say, so it is worked out from the subtotal:
 * lines that are not optional always count, and the optional ones are tried in every combination. Null when no
 * combination, or more than one, adds up. Pure.
 */
export function boughtLines(sent: QLine[], subtotal: number): string[] | null {
  const price = (l: QLine) => cents(l.totalPrice ?? l.quantity * l.unitPrice);
  const fixed = sent.filter((l) => l.optional === false);
  const opt = sent.filter((l) => l.optional !== false).slice(0, 16);
  const want = cents(subtotal) - fixed.reduce((t, l) => t + price(l), 0);
  let found: QLine[] | null = null;
  for (let mask = 0; mask < 1 << opt.length; mask++) {
    const pick = opt.filter((_, i) => mask & (1 << i));
    if (pick.reduce((t, l) => t + price(l), 0) !== want) continue;
    // A $0 line fits any combination, so it is never counted as bought.
    if (pick.some((l) => price(l) === 0)) continue;
    if (found) return null;
    found = pick;
  }
  return found ? [...fixed, ...found].map((l) => l.name) : null;
}

type Store = { id: number | null; cards: Record<string, Learned> };
async function getStore(env: Env): Promise<Store> {
  const rows = await sb<{ id: number; body: { cards?: Record<string, Learned> } }[]>(env, "GET", "library?kind=eq.quotelearn&select=id,body&order=id.desc&limit=1");
  return rows[0] ? { id: rows[0].id, cards: rows[0].body.cards ?? {} } : { id: null, cards: {} };
}
async function putStore(env: Env, s: Store): Promise<void> {
  if (s.id) await sb(env, "PATCH", `library?id=eq.${s.id}`, { body: { cards: s.cards } }, "return=minimal");
  else await sb(env, "POST", "library", { company: "all", kind: "quotelearn", body: { cards: s.cards } }, "return=minimal");
}

const EVERY = 3 * 3600_000; // how often an open quote is looked at again
const FOR = 30 * 86400_000; // and for how long
const DONE = ["approved", "converted", "archived"];

/** Which card to look at next: the one checked longest ago among quotes that are still open. Pure. */
export function nextToLearn(cards: { id: string; quote?: { at?: string } | null }[], learned: Record<string, Learned>, now: number): string | null {
  const due = cards.filter((c) => c.quote?.at && now - Date.parse(c.quote.at) < FOR && !learned[c.id]?.final && now - (learned[c.id]?.checkedAt ?? 0) > EVERY);
  due.sort((a, b) => (learned[a.id]?.checkedAt ?? 0) - (learned[b.id]?.checkedAt ?? 0));
  return due[0]?.id ?? null;
}

/** Looks at one quote. Reads Jobber, writes down what changed. Returns null when no quote is due a look. */
export async function learnNext(env: Env, only?: string, now = Date.now()): Promise<Record<string, unknown> | null> {
  const cards = await sb<{ id: string; project_name: string | null; quote: { id: string; quoteNumber: string; at?: string; draft?: QLine[] } | null }[]>(env, "GET", "report_cards?quote=not.is.null&select=id,project_name,quote&order=updated_at.desc&limit=80");
  const store = await getStore(env);
  const id = only ?? nextToLearn(cards, store.cards, now);
  const rc = cards.find((c) => c.id === id);
  if (!rc?.quote) return null;
  let draft = rc.quote.draft;
  if (!draft) {
    // A quote made before drafts were written down: work the draft out again from the card, and keep it.
    const { cardQuote } = await import("./cardquote");
    draft = (await cardQuote(env, rc.id, false, "", { partial: true })).plan.lines.map((l) => ({ name: l.name, quantity: l.quantity, unitPrice: l.unitPrice, recommended: l.recommended }));
    await sb(env, "PATCH", `report_cards?id=eq.${encodeURIComponent(rc.id)}`, { quote: { ...rc.quote, draft } }, "return=minimal");
  }
  const { gql } = await import("./jobber");
  const q = (await gql<{ quote: { quoteStatus: string; amounts: { subtotal: number; total: number }; lineItems: { nodes: QLine[] } } | null }>(env, "dunzo",
    `query($id: EncodedId!) { quote(id: $id) { quoteStatus amounts { subtotal total } lineItems(first: 40) { nodes { name quantity unitPrice totalPrice optional recommended } } } }`, { id: rc.quote.id })).quote;
  const base = { checkedAt: now, job: rc.project_name ?? "", quoteNumber: rc.quote.quoteNumber };
  let l: Learned;
  if (!q) l = { ...base, status: "gone", final: true };
  else if (q.quoteStatus === "draft") l = { ...base, status: "draft" }; // still being edited: nothing to learn yet
  else {
    const sent = q.lineItems.nodes;
    const won = q.quoteStatus === "approved" || q.quoteStatus === "converted";
    l = { ...base, status: q.quoteStatus, sentTotal: q.amounts.total, changes: compareQuote(draft, sent), lines: sent.map((s) => s.name), bought: won ? boughtLines(sent, q.amounts.subtotal) : undefined, final: DONE.includes(q.quoteStatus) };
  }
  await putStore(env, { id: store.id, cards: { ...store.cards, [rc.id]: l } });
  return { card: rc.id, ...l };
}

export interface LineLesson { line: string; sent: number; prices: { from: number; to: number }[]; added: number[]; removed: number; ticked: number; bought: number; boughtWhenTicked: number }
/** Adds the notes on every quote into one table by line: what a person keeps changing, and what customers buy. Pure. */
export function lessons(all: Learned[]): LineLesson[] {
  const by = new Map<string, LineLesson>();
  const at = (name: string) => { const k = key(name); if (!by.has(k)) by.set(k, { line: name, sent: 0, prices: [], added: [], removed: 0, ticked: 0, bought: 0, boughtWhenTicked: 0 }); return by.get(k)!; };
  for (const l of all) {
    if (!l.changes) continue;
    for (const n of l.lines ?? []) at(n).sent++;
    const ticked = new Set(l.changes.filter((c) => c.kind === "ticked").map((c) => key(c.line)));
    for (const c of l.changes) {
      const x = at(c.line);
      if (c.kind === "price") x.prices.push({ from: c.from ?? 0, to: c.to ?? 0 });
      if (c.kind === "added") x.added.push(c.to ?? 0);
      if (c.kind === "removed") x.removed++;
      if (c.kind === "ticked") x.ticked++;
    }
    for (const n of l.bought ?? []) { const x = at(n); x.bought++; if (ticked.has(key(n))) x.boughtWhenTicked++; }
  }
  return [...by.values()].sort((a, b) => b.sent - a.sent);
}

/** Everything learned so far, for the dashboard and for whoever tunes the price book. */
export async function learnSummary(env: Env): Promise<{ quotes: Learned[]; lines: LineLesson[] }> {
  const all = Object.values((await getStore(env)).cards).sort((a, b) => b.checkedAt - a.checkedAt);
  return { quotes: all, lines: lessons(all) };
}
