import { expect, it } from "vitest";
import { asForm, checkPlan, fromForm, kpiPage, planForm, productsPage, toForm, trendsPage } from "../src/sbd/api_kpis";
import { DEFAULT_PLAN } from "../src/sbd/kpi";

const day = (date: string, x: Record<string, number>) => ({ date, leads: 0, quotes: 0, jobs_sold: 0, revenue_sold: 0, revenue_installed: 0, payments: 0, labor: 0, materials: 0, expenses: 0, ...x });

it("turns a plan into input text and back without changing it", () => {
  const f = toForm(DEFAULT_PLAN);
  expect(f).toMatchObject({ start_date: "2026-10-12", weeks: "10", revenue_target: "800000", lead_to_appt: "60", quote_to_sold: "50" });
  expect(fromForm(f)).toEqual(DEFAULT_PLAN);
});

it("keeps typed numbers inside the old limits", () => {
  const p = fromForm(asForm({ start_date: "2026-10-12", weeks: "0", revenue_target: "", avg_ticket: "", rep_goal: "x", lead_to_appt: "250", appt_to_quote: "0.2", quote_to_sold: "", source_mix: [{ name: " Yard signs ", share: "40" }, { name: "  ", share: "9" }] }));
  expect(p).toMatchObject({ weeks: 1, revenue_target: 0, avg_ticket: 1, rep_goal: 0, lead_to_appt: 1, appt_to_quote: 0.01, quote_to_sold: 0.01 });
  expect(p.source_mix).toEqual([{ name: "Yard signs", share: 40 }]);
});

it("refuses a plan with no start date or more than 52 weeks", () => {
  expect(() => checkPlan(asForm({ ...toForm(DEFAULT_PLAN), start_date: "" }))).toThrow("starts");
  expect(() => checkPlan(asForm({ ...toForm(DEFAULT_PLAN), weeks: "60" }))).toThrow("52");
  expect(() => checkPlan(toForm(DEFAULT_PLAN))).not.toThrow();
});

it("takes the lead sources from the marketing budget and keeps saved shares by name", () => {
  const f = planForm({ ...DEFAULT_PLAN, source_mix: [{ name: "yard signs", share: 30 }, { name: "Gone", share: 70 }] }, null, [{ channel: "Yard Signs", amount: 500 }, { channel: "EDDM", amount: 100 }]);
  expect(f.source_mix).toEqual([{ name: "Yard Signs", share: "30" }, { name: "EDDM", share: "0" }]);
  expect(planForm(null, null, []).source_mix).toHaveLength(6);
});

