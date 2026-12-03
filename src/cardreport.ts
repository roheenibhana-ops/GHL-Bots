import type { CardData, JobPhoto, ReportCard } from "./reportcard";
import { DUNZO_LOGO } from "./brand";

/**
 * The customer's version of a report card: a Dunzo Health Report Card so simple a child could read it.
 * Plain words, one colour per grade, a picture for every part of the home, worst news first.
 * Wording is fixed here (not written by a model) so every customer gets the same clear explanation.
 * No prices: the options and prices come separately in the quote.
 */

type Tone = { word: string; line: string; color: string; soft: string; face: string; rank: number };
export const TONES: Record<string, Tone> = {
  A: { word: "All good", line: "This is in great shape.", color: "#16a34a", soft: "#dcfce7", face: "\u{1F600}", rank: 0 },
  B: { word: "Pretty good", line: "This is fine. We will keep an eye on it.", color: "#0d9488", soft: "#ccfbf1", face: "\u{1F642}", rank: 1 },
  C: { word: "Needs some help", line: "This is okay for now, but it needs some help soon.", color: "#ca8a04", soft: "#fef9c3", face: "\u{1F610}", rank: 2 },
  D: { word: "Needs work", line: "This is not working well. It needs work.", color: "#ea580c", soft: "#ffedd5", face: "\u{1F61F}", rank: 3 },
  F: { word: "Fix this now", line: "This needs fixing now, before it causes damage.", color: "#dc2626", soft: "#fee2e2", face: "\u{1F6A8}", rank: 4 },
};

export const PARTS: { key: keyof CardData["grades"]; name: string; icon: string; what: string; why: string }[] = [
  { key: "gutters", name: "Gutters", icon: "\u{1F327}\u{FE0F}", what: "The channels along the edge of your roof that catch the rain.", why: "When they are blocked, rain spills over and can soak your walls and ground." },
  { key: "downspouts", name: "Downspouts", icon: "\u{1F6B0}", what: "The pipes that carry rain from the gutters down to the ground.", why: "When they clog, water backs up and pools next to your house." },
  { key: "roofCleaning", name: "Roof", icon: "\u{1F3E0}", what: "The top of your home that keeps the rain out.", why: "Moss and dirt hold water against the roof, which wears it out faster." },
  { key: "woodFascia", name: "Wood trim", icon: "\u{1FAB5}", what: "The wood board along the roof edge that holds your gutters.", why: "Wet or rotten wood can let the gutters pull away." },
  { key: "solarPanels", name: "Solar panels", icon: "☀\u{FE0F}", what: "The panels that make power from the sun.", why: "Dirty panels make less power." },
  { key: "pressureWashing", name: "Driveway and paths", icon: "\u{1F9FD}", what: "Your driveway, walkways, patio and outside walls.", why: "Dirt and stains build up and can get slippery." },
];

const AREA_OF: Record<string, keyof CardData["grades"]> = { Gutters: "gutters", Downspouts: "downspouts", "Roof Cleaning": "roofCleaning", "Wood Fascia": "woodFascia", "Solar Panels": "solarPanels", "Pressure Washing": "pressureWashing" };

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** Customer facing text never has dashes or hyphens. */
const clean = (s: string) => s.replace(/\s*[‒-―]\s*/g, ", ").replace(/(\w)-(\w)/g, "$1 $2").replace(/\s+-\s+/g, ", ");

