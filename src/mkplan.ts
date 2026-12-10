/**
 * The marketing plan (owner, 2026-12-10): one place for the year's promos, the content rhythm, and the social posts the
 * writers draft for a person to edit. A PLAN ONLY: nothing here sends a text, posts to social media or emails anyone.
 * The client's own plan lives in the library table (kind mkplan), never in the code.
 */
import { sb } from "./db";
import { contentProblems, draftContent } from "./content";
import type { Env } from "./types";

export type Co = "dunzo" | "lights" | "both";
export type Promo = { id: string; co: Co; name: string; start: string; end: string; offer: string; audience: string; channels: string; status: "idea" | "draft" | "ready" | "running" | "done"; notes?: string };
export type Post = { id: string; co: "dunzo" | "lights"; platform: string; week: string; title: string; text: string; photo?: string; hashtags?: string; status: "draft" | "approved" | "posted"; problems?: string[] };
export type Plan = {
  year: number;
  promos: Promo[];
  pillars: { name: string; what: string; share: string }[];
  rhythm: { co: Co; channel: string; often: string; what: string }[];
  months: { month: string; dunzo: string; lights: string }[];
  posts: Post[];
  notes?: string[];
  updated?: string;
};

const STATUSES = ["idea", "draft", "ready", "running", "done"];
const s = (x: unknown, n = 2000) => String(x ?? "").slice(0, n);
const day = (x: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x)) ? String(x) : "");
const co = (x: unknown): Co => (x === "dunzo" || x === "lights" ? x : "both");
const id = () => Math.random().toString(36).slice(2, 10);

