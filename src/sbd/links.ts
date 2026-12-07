/**
 * Share links: one screen of the scoreboard on its own address, opened without the dashboard login (the old scoreboard's
 * ?view=tv, ?view=slips, ?view=sales, ?view=marketing and ?view=sources). Each link carries its own long random key, and a
 * link can only reach the few endpoints its screen needs. Making a new key switches the old link off.
 */
import type { Env } from "../types";
import { body, cfgGet, cfgSet, type Handler } from "./data";

type View = { title: string; what: string; allow: string[] };
/** What each link may call: "GET group/name" or "POST group/name". Nothing else is reachable through a link. */
export const LINK_VIEWS: Record<string, View> = {
  tv: { title: "Warehouse screen", what: "The warehouse TV. Shows numbers only, changes nothing.", allow: ["GET ops/warehouse"] },
  slips: { title: "Yellow slips", what: "The yellow slips page. Slips can be added and removed from it.", allow: ["GET ops/slips", "POST ops/slips"] },
  sales: { title: "Sales scoreboard", what: "The reps' own page: the team week, the weekly leaderboard and each rep's jobs.", allow: ["GET sales/rep", "GET sales/jobs"] },
  marketing: { title: "Marketing", what: "Channels, Lead sources, New leads and Christmas vs permanent. Nothing can be changed from it (the growth what if only adds up, it saves nothing).", allow: ["GET marketing/channels", "GET marketing/leadsources", "GET marketing/newleads", "GET kpis/products", "POST marketing/plan"] },
  sources: { title: "Lead sources", what: "Lead sources and the clients still missing one.", allow: ["GET marketing/leadsources"] },
};
/** The key the Word tracker sends with each yellow slip. Not a page. */
export const FEED = "slipfeed";

/** Compares two keys without giving away how much of one was right. Pure. */
export function sameKey(given: string, expected: string): boolean {
  if (!expected || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
/** Whether a link for this screen may make this call. Pure. */
export const linkAllows = (view: string, method: string, group: string, name: string): boolean =>
  !!LINK_VIEWS[view]?.allow.includes(`${method.toUpperCase()} ${group}/${name}`);

const newKey = (): string => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
const NAMES = [...Object.keys(LINK_VIEWS), FEED];

export const savedKeys = (env: Env): Promise<Record<string, string>> => cfgGet<Record<string, string>>(env, "links", {});
/** True when this is the saved key for that link. */
export async function keyOk(env: Env, name: string, given: string): Promise<boolean> {
  if (!NAMES.includes(name) || !given) return false;
  return sameKey(given, (await savedKeys(env))[name] ?? "");
}

/** For the dashboard: every link with its key. POST { view } makes a new key for one, which switches the old link off. */
const list: Handler = async (env, req) => {
  let keys = await savedKeys(env);
  let changed = false;
  if (req.method === "POST") {
    const b = await body<{ view?: string }>(req);
    if (!b.view || !NAMES.includes(b.view)) throw new Error("No such link.");
    keys = { ...keys, [b.view]: newKey() };
    changed = true;
  }
  for (const n of NAMES) if (!keys[n]) { keys = { ...keys, [n]: newKey() }; changed = true; }
  if (changed) await cfgSet(env, "links", keys);
  return {
    links: Object.entries(LINK_VIEWS).map(([view, v]) => ({ view, title: v.title, what: v.what, path: `/board/${view}/${keys[view]}` })),
    feed: { path: "/hooks/sbd/slip", key: keys[FEED] },
  };
};
export const handlers: Record<string, Handler> = { list };
