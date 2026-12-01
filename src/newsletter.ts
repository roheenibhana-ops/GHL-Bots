import { runAgent, type Turn } from "./agents";
import { plainPunctuation } from "./bot";
import { ccGet, ccProjectPhotos, ccSearchProjects, ccToken, photoUrl, type CcPhoto } from "./companycam";
import { contentProblems, seasonNote } from "./content";
import { sb } from "./db";
import { credsFor, ghlRaw } from "./ghl";
import { BUSINESS_KNOWLEDGE, SITE_LINKS } from "./knowledge";
import { livePlaybook, marketingInsights } from "./library";
import { dialsText, loadAgent } from "./playbook";
import type { Account, Env } from "./types";

/**
 * The weekly email newsletter, written by the app.
 * The writer reads the last few issues that really went out (from GoHighLevel) to carry on in the same voice, picks real
 * job photos from CompanyCam, and writes this week's issue. It is saved straight into GoHighLevel as a finished email template
 * (owner's decision, 2026-12-01: he reads it there when he schedules it). The app never schedules or sends a newsletter itself.
 */
const NAME: Record<Account, string> = { dunzo: "Dunzo Gutters", lights: "Santa's Lights" };
const WRITER: Record<Account, string> = { dunzo: "scoop", lights: "comet" };
/** Brand details taken from the newsletters already going out. */
const BRAND: Record<Account, { logo: string; ink: string; accent: string; accentInk: string; soft: string; head: string }> = {
  dunzo: { logo: "https://storage.googleapis.com/msgsndr/02Q5MMKL3qGBswKENNYj/media/68940e8a7ec10e725c8adedc.png", ink: "#0b1d38", accent: "#ffbc00", accentInk: "#0b1d38", soft: "#eef2f8", head: "#ffffff" }, // the Dunzo logo is dark, so its header is white
  lights: { logo: "https://storage.googleapis.com/msgsndr/uMVeCb8cHxW6gdPcP8Oq/media/689426417ec10e43598d61e1.png", ink: "#0b1d38", accent: "#d62828", accentInk: "#ffffff", soft: "#f0f4f8", head: "#ffffff" }, // white too: the logo did not show on navy
};

export interface Section { heading: string; paragraphs: string[]; bullets?: string[]; photo?: number | null; button?: { label: string; url: string } | null }
export interface Issue { subject: string; preview: string; sections: Section[]; signoff?: string }
export interface Photo { url: string; caption: string }
export interface Saved { week: string; issue: Issue; photos: Photo[]; html: string; problems: string[]; status: "draft" | "saved"; templateId?: string | null; savedAt?: string }

// ---------- What already went out ----------
type Sched = { name?: string; subject?: string; status?: string; createdAt?: string | number; dateAdded?: string | number; downloadUrl?: string };
const stamp = (v: string | number | undefined) => (typeof v === "number" ? v : Date.parse(String(v ?? "")) || 0);

/** An email's HTML as plain words. Pure. */
export function emailText(html: string): string {
  return html.replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
}

/** The subjects of recent issues, and the full words of the newest few, so this week's carries on from them. */
async function pastIssues(env: Env, a: Account, full = 4): Promise<{ subjects: string[]; texts: string[] }> {
  const c = credsFor(env, a);
  const d = await ghlRaw<{ schedules?: Sched[] }>(c, "GET", `/emails/schedule?locationId=${c.locationId}&limit=100`);
  const done = (d.schedules ?? []).filter((s) => s.status === "complete" || s.status === "active").sort((x, y) => stamp(y.createdAt ?? y.dateAdded) - stamp(x.createdAt ?? x.dateAdded));
  const texts: string[] = [];
  for (const s of done.slice(0, full)) {
    if (!s.downloadUrl) continue;
    const html = await fetch(s.downloadUrl).then((r) => (r.ok ? r.text() : "")).catch(() => "");
    if (html) texts.push(`SUBJECT: ${s.subject ?? ""}\n${emailText(html).replace(/Copyright ©[\s\S]*$/, "").slice(0, 3200)}`);
  }
  return { subjects: done.slice(0, 40).map((s) => (s.subject ?? "").trim()).filter(Boolean), texts };
}

