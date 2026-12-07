import { expect, it } from "vitest";
import { applyComp, applySettings, channelsView, cleanBudget, cleanPayroll, cleanPeople, cleanPlan, cleanScenarios, DEFAULT_PLAN, forecastView, goalsView, isDay, lastSeasonMonths, mergeLastSeason, numberOf, readTags, replaceUnitGoals, savedForecast, slipSummary } from "../src/sbd/api_plan";
import { JS } from "../src/sbd/ui_plan";

const settings = {
  season_start: "2026-07-01", season_end: "2026-12-24", sales_start: "2026-01-01", revenue_goal: 1000000, close_rate_goal: 0.3, labor_rate_target: 0.35, daily_capacity: 8000,
  backlog_low_days: 10, backlog_high_days: 25, review_goal_monthly: 20, labor_hourly_rate: 23, labor_fixed_weekly: 0, sales_revenue_per_week: 30000, spend_map: "", lead_tag_rules: "yard = Yard Signs",
};
const day = (date: string, x: Record<string, number>) => ({ date, leads: 0, quotes: 0, jobs_sold: 0, revenue_sold: 0, revenue_installed: 0, jobs_sold_returning: 0, revenue_sold_returning: 0, ...x });
const rows = [
  day("2026-03-10", { leads: 10, jobs_sold: 2, revenue_sold: 8000 }),
  day("2026-10-05", { leads: 40, jobs_sold: 20, revenue_sold: 50000, jobs_sold_returning: 10, revenue_sold_returning: 30000 }),
  day("2026-12-01", { leads: 8, jobs_sold: 4, revenue_sold: 12000, revenue_installed: 400000 }),
];

it("reads typed numbers and dates, and refuses what is not one", () => {
  expect(numberOf("1,200", "x")).toBe(1200);
  expect(numberOf("$45.5", "x")).toBe(45.5);
  expect(numberOf("", "x")).toBe(0);
  expect(numberOf("", "x", { empty: null })).toBeNull();
  expect(() => numberOf("abc", "Revenue goal")).toThrow("Revenue goal must be a number.");
  expect(() => numberOf("-1", "x")).toThrow();
  expect(() => numberOf("1.5", "x", { int: true })).toThrow("whole number");
  expect(isDay("2026-12-07")).toBe(true);
  expect(isDay("2026-02-30")).toBe(false);
  expect(isDay("12/07/2026")).toBe(false);
});

it("changes only the settings sent, storing percentages as fractions", () => {
  const next = applySettings(settings, { close_rate_goal: "32.5", revenue_goal: "1,500,000", sales_start: "", season_start: "" });
  expect(next.close_rate_goal).toBe(0.325);
  expect(next.revenue_goal).toBe(1500000);
  expect(next.sales_start).toBeNull(); // an optional day can be cleared
  expect(next.season_start).toBe("2026-07-01"); // a needed day left empty stays as it was
  expect(next.daily_capacity).toBe(8000);
  expect(next.lead_tag_rules).toBe("yard = Yard Signs");
  expect(() => applySettings(settings, { season_end: "2026-06-01" })).toThrow("after the season start");
  expect(() => applySettings(settings, { backlog_low_days: "30" })).toThrow("Keep selling below");
  expect(() => applySettings(settings, { daily_capacity: "0" })).toThrow("above 0");
  expect(() => applySettings(settings, { revenue_goal: "lots" })).toThrow("must be a number");
  expect(() => applySettings(settings, { labor_tracking_start: "2026-13-01" })).toThrow("not a real date");
  expect(() => applySettings(settings, { forecast_plan: "{}" })).toThrow("not a setting");
  expect(() => applySettings(settings, { close_rate_goal: "130" })).toThrow();
});

