import { expect, it } from "vitest";
import { channelView, closedData, crewNeed, leadsSince, missingSources, newLeadsView, saveWeek, spans, spendView, verdict } from "../src/sbd/api_marketing";
import { leadReport } from "../src/sbd/leadReport";
import { marketingPlan } from "../src/sbd/forecast";
import { dayOf } from "../src/sbd/data";
import { JS } from "../src/sbd/ui_marketing";

const lead = (client_id: string, lead_source: string | null, occurred_at: string, more = {}) => ({ external_id: "L" + client_id, client_id, client_name: "Client " + client_id, client_url: "https://secure.getjobber.com/clients/" + client_id, lead_source, occurred_at, status: "active", ...more });
const allLeads = [
  lead("old", "Google", "2025-11-02T18:00:00Z"),
  lead("a", "Yard Signs", "2026-03-02T18:00:00Z"),
  lead("b", "Meta Ads", "2026-08-02T18:00:00Z"),
  lead("c", null, "2026-09-02T18:00:00Z"),
  lead("d", "", "2026-10-02T18:00:00Z"),
  lead("e", "meta ads", "2026-10-05T18:00:00Z"),
  lead("gone", "Meta Ads", "2026-10-06T18:00:00Z", { status: "cancelled" }),
];
const sold = [
  { external_id: 1, client_id: "a", lead_source: null, returning_customer: false },
  { external_id: 2, client_id: "b", lead_source: null, returning_customer: false },
  { external_id: 3, client_id: "old", lead_source: "Google", returning_customer: false },
  { external_id: 4, client_id: "c", lead_source: null, returning_customer: null },
  { external_id: 5, client_id: "z", lead_source: null, returning_customer: true },
];
const sales = [
  { external_id: 1, value: 1000, occurred_at: "2026-04-01T18:00:00Z" },
  { external_id: 2, value: 4000, occurred_at: "2026-08-10T18:00:00Z" },
  { external_id: 3, value: 2000, occurred_at: "2026-08-11T18:00:00Z" },
  { external_id: 4, value: 500, occurred_at: "2026-09-20T18:00:00Z" },
  { external_id: 5, value: 700, occurred_at: "2026-09-21T18:00:00Z" },
];
const before = [{ client_id: "old", stage: "sold", value: 900 }, { client_id: "nobody", stage: "quote", value: 5 }];
const data = closedData(sales, sold, allLeads, before);
const leads = leadsSince(allLeads, "2026-01-01");

it("builds what the old closed-jobs loader hands the reports", () => {
  expect(data.clientOf.get("2")).toBe("b");
  expect(data.sales[0].external_id).toBe("1");
  expect(data.clients.map((c) => c.client_id).sort()).toEqual(["a", "b", "c", "old"]);
  expect(data.history.get("old")).toEqual({ sold: true, quoted: false });
  expect(data.history.has("nobody")).toBe(false);
  expect(leads.map((l) => l.client_id)).toEqual(["a", "b", "c", "d", "e"]);
});

it("splits the year into the three periods", () => {
  expect(spans("2026-01-01", "2026-12-07", "2026-07-01")).toEqual({ inseason: { from: "2026-07-01", to: null }, year: { from: "2026-01-01", to: null }, offseason: { from: "2026-01-01", to: "2026-06-30" } });
});

it("counts lead sources the old way", () => {
  const r = leadReport({ leads, data, dayOf, from: "2026-07-01", to: null });
  expect(r.totals).toEqual({ leads: 4, jobs: 4, revenue: 7200 });
  expect(r.rows.find((x) => x.source === "Meta Ads")).toMatchObject({ leads: 2, jobs: 1, revenue: 4000 });
  // A client who bought before the sales year, and a sale Jobber flags as returning, are existing customers.
  expect(r.rows.find((x) => x.source === "Existing customers")).toMatchObject({ leads: 0, jobs: 2, revenue: 2700 });
  expect(r.notSet).toEqual({ leads: 2, jobs: 1 });
  expect(r.rows[r.rows.length - 1].source).toBe("Not set");
});

it("sets each channel against its budget line, with totals, open quotes and a verdict", () => {
  const budget = [{ channel: "Meta ad campaign", amount: 1000 }, { channel: "Billboard", amount: 300 }];
  const openQuotes = [{ client_id: "b", value: 2500, occurred_at: "2026-08-03T18:00:00Z", returning_customer: false }, { client_id: "e", value: 800, occurred_at: "2026-12-01T18:00:00Z", returning_customer: false }];
  const v = channelView({ leads, data, budget, spendMap: new Map([["meta ad campaign", "Meta Ads"]]), openQuotes, today: "2026-12-07" }, { from: "2026-07-01", to: null });
  expect(v.to).toBe("2026-12-07");
  const meta = v.sources.find((s: any) => s.source === "Meta Ads")!;
  expect(meta).toMatchObject({ channel: "Paid advertising", leads: 2, sold: 1, revenue: 4000, spend: 1000, returnOnSpend: 4, openCount: 2, openValue: 3300, openOld: 1, over: false, verdict: ["o", "OK"] });
  expect(v.sources.find((s: any) => s.source === "Billboard")).toMatchObject({ spend: 300, leads: 0, over: true, verdict: ["o", "No leads yet"] });
  expect(v.unmatched).toEqual([{ line: "Billboard", amount: 300 }]);
  expect(v.unmatchedTotal).toBe(300);
  expect(v.tot).toMatchObject({ leads: 4, sold: 4, revenue: 7200, openCount: 2, closeRate: null });
  expect(v.spendMatched).toBe(1300);
  expect(v.noSource).toMatchObject({ newJobs: 1, newRevenue: 500 });
  expect(v.sources.find((s: any) => s.source === "Not set")!.verdict).toEqual([null, ""]);
});