/** What we suggest for one area, in plain words, from what the tech ticked. Pure. */
export function suggestion(area: string, actions: string[], feet: number | null | undefined, count: number | null | undefined, why: string | null | undefined): string[] {
  const out: string[] = [];
  const has = (a: string) => actions.includes(a);
  const n = (re: RegExp) => { const m = re.exec(why ?? ""); return m ? Number(m[1]) : null; };
  if (area === "Gutters") {
    if (has("Clean")) out.push("Clean out the gutters so the rain can flow again.");
    if (has("Guards")) out.push(`Put covers on the gutters so leaves stay out${feet ? ` (about ${feet} feet)` : ""}. No more clogs.`);
    if (has("Repair")) out.push("Fix the parts of the gutters that leak or sag.");
    if (has("Replace")) out.push(`Put in new gutters${feet ? ` (about ${feet} feet)` : ""}.`);
  }
  if (area === "Downspouts") {
    const add = n(/add\s*(\d+)/i), filters = n(/(\d+)\s*filters?/i) ?? count ?? null;
    if (has("Add new")) out.push(`Add ${add ? plural(add, "more downspout", "more downspouts") : "more downspouts"} so the rain gets away from your house faster.`);
    if (has("Filters")) out.push(`Put ${filters ? plural(filters, "filter", "filters") : "filters"} in the downspouts so they do not clog.`);
    if (has("Replace")) out.push(`Replace ${count ? plural(count, "downspout", "downspouts") : "the broken downspouts"}.`);
    if (has("Repair")) out.push("Fix the downspouts that are loose or leaking.");
  }
  if (area === "Roof Cleaning") {
    const moss = /moss/i.test(why ?? "");
    if (has("Full roof")) out.push(moss ? "Take the moss off the whole roof and treat it so it does not grow back." : "Clean and treat the whole roof.");
    if (has("Half roof")) out.push(moss ? "Take the moss off the side of the roof that has it, and treat it so it does not grow back." : "Clean and treat the part of the roof that needs it.");
    if (has("Spot treatment")) out.push("Treat the few spots on the roof that need it.");
  }
  if (area === "Wood Fascia") {
    if (has("Repair")) out.push("Fix the damaged wood trim.");
    if (has("Replace")) out.push("Replace the damaged wood trim.");
  }
  if (area === "Solar Panels") {
    if (has("Clean")) out.push(`Wash ${count ? plural(count, "solar panel", "solar panels") : "the solar panels"} so they make more power.`);
    if (has("Remove nests")) out.push("Clear out the nests under the panels.");
  }
  if (area === "Pressure Washing" && actions.length) {
    const spots = actions.map((a) => ({ Driveway: "driveway", Walkway: "walkways", Patio: "patio", House: "outside walls" })[a] ?? a.toLowerCase());
    const list = spots.length > 1 ? spots.slice(0, -1).join(", ") + " and " + spots[spots.length - 1] : spots[0];
    out.push(`Wash the ${list} so they look new again.`);
  }
  return out.map(clean);
}

