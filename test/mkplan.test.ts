import { describe, it, expect } from "vitest";
import { dashProblems, tidy, parsePosts } from "../src/mkplan";

describe("marketing plan", () => {
  it("flags hyphens and dashes but not links or hashtags", () => {
    expect(dashProblems("Gutters cleaned — done")).toHaveLength(1);
    expect(dashProblems("a well-kept roof")).toHaveLength(1);
    expect(dashProblems("See https://dunzogutters.com/winter-ready and #rain-ready")).toHaveLength(0);
    expect(dashProblems("Clean gutters before the rain")).toHaveLength(0);
  });
  it("tidies a messy save", () => {
    const p = tidy({ promos: [{ co: "x", name: "A", start: "soon", status: "bogus" } as never], posts: [{ co: "lights", text: "Warm white all the way - booked", status: "x" } as never] });
    expect(p.year).toBe(2027);
    expect(p.promos[0]).toMatchObject({ co: "both", start: "", status: "idea" });
    expect(p.promos[0].id).toBeTruthy();
    expect(p.posts[0].status).toBe("draft");
    expect(p.posts[0].problems?.length).toBeGreaterThan(0);
  });
  it("reads the writer's JSON even with words around it", () => {
    const r = parsePosts('Here you go\n[{"platform":"Instagram","title":"t","text":"Hello"},{"text":""}]\nThanks');
    expect(r).toHaveLength(1);
    expect(r[0].platform).toBe("Instagram");
    expect(parsePosts("no json")).toEqual([]);
  });
});