/** Customer facing copy may not use hyphens or dashes (owner's rule). Links are left out of the check. Pure. */
export function dashProblems(text: string): string[] {
  const t = text.replace(/https?:\/\/\S+/g, "").replace(/#\S+/g, "");
  return /[–—]|\w-\w|\s-\s/.test(t) ? ["It uses a hyphen or a dash. Rewrite without them."] : [];
}
export const postProblems = (p: Pick<Post, "text" | "title">) => [...contentProblems(p.text), ...dashProblems(p.title + "\n" + p.text)];

/** Cleans whatever the page sends, so a bad save cannot break the plan. Pure. */
export function tidy(raw: Partial<Plan>): Plan {
  const r = raw ?? {};
  return {
    year: Number(r.year) || 2027,
    promos: (r.promos ?? []).slice(0, 200).map((p) => ({ id: s(p.id, 20) || id(), co: co(p.co), name: s(p.name, 120), start: day(p.start), end: day(p.end), offer: s(p.offer, 600), audience: s(p.audience, 400), channels: s(p.channels, 200), status: (STATUSES.includes(p.status) ? p.status : "idea") as Promo["status"], notes: s(p.notes, 1500) })),
    pillars: (r.pillars ?? []).slice(0, 20).map((p) => ({ name: s(p.name, 80), what: s(p.what, 600), share: s(p.share, 40) })),
    rhythm: (r.rhythm ?? []).slice(0, 40).map((p) => ({ co: co(p.co), channel: s(p.channel, 80), often: s(p.often, 80), what: s(p.what, 400) })),
    months: (r.months ?? []).slice(0, 24).map((m) => ({ month: s(m.month, 7), dunzo: s(m.dunzo, 600), lights: s(m.lights, 600) })),
    posts: (r.posts ?? []).slice(0, 400).map((p) => {
      const post: Post = { id: s(p.id, 20) || id(), co: p.co === "lights" ? "lights" : "dunzo", platform: s(p.platform, 40), week: day(p.week), title: s(p.title, 160), text: s(p.text, 3000), photo: s(p.photo, 400), hashtags: s(p.hashtags, 300), status: (["draft", "approved", "posted"].includes(p.status) ? p.status : "draft") as Post["status"] };
      return { ...post, problems: postProblems(post) };
    }),
    notes: (r.notes ?? []).slice(0, 30).map((x) => s(x, 800)),
  };
}

export async function mkGet(env: Env): Promise<Plan | null> {
  const [row] = await sb<{ body: Plan }[]>(env, "GET", "library?kind=eq.mkplan&company=eq.all&select=body&order=id.desc&limit=1");
  return row?.body ?? null;
}

export async function mkSave(env: Env, raw: Partial<Plan>): Promise<Plan> {
  const plan = { ...tidy(raw), updated: new Date().toISOString() };
  const [row] = await sb<{ id: number }[]>(env, "GET", "library?kind=eq.mkplan&company=eq.all&select=id&order=id.desc&limit=1");
  if (row) await sb(env, "PATCH", `library?id=eq.${row.id}`, { body: plan }, "return=minimal");
  else await sb(env, "POST", "library", { kind: "mkplan", company: "all", body: plan }, "return=minimal");
  return plan;
}

/** Reads the writer's answer: a JSON list of posts. Pure. */
export function parsePosts(raw: string): { platform: string; title: string; text: string; photo?: string; hashtags?: string }[] {
  const m = raw.match(/\[[\s\S]*\]/);
  if (!m) return [];
  try {
    const arr = JSON.parse(m[0]) as Record<string, unknown>[];
    return arr.filter((x) => x && typeof x.text === "string" && x.text.trim()).map((x) => ({ platform: s(x.platform, 40) || "Facebook", title: s(x.title, 160), text: s(x.text, 3000), photo: s(x.photo, 400), hashtags: s(x.hashtags, 300) }));
  } catch { return []; }
}

/** The social writer for that company drafts a few posts for the week given, as drafts on the plan. Sends nothing. */
export async function mkWritePosts(env: Env, company: "dunzo" | "lights", week: string, n = 5, note = ""): Promise<{ added: number; problems: number }> {
  const plan = (await mkGet(env)) ?? tidy({});
  const month = week.slice(0, 7);
  const theme = plan.months.find((m) => m.month === month)?.[company] ?? "";
  const running = plan.promos.filter((p) => (p.co === company || p.co === "both") && p.start <= week && (!p.end || p.end >= week) && p.status !== "idea").map((p) => `${p.name}: ${p.offer}`);
  const recent = plan.posts.filter((p) => p.co === company).slice(-12).map((p) => "- " + p.title);
  const task = [
    `Write ${n} social media posts for the week starting ${week}, a mix of Facebook and Instagram, with one that also suits a Google Business post.`,
    theme ? `This month's theme: ${theme}` : "",
    running.length ? "Promos on the plan for this time (mention one in at most one post, and only with facts from the business knowledge):\n" + running.join("\n") : "",
    recent.length ? "Already written recently, do not repeat these topics:\n" + recent.join("\n") : "",
    note ? "A note from the owner for this batch: " + note : "",
    "Mix the kinds: a real job with its photos, an answer to a question customers really ask, a seasonal tip, a look behind the scenes with the crew, and social proof. Name places in the service area where it fits.",
    "Never use hyphens or dashes of any kind in the copy, including words like two story or follow up. Sign as the team if you sign at all, never as a person.",
    'Answer with JSON only, a list like [{"platform":"Instagram","title":"short internal title","text":"the caption ready to post","photo":"which real job photo or video to use","hashtags":"#Sacramento ..."}].',
  ].filter(Boolean).join("\n\n");
  const r = await draftContent(env, company === "dunzo" ? "chirp" : "vixen", undefined, task);
  const found = parsePosts(r.text);
  const posts: Post[] = found.slice(0, 12).map((p) => { const post: Post = { id: id(), co: company, week, status: "draft", ...p }; return { ...post, problems: postProblems(post) }; });
  await mkSave(env, { ...plan, posts: [...plan.posts, ...posts] });
  return { added: posts.length, problems: posts.filter((p) => p.problems?.length).length };
}