// ---------- Real job photos ----------
/** url is a small copy for choosing; big is the full size one that goes in the email (CompanyCam's small copy is only 300 wide). */
type Cand = { url: string; job: string; big?: string };
/**
 * The crew's most recent photos across every job, a few per job, for the chooser to look through.
 * Read from the company wide photo list, because most recent projects are new clients with no photos yet.
 */
async function candidatePhotos(env: Env, max = 14): Promise<Cand[]> {
  if (!ccToken(env)) return [];
  const r = (await ccGet<{ data?: (CcPhoto & { project_id?: string })[] } | (CcPhoto & { project_id?: string })[]>(env, "/photos", { per_page: 60 })) as { data?: (CcPhoto & { project_id?: string })[] } | (CcPhoto & { project_id?: string })[];
  const out: Cand[] = [];
  const per = new Map<string, number>();
  for (const ph of Array.isArray(r) ? r : r.data ?? []) {
    const job = String(ph.project_id ?? "");
    const url = photoUrl(ph, "view");
    if (!url || (per.get(job) ?? 0) >= 3 || out.length >= max) continue;
    per.set(job, (per.get(job) ?? 0) + 1);
    out.push({ url, job, big: photoUrl(ph, "full") ?? url });
  }
  return out;
}

/**
 * Photos from this company's own recent customers: the people who just had a job finished, approved a quote or were sent
 * one, looked up in CompanyCam by name. This keeps gutter photos in the gutter newsletter and lights in the lights one.
 */
async function customerPhotos(env: Env, a: Account, max = 14): Promise<Cand[]> {
  if (!ccToken(env)) return [];
  const since = new Date(Date.now() - 45 * 86_400_000).toISOString();
  const runs = await sb<{ subject: string; flow: string }[]>(env, "GET", `flow_runs?account=eq.${a}&flow=in.(job_completed,quote_approved,quote_sent)&created_at=gte.${since}&select=subject,flow&order=created_at.desc&limit=200`);
  // Finished jobs first: they are the ones with after photos.
  const rank = (f: string) => (f === "job_completed" ? 0 : f === "quote_approved" ? 1 : 2);
  const names = [...new Set(runs.sort((x, y) => rank(x.flow) - rank(y.flow)).map((r) => r.subject.replace(/\s+/g, " ").trim()).filter((n) => n.split(" ").length >= 2))].slice(0, 8);
  const out: Cand[] = [];
  for (const name of names) {
    if (out.length >= max) break;
    const hit = (await ccSearchProjects(env, name).catch(() => [])).find((p) => p.name.replace(/\s+/g, " ").trim().toLowerCase() === name.toLowerCase() && (p.photo_count ?? 1) > 0);
    if (!hit) continue;
    for (const ph of (await ccProjectPhotos(env, hit.id, 12).catch(() => [])).slice(0, 4)) { const url = photoUrl(ph, "view"); if (url && out.length < max) out.push({ url, job: hit.id, big: photoUrl(ph, "full") ?? url }); }
  }
  return out;
}

/** The pictures already uploaded to the company's GoHighLevel media library, newest first. The fallback when CompanyCam has nothing usable. */
async function mediaPhotos(env: Env, a: Account, max = 14): Promise<Cand[]> {
  const c = credsFor(env, a);
  const d = await ghlRaw<{ files?: { url?: string; contentType?: string; name?: string; size?: number }[] }>(c, "GET", `/medias/files?altId=${c.locationId}&altType=location&type=file&sortBy=createdAt&sortOrder=desc&limit=60`);
  return (d.files ?? []).filter((f) => f.url && /^image\/(jpe?g|png|webp)$/i.test(f.contentType ?? "") && (f.size ?? 0) < 1_500_000).slice(0, max).map((f) => ({ url: f.url as string, job: "media library" }));
}

