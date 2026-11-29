import { expect, it } from "vitest";
import { priceCard } from "../src/pricebook";
import { cleanCard } from "../src/reportcard";

const card = (recommendations: unknown[]) => cleanCard({ recommendations });

it("matches the price book's worked examples", () => {
  // Example 1: 150 LF of 5 inch seamless, 4 one story 2x3 downspouts = $3,046.
  expect(priceCard(card([{ area: "Gutters", actions: ["Replace"], feet: 150 }, { area: "Downspouts", actions: ["Add new"], count: 4 }]), { stories: 1 }).total).toBe(3046);
  // Example 2: 180 LF LeafBlaster Pro, one story = $2,340, cleaning included.
  const g = priceCard(card([{ area: "Gutters", actions: ["Clean", "Guards"], feet: 180 }]), { stories: 1 });
  expect(g.total).toBe(2340);
  expect(g.groups.map((x) => x.group)).toEqual(["Gutter guards"]);
  // Example 3: 30 LF of 5 inch seamless = $450, minimum makes it $750.
  expect(priceCard(card([{ area: "Gutters", actions: ["Replace"], feet: 30 }]), { stories: 1 }).total).toBe(750);
  // Example 4: complex access adds 30%.
  expect(priceCard(card([{ area: "Gutters", actions: ["Replace"], feet: 200 }]), { stories: 1, complexAccess: true }).total).toBe(3900);
  // Example 5: 2,250 sq ft one story cleaning = $315, plan visit $283.50.
  expect(priceCard(card([{ area: "Gutters", actions: ["Clean"] }]), { stories: 1, homeSqft: 2250 }).total).toBe(315);
  expect(priceCard(card([{ area: "Gutters", actions: ["Clean"] }]), { stories: 1, homeSqft: 2250, recurring: true }).total).toBe(283.5);
});

it("applies minimums, free filters and solar rules, and lists what it still needs", () => {
  expect(priceCard(card([{ area: "Gutters", actions: ["Clean"] }]), { stories: 1, homeSqft: 1000 }).total).toBe(249);
  // 12 filters: buy 10 get 1 free, so 11 are charged.
  expect(priceCard(card([{ area: "Downspouts", actions: ["Filters"], count: 12 }]), { stories: 1 }).total).toBe(660);
  // Solar alone has a $200 minimum; with other work it is $12 a panel.
  expect(priceCard(card([{ area: "Solar Panels", actions: ["Clean"], count: 10 }]), { stories: 1 }).total).toBe(200);
  expect(priceCard(card([{ area: "Solar Panels", actions: ["Clean"], count: 10 }, { area: "Downspouts", actions: ["Filters"], count: 2 }]), { stories: 1 }).total).toBe(240);
  // Half roof moss removal, walkable: 2,400 sq ft roof, half is 1,200 at $0.50 = $600.
  expect(priceCard(card([{ area: "Roof Cleaning", actions: ["Half roof"], why: "North side. All moss. Scrub it and treat" }]), { stories: 1, roofSqft: 2400 }).total).toBe(600);
  const p = priceCard(card([{ area: "Gutters", actions: ["Clean"] }, { area: "Pressure Washing", actions: ["Driveway"] }]), {});
  expect(p.needs.join(" ")).toMatch(/stories/);
  expect(p.needs.join(" ")).toMatch(/square footage/);
  expect(p.management[0]).toMatch(/Pressure washing/);
});
