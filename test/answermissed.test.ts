import { describe, expect, it } from "vitest";
import { needsNoAnswer } from "../src/agentlive";

describe("needsNoAnswer", () => {
  it("lets a bare thanks, ok, tapback or STOP go", () => {
    for (const t of ["Thanks", "ok", "Okay!", "thank you", "👍", "STOP", "Liked “I'll be over”"]) expect(needsNoAnswer(t)).toBe(true);
  });
  it("answers anything with substance", () => {
    for (const t of ["single story", "yes", "Yeah just a missing bulb", "Thanks, when can you come?"]) expect(needsNoAnswer(t)).toBe(false);
  });
});