it("works out the KPIs page from the plan and what Jobber shows", () => {
  const plan = { start_date: "2026-11-30", weeks: 2, revenue_target: 100000, avg_ticket: 2500, rep_goal: 30000, lead_to_appt: 0.5, appt_to_quote: 1, quote_to_sold: 0.5, source_mix: [{ name: "Yard signs", share: 50 }, { name: "Meta ads", share: 50 }] };
  const r = kpiPage({
    saved: plan, people: [{ name: "Kristina", sort: 1 }, { name: "Old Rep", end_date: "2026-11-01" }], budgetRows: [{ channel: "Yard signs", amount: 800 }, { channel: "Meta ads", amount: 0 }],
    rows: [day("2026-11-29", { revenue_sold: 999 }), day("2026-12-01", { leads: 40, quotes: 10, jobs_sold: 4, revenue_sold: 10000 }), day("2026-12-07", { leads: 5, revenue_sold: 5000, jobs_sold: 2 })],
    sold: [{ date: "2026-12-01", salesperson: "Kristina Stewart", revenue_sold: 6000 }, { date: "2026-12-01", salesperson: "Sam Other", revenue_sold: 4000 }, { date: "2026-11-20", salesperson: "Kristina Stewart", revenue_sold: 777 }],
    leads: [
      { lead_source: "Yard sign", occurred_at: "2026-12-01T20:00:00Z" }, { lead_source: "", occurred_at: "2026-12-02T20:00:00Z" }, { lead_source: "Billboard", occurred_at: "2026-12-02T20:00:00Z" },
      { lead_source: "Facebook ad", occurred_at: "2026-10-05T20:00:00Z" }, { lead_source: "Yard signs", occurred_at: "2026-06-01T20:00:00Z" },
    ],
    appts: ["2026-12-01", "2026-12-07", "2026-11-01"], today: "2026-12-07", seasonStart: "2026-07-01", actuals: { closeRate: 0.4, avgJob: 2600 },
  });
  expect(r.nums.team).toEqual({ revenue: 100000, leads: 160, appts: 80, quotes: 80, jobs: 40 });
  expect(r.nums).toMatchObject({ repCount: 1, repsTotal: 30000, gap: 70000, endToEnd: 0.25, mixTotal: 100 });
  expect(r.end).toBe("2026-12-13");
  expect(r.share).toBeCloseTo(8 / 14);
  expect(r.sources[0]).toMatchObject({ name: "Yard signs", share: "50", leads: 80, leadsPerWeek: 40, actual: 1, season: 1, tone: "red", budget: 800, budgetPerLead: 10 });
  expect(r.sources[1]).toMatchObject({ name: "Meta ads", actual: 0, season: 1, budgetPerLead: null });
  expect(r.unmatched).toEqual({ plan: 2, season: 2, seasonNotSet: 1, seasonOther: 1 });
  expect(r.weekRows).toHaveLength(2);
  expect(r.weekRows[0]).toMatchObject({ week: 1, start: "2026-11-30", leads: { actual: 40, plan: 80, tone: "red" }, appts: { actual: 1, plan: 40 }, revenue: { actual: 10000, plan: 50000 } });
  expect(r.weekRows[1]).toMatchObject({ week: 2, leads: { actual: 5 }, appts: { actual: 1 }, revenue: { actual: 5000, tone: "red" } });
  expect(r.tracking.team).toMatchObject({ sold: 15000, goal: 100000, tone: "red" });
  expect(r.tracking.reps).toEqual([expect.objectContaining({ name: "Kristina", sold: 6000, goal: 30000, pct: 0.2 })]);
});

it("recalculates from what is being typed without the saved plan", () => {
  const draft = { ...toForm(DEFAULT_PLAN), revenue_target: "50000", avg_ticket: "5000" };
  const r = kpiPage({ saved: null, draft, people: [], budgetRows: [], rows: [], sold: [], leads: [], appts: [], today: "2026-10-01", seasonStart: "2026-07-01", actuals: { closeRate: 0, avgJob: 0 } });
  expect(r.hasSaved).toBe(false);
  expect(r.nums.team.jobs).toBe(10);
  expect(r.nums.repCount).toBe(3);
  expect(r.weekRows).toEqual([]);
  expect(r.share).toBe(0);
});