function date(d: string | null): string {
  if (!d) return "";
  const t = new Date(d + "T12:00:00Z");
  return isNaN(t.getTime()) ? "" : t.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** The parts of the home, worst first, each with its grade and what we suggest. Pure. */
export function cardParts(c: CardData) {
  return PARTS.map((p) => {
    const g = c.grades[p.key] ?? null;
    const rec = c.recommendations.find((r) => AREA_OF[r.area] === p.key);
    return { ...p, grade: g, tone: g && g !== "NA" ? TONES[g] : null, found: rec?.why ? clean(rec.why) : null, todo: rec ? suggestion(rec.area, rec.actions, rec.feet, rec.count, rec.why) : [] };
  }).filter((p) => p.grade !== "NA" && (p.tone || p.todo.length));
}

/** The whole customer page. */
export function cardReportHtml(rc: Pick<ReportCard, "card" | "project_name" | "address"> & { job_photos?: JobPhoto[] }, opts: { firstName?: string; phone?: string } = {}): string {
  const c = rc.card;
  const first = clean((opts.firstName ?? (rc.project_name ?? "").split(/\s+/)[0] ?? "").trim()) || "there";
  const parts = cardParts(c);
  const help = parts.filter((p) => p.tone && p.tone.rank >= 2).sort((a, b) => (b.tone?.rank ?? 0) - (a.tone?.rank ?? 0));
  const ups = parts.filter((p) => !help.includes(p) && p.todo.length);
  const good = parts.filter((p) => !help.includes(p) && !ups.includes(p));
  const worst = help[0]?.tone;
  const phone = opts.phone ?? "916 571 6644";
  const tel = "+1" + phone.replace(/\D/g, "").slice(-10);
  const did = c.servicedToday.filter((s) => s !== "Other");
  const pics = (rc.job_photos ?? []).filter((x) => x.chosen);
  const shot = (x: JobPhoto, label?: string) => `<figure class="shot"><a href="${esc(x.full)}" target="_blank" rel="noopener"><img src="${esc(x.full)}" alt="${esc(x.caption)}" loading="lazy"></a>${label ? `<span class="lab">${esc(label)}</span>` : ""}${x.crew || x.caption ? `<figcaption>${esc(clean(x.crew || x.caption))}</figcaption>` : ""}</figure>`;
  const problemPics = (key: string) => pics.filter((x) => x.area === key && x.kind !== "after").slice(0, 3);
  const pairs = PARTS.map((p) => ({ p, before: pics.find((x) => x.area === p.key && x.kind === "before"), after: pics.find((x) => x.area === p.key && x.kind === "after") })).filter((x) => x.after);
  const buckets = c.bucketsRemoved ?? 0;

  const tile = (p: (typeof parts)[number]) => `<div class="tile" style="--c:${p.tone?.color ?? "#94a3b8"};--s:${p.tone?.soft ?? "#f1f5f9"}"><div class="ic">${p.icon}</div><div class="nm">${esc(p.name)}</div><div class="gr">${esc(p.grade ?? "")}</div><div class="wd">${esc(p.tone?.word ?? "Not checked")}</div></div>`;
  const helpCard = (p: (typeof parts)[number], i: number) => `
    <section class="help" style="--c:${p.tone && p.tone.rank >= 2 ? p.tone.color : "#2563eb"};--s:${p.tone && p.tone.rank >= 2 ? p.tone.soft : "#dbeafe"}">
      <div class="hh"><div class="num">${i + 1}</div><div class="hi">${p.icon}</div><div class="ht"><h3>Your ${esc(p.name.toLowerCase())}</h3><span class="pill">${p.tone && p.tone.rank >= 2 ? `${p.tone.face} ${esc(p.tone.word)}` : "\u{1F44D} Good, with one upgrade"}</span></div></div>
      <p class="what"><b>What is it?</b> ${esc(p.what)}</p>
      <p>${esc(p.tone && p.tone.rank >= 2 ? p.tone.line : "This is working now. Our tech suggests an upgrade to keep it that way.")}</p>
      ${p.found ? `<p class="found"><b>What our tech saw:</b> “${esc(p.found)}”</p>` : ""}
      ${problemPics(p.key).length ? `<div class="shots">${problemPics(p.key).map((x) => shot(x)).join("")}</div>` : ""}
      <p class="why"><b>Why it matters:</b> ${esc(p.why)}</p>
      ${p.todo.length ? `<div class="todo"><b>What we suggest</b><ul>${p.todo.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>` : ""}
    </section>`;

  const headline = !help.length ? (ups.length ? "Good news. Your home is in good shape." : "Great news. Everything we checked is in good shape.") : `We found ${plural(help.length, "thing", "things")} that ${help.length === 1 ? "needs" : "need"} some help.`;
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Your Dunzo Health Report Card</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Nunito:wght@500;700;800;900&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}body{margin:0;font-family:Nunito,system-ui,sans-serif;background:#f4f7fb;color:#0f172a;font-size:18px;line-height:1.5}
.wrap{max-width:720px;margin:0 auto;padding:20px 16px 48px}
.top{background:#fff;color:#1e3a5f;border-radius:24px;padding:22px;position:relative;overflow:hidden;border:3px solid #e2e8f0}.top .logo{display:block;width:210px;max-width:70%;height:auto;margin-bottom:6px}
.top h1{font-size:30px;line-height:1.15;margin:10px 0 6px;font-weight:900}.top p{margin:0;color:#475569}
.top .house{position:absolute;right:-6px;bottom:-14px;font-size:96px;opacity:.12}
.big{margin-top:18px;border-radius:24px;padding:20px 22px;background:${worst ? worst.soft : TONES.A.soft};border:3px solid ${worst ? worst.color : TONES.A.color};display:flex;gap:16px;align-items:center}
.big .f{font-size:56px;line-height:1}.big h2{margin:0;font-size:24px;font-weight:900;line-height:1.2}.big p{margin:4px 0 0}
h2.sec{font-size:22px;font-weight:900;margin:30px 4px 12px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.tile{background:#fff;border-radius:20px;padding:16px 10px;text-align:center;border:3px solid var(--s);box-shadow:0 2px 0 var(--s)}
.tile .ic{font-size:40px;line-height:1}.tile .nm{font-weight:800;margin-top:8px;font-size:16px}.tile .gr{margin:10px auto 6px;width:54px;height:54px;border-radius:50%;background:var(--c);color:#fff;font-weight:900;font-size:28px;display:grid;place-items:center}.tile .wd{font-weight:800;color:var(--c);font-size:15px}
.key{display:flex;flex-wrap:wrap;gap:8px;margin:14px 4px 0;font-size:14px}.key span{display:inline-flex;align-items:center;gap:6px;background:#fff;border-radius:99px;padding:4px 10px;font-weight:700}.key i{width:12px;height:12px;border-radius:50%;display:inline-block}
.help{background:#fff;border-radius:24px;padding:20px;margin-bottom:16px;border-left:10px solid var(--c)}
.hh{display:flex;align-items:center;gap:12px}.num{width:34px;height:34px;border-radius:50%;background:var(--c);color:#fff;font-weight:900;display:grid;place-items:center;flex:none}.hi{font-size:40px;line-height:1}.ht h3{margin:0;font-size:22px;font-weight:900}
.pill{display:inline-block;margin-top:4px;background:var(--s);color:var(--c);font-weight:900;border-radius:99px;padding:3px 12px;font-size:15px}
.help p{margin:12px 0 0}.what{color:#475569}.found{background:#f8fafc;border-radius:14px;padding:10px 14px}
.todo{margin-top:14px;background:var(--s);border-radius:16px;padding:14px 16px}.todo ul{margin:6px 0 0;padding-left:22px}.todo li{margin:6px 0;font-weight:700}
.goods{background:#fff;border-radius:24px;padding:8px 20px}.gd{display:flex;align-items:center;gap:12px;padding:12px 0;border-top:2px solid #f1f5f9}.gd:first-child{border-top:0}.gd .ic{font-size:30px}.gd b{flex:1}.gd .ok{color:#16a34a;font-weight:900}
.did{background:#fff;border-radius:24px;padding:20px}.chips{display:flex;flex-wrap:wrap;gap:8px}.chip{background:#e0f2fe;color:#075985;border-radius:99px;padding:6px 14px;font-weight:800;font-size:16px}
.buckets{margin-top:14px;font-size:34px;letter-spacing:4px}.buckets small{display:block;font-size:17px;letter-spacing:0;font-weight:700;color:#475569}
.next{margin-top:16px;background:#1e3a5f;color:#fff;border-radius:24px;padding:20px 22px}.next h2{margin:0 0 6px;font-size:22px;font-weight:900}.next p{margin:6px 0 0;opacity:.95}
.call{display:block;text-align:center;margin-top:14px;background:#fbbf24;color:#1e3a5f;font-weight:900;font-size:20px;padding:16px;border-radius:18px;text-decoration:none}
.shots{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:14px}.shots.two{grid-template-columns:1fr 1fr}
.shot{margin:0;position:relative}.shot img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:16px;display:block;background:#e2e8f0}.shot figcaption{font-size:14px;color:#475569;margin-top:6px;line-height:1.35}
.shot .lab{position:absolute;left:10px;top:10px;background:#0f172a;color:#fff;font-weight:900;font-size:14px;border-radius:99px;padding:3px 12px}
.pair{margin-top:16px}.pair b{font-size:18px}
.foot{text-align:center;color:#64748b;font-size:14px;margin-top:22px}
@media(max-width:520px){body{font-size:17px}.top h1{font-size:26px}.grid{grid-template-columns:repeat(2,1fr)}}
</style></head><body><div class="wrap">
<header class="top"><img class="logo" src="${DUNZO_LOGO}" alt="Dunzo Gutters"><h1>Hi ${esc(first)}, here is your Dunzo Health Report Card</h1><p>${esc(date(c.date))}${rc.address ? ` at ${esc(clean(rc.address))}` : ""}</p><div class="house">\u{1F3E1}</div></header>
<div class="big"><div class="f">${worst ? worst.face : TONES.A.face}</div><div><h2>${esc(headline)}</h2><p>${help.length ? "Look for the colours below. Green is good. Yellow, orange and red need help." : ups.length ? `We also have ${plural(ups.length, "upgrade", "upgrades")} that will keep it that way.` : "Thank you for looking after your home."}</p></div></div>
<h2 class="sec">Your home's report card</h2>
<div class="grid">${parts.map(tile).join("")}</div>
<div class="key">${(["A", "B", "C", "D", "F"] as const).map((g) => `<span><i style="background:${TONES[g].color}"></i>${g} ${esc(TONES[g].word)}</span>`).join("")}</div>
${help.length ? `<h2 class="sec">What needs help</h2>${help.map(helpCard).join("")}` : ""}
${ups.length ? `<h2 class="sec">Upgrades we suggest</h2>${ups.map((p, i) => helpCard(p, help.length + i)).join("")}` : ""}
${good.length ? `<h2 class="sec">What is in good shape</h2><div class="goods">${good.map((p) => `<div class="gd"><span class="ic">${p.icon}</span><b>${esc(p.name)}</b><span class="ok">${p.tone?.face ?? ""} ${esc(p.tone?.word ?? "")}</span></div>`).join("")}</div>` : ""}
${did.length || buckets || pairs.length ? `<h2 class="sec">What we did today</h2><div class="did">${did.length ? `<div class="chips">${did.map((d) => `<span class="chip">✔\u{FE0F} ${esc(d)}</span>`).join("")}</div>` : ""}${pairs.length ? pairs.map((x) => `<div class="pair"><b>${x.p.icon} ${esc(x.p.name)}</b><div class="shots two">${x.before ? shot(x.before, "Before") : ""}${shot(x.after!, "After")}</div></div>`).join("") : ""}${buckets ? `<div class="buckets">${"\u{1FAA3}".repeat(Math.min(buckets, 10))}<small>We pulled ${plural(buckets, "big bucket", "big buckets")} of gunk out of your gutters.</small></div>` : ""}</div>` : ""}
<div class="next"><h2>What happens next</h2><p>${help.length || ups.length ? "We will send you your options and prices. You pick what you want. Nothing happens until you say yes." : "Nothing to do right now."}</p>${c.nextVisit === "Spring" || c.nextVisit === "Fall" ? `<p>We suggest your next visit in the ${c.nextVisit.toLowerCase()}.</p>` : ""}
<a class="call" href="tel:${tel}">\u{1F4DE} Questions? Call or text ${esc(phone)}</a></div>
<p class="foot">From the Dunzo Gutters team. Licensed and insured.</p>
</div></body></html>`;
  return body;
}
