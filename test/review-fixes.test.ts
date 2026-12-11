import { describe, expect, it } from "vitest";
import { checkText } from "../src/checkin";
import { sameStreet, badPicture } from "../src/lightsload";
import { badPicture as matBad } from "../src/materials";
import { chunk } from "../src/crewsheet";

describe("check in text checks", () => {
  const sig = "\nThe Dunzo Gutters team";
  it("lets ordinary words through that look like short month names", () => {
    expect(checkText("Hi Sam, you may reply here with anything at all, we have not forgotten your gutter clean." + sig, "dunzo")).toEqual([]);
  });
  it("still refuses a month", () => {
    expect(checkText("Hi Sam, we will be there in May for the gutter clean." + sig, "dunzo").join()).toMatch(/month/);
    expect(checkText("Hi Sam, we will be there in December." + sig, "dunzo").join()).toMatch(/month/);
  });
});

describe("CompanyCam address match", () => {
  it("matches the same house only", () => {
    expect(sameStreet("12 Oak Ave, Sacramento, CA", "12 Oak Ave")).toBe(true);
    expect(sameStreet("12 Oak Avenue", "12 Oak Ave")).toBe(true);
    expect(sameStreet("112 Oak Ave, Sacramento", "12 Oak Ave")).toBe(false);
    expect(sameStreet("212 Oak Ave", "12 Oak Ave")).toBe(false);
    expect(sameStreet("12 Elm St", "12 Oak Ave")).toBe(false);
  });
});

describe("photo fallback", () => {
  it("falls back only for a picture the API could not open", () => {
    expect(badPicture(new Error("Claude API 400: invalid_request_error: Unable to download the file at url"))).toBe(true);
    expect(badPicture(new Error("Claude API 529: overloaded"))).toBe(false);
    expect(badPicture(new Error("Claude API 429: rate limit"))).toBe(false);
    expect(matBad(new Error("Claude API 400: could not process image"))).toBe(true);
  });
});

describe("chunk", () => {
  it("never drops the end of a long part", () => {
    const long = "Check: " + Array.from({ length: 60 }, (_, i) => `#${1000 + i} Customer Name${i} (no footage yet)`).join("; ") + ".";
    const out = chunk(["Top.", long], 1200);
    expect(out.every((t) => t.length <= 1200)).toBe(true);
    const all = out.join(" ");
    for (let i = 0; i < 60; i++) expect(all).toContain(`#${1000 + i} Customer Name${i}`);
  });
});