it("keeps the sales agreement's optional terms empty rather than zero", () => {
  const comp = { weekly_allowance: 600, threshold: 25000, term_end: "2027-01-15", company_rate: 0.08, extra: "kept" };
  const next = applyComp(comp, { weekly_allowance: "600", company_rate: "8", change_from: "2026-11-13", after_allowance: "", after_threshold: "0", term_end: "", cycle_starts: "2026-11-13, 2026-12-13", cycle_days: "30" });
  expect(next).toMatchObject({ weekly_allowance: 600, company_rate: 0.08, change_from: "2026-11-13", after_allowance: null, after_threshold: 0, term_end: "2027-01-15", cycle_starts: "2026-11-13, 2026-12-13", cycle_days: 30, extra: "kept" });
  expect(applyComp(next, { change_from: "" }).change_from).toBeNull();
  expect(() => applyComp(comp, { cycle_starts: "13 Nov" })).toThrow("not a date");
  expect(() => applyComp(comp, { cycle_days: "0" })).toThrow();
});

it("cleans the lists typed on the settings page", () => {
  let n = 0;
  const id = () => `new${++n}`;
  expect(cleanPayroll([{ from_date: "2026-11-08", to_date: "2026-11-14", amount: "9,100", note: " run 2 " }, { id: "a", from_date: "2026-11-01", to_date: "2026-11-07", amount: "8000" }, { from_date: "", to_date: "", amount: "" }], id))
    .toEqual([{ id: "a", from_date: "2026-11-01", to_date: "2026-11-07", amount: 8000, note: "" }, { id: "new1", from_date: "2026-11-08", to_date: "2026-11-14", amount: 9100, note: "run 2" }]);
  expect(() => cleanPayroll([{ from_date: "2026-11-08", to_date: "2026-11-01", amount: "1" }])).toThrow("before its");
  expect(cleanBudget([{ id: "b1", channel: " Yard signs ", amount: "2500", detail: "x" }, { channel: "", amount: "9" }], id)).toEqual([{ id: "b1", channel: "Yard signs", amount: 2500, detail: "x", sort: 1 }]);
  const people = cleanPeople([{ id: "p1", name: "Old", base_monthly: 100 }], [{ id: "p1", name: " Tyler ", start_date: "2026-10-19", end_date: "", on_agreement: false }, { name: "" }, { name: "Sam" }], id);
  expect(people[0]).toEqual({ id: "p1", base_monthly: 100, name: "Tyler", start_date: "2026-10-19", end_date: null, on_agreement: false, sort: 1 });
  expect(people[1]).toMatchObject({ name: "Sam", on_agreement: true, sort: 2 });
  expect(() => cleanPeople([], [{ name: "A", start_date: "2026-10-19", end_date: "2026-10-01" }])).toThrow();
});

it("lists last season's months and merges the ones sent", () => {
  expect(lastSeasonMonths("2026-07-01", "2026-12-24")).toEqual(["2025-07-01", "2025-08-01", "2025-09-01", "2025-10-01", "2025-11-01", "2025-12-01"]);
  expect(lastSeasonMonths("2026-11-15", "2027-01-10")).toEqual(["2025-11-01", "2025-12-01", "2026-01-01"]);
  const out = mergeLastSeason([{ month: "2025-10-01", revenue_sold: 5, jobs_sold: 1 }, { month: "2025-07-01", revenue_sold: 1 }], [{ month: "2025-10-01", revenue_sold: "90,000", revenue_completed: "", jobs_sold: "30", jobs_completed: "", labor_cost: "" }]);
  expect(out.map((r) => r.month)).toEqual(["2025-07-01", "2025-10-01"]);
  expect(out[1]).toEqual({ month: "2025-10-01", revenue_sold: 90000, revenue_completed: null, jobs_sold: 30, jobs_completed: null, labor_cost: null });
  expect(() => mergeLastSeason([], [{ month: "2025-10-15" }])).toThrow();
});

it("reads tags with the typed rules the way the Jobber sync does", () => {
  expect(readTags("Yard sign, Meta Ads, Permanent roof, Quote sent, mystery", "yard = Yard Signs")).toEqual([
    { tag: "Yard sign", source: "Yard Signs", lighting: null, status: false },
    { tag: "Meta Ads", source: "Meta Ads", lighting: null, status: false },
    { tag: "Permanent roof", source: null, lighting: "Permanent", status: false },
    { tag: "Quote sent", source: null, lighting: null, status: true },
    { tag: "mystery", source: null, lighting: null, status: false },
  ]);
});

