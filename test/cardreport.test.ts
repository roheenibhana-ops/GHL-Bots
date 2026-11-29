import { expect, it } from "vitest";
import { cardParts, cardReportHtml, suggestion } from "../src/cardreport";
import { cleanCard } from "../src/reportcard";

const card = cleanCard({ date: "2026-11-26", tech: "Clark", servicedToday: ["Gutter cleaning", "Pressure washing"], bucketsRemoved: 2,
  grades: { gutters: "A", downspouts: "A", roofCleaning: "D", woodFascia: "A", solarPanels: "C", pressureWashing: "A" }, nextVisit: "Spring",
  recommendations: [{ area: "Downspouts", actions: ["Add new", "Filters"], count: 8, why: "8 Filters. ADD 2 Downspouts 2x3" }, { area: "Roof Cleaning", actions: ["Half roof"], why: "North side. All moss. Scrub it and treat" }, { area: "Solar Panels", actions: ["Clean"] }] });

it("puts the worst first and words each suggestion plainly", () => {
  const parts = cardParts(card);
  expect(parts.length).toBe(6);
  expect(suggestion("Downspouts", ["Add new", "Filters"], null, 8, "8 Filters. ADD 2 Downspouts 2x3")).toEqual(["Add 2 more downspouts so the rain gets away from your house faster.", "Put 8 filters in the downspouts so they do not clog."]);
  const html = cardReportHtml({ card, project_name: "Victoria Partridge", address: "2752 Argolis Way" });
  expect(html.indexOf("Your roof")).toBeLessThan(html.indexOf("Your solar panels"));
  expect(html).toContain("Hi Victoria");
  expect(html).toContain("We found 2 things that need some help.");
  expect(html).toContain("Upgrades we suggest");
});

it("never shows a dash or hyphen to the customer", () => {
  const html = cardReportHtml({ card, project_name: "Victoria Partridge", address: "2752 Argolis Way" });
  const text = html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<head[\s\S]*?<\/head>/, "").replace(/<[^>]+>/g, " ");
  expect(text).not.toMatch(/[‒-―-]/);
});
