import { sb } from "./db";
import type { Account, Env } from "./types";

/**
 * The two company websites, read page by page (owner, 2026-12-09): every page and blog post, with its title, description
 * and main text. The agents use it to answer a customer's question the way the team would, and may send one of these
 * pages when it genuinely helps. Refreshed every week, a few pages a run.
 */
export const SITES: Record<Account, string> = { dunzo: "https://dunzogutters.com", lights: "https://santaslightssacramento.com" };
const STALE = 6 * 86_400_000;
export type SitePage = { t: string; d: string; x: string; at: number };
type Store = { id: number | null; pages: Record<string, SitePage> };

async function load(env: Env, a: Account): Promise<Store> {
  const rows = await sb<{ id: number; body: { pages?: Record<string, SitePage> } }[]>(env, "GET", `library?kind=eq.sitepages&company=eq.${a}&select=id,body&order=id.desc&limit=1`);
  return { id: rows[0]?.id ?? null, pages: rows[0]?.body?.pages ?? {} };
}

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));

/** Title, description and readable text of one page. Pure. */
export function readPage(html: string): { t: string; d: string; x: string } {
  const t = decode((html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? "").trim());
  const d = decode((html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)?.[1] ?? html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i)?.[1] ?? "").trim());
  const body = (html.match(/<main[\s\S]*?<\/main>/i)?.[0] ?? html.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? html.match(/<body[\s\S]*<\/body>/i)?.[0] ?? html)
    .replace(/<(script|style|nav|header|footer|svg|noscript|form)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|h[1-6]|li|div|section|br)>/gi, ". ")
    .replace(/<[^>]+>/g, " ");
  const x = decode(body).replace(/\s+/g, " ").replace(/(\s*\.\s*){2,}/g, ". ").trim().slice(0, 2500);
  return { t, d, x };
}

/** Reads the next few pages that are new or more than six days old, for both websites. */
export async function readSitesNext(env: Env, max = 16): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const a of ["lights", "dunzo"] as Account[]) {
    const st = await load(env, a);
    const map = await fetch(`${SITES[a]}/sitemap.xml`).then((r) => (r.ok ? r.text() : "")).catch(() => "");
    const urls = Array.from(map.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1].trim()).filter((u) => u.startsWith(SITES[a]));
    if (!urls.length) continue;
    // Pages taken off the website are dropped, so they can never be sent.
    for (const u of Object.keys(st.pages)) if (!urls.includes(u)) delete st.pages[u];
    const due = urls.filter((u) => !st.pages[u] || Date.now() - st.pages[u].at > STALE).slice(0, max);
    let read = 0;
    for (const u of due) {
      const r = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0 (compatible; SiteReader/1.0)" } }).catch(() => null);
      if (!r?.ok) { delete st.pages[u]; continue; }
      st.pages[u] = { ...readPage(await r.text()), at: Date.now() };
      read++;
    }
    if (st.id) await sb(env, "PATCH", `library?id=eq.${st.id}`, { body: { pages: st.pages } }, "return=minimal");
    else await sb(env, "POST", "library", { company: a, kind: "sitepages", body: { pages: st.pages } }, "return=minimal");
    out[a] = read;
    max -= read;
    if (max <= 0) break;
  }
  return out;
}

const STOP = new Set("the a an and or but to of in on for with is are was were be been it this that you your we our they them i me my at as by from so if do does did have has had not no yes can could would will just get got about what when how which who there here more some any all very really also than then into out up".split(" "));
const words = (s: string) => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 2 && !STOP.has(w));

/** The pages that best match what the customer is talking about, best first. Pure. */
export function pickPages(pages: Record<string, SitePage>, about: string, n = 5): { url: string; p: SitePage }[] {
  const want = new Set(words(about));
  if (!want.size) return [];
  return Object.entries(pages)
    // Lists of posts are not worth sending: only real pages and posts.
    .filter(([url]) => !/\/(category|tag|page|author)\//.test(url))
    .map(([url, p]) => {
      const head = words(`${p.t} ${p.d} ${url.replace(/[-/]/g, " ")}`), body = words(p.x);
      const score = head.filter((w) => want.has(w)).length * 3 + new Set(body.filter((w) => want.has(w))).size;
      return { url, p, score };
    })
    .filter((x) => x.score >= 3)
    .sort((x, y) => y.score - x.score)
    .slice(0, n)
    .map(({ url, p }) => ({ url, p }));
}

/** The website block for one text: the best matching pages, the top two with their text, and the links that may be sent. */
export async function siteBlock(env: Env, a: Account, about: string): Promise<{ text: string; links: string[] }> {
  const st = await load(env, a).catch(() => ({ id: null, pages: {} }) as Store);
  const top = pickPages(st.pages, about).map(({ url, p }) => ({ url, p: { ...p, t: decode(p.t), d: decode(p.d), x: decode(p.x) } }));
  if (!top.length) return { text: "", links: [] };
  const text = "FROM OUR WEBSITE, the pages that best match what they are talking about. Use what they say to answer properly, like someone who knows the business. You may send ONE of these links, copied exactly, when it genuinely helps them (they asked how something works, want to compare, want to see real jobs). Never send a link just to fill a text:\n" +
    top.map(({ url, p }, i) => `- ${p.t || url} ${url}${p.d ? `\n  ${p.d}` : ""}${i < 2 && p.x ? `\n  Page text: ${p.x.slice(0, 1200)}` : ""}`).join("\n");
  return { text, links: top.map((x) => x.url) };
}
