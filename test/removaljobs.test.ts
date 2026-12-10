import { describe, expect, it } from "vitest";
import { isRemovalJob, jobRows } from "../src/sbd/sync";
import { jobTime } from "../src/sbd/jobtime";
import { closeDue } from "../src/takedown";
import { removalJob } from "../src/takedown";

describe("takedown jobs on the scoreboard and in Jobber", () => {
  it("knows a $0 takedown job, and never a paid one", () => {
    expect(isRemovalJob({ title: "Removal", total: 0 })).toBe(true);
    expect(isRemovalJob({ title: "Gutter guard removal", total: 450 })).toBe(false);
    expect(isRemovalJob({ title: "Christmas Light Package", total: 0 })).toBe(false);
  });
  it("leaves takedown jobs off the scoreboard altogether", () => {
    expect(jobRows({ jobNumber: 1063, title: "Removal", total: 0, endAt: "2027-01-02T16:30:00Z", jobCosting: { labourCost: 80, labourDuration: 3600 } })).toEqual([]);
    expect(jobRows({ jobNumber: 1064, title: "Christmas Light Package", total: 1200, endAt: "2027-01-02T16:30:00Z" }).length).toBe(1);
  });
  it("leaves takedowns out of install speed", () => {
    const t = jobTime([
      { occurred_at: "2027-01-02T16:30:00Z", labor_hours_per_person: 1, job_kind: "removal" },
      { occurred_at: "2026-11-02T16:30:00Z", labor_hours_per_person: 4, job_kind: "christmas" },
    ], "2027-01-03");
    expect(t.jobs).toBe(1);
  });
  it("new takedown jobs are made never to invoice", () => {
    const j = removalJob({ client: "A", clientId: "c", propertyId: "p", startMin: 462, min: 45 }, "2027-01-02");
    expect(j.invoicing.invoicingSchedule).toBe("NEVER");
  });
  it("closes only jobs whose day has come, least recently looked at first", () => {
    const b = { a: { id: "1", number: 1, date: "2027-01-02", looked: "2027-01-02T20:00:00Z" }, b: { id: "2", number: 2, date: "2027-01-02" }, c: { id: "3", number: 3, date: "2027-01-05" }, d: { id: "4", number: 4, date: "2027-01-01", closed: true } };
    expect(closeDue(b, "2027-01-02", 5)).toEqual(["b", "a"]);
  });
});