it("builds the trends charts: this season against last, with the books replacing Jobber where entered", () => {
  const settings = { season_start: "2026-09-01", season_end: "2026-12-15", close_rate_goal: 0.5, labor_rate_target: 0.3 };
  const rows = [
    day("2026-09-01", { revenue_installed: 1000, leads: 4, quotes: 4, jobs_sold: 2, revenue_sold: 3000, jobs_sold_known: 2, jobs_sold_returning: 1 }),
    day("2026-09-08", { revenue_installed: 500, leads: 2, quotes: 4, jobs_sold: 1, revenue_sold: 900, payments: 250, labor: 100, revenue_costed: 400 }),
    day("2025-09-01", { revenue_installed: 700, revenue_sold: 2000, jobs_sold: 1 }), day("2025-10-02", { revenue_installed: 50 }),
  ];
  const t = trendsPage(settings, rows, "2026-09-09", [{ week_start: "2026-08-31", amount: 200 }], [{ month: "2025-09-01", revenue_completed: 3000 }]);
  expect(t).toMatchObject({ nowThis: 1500, lastSold: 2000, lastSoldJobs: 1, prevStart: "2025-09-01", booksMonths: 1 });
  expect(t.nowLast).toBeCloseTo(900); // 9 days of a 30 day month at 3,000
  const by = Object.fromEntries(t.charts.map((c) => [c.key, c]));
  expect(t.charts.map((c) => c.key)).toEqual(["season", "money", "funnel", "close", "pay", "cpl", "lm", "ret"]);
  expect(by.season.x).toHaveLength(106);
  expect(by.season.series[0].values.slice(0, 10)).toEqual([1000, 1000, 1000, 1000, 1000, 1000, 1000, 1500, 1500, null]);
  expect(by.money.x).toEqual(["Week of Mon, Aug 31", "Week of Mon, Sep 7"]);
  expect(by.money.series.map((s) => s.values)).toEqual([[3000, 900], [1000, 500]]);
  expect(by.close.series[0].values).toEqual([0.5, 0.375]);
  expect(by.close.ref).toEqual({ value: 0.5, label: "Goal 50%" });
  expect(by.cpl.series[0].values).toEqual([50, null]);
  expect(by.lm.series[0].values).toEqual([1, 0.75]); // a week with no costed figure falls back to the work completed, as the old maths does
  expect(by.pay.empty).toBeNull();
  expect(by.ret.series.map((s) => s.values)).toEqual([[1, 0], [1, 0]]);
  expect(trendsPage(settings, [], "2026-09-09", [], []).charts.filter((c) => c.empty).map((c) => c.key)).toEqual(["pay", "cpl", "lm", "ret"]);
});

it("splits leads and sales into Christmas and permanent for each period", () => {
  const p = productsPage({
    salesFrom: "2026-01-01", seasonStart: "2026-07-01", today: "2026-12-07",
    leads: [
      { client_id: "a", product: "Christmas", occurred_at: "2026-09-02T20:00:00Z" }, { client_id: "b", product: "Permanent", occurred_at: "2026-03-02T20:00:00Z" },
      { client_id: "c", product: null, occurred_at: "2026-10-02T20:00:00Z" },
    ],
    sold: [{ external_id: 1, client_id: "a", product: null }, { external_id: 2, client_id: "b", product: "Both" }, { external_id: 3, client_id: "z", product: null }],
    sales: [
      { external_id: 1, value: 2000, occurred_at: "2026-10-01T20:00:00Z" }, { external_id: 2, value: 5000, occurred_at: "2026-04-01T20:00:00Z" },
      { external_id: 3, value: 1000, occurred_at: "2026-11-01T20:00:00Z" }, { external_id: 4, value: 0, occurred_at: "2026-11-01T20:00:00Z" },
    ],
  });
  expect(p.ranges.map((r) => [r.key, r.from, r.to])).toEqual([["inseason", "2026-07-01", "2026-12-07"], ["year", "2026-01-01", "2026-12-07"], ["offseason", "2026-01-01", "2026-06-30"]]);
  const inn = p.ranges[0];
  expect(inn.totals).toEqual({ leads: 2, sold: 2, revenue: 3000, avgJob: 1500 });
  expect(inn.rows.find((r) => r.product === "Christmas")).toMatchObject({ leads: 1, sold: 1, revenue: 2000, avgJob: 2000 });
  expect(inn.rows.find((r) => r.product === "Not tagged")).toMatchObject({ leads: 1, sold: 1, revenue: 1000 });
  expect(inn.rows.some((r) => r.product === "Both")).toBe(false);
  expect(p.ranges[2].rows.find((r) => r.product === "Both")).toMatchObject({ sold: 1, revenue: 5000 });
  expect(p.ranges[1].totals).toMatchObject({ leads: 3, sold: 3, revenue: 8000 });
});
