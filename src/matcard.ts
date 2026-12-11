// The team's checklist card for a Dunzo job (Rivet; owner via Roheeni, 2026-12-11). It mirrors Clark's paper form
// ("PRODUCTION FORM / GUTTER INSTALL SCOPE & MATERIAL PICK LIST") with the boxes ticked and the blanks filled from the
// job's material checklist, so Sam can read it on his phone or print it on one letter page. Cleans and parts jobs get a
// short card in the same style. Team only: served at /m/<job number>/<key> with an HMAC key, never linked to customers.
import type { Checklist, F, MatRec, Src } from "./materials";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const TZ = "America/Los_Angeles";
const when = (iso: string | null | undefined) => {
  const t = Date.parse(iso ?? "");
  if (!Number.isFinite(t)) return "";
  return new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(t)) + " PT";
};
const dayOf = (d: string) => { const t = Date.parse(`${d}T12:00:00Z`); return Number.isFinite(t) ? new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(new Date(t)) : d; };

/** The small tag after a value: photo reads say check, estimates say Clark to check. Clark's own words carry none. Pure. */
export function srcTag(s: Src): string {
  const t = s === "photo" ? "check" : s === "estimate" ? "estimate, Clark to check" : s === "default" ? "default" : "";
  return t ? ` <span class="tag t-${s}">${t}</span>` : "";
}
const box = (label: string, on: boolean) => `<span class="opt${on ? " on" : ""}"><span class="box" aria-hidden="true"></span>${esc(label)}${on ? '<span class="sr"> (ticked)</span>' : ""}</span>`;
/** A row of boxes, the ones matching the value ticked, with the value's tag after them. */
function boxes<T>(f: F<T> | undefined, opts: [string, (v: T) => boolean][]): string {
  const v = f?.v ?? null;
  const on = opts.map(([l, is]) => box(l, v !== null && is(v)));
  return `<span class="opts">${on.join("")}${v !== null && f ? srcTag(f.src) : ""}</span>`;
}
/** A blank line with the value written in it (left blank when not known). */
function blank<T>(f: F<T> | undefined, show: (v: T) => string = (v) => String(v), cls = ""): string {
  const v = f?.v ?? null;
  return `<span class="blank${cls ? " " + cls : ""}">${v === null ? "&nbsp;" : `<b>${esc(show(v))}</b>`}</span>${v !== null && f ? srcTag(f.src) : ""}`;
}
const txt = (s: string | null | undefined, cls = "") => `<span class="blank${cls ? " " + cls : ""}">${s ? `<b>${esc(s)}</b>` : "&nbsp;"}</span>`;
const row = (label: string, body: string) => `<div class="row"><span class="lbl">${esc(label)}</span><span class="val">${body}</span></div>`;
const sec = (n: string, title: string, body: string) => `<section><h2><span class="num">${n}</span>${esc(title)}</h2>${body}</section>`;

/** Gutter feet as Clark writes them: measured plus 20 ("40 + 20"); the supplier knows the 20. Pure. */
export const lfText = (f: F<number>) => (f.v === null ? "" : `${f.src === "estimate" ? "approx " : ""}${f.v} + 20`);

function jobSection(r: MatRec, prepared: string): string {
  const who = [r.client, r.title && r.title !== r.client ? r.title : ""].filter(Boolean).join(" / ");
  return row("Customer / Job", txt(who || null, "wide")) + row("Address", txt(r.form?.values.address && !r.street ? r.form.values.address : r.street || null, "wide")) + row("Prepared by", txt(prepared, "wide"));
}

