import { JS as sales } from "./ui_sales";
import { JS as kpis } from "./ui_kpis";
import { JS as plan } from "./ui_plan";
import { JS as marketing } from "./ui_marketing";
import { JS as ops } from "./ui_ops";
import { JS as links } from "./ui_links";
import { JS as layout } from "./ui_layout";

/** The scoreboard pages' browser code, served as /dashboard/sbd.js. Each part is wrapped so one part's mistake cannot stop the others. */
export const SBD_JS = [sales, kpis, plan, marketing, ops, links, layout].map((js) => `(function(){\n${js}\n})();`).join("\n");