it("replaces one team's own goals and leaves the others", () => {
  const all = [{ id: "s1", unit: "sales", label: "Old", kind: "number", target: 1, current: 0, sort: 0 }, { id: "m1", unit: "marketing", label: "Posts", kind: "number", target: 10, current: 4, sort: 0 }];
  const out = replaceUnitGoals(all, "sales", [{ label: " Booked estimates ", kind: "money", target: "5,000", current: "1200", lower_is_better: false, start_date: "2026-12-01", due_date: "2026-12-31" }, { label: "  " }], () => "fresh");
  expect(out).toEqual([all[1], { id: "fresh", unit: "sales", label: "Booked estimates", kind: "money", target: 5000, current: 1200, lower_is_better: false, start_date: "2026-12-01", due_date: "2026-12-31", sort: 0 }]);
  expect(replaceUnitGoals(all, "sales", [])).toEqual([all[1]]);
  expect(() => replaceUnitGoals(all, "owners", [])).toThrow("Unknown team");
  expect(() => replaceUnitGoals(all, "sales", [{ label: "x", target: "many" }])).toThrow("must be a number");
  expect(() => replaceUnitGoals(all, "sales", [{ label: "x", start_date: "2026-12-10", due_date: "2026-12-01" }])).toThrow("due before");
});

it("counts yellow slips against the limit", () => {
  expect(slipSummary([...Array(8).fill({ employee: "Al" }), ...Array(6).fill({ employee: "Bo" }), { employee: "Cy" }], 8)).toEqual({ count: 15, threshold: 8, over: ["Al"], near: ["Bo"] });
});

it("builds the goals for the company and every team, with typed goals added", () => {
  const cfg = {
    settings, kpi_plan: { start_date: "2026-10-12", weeks: 10, revenue_target: 800000, avg_ticket: 2500, rep_goal: 150000, lead_to_appt: 0.6, appt_to_quote: 0.9, quote_to_sold: 0.5, source_mix: [] },
    marketing_budget: [{ channel: "Yard signs", amount: 5000 }], marketing_spend: [], payroll_labor: [], sales_people: [{ name: "Tyler", start_date: "2026-10-19" }], slip_settings: { threshold: 8 },
    org_goals: [{ id: "g1", unit: "admin", label: "Invoices out", kind: "number", target: 10, current: 10, sort: 0 }],
  };
  const v = goalsView({ cfg, rows, today: "2026-12-07", timed: [], salesRows: [{ date: "2026-12-01", salesperson: "Tyler Smith", quotes: 3, jobs_sold: 2, revenue_sold: 6000, jobs_completed: 1, revenue_completed: 3000 }], missing: { total: 10, missing: 1 }, slips: [{ employee: "Al" }] });
  expect(v.company.label).toBe("Revenue completed");
  expect(v.company.value).toBe("$400,000");
  expect(v.company.target).toBe("$1,000,000");
  expect(v.units.map((u: any) => u.key)).toEqual(["sales", "marketing", "production", "admin"]);
  const labels = (k: string) => v.units.find((u: any) => u.key === k).goals.map((g: any) => g.label);
  expect(labels("sales")).toEqual(expect.arrayContaining(["Team sales this week", "Close rate", "New clients with a lead source"]));
  expect(labels("marketing")).toEqual(expect.arrayContaining(["New clients (plan to date)", "Marketing spend"]));
  expect(labels("production")).toEqual(expect.arrayContaining(["Backlog", "Yellow slips this month"]));
  const admin = v.units.find((u: any) => u.key === "admin").goals;
  expect(admin[admin.length - 1]).toMatchObject({ label: "Invoices out", custom: true, id: "g1", tone: "good" });
  expect(v.units[0].goals.find((g: any) => g.label === "New clients with a lead source").note).toBe("1 still missing");
});

it("reads the saved forecast whether it is text or an object", () => {
  expect(savedForecast({ forecast_plan: "" })).toBeNull();
  expect(savedForecast({ forecast_plan: "not json" })).toBeNull();
  expect(savedForecast({ forecast_plan: JSON.stringify({ plan: { target: 5 } }) })).toEqual({ plan: { target: 5 } });
  expect(savedForecast({ forecast_plan: { sc: [] } })).toEqual({ sc: [] });
});