function installBody(c: Checklist, r: MatRec, prepared: string): string {
  const work = c.work.v ?? [];
  const extraWork = work.filter((w) => w === "downspouts" || w === "repair");
  const s1 = jobSection(r, prepared)
    + row("Work type", `${boxes(c.work, [["New install (bare fascia)", (v) => v.includes("new install")], ["Replacement", (v) => v.includes("replacement")], ["Guards", (v) => v.includes("guards")]])}${extraWork.length ? ` <span class="also">also ${esc(extraWork.join(", "))}</span>` : ""}`)
    + row("Remove old guards", boxes(c.removeOldGuards, [["Yes", (v) => v === true], ["No", (v) => v === false]]));
  const round = c.downspoutSize.v === "round (size ?)";
  const s2 = row("Gutter size", boxes(c.size, [['5"', (v) => v === 5], ['6"', (v) => v === 6], ['7"', (v) => v === 7]]))
    + row("Profile", boxes(c.profile, [["OG / K-style", (v) => v === "OG" || v === "K-style"], ["Fascia", (v) => v === "Fascia"]]) + (c.profile.v === "OG" || c.profile.v === "K-style" ? ` <span class="also">${esc(c.profile.v)}</span>` : ""))
    + row("Gutter color", blank(c.gutterColour, String, "wide"))
    + row("Gutter LF", `${blank(c.gutterFt, () => lfText(c.gutterFt))}`)
    + row("Tear-off", boxes(c.tearOff, [["Yes", (v) => v === "yes"], ["No", (v) => v === "no"], ["Partial", (v) => v === "partial"]]))
    + `<div class="pair">${row("End caps", `Left ${blank(c.endCapsLeft, String, "short")} Right ${blank(c.endCapsRight, String, "short")}`)}${row("Miters", `Inside ${blank(c.mitersInside, String, "short")} Outside ${blank(c.mitersOutside, String, "short")}`)}</div>`
    + row("Downspouts", `${blank(c.downspouts, String, "short")} qty <span class="sub">Size</span> ${boxes(c.downspoutSize, [["2x3", (v) => v === "2x3"], ["3x4", (v) => v === "3x4"], ['2" round', (v) => v === '2" round'], ['3" round', (v) => v === '3" round']])}${round ? ' <span class="also">round, size not written</span>' : ""}`)
    + row("Downspout color", blank(c.downspoutColour, String, "wide"))
    + (work.includes("guards") || c.guardProduct.v !== null ? row("Guards", `${blank(c.guardProduct, String, "wide")} ${c.guardFt.v !== null ? `${blank(c.guardFt, (v) => `${v} ft`, "short")}` : ""}`) : "")
    + (c.filters.v ? row("Filters", blank(c.filters, String, "short")) : "")
    + (c.partsSold.length ? row("Parts", txt(c.partsSold.join(", "), "wide")) : "");
  const s3 = row("Stories", boxes(c.stories, [["1", (v) => v === 1], ["2", (v) => v === 2], ["3+", (v) => v >= 3]]))
    + row("Roof", boxes(c.roof, [["Shingle", (v) => v === "shingle"], ["Tile", (v) => v === "tile"], ["Metal", (v) => v === "metal"], ["Flat", (v) => v === "flat"], ["Wood shake", (v) => v === "wood shake"], ["Other", (v) => v === "other"]]))
    + row("Fascia", boxes(c.fascia, [["Good", (v) => v === "good"], ["Repair needed", (v) => v === "repair needed"], ["Unknown", () => false]]));
  return sec("01", "Job", s1) + sec("02", "Gutter & downspout specs", s2) + sec("03", "Property", s3) + notesSec("04", c, r);
}

function cleanBody(c: Checklist, r: MatRec, prepared: string): string {
  const s2 = row("Guards on", boxes(c.guardsOn, [["Yes", (v) => v === true], ["No", (v) => v === false]]))
    + row("Clean", boxes(c.clean, [["Standard", (v) => v === "standard"], ["Thorough", (v) => v === "thorough"]]))
    + row("Downspouts", blank(c.downspouts, String, "short"))
    + row("Filters to bring", blank(c.filters, String, "short"))
    + (c.mitersReseal.v ? row("Miters to reseal", blank(c.mitersReseal, String, "short")) : "")
    + row("Extras", txt(c.extras.join(", ") || null, "wide"))
    + row("Parts", txt(c.partsSold.join(", ") || null, "wide"));
  const s3 = row("Stories", boxes(c.stories, [["1", (v) => v === 1], ["2", (v) => v === 2], ["3+", (v) => v >= 3]]))
    + row("Roof", boxes(c.roof, [["Shingle", (v) => v === "shingle"], ["Tile", (v) => v === "tile"], ["Metal", (v) => v === "metal"], ["Flat", (v) => v === "flat"], ["Wood shake", (v) => v === "wood shake"], ["Other", (v) => v === "other"]]))
    + row("High or steep roof", boxes(c.highRoof, [["Yes", (v) => v === true], ["No", (v) => v === false]]));
  return sec("01", "Job", jobSection(r, prepared)) + sec("02", "Clean & pick list", s2) + sec("03", "Property", s3) + notesSec("04", c, r);
}

