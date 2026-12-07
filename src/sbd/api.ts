import type { Handler } from "./data";

/** Each group of scoreboard pages has its own file of endpoints, reached as /admin/dash/sbd/<group>/<name>. */
const GROUPS: Record<string, () => Promise<{ handlers: Record<string, Handler> }>> = {
  sales: () => import("./api_sales"),
  kpis: () => import("./api_kpis"),
  plan: () => import("./api_plan"),
  marketing: () => import("./api_marketing"),
  ops: () => import("./api_ops"),
  links: () => import("./links"),
  money: () => import("./owed"),
};

export async function sbdHandler(group: string, name: string): Promise<Handler | null> {
  const load = GROUPS[group];
  return load ? (await load()).handlers[name] ?? null : null;
}