/** This week's pictures: recent customers' job photos in CompanyCam, then the crew's latest photos, then the GoHighLevel media library. */
async function weeklyPhotos(env: Env, a: Account): Promise<Photo[]> {
  const fromCustomers = await pickPhotos(env, a, await customerPhotos(env, a).catch(() => []));
  if (fromCustomers.length) return fromCustomers;
  const fromCrew = await pickPhotos(env, a, await candidatePhotos(env).catch(() => []));
  if (fromCrew.length) return fromCrew;
  return pickPhotos(env, a, await mediaPhotos(env, a).catch(() => []));
}

/** Reads the photo chooser's answer. Pure. */
export function parsePicks(raw: string, count: number): { photo: number; caption: string }[] {
  const m = raw.match(/\[[\s\S]*\]/);
  try {
    const j = JSON.parse(m ? m[0] : "[]") as { photo?: unknown; caption?: unknown }[];
    return j.filter((x) => Number.isInteger(x.photo) && (x.photo as number) >= 1 && (x.photo as number) <= count && typeof x.caption === "string").slice(0, 3).map((x) => ({ photo: x.photo as number, caption: plainPunctuation(String(x.caption)).slice(0, 110) }));
  } catch { return []; }
}

async function pickPhotos(env: Env, a: Account, pool: Cand[], why?: string[]): Promise<Photo[]> {
  if (!pool.length) return [];
  const content: Exclude<Turn["content"], string> = [];
  pool.forEach((p, i) => { content.push({ type: "text", text: `Photo ${i + 1}:` }); content.push({ type: "image", source: { type: "url", url: p.url } }); });
  content.push({ type: "text", text: "Choose now." });
  const system = `You choose photos for the weekly email newsletter of ${NAME[a]}, a Sacramento ${a === "dunzo" ? "gutter, roof and exterior cleaning" : "Christmas and permanent lighting"} company. These are the company's own pictures: recent job photos from the crew, or pictures from its media library. Pick up to 3 that would look good in the newsletter and clearly show ${a === "dunzo" ? "gutters, roofs, downspouts, or the crew at work on them" : "lights on a home, or the crew installing them"}. NEVER pick a photo that shows a person's face, a house number, a street sign, a licence plate, paperwork, a form or a screen, and never a blurry or dark one. If none are right, pick none. Reply with ONLY a JSON list like [{"photo": 2, "caption": "A short friendly caption"}]. Captions: under 12 words, describe only what is visible, never name a person or a place, no dashes or hyphens.`;
  const raw = await runAgent(env, { name: "report", system, maxTokens: 600, model: env.BOT_MODEL }, [{ role: "user", content }]).catch((e) => "ERROR " + (e as Error).message);
  if (why) why.push(raw.slice(0, 300));
  return parsePicks(raw, pool.length).map((p) => ({ url: pool[p.photo - 1].big ?? pool[p.photo - 1].url, caption: p.caption }));
}

/** Read only: which crew photos were on offer and which were chosen, to see why an issue has none. */
export async function photoLook(env: Env, a: Account) {
  const why: string[] = [];
  let pool = await customerPhotos(env, a).catch((e) => { why.push("customers: " + (e as Error).message); return []; });
  let picked = await pickPhotos(env, a, pool, why);
  const customersOffered = pool.length;
  if (!picked.length) { pool = await candidatePhotos(env).catch((e) => { why.push("crew: " + (e as Error).message); return []; }); picked = await pickPhotos(env, a, pool, why); }
  const media = picked.length ? [] : await mediaPhotos(env, a).catch(() => []);
  const fromMedia = picked.length ? [] : await pickPhotos(env, a, media, why);
  return { customersOffered, offered: pool.length, jobs: new Set(pool.map((p) => p.job)).size, picked, mediaOffered: media.length, fromMedia, said: why };
}

// ---------- Writing ----------
const tidy = (s: unknown, max = 900) => plainPunctuation(String(s ?? "").replace(/\s+/g, " ").trim()).slice(0, max);