it("words the verdicts as the old page does", () => {
  expect(verdict({ source: "A", spend: 100, leads: 3, sold: 1, revenue: 600, returnOnSpend: 6 })).toEqual(["g", "Strong"]);
  expect(verdict({ source: "A", spend: 100, leads: 3, sold: 1, revenue: 100, returnOnSpend: 1 })).toEqual(["r", "Weak"]);
  expect(verdict({ source: "A", spend: null, leads: 1, sold: 1, revenue: 100 })).toEqual(["g", "Free, paying"]);
  expect(verdict({ source: "A", spend: null, leads: 6, sold: 0, revenue: 0 })).toEqual(["o", "Free, no sales"]);
  expect(verdict({ source: "A", spend: null, leads: 2, sold: 0, revenue: 0 })).toEqual([null, "Too few"]);
});

it("lists the season's new clients with no lead source, newest first", () => {
  const m = missingSources(allLeads, "2026-07-01");
  expect(m.map((x) => x.id)).toEqual(["Ld", "Lc"]);
  expect(m[0]).toMatchObject({ name: "Client d", day: "2026-10-02", url: "https://secure.getjobber.com/clients/d" });
});

it("lists the new leads between two days", () => {
  const v = newLeadsView(leads, "2026-08-01", "2026-10-05");
  expect(v).toMatchObject({ total: 4, notSet: 2, sourceCount: 1 });
  expect(v.sources).toEqual([{ source: "Meta Ads", count: 2, share: 50 }, { source: "Not set", count: 2, share: 50 }]);
  expect(v.list[0]).toMatchObject({ day: "2026-10-05", name: "Client e", source: "meta ads", time: "11:00 AM" });
});

it("saves a week's spend under its Monday and replaces it on a second save", () => {
  const one = saveWeek([{ week_start: "2026-11-23", amount: 100 }], "2026-12-03", "250.456", "now");
  expect(one.week).toBe("2026-11-30");
  expect(one.rows).toEqual([{ week_start: "2026-11-23", amount: 100 }, { week_start: "2026-11-30", amount: 250.46, updated_at: "now" }]);
  const two = saveWeek(one.rows, "2026-11-30", -5, "later");
  expect(two.rows).toHaveLength(2);
  expect(two.rows[1]).toEqual({ week_start: "2026-11-30", amount: 0, updated_at: "later" });
  expect(() => saveWeek([], "", 5)).toThrow("Pick a date in the week.");
});

it("starts an empty week at the budget's weekly share", () => {
  const settings = { season_start: "2026-10-05", season_end: "2026-12-13" };
  const marketing = [{ week_start: "2026-09-28", amount: 50 }, { week_start: "2026-11-30", amount: 400 }];
  const budget = [{ amount: 6000 }, { amount: 4000 }];
  const empty = spendView(settings, marketing, budget, "2026-11-25");
  expect(empty).toMatchObject({ week: "2026-11-23", saved: null, budget: 10000, weeks: 10, weeklyBudget: 1000, prefill: "1000", spentSeason: 400 });
  expect(empty.list[0]).toEqual({ week: "2026-11-30", amount: 400 });
  expect(spendView(settings, marketing, budget, "2026-12-06")).toMatchObject({ week: "2026-11-30", saved: 400, prefill: "400" });
  expect(spendView(null, [], [], "2026-12-06")).toMatchObject({ prefill: "", weeklyBudget: 0 });
});

it("works out what the crews need from the saved forecast, or the starting guesses", () => {
  const rows = [{ date: "2026-03-01", revenue_sold: 10000, jobs_sold: 4, leads: 10, revenue_sold_returning: 0, jobs_sold_returning: 0 }];
  const settings = { sales_start: "2026-01-01", season_start: "2026-07-01", season_end: "2026-12-31" };
  const d = crewNeed(settings, rows, "2026-12-07", []);
  // 2 crews x 21 days over the starting size mix (1.4 crew-days a job), at a close rate of 4 jobs from 10 leads.
  expect(d.fromSaved).toBe(false);
  expect(d.avgJob).toBeCloseTo(5700);
  expect(d.needJobs).toBeCloseTo(30);
  expect(d.needLeads).toBeCloseTo(75);
  const saved = crewNeed({ ...settings, forecast_plan: JSON.stringify({ plan: { crews: 1, sizes: [{ name: "One", share: 100, avg: 4000, days: 2 }] } }) }, rows, "2026-12-07", []);
  expect(saved).toMatchObject({ fromSaved: true, avgJob: 4000, needJobs: 10.5 });
  const plan = marketingPlan({ channels: [{ channel: "Referral", leads: 12, sold: 6, spend: null }, { channel: "Not set", leads: 3, sold: 0, spend: null }], months: 6, growth: { Referral: 100 }, needJobs: saved.needJobs, needLeads: saved.needLeads, avgJob: saved.avgJob });
  expect(plan.rows).toHaveLength(1);
  expect(plan).toMatchObject({ leadsNow: 2, leadsThen: 4, jobsThen: 2, shortJobs: 8.5, revenueThen: 8000 });
});

it("keeps the page script safe to sit inside the dashboard", () => {
  expect(JS.includes("`")).toBe(false);
  expect(JS.includes("${")).toBe(false);
  expect(() => new Function("el", "sbTab", "sbLoad", "sbGet", "sbPost", "sbMoney", "sbDay", "sbCard", "sbK", "sbTable", JS)).not.toThrow();
});