it("works the forecast out from the daily totals with the starting guesses", () => {
  const v = forecastView({ rows, today: "2026-12-07", settings, laborRate: 0.3, sold: [{ product: "Permanent", value: 3000 }, { product: "Permanent", value: 5000 }, { product: "Permanent", value: 10000 }, { product: "Christmas", value: 99 }, { product: "Events", value: 0 }] });
  expect(v.year).toBe(2027);
  expect(v.savedForAll).toBe(false);
  expect(v.base.ytd.rev).toBe(70000);
  expect(v.sc.map((s: any) => s.name)).toEqual(["Cautious", "Steady", "Growth"]);
  expect(v.out).toHaveLength(3);
  expect(v.out[1].labor).toBeCloseTo(v.out[1].rev * 0.3);
  // Three tagged permanent jobs are enough to use their average; the other kinds have none.
  expect(v.kinds[0]).toMatchObject({ name: "Permanent", avg: 6000, stats: { jobs: 3, mid: 5000, min: 3000, max: 10000, tooFew: false } });
  expect(v.kinds[1]).toMatchObject({ avg: 0, stats: null });
  // January starts at zero, the other months are this year's real sales plus the rest of the season at the recent pace.
  expect(v.level[0].xmas).toBe(0);
  expect(v.level[0].typed).toBe(true);
  expect(v.level[2].xmas).toBe(8000);
  expect(v.gp.gap).toBeCloseTo(3000000 - v.seasonal);
  expect(v.level.reduce((a: number, m: any) => a + m.total, 0)).toBeCloseTo(3000000, 0);
  expect(v.gp.rows[0].jobs).toBeCloseTo(v.gp.gap / 6000);
  expect(v.cd.jobsPerMonth).toBeCloseTo(42 / (0.7 * 1 + 0.25 * 2 + 0.05 * 4));
});

it("uses what is saved for the forecast, and cleans what is typed", () => {
  const plan = cleanPlan({ target: "100,000", months: "4", startMonth: "3", spread: "even", perMonth: "", crews: "3", workDays: "20", ov: { 0: "", 9: "40,000" }, mix: { Permanent: "50", Events: "50" }, avg: { Permanent: "4000", Events: "2000" }, sizes: [{ name: "Small", share: "100", avg: "4000", days: "1" }] }, DEFAULT_PLAN);
  expect(plan).toMatchObject({ target: 100000, months: 4, startMonth: 3, spread: "even", perMonth: "", crews: 3, workDays: 20, ov: { 9: 40000 }, mix: { Permanent: 50, "Bistro & patio": "", Events: 50 }, avg: { Permanent: 4000, "Bistro & patio": "", Events: 2000 } });
  expect(() => cleanPlan({ target: "big" })).toThrow("Revenue goal must be a number.");
  expect(() => cleanPlan({ startMonth: "13" })).toThrow();
  const sc = cleanScenarios([{ leads: "-5", close: "", job: "2", repeat: "0" }, { leads: 10 }, { leads: 25, name: "Renamed", key: "x" }]);
  expect(sc[0]).toEqual({ key: "low", name: "Cautious", leads: -5, close: "", job: 2, repeat: 0 });
  expect(sc[2]).toMatchObject({ key: "high", name: "Growth", leads: 25 });
  expect(() => cleanScenarios([{}])).toThrow("all three");
  expect(() => cleanScenarios([{ leads: "x" }, {}, {}])).toThrow("must be a number");

  const v = forecastView({ rows, today: "2026-12-07", settings: { ...settings, forecast_plan: JSON.stringify({ plan, sc }) }, laborRate: null, sold: [] });
  expect(v.savedForAll).toBe(true);
  expect(v.sc[0].leads).toBe(-5);
  expect(v.out[0].labor).toBeNull();
  expect(v.spread).toBe("even");
  expect(v.level[9].xmas).toBe(40000);
  expect(v.level[0].typed).toBe(false);
  expect(v.usedKinds).toEqual(["Permanent", "Events"]);
  expect(v.monthly.map((m: any) => m.name)).toEqual(["March", "April", "May", "June"]);
  expect(v.monthly[3].running).toBeCloseTo(v.gp.gap);
  const covered = forecastView({ rows, today: "2026-12-07", settings, laborRate: null, sold: [], saved: { plan: { target: 10 } } });
  expect(covered.gp.covered).toBe(true);
  expect(covered.monthly).toEqual([]);
});

