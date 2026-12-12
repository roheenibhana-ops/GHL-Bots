import { describe, expect, it } from "vitest";
import { pickReal } from "../src/cardquote";

describe("pickReal", () => {
  it("takes the client with work over an empty duplicate lead (Nadene Uys, Vijay Singh)", () => {
    expect(pickReal([{ id: "real", work: 2 }, { id: "lead", work: 0 }])?.id).toBe("real");
  });
  it("will not guess when two clients both have work", () => {
    expect(pickReal([{ id: "a", work: 1 }, { id: "b", work: 3 }])).toBeNull();
  });
  it("will not guess when none has work", () => {
    expect(pickReal([{ id: "a", work: 0 }, { id: "b", work: 0 }])).toBeNull();
  });
});
