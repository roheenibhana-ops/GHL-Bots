import { describe, expect, it } from "vitest";
import { isTakedownJob, planJob, type JJob } from "../src/flows";

const job = (title: string): JJob => ({ id: "j", jobNumber: 1, title, jobStatus: "upcoming", createdAt: "2026-12-10T05:00:00Z", updatedAt: "2026-12-10T05:00:00Z", person: { name: "A B", phone: "9165550100" } as JJob["person"] });

describe("takedown jobs stay out of GoHighLevel", () => {
  it("knows a Santa's Lights takedown job by its title", () => {
    expect(isTakedownJob("lights", "Removal")).toBe(true);
    expect(isTakedownJob("lights", "Christmas Light Package")).toBe(false);
    expect(isTakedownJob("dunzo", "Removal")).toBe(false);
  });
  it("plans nothing for a takedown job, and the usual steps for any other job", () => {
    expect(planJob("lights", job("Removal"), "2026-12-01T00:00:00Z")).toEqual([]);
    expect(planJob("lights", job("Christmas Light Package"), "2026-12-01T00:00:00Z").map((p) => p.flow)).toContain("job_created");
  });
});