/** Reads the writer's answer into an issue, tidied to house style (no dashes or hyphens). Null when it is not usable. Pure. */
export function parseIssue(raw: string, photos: number): Issue | null {
  const m = raw.match(/\{[\s\S]*\}/);
  try {
    const j = JSON.parse(m ? m[0] : "") as { subject?: unknown; preview?: unknown; signoff?: unknown; sections?: unknown };
    const sections = (Array.isArray(j.sections) ? j.sections : []).map((x): Section => {
      const s = x as { heading?: unknown; paragraphs?: unknown; bullets?: unknown; photo?: unknown; button?: { label?: unknown; url?: unknown } | null };
      const url = String(s.button?.url ?? "").trim();
      return {
        heading: tidy(s.heading, 120),
        paragraphs: (Array.isArray(s.paragraphs) ? s.paragraphs : []).map((p) => tidy(p)).filter(Boolean).slice(0, 6),
        bullets: (Array.isArray(s.bullets) ? s.bullets : []).map((p) => tidy(p, 240)).filter(Boolean).slice(0, 6),
        photo: Number.isInteger(s.photo) && (s.photo as number) >= 1 && (s.photo as number) <= photos ? (s.photo as number) : null,
        // A button only survives when its link is on the approved list, copied exactly.
        button: s.button?.label && SITE_LINKS.includes(url) ? { label: tidy(s.button.label, 40), url } : null,
      };
    }).filter((s) => s.heading && (s.paragraphs.length || s.bullets?.length)).slice(0, 5);
    const subject = tidy(j.subject, 90);
    if (!subject || sections.length < 2) return null;
    return { subject, preview: tidy(j.preview, 140), sections, signoff: tidy(j.signoff, 160) || undefined };
  } catch { return null; }
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The finished email. Plain tables and inline styles, so it looks the same in every mail app. Pure. */
export function renderIssue(a: Account, issue: Issue, photos: Photo[]): string {
  const b = BRAND[a], font = "'Poppins', Arial, Helvetica, sans-serif";
  const p = (t: string) => `<p style="margin:0 0 14px;font:400 16px/1.6 ${font};color:#1f2937;">${esc(t)}</p>`;
  const sec = issue.sections.map((s, i) => {
    const ph = s.photo ? photos[s.photo - 1] : null;
    return `<tr><td style="padding:${i ? 26 : 30}px 32px 0;">
<h2 style="margin:0 0 12px;font:700 ${i ? 21 : 26}px/1.25 ${font};color:${b.ink};">${esc(s.heading)}</h2>
${ph ? `<img src="${esc(ph.url)}" alt="${esc(ph.caption)}" width="536" style="display:block;width:100%;max-width:536px;height:auto;border-radius:10px;margin:0 0 8px;"><p style="margin:0 0 14px;font:400 13px/1.4 ${font};color:#6b7280;">${esc(ph.caption)}</p>` : ""}
${s.paragraphs.map(p).join("\n")}
${s.bullets?.length ? `<ul style="margin:0 0 14px;padding-left:22px;font:400 16px/1.6 ${font};color:#1f2937;">${s.bullets.map((x) => `<li style="margin-bottom:6px;">${esc(x)}</li>`).join("")}</ul>` : ""}
${s.button ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 6px;"><tr><td style="background:${b.accent};border-radius:8px;"><a href="${esc(s.button.url)}" style="display:inline-block;padding:13px 26px;font:700 16px ${font};color:${b.accentInk};text-decoration:none;">${esc(s.button.label)}</a></td></tr></table>` : ""}
</td></tr>${i < issue.sections.length - 1 ? `<tr><td style="padding:24px 32px 0;"><div style="border-top:1px solid #e5e7eb;font-size:0;line-height:0;">&nbsp;</div></td></tr>` : ""}`;
  }).join("\n");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(issue.subject)}</title></head>
<body style="margin:0;padding:0;background:${b.soft};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(issue.preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${b.soft};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;">
<tr><td align="center" style="background:${b.head};padding:22px 32px;${b.head === "#ffffff" ? `border-bottom:3px solid ${b.accent};` : ""}"><img src="${b.logo}" alt="${NAME[a]}" height="64" style="display:block;height:64px;width:auto;border:0;"></td></tr>
<tr><td align="right" style="padding:10px 32px 0;font:400 12px ${font};"><a href="{{email.view_in_browser_url}}" style="color:#6b7280;">View this email in browser</a></td></tr>
${sec}
${issue.signoff ? `<tr><td style="padding:22px 32px 0;"><p style="margin:0;font:600 16px/1.6 ${font};color:${b.ink};">${esc(issue.signoff)}</p></td></tr>` : ""}
<tr><td style="padding:30px 32px 30px;"><div style="border-top:1px solid #e5e7eb;padding-top:18px;font:400 13px/1.6 Arial,Helvetica,sans-serif;color:#6b7280;text-align:center;">Copyright © {{right_now.year}} {{location.name}}, All rights reserved.<br>Our e-mail address is: {{location.email}}<br><br>Want to change how you receive these emails?<br>You can <a href="{{email.unsubscribe_link}}" style="color:#6b7280;">unsubscribe from this list</a>.</div></td></tr>
</table></td></tr></table></body></html>`;
}

const issueWords = (i: Issue) => [i.subject, i.preview, i.signoff ?? "", ...i.sections.flatMap((s) => [s.heading, ...s.paragraphs, ...(s.bullets ?? []), s.button?.url ?? ""])].join("\n");
/** The Pacific date of the Monday of this week: one issue per company per week. */
export function weekOf(now = new Date()): string {
  const d = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(now) + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** The day an issue goes out: Dunzo on the Wednesday of its week, Santa's Lights on the Friday. Pure. */
export function sendDay(a: Account, week: string): string {
  const d = new Date(week + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + (a === "dunzo" ? 2 : 4));
  return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(d);
}

/** Weeks with no newsletter (the Monday of each, in NEWSLETTER_SKIP). The Monday run leaves these alone. Pure. */
export const skipWeek = (list: string | undefined, week: string) => (list ?? "").split(",").map((x) => x.trim()).includes(week);

const rows = (env: Env, a: Account, limit = 3) => sb<{ id: number; body: Saved; created_at: string }[]>(env, "GET", `library?kind=eq.newsletter&company=eq.${a}&select=id,body,created_at&order=id.desc&limit=${limit}`);
export const newsletters = async (env: Env) => ({ dunzo: await rows(env, "dunzo"), lights: await rows(env, "lights") });

/** Writes this week's issue for one company and keeps it as a draft. Nothing is sent and nothing is saved to GoHighLevel. */
export async function draftNewsletter(env: Env, a: Account, opts: { force?: boolean; note?: string; photos?: Photo[]; week?: string; ownTemplate?: boolean } = {}): Promise<{ id?: number; status: string; subject?: string; problems?: string[]; inGhl?: string }> {
  const week = opts.week && /^\d{4}-\d{2}-\d{2}$/.test(opts.week) ? opts.week : weekOf();
  const mine = await rows(env, a, 6);
  if (!opts.force && mine.some((r) => r.body.week === week)) return { status: "already written this week" };
  const past = await pastIssues(env, a);
  // Issues the app has written that have not gone out yet count as well, so the next one does not repeat them.
  past.subjects.unshift(...mine.map((r) => r.body.issue.subject));
  if (mine[0]) past.texts.unshift(`SUBJECT: ${mine[0].body.issue.subject}\n${issueWords(mine[0].body.issue).slice(0, 3000)}`);
  const photos = opts.photos ?? (await weeklyPhotos(env, a));
  const live = await loadAgent(env, WRITER[a]);
  const system = [
    `You write the weekly email newsletter for ${NAME[a]}, a Sacramento area company run by Clark. Its sister company is ${a === "dunzo" ? "Santa's Lights (Christmas and permanent lighting)" : "Dunzo Gutters (gutters, roofs and exterior cleaning)"}.`,
    "THE JOB: write THIS week's issue so it reads as the next one in the series below. Same voice, same kind of humour, same running jokes and characters where the series has them. It should be genuinely funny and fun to read, the kind of email a neighbour forwards. Never repeat a subject line, a joke or a topic angle from the recent issues.",
    "FIXED RULES, never broken:",
    "- Facts (prices, offers, services, areas, guarantees, dates) come ONLY from the business knowledge below. Never take a price, offer or date from an old issue: old offers may have ended.",
    "- A playful made up scene or a running character from the series is fine when it is obviously a joke. Never present an invented story as a real customer, and never invent a review, a quote from a customer, a statistic or an award.",
    "- Never promise a specific day for any work. No em dashes and no hyphens anywhere. Emojis are fine in the subject and headings, sparingly.",
    "- Buttons: at most one per section, and the link must be copied exactly from the approved page list in the business knowledge. No other links anywhere.",
    photos.length ? `- You have ${photos.length} real job photo${photos.length > 1 ? "s" : ""} from the crew (listed below). Use each at most once, in the section it suits, by its number. Write around what the photo shows. Do not say whose home it is or where.` : "- There are no photos this week. Set photo to null everywhere.",
    "OUTPUT: reply with ONLY a JSON object, no other words:",
    '{"subject": "", "preview": "", "sections": [{"heading": "", "paragraphs": [""], "bullets": [""], "photo": null, "button": {"label": "", "url": ""}}], "signoff": ""}',
    "subject: under 70 characters. preview: the one line shown beside the subject in the inbox. sections: 3 or 4, the first is the main story, each with a heading and one to four short paragraphs. bullets and button are optional (use [] and null). signoff: one short line from the team, never from a named person.",
    "",
    "HOW YOU WRITE (set by Clark and editable by him):", live.instructions, dialsText(live.dials),
    "",
    marketingInsights(await livePlaybook(env, a)),
    "",
    "WHAT IS HAPPENING NOW:", seasonNote(new Date(), a),
    "",
    "BUSINESS KNOWLEDGE (the only facts you may use):", BUSINESS_KNOWLEDGE,
  ].filter((x) => x !== "").join("\n");
  const ask = [
    photos.length ? "THE PHOTOS YOU MAY USE:\n" + photos.map((p, i) => `${i + 1}. ${p.caption}`).join("\n") : "",
    "SUBJECT LINES ALREADY USED (never reuse or closely echo these):\n" + past.subjects.map((s) => "- " + s).join("\n"),
    "THE MOST RECENT ISSUES, newest first. Learn the voice and the running threads from them:\n\n" + past.texts.join("\n\n=====\n\n"),
    opts.note ? "A NOTE FROM THE OWNER FOR THIS ISSUE: " + opts.note.slice(0, 600) : "",
    `This issue goes out on ${sendDay(a, week)}. Write it for that day, not for today.`,
    "Write the issue.",
  ].filter(Boolean).join("\n\n");
  const agent = { name: WRITER[a], system, maxTokens: 3200, model: env.BOT_MODEL };
  let raw = await runAgent(env, agent, [{ role: "user", content: ask }]);
  let issue = parseIssue(raw, photos.length);
  let problems = issue ? contentProblems(issueWords(issue)) : ["The writer's answer could not be read."];
  // One more go when a rule was broken, telling the writer exactly what was wrong.
  if (!issue || problems.length) {
    raw = await runAgent(env, agent, [{ role: "user", content: ask }, { role: "assistant", content: raw.slice(0, 6000) }, { role: "user", content: `That cannot be used: ${problems.join(" ")} Write it again as the JSON object only, fixing that.` }]);
    const again = parseIssue(raw, photos.length);
    if (again) { issue = again; problems = contentProblems(issueWords(again)); }
  }
  if (!issue) throw new Error("The newsletter could not be written this time. Try again.");
  const body: Saved = { week, issue, photos, html: renderIssue(a, issue, photos), problems, status: "draft" };
  const [saved] = await sb<{ id: number }[]>(env, "POST", "library", { company: a, kind: "newsletter", body }, "return=representation");
  // The owner reads it in GoHighLevel when scheduling it, so a clean issue goes straight there as a template. It is still never
  // scheduled or sent from here. One that breaks a rule stays in the app until it is fixed.
  let inGhl = "";
  if (saved?.id && !problems.length) inGhl = await saveNewsletter(env, saved.id, opts.ownTemplate).then((r) => r.name, (e) => "not saved to GoHighLevel: " + (e as Error).message.slice(0, 120));
  return { id: saved?.id, status: "written", subject: issue.subject, problems, inGhl };
}

/** Adds crew photos to an issue that has none, one per section from the top, leaving every word as it is. */
export async function addPhotos(env: Env, id: number): Promise<{ added: number }> {
  const [row] = await sb<{ id: number; company: Account; body: Saved }[]>(env, "GET", `library?id=eq.${id}&kind=eq.newsletter&select=id,company,body`);
  if (!row) throw new Error("That newsletter was not found");
  const photos = await weeklyPhotos(env, row.company);
  if (!photos.length) return { added: 0 };
  const issue: Issue = { ...row.body.issue, sections: row.body.issue.sections.map((s, i) => ({ ...s, photo: i < photos.length ? i + 1 : null })) };
  await sb(env, "PATCH", `library?id=eq.${id}`, { body: { ...row.body, issue, photos, html: renderIssue(row.company, issue, photos), status: "draft" } }, "return=minimal");
  return { added: photos.length };
}

/** A person changed the words on Approvals: keep their version and rebuild the email. */
export async function editNewsletter(env: Env, id: number, issue: Issue): Promise<Saved> {
  const [row] = await sb<{ id: number; company: Account; body: Saved }[]>(env, "GET", `library?id=eq.${id}&kind=eq.newsletter&select=id,company,body`);
  if (!row) throw new Error("That newsletter was not found");
  const clean = parseIssue(JSON.stringify(issue), row.body.photos.length);
  if (!clean) throw new Error("It needs a subject and at least two sections");
  const body: Saved = { ...row.body, issue: clean, html: renderIssue(row.company, clean, row.body.photos), problems: contentProblems(issueWords(clean)), status: "draft" };
  await sb(env, "PATCH", `library?id=eq.${id}`, { body }, "return=minimal");
  return body;
}

/**
 * Approved: saves the email into GoHighLevel as a ready template. It is not scheduled and not sent. A person picks it under
 * Email Campaigns and schedules it. An issue that breaks a rule (a price or link that is not approved) cannot be saved.
 */
export async function saveNewsletter(env: Env, id: number, ownTemplate = false): Promise<{ templateId: string; name: string }> {
  const [row] = await sb<{ id: number; company: Account; body: Saved }[]>(env, "GET", `library?id=eq.${id}&kind=eq.newsletter&select=id,company,body`);
  if (!row) throw new Error("That newsletter was not found");
  if (row.body.problems.length) throw new Error("Fix this first: " + row.body.problems.join(" "));
  const c = credsFor(env, row.company);
  const name = `Weekly newsletter, for ${sendDay(row.company, row.body.week)} (written by the app)`;
  // One template per company, written over each week (owner's decision, 2026-12-01): he copies the code from it into his campaign.
  // ownTemplate: a second issue written ahead gets its own template, so the one still waiting to be sent is not written over.
  let templateId = row.body.templateId ?? (ownTemplate ? "" : (await rows(env, row.company, 12)).map((r) => r.body.templateId).find(Boolean) ?? "");
  if (!templateId) {
    const made = await ghlRaw<Record<string, unknown>>(c, "POST", "/emails/builder", { locationId: c.locationId, title: name, type: "html", updatedBy: "The Partridge Standard" });
    templateId = String(made.redirect ?? made.id ?? made._id ?? (made.template as { id?: string } | undefined)?.id ?? "");
    if (!templateId) throw new Error("GoHighLevel did not return the new email: " + JSON.stringify(made).slice(0, 160));
  }
  await ghlRaw(c, "POST", "/emails/builder/data", { locationId: c.locationId, templateId, updatedBy: "The Partridge Standard", editorType: "html", html: row.body.html, previewText: row.body.issue.preview, dnd: { elements: [], attrs: {}, templateSettings: {} } });
  // The name says which send it is for, and the subject and preview lines are filled in. Not worth failing the save over.
  await ghlRaw(c, "PATCH", `/emails/builder/${templateId}`, { locationId: c.locationId, name, subjectLine: row.body.issue.subject, previewText: row.body.issue.preview }).catch(() => undefined);
  await sb(env, "PATCH", `library?id=eq.${id}`, { body: { ...row.body, status: "saved", templateId, savedAt: new Date().toISOString() } }, "return=minimal");
  return { templateId, name };
}
