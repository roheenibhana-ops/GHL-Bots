import { expect, it } from "vitest";
import { productLines, quoteMessage, spreadExtras, type ProductIn } from "../src/cardquote";
import { priceCard } from "../src/pricebook";
import { cleanCard } from "../src/reportcard";

const card = cleanCard({ grades: { gutters: "A", downspouts: "A", roofCleaning: "F", solarPanels: "C" }, recommendations: [
  { area: "Gutters", actions: ["Guards"], feet: 100, why: "Micro mesh guards. Lots of trees" },
  { area: "Downspouts", actions: ["Filters"], count: 8 },
  { area: "Roof Cleaning", actions: ["Full roof"], why: "Moss everywhere" },
  { area: "Pressure Washing", actions: ["Driveway"] },
] });

const products: ProductIn[] = ["Gutter Guard - LeafBlaster Pro Micro-Mesh", "Gutter Guard - Heavy-Duty Lock-On", "Downspout Filter", "Roof Soft Wash Cleaning", "Driveway Cleaning", "Gutter Cleaning - One time"]
  .map((name, i) => ({ id: "p" + i, name, description: "The company's own wording for " + name }));

it("makes every line from the Jobber products list, and none is ticked", () => {
  const priced = priceCard(card, { stories: 1, roofSqft: 2400 });
  const { lines, unmatched, unpriced } = productLines(priced, card, products);
  expect(lines.map((l) => [l.name, l.quantity * l.unitPrice])).toEqual([["Gutter Guard - LeafBlaster Pro Micro-Mesh", 1300], ["Downspout Filter", 480], ["Roof Soft Wash Cleaning", 1200], ["Driveway Cleaning", 0]]);
  expect(lines.every((l) => l.optional && !l.recommended && !!l.productOrServiceId)).toBe(true);
  expect(lines[0].description).toContain("The company's own wording");
  expect(unmatched).toEqual([]);
  expect(unpriced).toEqual(["Driveway Cleaning"]);
});

it("adds up to the price book total, with any minimum folded into the first line", () => {
  const small = cleanCard({ grades: {}, recommendations: [{ area: "Gutters", actions: ["Guards"], feet: 20, why: "Micro mesh" }] });
  const priced = priceCard(small, { stories: 1 });
  const { lines } = productLines(priced, small, products);
  expect(lines.length).toBe(1);
  expect(lines[0].quantity * lines[0].unitPrice).toBe(priced.total);
});

it("puts work on as a plain line at the price book price when the list has no product for it", () => {
  const priced = priceCard(card, { stories: 1, roofSqft: 2400 });
  const full = productLines(priced, card, products);
  const { lines, unmatched } = productLines(priced, card, products.filter((p) => p.name !== "Downspout Filter"));
  expect(unmatched.join(" ")).toMatch(/Downspout Filter/);
  const plain = lines.filter((l) => !l.productOrServiceId);
  expect(plain.length).toBe(1);
  expect(plain[0].description).toMatch(/filter/i);
  expect(plain[0].name + plain[0].description).not.toMatch(/[-\u2013\u2014]/);
  // Nothing is lost: the quote comes to the same money as when the product is on the list.
  const sum = (ls: typeof lines) => Math.round(ls.reduce((t, l) => t + l.quantity * l.unitPrice, 0) * 100);
  expect(sum(lines)).toBe(sum(full.lines));
});

it("puts a gutter repair on the quote from the price book when Jobber has no item for it", () => {
  const c = { recommendations: [{ area: "Gutters", actions: ["Repair"], why: "need end cap re-sealed" }] };
  const { lines } = productLines(priceCard(c as never, { stories: 1 }), c, products);
  const l = lines.find((x) => x.name === "Gutter repair");
  expect(l?.unitPrice).toBe(300);
  expect(l?.productOrServiceId).toBeUndefined();
});

it("builds complex access and travel into the line prices, to the cent", () => {
  const priced = priceCard(card, { stories: 1, roofSqft: 2400, complexAccess: true, extraTravelHours: 1 });
  const lines = spreadExtras(productLines(priced, card, products).lines, priced);
  expect(Math.round(lines.reduce((t, l) => t + l.quantity * l.unitPrice, 0) * 100) / 100).toBe(priced.total);
  expect(priced.total).toBe(2980 * 1.3 + 200);
  expect(lines.find((l) => l.name === "Driveway Cleaning")?.unitPrice).toBe(0);
});

it("keeps the link exactly as it is in the quote message", () => {
  const m = quoteMessage("November 25", "https://ghl-bots.example-site.dev/c/abc");
  expect(m).toContain("https://ghl-bots.example-site.dev/c/abc");
  expect(m.replace(/https:\S+/, "")).not.toMatch(/[‒-―]|\w-\w/);
});