it("shows where the leads would come from, by channel, for the quiet months or the whole year", () => {
  const args = {
    leadRows: [
      { client_id: "old", lead_source: "Google", occurred_at: "2025-11-01T20:00:00Z", status: "active" },
      ...["a", "b", "c", "d", "e", "f"].map((c, i) => ({ client_id: c, lead_source: "Yard Signs", occurred_at: `2026-03-0${i + 1}T20:00:00Z`, status: "active" })),
      { client_id: "g", lead_source: "Meta Ads", occurred_at: "2026-10-02T20:00:00Z", status: "active" },
      { client_id: "h", lead_source: "Meta Ads", occurred_at: "2026-10-03T20:00:00Z", status: "cancelled" },
    ],
    sales: [
      { external_id: 101, salesperson: "Tyler", value: 4000, occurred_at: "2026-03-10T20:00:00Z" }, { external_id: 102, salesperson: "Tyler", value: 2000, occurred_at: "2026-03-12T20:00:00Z" },
      { external_id: 103, salesperson: "Tyler", value: 900, occurred_at: "2026-04-01T20:00:00Z" }, { external_id: 104, salesperson: "Tyler", value: 3000, occurred_at: "2026-10-05T20:00:00Z" },
    ],
    sold: [{ external_id: "101", client_id: "a" }, { external_id: "102", client_id: "b" }, { external_id: "103", client_id: "old" }, { external_id: "104", client_id: "g" }],
    before: [{ client_id: "old", stage: "sold", value: 1500 }, { client_id: "nobody", stage: "quote", value: 0 }],
    budget: [{ channel: "Yard Signs", amount: 600 }], settings, today: "2026-12-07", need: { jobs: 10, leads: 40, avgJob: 5000 },
  };
  const quiet = channelsView({ ...args, period: "quiet", growth: { "Local marketing": 100 } });
  expect(quiet).toMatchObject({ period: "quiet", from: "2026-01-01", to: "2026-06-30" });
  expect(quiet.rows.map((r: any) => r.channel)).toEqual(["Local marketing"]); // the returning customer's sale is an existing customer, not a channel to grow
  const local = quiet.rows[0];
  expect(local.now).toBeCloseTo(6 / quiet.months);
  expect(local.then).toBeCloseTo(local.now * 2);
  expect(local.close).toBeCloseTo(2 / 6);
  expect(local.costPerLead).toBe(100);
  expect(quiet.shortJobs).toBeCloseTo(10 - quiet.jobsThen);
  expect(quiet.revenueThen).toBeCloseTo(quiet.jobsThen * 5000);
  const year = channelsView({ ...args, period: "year" });
  expect(year).toMatchObject({ period: "year", from: "2026-01-01", to: "2026-12-07" });
  expect(year.rows.map((r: any) => r.channel)).toEqual(["Paid advertising", "Local marketing"]);
  expect(year.rows[0].now).toBeCloseTo(1 / year.months); // the cancelled lead is not counted
  expect(year.growth["Organic and online"]).toBe(50); // the starting guesses when nothing is saved
});

it("keeps the browser code free of backticks and dollar braces, and registers the three tabs", () => {
  expect(JS.includes("`")).toBe(false);
  expect(JS.includes("${")).toBe(false);
  expect(JS).toContain("sbTab('sales','forecast','Forecast',forecastTab,20)");
  expect(JS).toContain("sbTab('goals','goals','Goals',goalsTab,0)");
  expect(JS).toContain("sbTab('goals','edit','Settings',settingsTab,5)");
  expect(() => new Function(JS)).not.toThrow();
});
