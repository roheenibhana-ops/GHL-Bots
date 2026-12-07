import { describe, expect, it } from "vitest";
import { owedView } from "../src/sbd/owed";

const inv = (n: number, due: string | null, balance: number) => ({ id: `i${n}`, invoiceNumber: String(n), dueDate: due ? `${due}T20:00:00Z` : null, amounts: { total: balance * 2, invoiceBalance: balance }, client: { name: `C${n}` } });

describe("money owed", () => {
  it("sorts unpaid invoices into Jobber's buckets and adds them up", () => {
    const v = owedView([inv(1, "2026-11-03", 1240), inv(2, "2026-12-07", 100), inv(3, "2026-12-10", 50), inv(4, "2026-12-20", 25), inv(5, "2027-02-01", 9245), inv(6, "2026-10-01", 0), inv(1, "2026-11-03", 1240)], "2026-12-07");
    expect(v.count).toBe(5);
    expect(v.total).toBe(10660);
    expect(v.buckets.map((b) => [b.key, b.count, b.total])).toEqual([["late", 1, 1240], ["today", 1, 100], ["week", 1, 50], ["month", 1, 25], ["later", 1, 9245]]);
    expect(v.invoices[0]).toMatchObject({ number: "1", daysLate: 34 });
  });
});
