import { describe, expect, it } from "vitest";
import { addressKey, depositFor, findProperty, linkMessage, pickClient, pickTemplate } from "../src/quote";
import type { QuoteTemplateInfo } from "../src/jobber";

const t = (name: string): QuoteTemplateInfo => ({ id: name, name, message: null, disclaimer: null, requiredDeposit: null, lineItems: { nodes: [] } });

describe("pickTemplate", () => {
  const all = [t("Gutter Guards"), t("Dunzo Winter Warm Up Promo Single Story Home"), t("Dunzo Winter Warm Up Promo - Two Story Home")];
  it("finds by story count", () => {
    expect(pickTemplate(all, 1)?.name).toContain("Single Story");
    expect(pickTemplate(all, 2)?.name).toContain("Two Story");
  });
  it("returns null when missing", () => expect(pickTemplate([t("Gutter Guards")], 1)).toBeNull());
});

describe("addressKey and findProperty", () => {
  it("treats street suffix, case and punctuation as equal", () => {
    expect(addressKey("123 Main Street", "95742")).toBe(addressKey("123 main st.", "95742-1234"));
    expect(addressKey("123 Main St", "95742")).not.toBe(addressKey("123 Main St", "95670"));
  });
  it("finds an existing property or returns null for a new address", () => {
    const props = [{ id: "p1", address: { street1: "123 Main Street", postalCode: "95742" } }];
    expect(findProperty(props, { street1: "123 main st", city: "Rancho Cordova", province: "CA", postalCode: "95742" })).toBe("p1");
    expect(findProperty(props, { street1: "9 Oak Ave", city: "Rancho Cordova", province: "CA", postalCode: "95742" })).toBeNull();
  });
});

describe("pickClient", () => {
  it("a single phone match is used only if the name fits", () => {
    expect(pickClient([{ name: "Sam Lee" }], "Sam", "Sam Lee")).toMatchObject({ ambiguous: false, by: "phone and name" });
    expect(pickClient([{ name: "Victoria Partridge" }], "Clark", "Clark Partridge").ambiguous).toBe(true);
  });
  it("none means create", () => expect(pickClient([], "Sam")).toEqual({ client: null, ambiguous: false }));
  it("shared phone: the first name picks the right person", () => {
    const r = pickClient([{ name: "Katie Tinney" }, { name: "Clark Partridge" }, { name: "Victoria Partridge" }], "Clark", "Clark Partridge");
    expect(r).toMatchObject({ ambiguous: false, by: "first name" });
    expect(r.client?.name).toBe("Clark Partridge");
  });
  it("shared phone with no or several name matches stays ambiguous", () => {
    expect(pickClient([{ name: "Katie Tinney" }, { name: "Sarah Hill" }], "Clark").ambiguous).toBe(true);
    expect(pickClient([{ name: "Clark Partridge" }, { name: "Clark Davis" }], "Clark").ambiguous).toBe(true);
  });
  it("couples and short names", () => {
    expect(pickClient([{ name: "Cathy SooHoo" }], "Wilson", "Wilson & Cathy SooHoo").ambiguous).toBe(false);
    expect(pickClient([{ name: "Robert Hale" }], "Rob", "Rob Hale").ambiguous).toBe(false);
  });
});

describe("promo template names", () => {
  const T = (name: string) => ({ id: name, name } as never);
  it("finds the Winter Ready promo templates", () => {
    const list = [T("Dunzo Winter Ready Promo - Single Story Home"), T("Dunzo Winter Ready Promo - Two Story Home")];
    expect(pickTemplate(list, 1)?.name).toMatch(/Single Story/);
    expect(pickTemplate(list, 2)?.name).toMatch(/Two Story/);
  });
});

describe("deposit and link message", () => {
  it("50% of the promo price", () => {
    expect(depositFor(1)).toBe("129.50");
    expect(depositFor(1, true)).toBe("109.50");
    expect(depositFor(2)).toBe("179.50");
  });
  it("tells the customer exactly which email to use", () => {
    const m = linkMessage("sam@example.com", 2, "https://clienthub.getjobber.com/x");
    expect(m).toContain("https://clienthub.getjobber.com/x");
    expect(m).toContain("Pop sam@example.com in when it asks");
    expect(m).toContain("$179.50");
    expect(m).toContain("who else do you know");
    expect(m.replace(/https?:\/\/\S+/g, "").replace("sam@example.com", "")).not.toMatch(/[-\u2013\u2014]/);
  });
});

it("keeps the old promo price for anyone already texted it", async () => {
  const { toldOldPrice, priceFor } = await import("../src/quote");
  expect(toldOldPrice(["Hi Pat, gutter cleaning is $219 for a single story", null])).toBe(true);
  expect(toldOldPrice(["Want me to send you the price? Just reply YES."])).toBe(false);
  expect(toldOldPrice(["It's $2190 for the guards"])).toBe(false);
  expect(priceFor(1)).toBe(259);
  expect(priceFor(2)).toBe(359);
  expect(priceFor(2, true)).toBe(319);
});