function partsBody(c: Checklist, r: MatRec, prepared: string): string {
  const s2 = row("Filters to bring", blank(c.filters, String, "short"))
    + row("Parts", txt(c.partsSold.join(", ") || null, "wide"))
    + row("Downspouts", `${blank(c.downspouts, String, "short")}${c.downspoutSize.v !== null ? ` <span class="sub">Size</span> ${blank(c.downspoutSize, String, "short")}` : ""}`)
    + row("Extras", txt(c.extras.join(", ") || null, "wide"));
  const s3 = row("Stories", boxes(c.stories, [["1", (v) => v === 1], ["2", (v) => v === 2], ["3+", (v) => v >= 3]]))
    + row("Roof", boxes(c.roof, [["Shingle", (v) => v === "shingle"], ["Tile", (v) => v === "tile"], ["Metal", (v) => v === "metal"], ["Flat", (v) => v === "flat"], ["Wood shake", (v) => v === "wood shake"], ["Other", (v) => v === "other"]]));
  return sec("01", "Job", jobSection(r, prepared)) + sec("02", "Parts pick list", s2) + sec("03", "Property", s3) + notesSec("04", c, r);
}

function notesSec(n: string, c: Checklist, r: MatRec): string {
  const fromForm = new Set(r.form?.values.notes ?? []);
  const items = c.notes.map((x) => `<li>${esc(x)}${fromForm.has(x) ? "" : ' <span class="tag t-app">app</span>'}</li>`).join("");
  const check = c.unsure ? `<p class="unsure"><b>Clark to check:</b> ${esc(c.unsure)}</p>` : "";
  return sec(n, "Scope & site notes", `<p class="hint">Runs, drainage direction, exclusions and anything the crew needs to know:</p><div class="notes">${items ? `<ul>${items}</ul>` : "&nbsp;"}${check}</div>`);
}

const TITLES = { install: ["GUTTER INSTALL SCOPE & MATERIAL PICK LIST", "Gutter installs only. We haul away all existing gutter material."], clean: ["GUTTER CLEAN SCOPE & PICK LIST", "Gutter cleans. Bring what is listed; the crew counts anything blank on site."], parts: ["PARTS PICK LIST", "Filters and small parts. No gutter clean on this job."] } as const;

