import { describe, expect, it } from "vitest";
import { fullAddress } from "../src/materials";

describe("fullAddress", () => {
  it("joins street, unit, city, state and zip", () => {
    expect(fullAddress({ street1: "4007 Haack Way", street2: "Unit 2", city: "Elk Grove", province: "California", postalCode: "95758" })).toBe("4007 Haack Way, Unit 2, Elk Grove, CA 95758");
  });
  it("skips blanks and keeps other states as given", () => {
    expect(fullAddress({ street1: " 1 Elm St ", street2: "", city: "Reno", province: "NV", postalCode: null })).toBe("1 Elm St, Reno, NV");
    expect(fullAddress(null)).toBe("");
  });
});