it("gives each line the best photo for its part of the home, and matches Jobber's file to it", async () => {
  const { pickLinePhotos, fileForUrl } = await import("../src/cardquote");
  const ph = (id: string, area: string, kind: string, quality: number, chosen = true) => ({ id, thumb: "", full: "https://img.example-site.dev/" + id + ".jpg", area, kind, quality, caption: "", takenAt: null, chosen }) as never;
  const photos = [ph("g1", "gutters", "after", 9), ph("g2", "gutters", "problem", 5), ph("r1", "roofCleaning", "problem", 7), ph("d1", "downspouts", "problem", 8, false)];
  const picks = pickLinePhotos(["gutters", "gutters", "downspouts", "roofCleaning", null, "solarPanels"], photos);
  // Own part of the home first, a repeat before a wrong photo, and no photo at all when nothing fits.
  expect(picks.map((p) => p?.id ?? null)).toEqual(["g2", "g1", "d1", "r1", null, null]);
  // A downspout line with no downspout photo takes a gutter photo, never a roof one.
  expect(pickLinePhotos(["downspouts", "roofCleaning"], [ph("r1", "roofCleaning", "problem", 9), ph("g1", "gutters", "problem", 5)]).map((p) => p?.id ?? null)).toEqual(["g1", "r1"]);
  expect(pickLinePhotos(["downspouts"], [ph("r1", "roofCleaning", "problem", 9)])).toEqual([null]);
  expect(pickLinePhotos(["gutters"], [ph("card", "none", "other", 9)])).toEqual([null]);
  const url = "https://img.example-site.dev/g2.jpg";
  expect(fileForUrl([{ fileName: "other.jpg" }, { fileName: "g2.jpg" }], url + "?d=4032x4032")?.fileName).toBe("g2.jpg");
  expect(fileForUrl([{ fileName: "other.jpg" }], url)).toBeUndefined();
});

it("takes the person's name from a job title that also says the work", async () => {
  const { personName } = await import("../src/cardquote");
  expect(personName("Kozue Shimabukuro / gutter clean and gutter inspection ")).toBe("Kozue Shimabukuro");
  expect(personName("Joel Joyce - gutter clean")).toBe("Joel Joyce");
  expect(personName("Mary Smith-Jones")).toBe("Mary Smith-Jones");
  expect(personName("Lawrence Gonzi")).toBe("Lawrence Gonzi");
});

it("puts broken roof tiles on the quote at $0, one per tile", () => {
  const products: ProductIn[] = [{ id: "t1", name: "Roof tile replacement", description: null }];
  const r = productLines({ groups: [], total: 0, needs: [], management: [], notes: [] } as never, { recommendations: [{ area: "Roof Cleaning", actions: [], count: 7, why: "There was 7 tiles broken that I temporarily sealed and need replaced" }, { area: "Roof Cleaning", actions: ["Half roof"], why: "Moss build up" }] }, products);
  // The moss work the price book could not price goes on at $0 too, named plainly (owner, 2026-12-12).
  expect(r.lines.map((l) => [l.name, l.quantity, l.unitPrice])).toEqual([["Roof Cleaning, half roof", 1, 0], ["Roof tile replacement", 7, 0]]);
  expect(r.unpriced).toEqual(["Roof Cleaning, half roof", "Roof tile replacement"]);
});

it("uses Clark's own Jobber item for a gutter repair once it is on the list", () => {
  const c = { recommendations: [{ area: "Gutters", actions: ["Repair"], why: "need end cap re-sealed" }] };
  const withItem: ProductIn[] = [...products, { id: "gr1", name: "Gutter Repair", description: "Clark's wording" }];
  const { lines, unmatched } = productLines(priceCard(c as never, { stories: 1 }), c, withItem);
  const l = lines.find((x) => x.productOrServiceId === "gr1");
  expect(l?.unitPrice).toBe(300);
  expect(l?.description).toMatch(/Clark's wording/);
  expect(unmatched).toEqual([]);
});

it("quotes one new downspout when the card ticks Add new without a number", () => {
  const c = { recommendations: [{ area: "Downspouts", actions: ["Add new"], why: "left side of house needs spout added to 50' run" }] };
  const priced = priceCard(c as never, { stories: 1 });
  expect(priced.needs.join(" ")).not.toMatch(/How many new downspouts/);
  expect(priced.notes.join(" ")).toMatch(/one is quoted/);
  expect(priced.total).toBe(250); // one 2x3 at $199, brought up to the standalone minimum
});