const CSS = `
:root{--bg:#f3f1ec;--paper:#fff;--ink:#16181d;--mute:#5d636e;--line:#c9c4b8;--rule:#16181d;--accent:#0d5c46;--tick:#0d5c46;--tagbg:#fff1c9;--tagink:#7a5200;--esbg:#fde2dc;--esink:#8a2a14;--dfbg:#eceae4;--dfink:#4a4f58;--banner:#e6f2ee}
@media (prefers-color-scheme:dark){:root{--bg:#121417;--paper:#1b1e23;--ink:#eceae4;--mute:#a2a8b2;--line:#3b4048;--rule:#eceae4;--accent:#5fc7a3;--tick:#5fc7a3;--tagbg:#4a3a12;--tagink:#ffd98a;--esbg:#4d2219;--esink:#ffb7a5;--dfbg:#2a2e35;--dfink:#c6cad1;--banner:#183229}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.45 "Helvetica Neue",Arial,Helvetica,sans-serif}
.page{max-width:780px;margin:0 auto;padding:16px}
.sheet{background:var(--paper);border:1px solid var(--line);border-radius:6px;padding:22px 24px}
header{display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;border-bottom:3px solid var(--rule);padding-bottom:10px}
.mark{font-weight:800;font-size:22px;letter-spacing:.2px;color:var(--accent);line-height:1.1}
.std{font-size:11px;letter-spacing:2.4px;color:var(--mute);margin-top:3px}
.meta{text-align:right;font-size:12.5px;color:var(--mute)}
.meta b{color:var(--ink);font-size:15px}
.title{margin:14px 0 2px}
.kicker{font-size:11px;letter-spacing:2.4px;color:var(--mute);font-weight:700}
h1{font-size:20px;line-height:1.2;margin:2px 0 4px;letter-spacing:.3px}
.subt{margin:0;color:var(--mute);font-size:13.5px;font-style:italic}
.who{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;margin:12px 0 2px;font-size:13px;color:var(--mute)}
.banner{background:var(--banner);border-left:4px solid var(--accent);padding:8px 10px;margin:10px 0 0;font-size:13.5px;border-radius:3px}
.banner.warn{border-left-color:var(--esink);background:var(--esbg);color:var(--ink)}
section{margin-top:14px}
h2{font-size:13px;letter-spacing:1.6px;text-transform:uppercase;margin:0 0 6px;padding-bottom:4px;border-bottom:1px solid var(--rule);display:flex;gap:8px;align-items:baseline}
.num{font-weight:800;color:var(--accent)}
.row{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;padding:6px 0;border-bottom:1px dotted var(--line)}
.lbl{flex:0 0 150px;font-weight:700;font-size:13.5px}
.val{flex:1 1 260px;min-width:0}
.pair{display:grid;grid-template-columns:1fr 1fr;column-gap:18px}
.pair .lbl{flex-basis:80px}.pair .val{flex-basis:150px}
.opts{display:inline-flex;flex-wrap:wrap;gap:4px 14px;align-items:center}
.opt{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;color:var(--mute)}
.opt.on{color:var(--ink);font-weight:700}
.box{width:16px;height:16px;border:1.6px solid var(--ink);border-radius:2px;display:inline-grid;place-items:center;flex:none}
.opt.on .box{background:var(--tick);border-color:var(--tick)}
.opt.on .box::after{content:"";width:5px;height:9px;border:solid var(--paper);border-width:0 2.4px 2.4px 0;transform:translateY(-1px) rotate(45deg)}
.blank{display:inline-block;min-width:110px;border-bottom:1.4px solid var(--ink);padding:0 4px;line-height:1.5}
.blank.short{min-width:44px;text-align:center}.blank.wide{min-width:min(320px,100%)}
.blank b{font-family:"Bradley Hand","Segoe Print","Comic Sans MS",cursive,sans-serif;font-weight:600;color:var(--accent);font-size:15.5px}
.tag{display:inline-block;font-size:10.5px;font-weight:700;letter-spacing:.3px;padding:1px 6px;border-radius:9px;vertical-align:1px;white-space:nowrap;background:var(--tagbg);color:var(--tagink)}
.t-estimate{background:var(--esbg);color:var(--esink)}.t-default,.t-app{background:var(--dfbg);color:var(--dfink);font-weight:600}
.also,.sub{font-size:12.5px;color:var(--mute)}
.hint{margin:4px 0 6px;font-size:13px;color:var(--mute)}
.notes{border:1.4px solid var(--ink);border-radius:3px;min-height:70px;padding:8px 12px}
.notes ul{margin:0;padding-left:18px}.notes li{margin:2px 0;font-family:"Bradley Hand","Segoe Print","Comic Sans MS",cursive,sans-serif;color:var(--accent);font-weight:600}
.notes li .tag{font-family:"Helvetica Neue",Arial,sans-serif}
.unsure{margin:8px 0 0;font-size:13px}
.legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--mute);margin-top:12px}
footer{margin-top:14px;border-top:3px solid var(--rule);padding-top:8px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;font-size:12px;color:var(--mute)}
footer b{color:var(--ink)}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
@media (max-width:560px){.page{padding:10px 16px}.sheet{padding:16px 14px}.lbl{flex-basis:100%}.pair{grid-template-columns:1fr}.meta{text-align:left}h1{font-size:18px}}
@page{size:letter;margin:0.45in}
@media print{:root{--bg:#fff;--paper:#fff;--ink:#000;--mute:#444;--line:#999;--rule:#000;--accent:#0d5c46;--tick:#0d5c46;--tagbg:#fff1c9;--tagink:#7a5200;--esbg:#fde2dc;--esink:#8a2a14;--dfbg:#eee;--dfink:#333;--banner:#eef5f2}
body{font-size:11px;line-height:1.3;-webkit-print-color-adjust:exact;print-color-adjust:exact}.page{max-width:none;padding:0}.sheet{border:0;border-radius:0;padding:0}
header{padding-bottom:6px}.meta{font-size:10.5px}.meta b{font-size:13px}.title{margin:8px 0 0}h1{font-size:16px;margin:1px 0 2px}.subt{font-size:11px}.who{margin:6px 0 0;font-size:11px}.banner{padding:5px 8px;margin-top:6px;font-size:11px}
.row{padding:2.5px 0;gap:2px 8px}.lbl{flex-basis:135px;font-size:11px}.val{flex-basis:300px}.mark{font-size:18px}h2{font-size:10.5px;margin-bottom:2px;padding-bottom:2px}section{margin-top:7px}
.box{width:13px;height:13px}.opt.on .box::after{width:4px;height:7px;border-width:0 2px 2px 0}.opts{gap:2px 12px}.blank{line-height:1.35}.blank b{font-size:12.5px}.tag{font-size:9px;padding:0 5px}
.hint{margin:2px 0 4px;font-size:11px}.notes{min-height:48px;padding:5px 10px}.unsure{margin-top:4px;font-size:11px}.legend{margin-top:6px;font-size:10px}footer{margin-top:8px;padding-top:5px;font-size:10.5px}
section,.row,footer{break-inside:avoid}}
`;

