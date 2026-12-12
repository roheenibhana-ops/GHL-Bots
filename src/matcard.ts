// The crew's card for a Dunzo job (Rivet; owner via Roheeni, 2026-12-11). A read only, good looking summary in the style
// of the customer report card, not a form (owner: "I don't want drama for tradies ... don't make it an ugly form. Do it
// like the report card"). What to bring comes first in big type, then the house, the notes for the crew and a short list
// of what is still to check on site. Nothing to fill in: if the crew needs to add something they type or dictate a note
// on the job in Jobber, or snap a photo of a piece of paper or the house onto a note, and the next check updates the card
// (see materials.ts, team notes). Team only: served at /m/<job number>/<key> with an HMAC key, never linked to customers.
import type { Checklist, F, MatRec, Src } from "./materials";
import { simChecks, spreadWords, withSimilar, simOf } from "./similar";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const TZ = "America/Los_Angeles";
const when = (iso: string | null | undefined) => {
  const t = Date.parse(iso ?? "");
  if (!Number.isFinite(t)) return "";
  return new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(t)) + " PT";
};
/** "Dec 12", Pacific. */
const md = (iso: string | null | undefined) => { const t = Date.parse(iso ?? ""); return Number.isFinite(t) ? new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric" }).format(new Date(t)) : ""; };
const dayOf = (d: string) => { const t = Date.parse(`${d}T12:00:00Z`); return Number.isFinite(t) ? new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(new Date(t)) : d; };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The words of the small tag after a value, or "" for none: only where it matters (a photo read, an estimate, the
 * owner's default, a team note, a phone call). Clark's own words, the quote and his form carry none. Pure. */
export function tagWords(f: Pick<F<unknown>, "src" | "by" | "at" | "n">): string {
  if (f.src === "photo") return "from photo, check";
  if (f.src === "similar") return `similar jobs${f.n ? ` (${f.n})` : ""}, check`;
  if (f.src === "estimate") return "estimate";
  if (f.src === "default") return "default";
  if (f.src === "team") { const d = md(f.at); return `from ${f.by ? `${f.by}'s note` : "a team note"}${d ? `, ${d}` : ""}`; }
  if (f.src === "call") { const d = md(f.at && /^\d{4}-\d{2}-\d{2}$/.test(f.at) ? `${f.at}T20:00:00Z` : f.at); return `from a call${d ? `, ${d}` : ""}`; }
  return "";
}
/** The small tag after a value, as HTML. Pure. */
export function srcTag(s: Src | Pick<F<unknown>, "src" | "by" | "at" | "n" | "lo" | "hi">): string {
  const f: Pick<F<unknown>, "src" | "by" | "at" | "n" | "lo" | "hi"> = typeof s === "string" ? { src: s } : s;
  const t = tagWords(f);
  // A similar jobs value carries their spread on hover ("4 to 6").
  const title = f.src === "similar" && spreadWords(f.lo, f.hi) ? ` title="${esc(`Similar finished jobs had ${spreadWords(f.lo, f.hi)}`)}"` : "";
  return t ? ` <span class="tag t-${f.src}"${title}>${esc(t)}</span>` : "";
}

/** Gutter feet as Clark writes them: measured plus 20 ("40 + 20"); the supplier knows the 20. Pure. */
export const lfText = (f: F<number>) => (f.v === null ? "" : `${f.src === "estimate" || f.src === "similar" ? "approx " : ""}${f.v} + 20`);

const known = <T>(f: F<T> | undefined): f is F<T> & { v: T } => !!f && f.v !== null;
/** One value in big type with its tag. */
const big = <T>(f: F<T>, show: (v: T) => string = (v) => String(v)) => `<b>${esc(show(f.v as T))}</b>${srcTag(f)}`;
/** One line of the What to bring panel. */
const item = (label: string, parts: string[], sub = "") => `<li class="it"><span class="lb">${esc(label)}</span><span class="vl">${parts.filter(Boolean).map((x) => `<span class="pt${x.startsWith('<b class="ft">') ? " full" : ""}">${x}</span>`).join("")}</span>${sub ? `<span class="sb">${sub}</span>` : ""}</li>`;
const chip = (html: string, cls = "") => `<span class="chip${cls ? " " + cls : ""}">${html}</span>`;
const tile = (label: string, f: F<unknown> | undefined, show: (v: never) => string) => known(f)
  ? `<div class="tile"><span class="tl">${esc(label)}</span><b>${esc(show(f.v as never))}</b>${f.src === "photo" || f.src === "estimate" || f.src === "default" || f.src === "team" || f.src === "call" || f.src === "similar" ? `<span class="tt">${esc(tagWords(f))}</span>` : ""}</div>`
  : `<div class="tile no"><span class="tl">${esc(label)}</span><b>?</b><span class="tt">check on site</span></div>`;
const roofWord = (v: string) => (v === "other" ? "Other" : cap(v));
const storyWord = (v: number) => (v >= 3 ? "3+ stories" : v === 1 ? "1 story" : `${v} stories`);
const ACCESS = /\bgate|\bcode\b|\bdogs?\b|\bpets?\b|\bpool\b|\block|\baccess|call ahead|text ahead|\bpark(?:ing)?\b|driveway|side yard|back ?yard gate|\bhoa\b|tenant|\bmeet\b|knock|ring (?:the )?bell/i;

type Parts = { bring: string[]; job: string[]; check: string[] };

function installParts(c: Checklist, title = ""): Parts {
  const work = c.work.v ?? [];
  const gutters = work.includes("new install") || work.includes("replacement");
  const bring: string[] = [], job: string[] = [], check: string[] = [];
  // Gutter: feet first ("40 + 20 ft"), then size, profile and colour.
  if (gutters || known(c.size) || known(c.gutterColour) || known(c.gutterFt)) {
    const p: string[] = [];
    if (known(c.gutterFt)) p.push(`<b class="ft">${esc(lfText(c.gutterFt))} ft</b>${srcTag(c.gutterFt)}`);
    else check.push("Gutter feet: measure");
    if (known(c.size)) p.push(big(c.size, (v) => `${v}"`)); else check.push("Gutter size");
    if (known(c.profile)) p.push(big(c.profile)); else if (gutters) check.push("Gutter profile (OG, K style or fascia)");
    if (known(c.gutterColour)) p.push(big(c.gutterColour)); else check.push("Gutter colour");
    if (c.gutterFt.src === "estimate" && known(c.gutterFt)) check.push("Gutter feet is an estimate: measure before ordering");
    bring.push(item("Gutter", p.length ? p : ["<b>to measure</b>"]));
  }
  if (gutters) {
    const ec = known(c.endCapsLeft) || known(c.endCapsRight), mi = known(c.mitersInside) || known(c.mitersOutside);
    if (ec) bring.push(item("End caps", [known(c.endCapsLeft) ? `<b>${c.endCapsLeft.v} left</b>${srcTag(c.endCapsLeft)}` : "", known(c.endCapsRight) ? `<b>${c.endCapsRight.v} right</b>${srcTag(c.endCapsRight)}` : ""]));
    if (mi) bring.push(item("Miters", [known(c.mitersInside) ? `<b>${c.mitersInside.v} inside</b>${srcTag(c.mitersInside)}` : "", known(c.mitersOutside) ? `<b>${c.mitersOutside.v} outside</b>${srcTag(c.mitersOutside)}` : ""]));
    if (!ec && !mi) check.push("End caps and miters: count");
    else {
      if (!ec) check.push("End caps: count");
      else if (!known(c.endCapsLeft) || !known(c.endCapsRight)) check.push(known(c.endCapsLeft) ? "End caps right: count" : "End caps left: count");
      if (!mi) check.push("Miters: count");
      else if (!known(c.mitersInside) || !known(c.mitersOutside)) check.push(known(c.mitersInside) ? "Miters outside: count" : "Miters inside: count");
    }
  }
  if (gutters || work.includes("downspouts") || known(c.downspouts) || known(c.downspoutSize)) {
    const p: string[] = [];
    // "3 × 3x4": count by size, each one's tag once (a written count with a default size shows "default").
    // The tags go after the whole "6 × 3x4" so it never breaks apart on a phone; the count's tag first, then the size's.
    if (known(c.downspouts) && known(c.downspoutSize)) {
      const sz = tagWords(c.downspoutSize);
      p.push(`<b>${c.downspouts.v} × ${esc(c.downspoutSize.v)}</b>${srcTag(c.downspouts)}${sz && sz !== tagWords(c.downspouts) ? ` <span class="tag t-${c.downspoutSize.src}">size ${esc(sz)}</span>` : ""}`);
    }
    else if (known(c.downspouts)) p.push(big(c.downspouts));
    else if (known(c.downspoutSize)) p.push(big(c.downspoutSize));
    if (!known(c.downspouts)) check.push("Downspouts: count");
    if (!known(c.downspoutSize)) check.push("Downspout size");
    else if (c.downspoutSize.v === "round (size ?)") check.push("Round downspouts: size not written");
    if (known(c.downspoutColour)) p.push(big(c.downspoutColour)); else check.push("Downspout colour");
    bring.push(item("Downspouts", p.length ? p : ["<b>to count</b>"]));
  }
  if (work.includes("guards") || known(c.guardProduct)) {
    const p = [known(c.guardProduct) ? big(c.guardProduct) : "", known(c.guardFt) ? big(c.guardFt, (v) => `${v} ft`) : ""];
    if (!known(c.guardProduct)) check.push("Guard product");
    if (!known(c.guardFt)) check.push("Guard feet: measure");
    bring.push(item("Guards", p.some(Boolean) ? p : ["<b>to confirm</b>"]));
  }
  if (c.filters.v) bring.push(item("Filters", [big(c.filters)]));
  if (c.partsSold.length) bring.push(item("Parts", c.partsSold.map((x) => `<b>${esc(x)}</b>`)));
  // The job, in a line of chips.
  for (const w of work) if (!title.toLowerCase().includes(w)) job.push(chip(esc(w === "new install" ? "New install, bare fascia" : cap(w)), "k"));
  if (known(c.tearOff)) job.push(chip(`Tear off <b>${c.tearOff.v === "yes" ? "yes, haul away" : esc(c.tearOff.v)}</b>${srcTag(c.tearOff)}`));
  else if (gutters) check.push("Tear off: yes or no");
  if (c.removeOldGuards.v === true) job.push(chip(`Remove old guards${srcTag(c.removeOldGuards)}`));
  if (!work.length) check.push("What work: install, replacement, guards or repair");
  return { bring, job, check };
}

function cleanParts(c: Checklist): Parts {
  const bring: string[] = [], job: string[] = [], check: string[] = [];
  if (c.filters.v) bring.push(item("Downspout filters", [big(c.filters)], c.filters.src === "default" ? "One per downspout, no guards on" : ""));
  else if (c.filters.v === null && c.guardsOn.v !== true) check.push("Downspout filters: one per downspout if no guards");
  if (c.mitersReseal.v) bring.push(item("Miters to reseal", [big(c.mitersReseal)], "Sealant for the corners"));
  if (c.partsSold.length) bring.push(item("Parts", c.partsSold.map((x) => `<b>${esc(x)}</b>`)));
  job.push(chip(known(c.clean) && c.clean.v === "thorough" ? `<b>Thorough</b> hand clean${srcTag(c.clean)}` : `<b>Standard</b> clean${known(c.clean) && c.clean.src !== "default" ? srcTag(c.clean) : ""}`, "k"));
  if (known(c.guardsOn)) job.push(chip(`Guards <b>${c.guardsOn.v ? "on" : "off"}</b>${srcTag(c.guardsOn)}`)); else check.push("Guards on or off");
  if (known(c.downspouts)) job.push(chip(`<b>${c.downspouts.v}</b> downspouts${srcTag(c.downspouts)}`)); else check.push("Downspouts: count");
  for (const x of c.extras) job.push(chip(esc(x)));
  return { bring, job, check };
}

function partsParts(c: Checklist): Parts {
  const bring: string[] = [], job: string[] = [chip("Parts job, no gutter clean", "k")], check: string[] = [];
  if (known(c.filters)) bring.push(item("Downspout filters", [big(c.filters)]));
  if (c.partsSold.length) bring.push(item("Parts", c.partsSold.map((x) => `<b>${esc(x)}</b>`)));
  else check.push("Which parts: not written");
  if (known(c.downspouts)) job.push(chip(`<b>${c.downspouts.v}</b> downspouts${known(c.downspoutSize) ? ` ${esc(c.downspoutSize.v)}` : ""}${srcTag(c.downspouts)}`));
  for (const x of c.extras) job.push(chip(esc(x)));
  return { bring, job, check };
}

const CSS = `
:root{--bg:#fff;--card:#fff;--ink:#0f172a;--mute:#475569;--soft:#64748b;--line:#e2e8f0;--navy:#0f172a;--brand:#0b7a4b;--brandsoft:#dcfce7;--chip:#f1f5f9;--chipink:#0f172a;--amber:#a16207;--ambersoft:#fef9c3;--orange:#c2410c;--orangesoft:#ffedd5;--teamink:#1d4ed8;--teamsoft:#dbeafe;--grey:#475569;--greysoft:#f1f5f9;--check:#fff7ed;--checkline:#fdba74;color-scheme:light}
@media (prefers-color-scheme:dark){:root:not(:has(#dk:checked)){--bg:#0b1220;--card:#131c2e;--ink:#e5ecf6;--mute:#a7b4c7;--soft:#8a98ad;--line:#243049;--navy:#bcd4f5;--brand:#4ade80;--brandsoft:#12301f;--chip:#10304a;--chipink:#9fd6ff;
--amber:#fcd34d;--ambersoft:#3a2f0b;--orange:#fdba74;--orangesoft:#3b1f0e;--teamink:#a5c4ff;--teamsoft:#172a52;--grey:#cbd5e1;--greysoft:#1c2638;--check:#2a1c10;--checkline:#9a5a22;color-scheme:dark}}
:root:has(#dk:checked){--bg:#0b1220;--card:#131c2e;--ink:#e5ecf6;--mute:#a7b4c7;--soft:#8a98ad;--line:#243049;--navy:#bcd4f5;--brand:#4ade80;--brandsoft:#12301f;--chip:#10304a;--chipink:#9fd6ff;
--amber:#fcd34d;--ambersoft:#3a2f0b;--orange:#fdba74;--orangesoft:#3b1f0e;--teamink:#a5c4ff;--teamsoft:#172a52;--grey:#cbd5e1;--greysoft:#1c2638;--check:#2a1c10;--checkline:#9a5a22;color-scheme:dark}
@media (prefers-color-scheme:dark){:root:has(#dk:checked){--bg:#fff;--card:#fff;--ink:#0f172a;--mute:#475569;--soft:#64748b;--line:#e2e8f0;--navy:#0f172a;--brand:#0b7a4b;--brandsoft:#dcfce7;--chip:#f1f5f9;--chipink:#0f172a;--amber:#a16207;--ambersoft:#fef9c3;--orange:#c2410c;--orangesoft:#ffedd5;--teamink:#1d4ed8;--teamsoft:#dbeafe;--grey:#475569;--greysoft:#f1f5f9;--check:#fff7ed;--checkline:#fdba74;color-scheme:light}}
.dk{position:absolute;opacity:0;pointer-events:none}.dkb{display:block;width:max-content;margin:0 0 10px auto;font:800 13px/1 inherit;color:var(--soft);border:2px solid var(--line);border-radius:99px;padding:7px 12px;cursor:pointer;background:var(--card)}
.dkb::after{content:"Dark mode"}@media (prefers-color-scheme:dark){.dkb::after{content:"Light mode"}}:root:has(#dk:checked) .dkb::after{content:"Light mode"}@media (prefers-color-scheme:dark){:root:has(#dk:checked) .dkb::after{content:"Dark mode"}}
@media print{.dkb{display:none}}

*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font-family:Nunito,"Avenir Next","Segoe UI",system-ui,-apple-system,Roboto,Helvetica,Arial,sans-serif;font-size:17px;line-height:1.45}
.wrap{max-width:720px;margin:0 auto;padding:20px 16px 40px}
.top{background:var(--card);border:3px solid var(--line);border-radius:24px;padding:20px 22px;position:relative;overflow:hidden}
.brand{display:flex;align-items:center;gap:10px;color:var(--brand);font-weight:900;letter-spacing:.2px}
.brand svg{width:30px;height:30px;flex:none}.brand .co{font-size:18px}.brand .crew{margin-left:auto;font-size:12px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--soft)}
h1{font-size:30px;line-height:1.12;margin:12px 0 2px;font-weight:900;color:var(--navy)}
.addr{margin:0;color:var(--mute);font-size:17px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.chip{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;background:var(--greysoft);color:var(--ink);border-radius:99px;padding:5px 12px;font-size:15px;font-weight:700}
.chip.k{background:var(--chip);color:var(--chipink);font-weight:800}
.chip b{font-weight:900}
.note{margin-top:14px;border-radius:18px;padding:12px 16px;font-size:15.5px;background:var(--brandsoft);border-left:8px solid var(--brand)}
.note.team{background:var(--teamsoft);border-left-color:var(--teamink)}
.note.warn{background:var(--orangesoft);border-left-color:var(--orange)}
h2{font-size:21px;font-weight:900;margin:26px 4px 10px;color:var(--navy)}
.bring{background:var(--card);border:3px solid var(--line);border-radius:24px;padding:8px 20px;border-left:10px solid var(--brand)}
.bring ul{list-style:none;margin:0;padding:0}
.it{display:grid;grid-template-columns:132px 1fr;gap:2px 14px;align-items:baseline;padding:14px 0;border-top:2px solid var(--line)}
.it:first-child{border-top:0}
.lb{font-size:13px;font-weight:900;letter-spacing:.08em;text-transform:uppercase;color:var(--soft)}
.vl{font-size:23px;line-height:1.3;display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 18px}.pt.full{flex-basis:100%}.pt{display:inline-flex;flex-wrap:wrap;align-items:baseline;gap:4px 6px}
.vl b{font-weight:900}.vl b.ft{font-size:30px;color:var(--brand);letter-spacing:-.3px}
.sb{grid-column:2;color:var(--mute);font-size:15px}
.none{padding:16px 0;font-size:19px;font-weight:800;color:var(--mute)}
.tag{display:inline-block;font-size:12px;font-weight:800;padding:2px 9px;border-radius:99px;white-space:nowrap;vertical-align:3px;letter-spacing:.1px;background:var(--greysoft);color:var(--grey)}
.t-photo{background:var(--ambersoft);color:var(--amber)}.t-estimate{background:var(--orangesoft);color:var(--orange)}.t-team{background:var(--teamsoft);color:var(--teamink)}.t-call{background:var(--teamsoft);color:var(--teamink)}.t-similar{background:var(--ambersoft);color:var(--amber);border:1px dashed currentColor}
.house{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.tile{background:var(--card);border-radius:20px;padding:14px 12px;text-align:center;border:3px solid var(--line);display:flex;flex-direction:column;align-items:center;gap:2px}
.tile .tl{font-size:12px;font-weight:900;letter-spacing:.08em;text-transform:uppercase;color:var(--soft)}
.tile b{font-size:22px;font-weight:900;line-height:1.2}.tile .tt{font-size:12px;font-weight:800;color:var(--amber)}
.tile.no b{color:var(--soft)}.tile.no .tt{color:var(--orange)}
.panel{background:var(--card);border:3px solid var(--line);border-radius:24px;padding:14px 20px}
.panel ul{margin:0;padding-left:20px}.panel li{margin:6px 0;font-weight:700}
.access{margin-top:12px}.access b{display:block;font-size:13px;font-weight:900;letter-spacing:.08em;text-transform:uppercase;color:var(--soft);margin:0 4px 6px}
.check{background:var(--check);border:2px dashed var(--checkline);border-radius:24px;padding:14px 20px}
.check ul{margin:0;padding-left:20px}.check li{margin:5px 0;font-weight:700}
.how{margin:22px 4px 0;color:var(--mute);font-size:15px}
footer{margin:14px 4px 0;display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px 14px;color:var(--soft);font-size:13.5px}
@media (max-width:520px){body{font-size:16px}.wrap{padding:14px 16px 32px}.top{padding:16px}h1{font-size:26px}.bring{padding:4px 16px}
.it{grid-template-columns:1fr;gap:2px}.sb{grid-column:1}.vl{font-size:21px}.vl b.ft{font-size:27px}.house{gap:8px}.tile{padding:12px 6px}.tile b{font-size:18px}.panel,.check{padding:12px 16px}}
@page{size:letter;margin:0.4in}
@media print{:root{--bg:#fff;--card:#fff;--ink:#0f172a;--mute:#334155;--soft:#475569;--line:#cbd5e1;--navy:#1e3a5f;--brand:#0b7a4b;--brandsoft:#ecfdf3;--chip:#e0f2fe;--chipink:#075985;--amber:#854d0e;--ambersoft:#fef9c3;--orange:#9a3412;--orangesoft:#ffedd5;--teamink:#1d4ed8;--teamsoft:#dbeafe;--grey:#334155;--greysoft:#f1f5f9;--check:#fff;--checkline:#94a3b8}
body{font-size:13.5px;line-height:1.35;-webkit-print-color-adjust:exact;print-color-adjust:exact}.wrap{max-width:none;padding:0}
.top{border-width:2px;border-radius:14px;padding:12px 16px}.brand svg{width:24px;height:24px}.brand .co{font-size:15px}.brand .crew{font-size:10.5px}h1{font-size:25px;margin:6px 0 0}.addr{font-size:14.5px}.chips{margin-top:7px;gap:6px}.chip{font-size:12.5px;padding:3px 10px}
.note{margin-top:9px;padding:7px 12px;font-size:12.5px;border-radius:10px;border-left-width:5px}
h2{font-size:16.5px;margin:14px 2px 6px}.bring{border-radius:14px;padding:3px 16px;box-shadow:none;border:1px solid var(--line);border-left:7px solid var(--brand)}
.it{grid-template-columns:124px 1fr;padding:9px 0;border-top-width:1px}.lb{font-size:11px}.vl{font-size:19px}.vl b.ft{font-size:23px}.sb{font-size:12.5px}.tag{font-size:10.5px;padding:0 7px;vertical-align:2px}
.house{gap:8px}.tile{border-width:1px;border-radius:12px;padding:7px 8px}.tile .tl{font-size:10.5px}.tile b{font-size:17px}.tile .tt{font-size:10.5px}
.panel,.check{border-radius:12px;padding:8px 16px;border:1px solid var(--line)}.check{border:1.5px dashed var(--checkline)}.panel li,.check li{margin:3px 0}.access{margin-top:8px}.access b{font-size:11px}
.how{margin-top:12px;font-size:12px}footer{margin-top:8px;font-size:11.5px}
section,.it,.tile,footer{break-inside:avoid}}
`;

/** A small gutter mark, drawn inline (the card loads nothing from anywhere). */
const MARK = `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 9h24v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" fill="currentColor"/><path d="M21 19h5v9h-5z" fill="currentColor" opacity=".7"/></svg>`;
const KIND_WORD = { install: "Gutter install", clean: "Gutter clean", parts: "Parts" } as const;

/** The crew's card for a job's checklist: a read only summary, nothing to fill in. Pure. */
export function matCardHtml(r: MatRec, now = Date.now(), useSim = true): string {
  // Suggestions from similar finished jobs fill only the unknown fields, tagged (src/similar.ts).
  const c = (useSim ? withSimilar(r.list ?? null, simOf(r)) : r.list) ?? null;
  const kind = c?.kind ?? r.kind ?? "install";
  const fromForm = !!r.form;
  const pb = (r.form?.values.preparedBy ?? "").trim().split(/\s+/)[0] ?? "";
  const formBy = /^[A-Za-z][a-z']{1,20}$/.test(pb) ? pb : "Clark";
  const updated = when(r.changedAt ?? r.madeAt ?? r.readAt ?? r.checkedAt) || when(new Date(now).toISOString());
  const p: Parts = !c ? { bring: [], job: [], check: [] } : kind === "install" ? installParts(c, r.title ?? "") : kind === "clean" ? cleanParts(c) : partsParts(c);
  // The latest team note the card's values came from, for the banner.
  const team = c ? (Object.values(c) as unknown[]).filter((v): v is F<unknown> => !!v && typeof v === "object" && (v as F<unknown>).src === "team" && (v as F<unknown>).v !== null).sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""))[0] : undefined;
  const notes: string[] = [];
  const banners: string[] = [];
  if (team) banners.push(`<div class="note team"><b>Updated from ${esc(team.by ? `${team.by}'s note` : "a team note")}${md(team.at) ? `, ${esc(md(team.at))}` : ""}.</b> What the team wrote in Jobber wins over the photos, estimates and the quote.</div>`);
  if (fromForm) banners.push(`<div class="note"><b>From ${esc(formBy)}'s form.</b> Read off the paper form${r.form?.at ? ` on ${esc(md(r.form.at))}` : ""}; what is written on it wins.</div>`);
  if (r.handsOff) banners.push(`<div class="note warn"><b>Clark changed the checklist in Jobber</b>, so the app stopped updating it there. If this card and Jobber disagree, Jobber is right.</div>`);
  if (r.open === false) banners.push(`<div class="note warn">This job is done, archived or no longer on the materials list.</div>`);
  // Notes: access ones go with the house, the rest are for the crew; Clark's form notes first.
  const formNotes = new Set(r.form?.values.notes ?? []);
  const access: string[] = [];
  for (const n of c?.notes ?? []) (ACCESS.test(n) ? access : notes).push(`<li>${esc(cap(n))}${formNotes.has(n) ? ` <span class="tag">${esc(formBy)}'s form</span>` : ""}</li>`);
  const unsure = (c?.unsure ?? "").split(/;\s*|\.\s+/).map((x) => x.trim().replace(/\.$/, "")).filter(Boolean);
  const checkAll = [...simChecks(c), ...p.check, ...unsure.map(cap)];
  // Every house tile that shows "?" is on the list too.
  if (c) {
    if (c.stories.v === null) checkAll.push("Stories");
    if (c.roof.v === null) checkAll.push("Roof type");
    if (kind === "install" && c.fascia.v === null) checkAll.push("Fascia condition");
    if (kind === "clean" && c.highRoof.v === null) checkAll.push("High roof: yes or no");
  }
  const check = [...new Set(checkAll)];
  // The legend for a similar jobs tag: what it means and how many jobs it came from.
  const sims = c ? (Object.values(c) as unknown[]).filter((v): v is F<unknown> => !!v && typeof v === "object" && (v as F<unknown>).src === "similar" && (v as F<unknown>).v !== null) : [];
  const simN = Math.max(0, ...sims.map((f) => f.n ?? 0));
  const simNote = sims.length ? `<p class="how"><span class="tag t-similar">similar jobs</span> what ${simN ? `${simN} ` : ""}finished jobs on similar houses nearby really had. A suggestion only: check on site.</p>` : "";
  const visits = (r.dates ?? []).length ? `Visit ${(r.dates ?? []).map(dayOf).join(", ")}` : "Not scheduled yet";
  const title = r.title && r.title !== r.client ? r.title : KIND_WORD[kind];
  const houseTiles = !c ? "" : [
    tile("Stories", c.stories, (v: number) => storyWord(v)),
    tile("Roof", c.roof, (v: string) => roofWord(v)),
    kind === "install" ? tile("Fascia", c.fascia, (v: string) => cap(v)) : kind === "clean" ? tile("High roof", c.highRoof, (v: boolean) => (v ? "Yes" : "No")) : "",
  ].join("");
  const body = !c ? `<div class="note warn">The checklist for this job has not been read yet. Try again after the next check.</div>` : `
<h2>What to bring</h2>
<section class="bring">${p.bring.length ? `<ul>${p.bring.join("")}</ul>` : `<div class="none">${kind === "clean" ? "Nothing extra: a standard clean kit." : "Nothing listed yet."}</div>`}</section>
<h2>The house</h2>
<section><div class="house">${houseTiles}</div>${access.length ? `<div class="access"><b>Getting in</b><div class="panel"><ul>${access.join("")}</ul></div></div>` : ""}</section>
${notes.length ? `<h2>Notes for the crew</h2><section class="panel"><ul>${notes.join("")}</ul></section>` : ""}
${check.length ? `<h2>Still to check on site</h2><section class="check"><ul>${check.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section>` : ""}
${simNote}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><meta name="color-scheme" content="light dark"><title>Job #${esc(r.jobNumber)} crew card</title><style>${CSS}</style></head><body><input type="checkbox" id="dk" class="dk" aria-label="Switch dark mode"><main class="wrap"><label for="dk" class="dkb"></label>
<header class="top"><div class="brand">${MARK}<span class="co">Dunzo Gutters</span><span class="crew">Crew card</span></div>
<h1>${esc(r.client || "Customer")}</h1><p class="addr">${esc(r.address || r.street || (r.form?.values.address ?? "") || "Address not on the job")}</p>
<div class="chips">${chip(esc(title), "k")}${chip(`Job #${esc(r.jobNumber)}`)}${chip(esc(visits))}</div>
${p.job.length ? `<div class="chips">${p.job.join("")}</div>` : ""}</header>
${banners.join("")}
${body}
<p class="how">Something missing or wrong? Type or say it in a note on the job in Jobber, or snap a photo of the paper or the house onto a note. The card updates on the next check.</p>
<footer><span>Updated ${esc(updated)}</span><span>Team only. Not for customers.</span></footer>
</main></body></html>`;
}

/** The page a wrong or old link gets. Pure. */
export function matCardMissing(): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Not found</title><style>body{font:16px/1.5 Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;padding:28px 16px;color:#16181d;background:#fff}@media (prefers-color-scheme:dark){body{background:#121417;color:#eceae4}}</style></head><body><h1>Not found</h1><p>This crew card link does not work. Open it again from the job in Jobber.</p></body></html>`;
}

/** Headers for the card: no caching, no indexing, nothing loads from anywhere. */
export const CARD_HEADERS = {
  "content-type": "text/html; charset=utf-8", "cache-control": "no-store, private", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
} as const;

/** Serves /m/<job number>/<key>: the card, or 404 for anything else. */
export async function serveMatCard(env: import("./types").Env, path: string): Promise<Response> {
  const M = await import("./materials");
  const [num, key, extra] = path.replace(/^\/m\//, "").split("/");
  const notFound = () => new Response(matCardMissing(), { status: 404, headers: CARD_HEADERS });
  if (extra !== undefined && extra !== "") return notFound();
  if (!(await M.cardKeyOk(env, num ?? "", key ?? ""))) return notFound();
  const r = await M.recByNumber(env, num).catch(() => null);
  if (!r) return notFound();
  const { simMode } = await import("./similar");
  return new Response(matCardHtml(r, Date.now(), simMode(env) === "on"), { headers: CARD_HEADERS });
}