/** The page for a job's checklist card. Pure. */
export function matCardHtml(r: MatRec, now = Date.now()): string {
  const c = r.list ?? null;
  const kind = c?.kind ?? r.kind ?? "install";
  const [title, sub] = TITLES[kind];
  const fromForm = !!r.form;
  const prepared = fromForm ? "Clark" : "The Nest (app)";
  const updated = when(r.changedAt ?? r.madeAt ?? r.readAt ?? r.checkedAt) || when(new Date(now).toISOString());
  const banners: string[] = [];
  if (fromForm) banners.push(`<div class="banner"><b>From Clark's form.</b> Read off his paper form${r.form?.at ? ` on ${esc(when(r.form.at))}` : ""}; his values win over everything else.</div>`);
  if (r.handsOff) banners.push(`<div class="banner warn"><b>Clark changed the checklist in Jobber</b>, so the app stopped updating it there. If this card and Jobber disagree, Jobber is right.</div>`);
  if (r.open === false) banners.push(`<div class="banner warn">This job is done, archived or no longer on the materials list.</div>`);
  const body = !c ? `<div class="banner warn">The checklist for this job has not been read yet. Try again after the next run.</div>`
    : kind === "install" ? installBody(c, r, prepared) : kind === "clean" ? cleanBody(c, r, prepared) : partsBody(c, r, prepared);
  const visits = (r.dates ?? []).length ? `Visit ${(r.dates ?? []).map(dayOf).join(", ")}` : "Not scheduled yet";
  // On a card read off his form the legend still shows when the app filled a box he left blank (a default or a photo).
  const legend = c && (!fromForm || /class="tag t-(photo|estimate|default)"/.test(body)) ? `<div class="legend"><span><span class="tag t-photo">check</span> read off a photo</span><span><span class="tag t-estimate">estimate, Clark to check</span> worked out, not measured</span><span><span class="tag t-default">default</span> the owner's rule</span><span>Blank: not known yet</span></div>` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><meta name="color-scheme" content="light dark"><title>Job #${esc(r.jobNumber)} checklist card</title><style>${CSS}</style></head><body><main class="page"><article class="sheet">
<header><div><div class="mark">Dunzo Gutters</div><div class="std">THE PARTRIDGE STANDARD</div></div><div class="meta">Office &amp; Production<br><b>Job #${esc(r.jobNumber)}</b><br>Updated ${esc(updated)}</div></header>
<div class="title"><div class="kicker">PRODUCTION FORM</div><h1>${esc(title)}</h1><p class="subt">${esc(sub)}</p></div>
<div class="who"><span>${esc(visits)}</span><span>Prepared by: <b>${esc(prepared)}</b></span></div>
${banners.join("")}
${body}
${legend}
<footer><span><b>Dunzo Gutters</b> | CA Lic. #1135420 | Measure twice. Order once.</span><span>Team only. Not for customers.</span></footer>
</article></main></body></html>`;
}

/** The page a wrong or old link gets. Pure. */
export function matCardMissing(): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Not found</title><style>body{font:16px/1.5 Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;padding:28px 16px;color:#16181d;background:#fff}@media (prefers-color-scheme:dark){body{background:#121417;color:#eceae4}}</style></head><body><h1>Not found</h1><p>This checklist card link does not work. Open it again from the job in Jobber.</p></body></html>`;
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
  return new Response(matCardHtml(r), { headers: CARD_HEADERS });
}
