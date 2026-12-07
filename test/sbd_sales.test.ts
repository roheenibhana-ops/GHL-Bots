import { expect, it } from "vitest";
import { compPatch, compTerms, compToForm, idChunks, jobsData, leaderboardData, payPatch, peopleOf, peopleSave, repData, reviewData, splitRows, statementView, teamTable } from "../src/sbd/api_sales";
import { statementsFrom, onTeam } from "../src/sbd/compensation";
import { splitsByQuote } from "../src/sbd/splits";
import { JS } from "../src/sbd/ui_sales";

const dayOf = (iso: string) => iso.slice(0, 10);
const day = (date: string, salesperson: string, quotes: number, jobs_sold: number, revenue_sold: number) => ({ date, salesperson, quotes, jobs_sold, revenue_sold, jobs_completed: 0, revenue_completed: 0 });
// "Today" is Wednesday Dec 9 2026 (the week began Monday Dec 7). Ann is on the agreement, Bo sells but is not paid on it, Cy left in November.
const TODAY = "2026-12-09";
const people = [
  { name: "Ann", start_date: "2026-11-01", end_date: null, on_agreement: true, sort: 1 },
  { name: "Bo", start_date: null, end_date: null, on_agreement: false, sort: 2 },
  { name: "Cy", start_date: "2026-10-01", end_date: "2026-11-15", on_agreement: true, sort: 3 },
];
const rows = [
  day("2026-11-30", "Ann Lee", 3, 1, 9000), day("2026-12-01", "Bo", 2, 1, 4000), day("2026-12-07", "Ann Lee", 4, 1, 6000), day("2026-12-08", "Ann Lee", 2, 1, 1000),
  day("2026-12-08", "Bo", 5, 2, 9000), day("2026-12-09", "Bo", 6, 0, 0), day("2026-12-08", "Unassigned", 9, 0, 0), day("2026-11-10", "Cy", 2, 1, 500),
];
function comp() {
  const terms = compTerms({ threshold: "5000", weekly_allowance: "700", company_rate: "0.1", self_rate: "0.2", self_sources: "Referral" });
  const byPerson = statementsFrom({
    comp: terms, people, today: TODAY,
    sold: [{ external_id: "101", client_id: "c1", value: 9000, occurred_at: "2026-11-30T20:00:00Z" }, { external_id: "102", client_id: "c2", value: 6000, occurred_at: "2026-12-07T20:00:00Z" }],
    sellers: [{ external_id: "101", salesperson: "Ann Lee" }, { external_id: "102", salesperson: "Ann Lee" }],
    payments: [{ client_id: "c1", occurred_at: "2026-12-02T20:00:00Z" }], sources: [{ client_id: "c1", lead_source: "Referral" }],
  });
  return { comp: terms, people, team: onTeam(people, TODAY), byPerson };
}

it("reads the agreement terms as numbers over the defaults", () => {
  const t = compTerms({ threshold: "5000", after_threshold: "0", change_from: "" });
  expect(t).toMatchObject({ threshold: 5000, weekly_allowance: 600, after_threshold: 0, after_allowance: null, change_from: null, cycle_days: 30 });
  expect(compTerms(null).company_rate).toBe(0.08);
});

it("turns the agreement form into what is saved, and back", () => {
  const form = compToForm(compTerms({ company_rate: 0.085, after_threshold: 0 }));
  expect(form).toMatchObject({ company_rate: "8.5", self_rate: "13", after_threshold: "0", after_allowance: "", change_from: "", weekly_allowance: "600" });
  const patch = compPatch({ ...form, change_from: "2026-11-13", after_allowance: "", term_end: "" });
  expect(patch).toMatchObject({ company_rate: 0.085, self_rate: 0.13, change_from: "2026-11-13", after_allowance: null, after_threshold: 0, threshold: 25000 });
  expect("term_end" in patch).toBe(false);
  expect(() => compPatch({ ...form, change_from: "13/11/2026" })).toThrow(/Dates/);
});

it("keeps what else is on a sales team line, drops removed and nameless lines, and adds new ones", () => {
  const old = peopleOf([{ id: "b", name: "Bo", sort: 2, base_monthly: 2400 }, { id: "a", name: "Ann", sort: 1, commission_rate: 0.15 }, { id: "c", name: "Cy", sort: 3 }]);
  expect(old.map((p) => p.name)).toEqual(["Ann", "Bo", "Cy"]);
  const out = peopleSave(old, [{ was: 1, wasName: "Bo", name: " Bo Smith ", start: "2026-10-01", end: "", on: false }, { name: "Dee", start: "", end: "", on: true }, { name: "  " }], () => "new");
  expect(out).toEqual([
    { id: "b", name: "Bo Smith", sort: 1, base_monthly: 2400, start_date: "2026-10-01", end_date: null, on_agreement: false },
    { id: "new", base_monthly: 0, commission_rate: 0, name: "Dee", start_date: null, end_date: null, on_agreement: true, sort: 2 },
  ]);
  expect(() => peopleSave(old, [{ was: 0, wasName: "Someone else", name: "X" }])).toThrow(/changed/);
});

it("checks the older base pay boxes", () => {
  expect(payPatch({ base_monthly: "2400", commission_rate: "15", paid_people: "Ann", pay_start: "" })).toEqual({ base_monthly: 2400, commission_rate: 0.15, paid_people: "Ann", pay_start: null });
  expect(() => payPatch({ commission_rate: "150" })).toThrow();
});

it("works out the two rows of a shared sale from a percent or a dollar amount", () => {
  expect(splitRows({ id: "101", seller: "Ann", partner: "Bo", mode: "pct", pct: "40", full: 1000 })).toEqual([{ external_id: "101", salesperson: "Ann", share: 0.6 }, { external_id: "101", salesperson: "Bo", share: 0.4 }]);
  expect(splitRows({ id: "101", seller: "Ann", partner: "Bo", mode: "usd", usd: "$250", full: 1000 })[1].share).toBe(0.25);
  expect(() => splitRows({ id: "101", seller: "Ann", partner: "Ann", mode: "pct", pct: "50" })).toThrow("Pick who it is shared with.");
  expect(() => splitRows({ id: "101", seller: "Ann", partner: "Bo", mode: "pct", pct: "100" })).toThrow(/between 1 and 99/);
  expect(() => splitRows({ id: "101", seller: "Ann", partner: "Bo", mode: "usd", usd: "1000", full: 1000 })).toThrow(/less than the sale total of \$1,000/);
  expect(() => splitRows({ id: "101", seller: "Ann", partner: "Bo", mode: "usd", usd: "5", full: 0 })).toThrow(/Use a percent/);
});

it("cuts client ids into lists that fit one address", () => {
  const ids = Array.from({ length: 10 }, (_, i) => `Z2lkOi8vSm9iYmVyL0NsaWVudC8${i}==`);
  const chunks = idChunks(ids, 120);
  expect(chunks.flat()).toEqual(ids);
  expect(chunks.length).toBeGreaterThan(1);
  for (const c of chunks) expect(c.map(encodeURIComponent).join(",").length).toBeLessThanOrEqual(120);
  expect(idChunks([])).toEqual([]);
});

it("builds the leaderboard for each period with targets, pace and ranking", () => {
  const lb = leaderboardData({ rows, today: TODAY, seasonStart: "2026-01-01", inSeasonStart: "2026-07-01", plan: { start_date: "2026-10-12", weeks: 10, rep_goal: 150000 }, people: onTeam(people, TODAY), comp: comp() });
  // The cycle view: Ann by her qualified sales (only the one with its deposit in), Bo over his last 30 days with no pay. Cy has left.
  const cyc = lb.views.cycle.rows;
  expect(cyc.map((p: any) => p.name)).toEqual(["Bo", "Ann Lee"]);
  expect(cyc[1]).toMatchObject({ revenue: 9000, tgt: 5000, tone: "green", pending: 6000, quotes: 6, sold: 2 });
  expect(cyc[1].cycle).toMatchObject({ from: "2026-12-01", unlocked: true });
  expect(cyc[0]).toMatchObject({ revenue: 13000, tone: null });
  expect(cyc[0].cycle.noPay).toBe(true);
  // This week (Monday Dec 7 on): ranked by revenue, and by each other measure.
  const wk = lb.views.week;
  expect(wk.from).toBe("2026-12-07");
  expect(wk.rows.map((p: any) => [p.name, p.revenue, p.quotes])).toEqual([["Bo", 9000, 11], ["Ann Lee", 7000, 6]]);
  expect(wk.order.closeRate.map((i: number) => wk.rows[i].name)).toEqual(["Ann Lee", "Bo"]);
  expect(wk.rows.map((p: any) => p.moved)).toEqual([1, -1]);
  expect(wk.rows.some((p: any) => p.name === "Unassigned" || p.name === "Cy")).toBe(false);
  // The plan view has the rep minimum as the target, with a pace colour and a projection.
  expect(lb.views.plan.rows[0]).toMatchObject({ name: "Ann Lee", revenue: 16000, tgt: 150000, tone: "red" });
  expect(lb.views.plan.rows[0].proj).toBeGreaterThan(16000);
  expect(lb.shout).toEqual({ cur: { name: "Bo", revenue: 9000 }, prev: { name: "Ann Lee", revenue: 9000 } });
  expect(lb.facts["Ann Lee"]).toMatchObject({ streak: 2, quotes14: 9, revenue14: 16000 });
  expect(lb.facts["Ann Lee"].series).toHaveLength(14);
});

it("builds the sales team table with targets, pay and the 14 day grid", () => {
  const t = teamTable({ rows, settings: { sales_start: "2026-01-01", season_start: "2026-07-01", sales_quotes_per_day: 5, sales_revenue_per_week: 20000 }, comp: comp(), today: TODAY });
  const td = t.views.today.rows;
  expect(td.map((p: any) => [p.name, p.quotes, p.qTone])).toEqual([["Bo", 6, "green"], ["Ann Lee", 0, "red"], ["Unassigned", 0, null]]);
  const wk = t.views.week.rows.find((p: any) => p.name === "Ann Lee");
  expect(wk).toMatchObject({ revenue: 7000, rTone: "orange" });
  // Ann's pay this week: three days of a $700 weekly allowance, and no commission qualified in these days.
  expect(wk.pay.allowance).toBeCloseTo(300);
  expect(wk.pay.commission).toBe(0);
  expect(t.views.week.rows.find((p: any) => p.name === "Bo").pay).toBeNull();
  const yr = t.views.season.rows.find((p: any) => p.name === "Ann Lee");
  // $9,000 from a self-generated lead qualified Dec 2: the first $5,000 earns nothing, the rest earns 20%.
  expect(yr.pay.commission).toBeCloseTo(800);
  expect(t.days).toHaveLength(14);
  expect(t.days[1]).toMatchObject({ date: "2026-12-08", by: { "Ann Lee": { q: 2, s: 1, tone: "red" }, Bo: { q: 5, s: 2, tone: "green" } } });
  expect(t.unassignedShare).toBeCloseTo(9 / 33);
});

it("lays out a pay statement", () => {
  const s = statementView((comp().byPerson as any).Ann);
  expect(s).toMatchObject({ name: "Ann", cycle: 2, from: "2026-12-01", sold: 9000, threshold: 5000, unlocked: true, cumulative: 9000, pending: 1, pendingValue: 6000 });
  expect(s.rows).toEqual([expect.objectContaining({ qualifiedAt: "2026-12-02", quote: "101", shared: false, lead: "self", source: "Referral", value: 9000, inThreshold: 5000, commissionable: 4000, commission: 800 })]);
  expect(s.total).toBeCloseTo(s.allowance + 800);
});

it("reviews each rep's 7 day weeks against the goal and minimum", () => {
  const settings = { sales_revenue_per_week: 8000, sales_revenue_min: 5000, review_start: "2026-11-25" };
  const r = reviewData({ rows, team: onTeam(people, TODAY), settings, today: TODAY })!;
  const ann = r.reps.find((x: any) => x.name === "Ann")!;
  // Weeks run Nov 25 to Dec 1, Dec 2 to Dec 8, and the one running from Dec 9. Newest first.
  expect(ann.weeks.map((w: any) => [w.from, w.sold, w.status, w.pct])).toEqual([["2026-12-09", 0, null, 0], ["2026-12-02", 7000, "met", 88], ["2026-11-25", 9000, "goal", 113]]);
  expect(ann.current).toMatchObject({ needed: 5000, daysLeft: 6 });
  expect(r.reps.find((x: any) => x.name === "Bo")!.streak).toBe(0);
  expect(reviewData({ rows, team: [], settings: { ...settings, review_start: null }, today: TODAY })).toBeNull();
});

it("lists closed jobs by salesperson for each period, with shared sales at each person's share", () => {
  const data = {
    sales: [
      { external_id: "101", salesperson: "Ann Lee", value: 1000, occurred_at: "2026-12-08" }, { external_id: "102", salesperson: "Bo", value: 500, occurred_at: "2026-06-03" },
      { external_id: "103", salesperson: "Ann Lee", value: 0, occurred_at: "2026-12-08" },
    ],
    clientOf: new Map([["101", "c1"], ["102", "c2"]]),
    own: new Map([["101", { client_name: "Smith", client_url: "https://secure.getjobber.com/clients/1", lead_source: null, returning_customer: false }], ["102", { client_name: "Jones", returning_customer: true }]]),
    splits: splitsByQuote([{ external_id: "101", salesperson: "Ann Lee", share: 0.6 }, { external_id: "101", salesperson: "Bo", share: 0.4 }]),
    payments: [{ client_id: "c1", value: 300, occurred_at: "2026-12-09" }, { client_id: "c1", value: 50, occurred_at: "2026-12-01" }],
    clients: [{ client_id: "c1", client_name: "Smith", lead_source: "Yard sign", occurred_at: "2026-12-01" }],
    history: new Map(),
  };
  const j = jobsData(data, { today: TODAY, salesStart: "2026-01-01", inSeasonStart: "2026-07-01", dayOf });
  expect(j.ranges.week.map((p: any) => [p.name, p.closed, p.paid, p.count])).toEqual([["Ann Lee", 600, 180, 0.6], ["Bo", 400, 120, 0.4]]);
  expect(j.ranges.week[0].jobs[0]).toMatchObject({ id: "101", day: "2026-12-08", value: 600, full: 1000, share: 0.6, seller: "Ann Lee", client: "Smith", source: "Yard sign", depositOn: "2026-12-09", url: "https://secure.getjobber.com/clients/1" });
  expect(j.ranges.month).toEqual(j.ranges.week);
  expect(j.ranges.offseason.map((p: any) => [p.name, p.closed])).toEqual([["Bo", 500]]);
  expect(j.ranges.offseason[0].jobs[0].source).toBe("Existing customers");
  expect(j.ranges.season.map((p: any) => [p.name, p.closed])).toEqual([["Bo", 900], ["Ann Lee", 600]]);
  expect(j.shared).toEqual([expect.objectContaining({ id: "101", full: 1000, client: "Smith", parts: [{ name: "Ann Lee", share: 0.6, amount: 600 }, { name: "Bo", share: 0.4, amount: 400 }] })]);
  expect(j.names).toEqual(["Ann Lee", "Bo"]);
});

it("builds the rep scoreboard with shares and counts only", () => {
  const settings = { sales_start: "2026-01-01", season_start: "2026-07-01", sales_quotes_per_day: 5, sales_revenue_per_week: 20000 };
  const totals = [{ date: "2026-12-07", revenue_sold: 6000, jobs_sold: 1, quotes: 4 }, { date: "2026-12-08", revenue_sold: 10000, jobs_sold: 3, quotes: 16 }];
  const r = repData({ rows: totals, salesRows: rows, comp: comp(), settings, plan: { weeks: 10, revenue_target: 800000, rep_goal: 150000 }, today: TODAY });
  expect(r.team).toMatchObject({ goal: 80000, sold: 16000, remaining: 64000, tone: "bad" });
  expect(r.team.pct).toBeCloseTo(0.2);
  expect(r.people.map((p: any) => [p.name, p.rank, p.jobsThisWeek, p.quotesToday])).toEqual([["Bo", 1, 2, 6], ["Ann Lee", 2, 2, 0]]);
  expect(r.people[0].weekPct).toBeCloseTo(0.45);
  expect(r.people[1].cycle).toMatchObject({ unlocked: true, tone: "good" });
  expect(r.people[1].cycle.pct).toBeCloseTo(1.8);
  expect(r.commission).toBe("cycle");
  expect(r.rates).toEqual({ company: 0.1, self: 0.2 });
  expect(r.mine["Ann Lee"].weeks[0]).toMatchObject({ week: "2026-12-07", quotes: 6, jobs: 2, revenue: 7000 });
  expect(r.mine["Ann Lee"].totals.inn).toMatchObject({ revSold: 16000, jobs: 3, quotes: 9 });
  expect(r.mine.Bo.totals.year.revSold).toBe(13000);
  expect(JSON.stringify(r.people)).not.toMatch(/allowance|commission"/);
});

// ---- the browser code, run against a stand-in page -------------------------------------------------

class Node {
  children: any[] = []; style: Record<string, string> = {}; attrs: Record<string, string> = {}; ev: Record<string, Function[]> = {};
  className = ""; own = ""; isConnected = true; nodeType = 1; parentNode: any = null; value = ""; open = false; disabled = false;
  constructor(public tagName: string) {}
  appendChild(k: any) { if (!k || !k.nodeType) throw new Error("appendChild needs a node"); this.children.push(k); k.parentNode = this; return k; }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  addEventListener(t: string, f: Function) { (this.ev[t] = this.ev[t] ?? []).push(f); }
  scrollIntoView() {}
  get firstChild() { return this.children[0] ?? null; }
  get lastChild() { return this.children[this.children.length - 1] ?? null; }
  set textContent(v: string) { this.children = []; this.own = String(v); }
  get textContent(): string { return this.own + this.children.map((c) => c.textContent).join(""); }
  all(): any[] { return [this, ...this.children.flatMap((c) => c.all())]; }
  querySelector(sel: string) { const cls = sel.replace(/^\./, ""); return this.all().find((n) => n !== this && String(n.className).split(" ").includes(cls)) ?? null; }
}
function page(replies: Record<string, unknown>) {
  const tabs: Record<string, (p: any) => void> = {};
  const posts: [string, any][] = [];
  const mk = (t: string) => new Node(t);
  const el = (tag: string, cls?: string | null, txt?: string | null, kids?: any[]) => { const e = mk(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; (kids ?? []).forEach((k) => { if (k) e.appendChild(k); }); return e; };
  const sbMoney = (n: number) => "$" + Math.round(Number(n) || 0).toLocaleString("en-US");
  const sbDay = (iso: string) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error("not a day: " + iso); return new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }); };
  const cellsOf = (r: any[]) => r.map((c) => { const x = mk("td"); const v = c && c.hi ? c.v : c; if (v && v.nodeType) x.appendChild(v); else x.textContent = v == null ? "" : String(v); return x; });
  const g: Record<string, unknown> = {
    document: { createElement: mk, createElementNS: (_: string, t: string) => mk(t), createTextNode: (t: string) => { const n = mk("#text"); n.textContent = t; return n; }, head: mk("head") },
    el, sbMoney, sbDay, confirm: () => true, Option: function (text: string, value: string) { const o = mk("option"); o.textContent = text; o.value = value; return o; },
    sbPct: (n: number) => (n != null && isFinite(n) ? Math.round(n * 1000) / 10 : 0) + "%", sbNum: (n: number) => (Math.round((Number(n) || 0) * 10) / 10).toLocaleString("en-US"),
    sbGet: (name: string) => (name in replies ? Promise.resolve(replies[name]) : Promise.reject(new Error("no reply for " + name))),
    sbPost: (name: string, b: unknown) => { posts.push([name, b]); return Promise.resolve({ ok: true }); },
    sbLoad: (p: any, pr: Promise<unknown>, fn: (d: unknown) => void) => { p.textContent = ""; pr.then((d) => { p.textContent = ""; fn(d); }); },
    sbCard: (title: string, kids?: any[]) => el("div", "card sb-card", null, [title ? el("h3", null, title) : null, ...(kids ?? [])]),
    sbK: (lab: string, n: string, line: string, tg?: string) => el("div", "card sb-k", null, [el("div", null, lab), el("div", null, n), el("div", null, line), tg ? el("span", "tag", tg) : null]),
    sbTable: (heads: any[], rows: any[][], foot?: any[]) => { for (const r of rows) if (r.length !== heads.length) throw new Error("a row has " + r.length + " cells under " + heads.length + " headings"); return el("div", "sb-tw", null, [el("table", "sb-t", null, [el("tr", null, null, cellsOf(heads)), ...rows.map((r) => el("tr", null, null, cellsOf(r))), ...(foot ? [el("tr", null, null, cellsOf(foot))] : [])])]); },
    sbTab: (section: string, key: string, _label: string, fn: (p: any) => void) => { tabs[section + "/" + key] = fn; },
  };
  new Function(...Object.keys(g), JS)(...Object.values(g));
  const tick = () => new Promise((r) => setTimeout(r, 0));
  /** Opens every folded list and presses every button whose words match, a few rounds over. */
  const press = async (root: any, words: RegExp) => {
    for (const n of root.all()) if (n.tagName === "details" && !n.open) { n.open = true; (n.ev.toggle ?? []).forEach((f: Function) => f()); }
    for (const n of root.all()) if (typeof n.onclick === "function" && words.test(n.textContent) && n.tagName !== "li") { n.onclick(); await tick(); }
  };
  return { tabs, posts, mk, tick, press };
}

it("draws every sales tab from the server's numbers, and sends the right saves", async () => {
  const c = comp();
  const settings = { sales_start: "2026-01-01", season_start: "2026-07-01", sales_quotes_per_day: 5, sales_revenue_per_week: 8000, sales_revenue_min: 5000, review_start: "2026-11-25" };
  const plan = { start_date: "2026-10-12", weeks: 10, revenue_target: 800000, rep_goal: 150000 };
  const team = {
    today: TODAY, salesStart: "2026-01-01",
    leaderboard: leaderboardData({ rows, today: TODAY, seasonStart: "2026-01-01", inSeasonStart: "2026-07-01", plan, people: c.team, comp: c }),
    table: teamTable({ rows, settings, comp: c, today: TODAY }), statements: (Object.values(c.byPerson) as any[]).map(statementView), review: reviewData({ rows, team: c.team, settings, today: TODAY }),
    edit: { terms: compToForm(c.comp), people: c.people.map((p, i) => ({ was: i, wasName: p.name, name: p.name, start: p.start_date ?? "", end: p.end_date ?? "", on: p.on_agreement !== false })), pay: null },
  };
  const jobs = jobsData({
    sales: [{ external_id: "101", salesperson: "Ann Lee", value: 1000, occurred_at: "2026-12-08" }, { external_id: "102", salesperson: "Bo", value: 500, occurred_at: "2026-12-08" }],
    clientOf: new Map([["101", "c1"]]), own: new Map([["101", { client_name: "Smith", client_url: "https://secure.getjobber.com/clients/1" }]]),
    splits: splitsByQuote([{ external_id: "101", salesperson: "Ann Lee", share: 0.6 }, { external_id: "101", salesperson: "Bo", share: 0.4 }]),
    payments: [{ client_id: "c1", value: 300, occurred_at: "2026-12-09" }], clients: [{ client_id: "c1", client_name: "Smith", lead_source: "Yard sign", occurred_at: "2026-12-01" }], history: new Map(),
  }, { today: TODAY, salesStart: "2026-01-01", inSeasonStart: "2026-07-01", dayOf });
  const rep = repData({ rows: [{ date: "2026-12-08", revenue_sold: 10000, jobs_sold: 3, quotes: 16 }], salesRows: rows, comp: c, settings, plan, today: TODAY });
  // What the endpoints send is plain JSON.
  const pg = page(JSON.parse(JSON.stringify({ "sales/team": team, "sales/jobs": jobs, "sales/rep": rep })));
  expect(Object.keys(pg.tabs)).toEqual(["sales/leaderboard", "sales/jobs", "sales/pay", "sales/week", "sales/rep"]);

  const lb = pg.mk("div"); pg.tabs["sales/leaderboard"](lb); await pg.tick();
  expect(lb.textContent).toContain("Leading this week: Bo $9,000");
  expect(lb.textContent).toContain("Commission unlocked");
  expect(lb.textContent).toContain("Not on commission, last 30 days");
  for (const view of ["This week", "The plan", "In season", "Out of season", "Year to date", "This cycle"]) { await pg.press(lb, new RegExp("^" + view + "$")); expect(lb.textContent).not.toContain("undefined"); expect(lb.textContent).not.toContain("NaN"); }
  for (const m of ["Jobs sold", "Quotes sent", "Close rate", "Revenue sold"]) { await pg.press(lb, /^This week$/); await pg.press(lb, new RegExp("^" + m + "$")); expect(lb.textContent).not.toContain("NaN"); }
  lb.all().filter((n: any) => n.tagName === "li")[0].onclick(); await pg.tick();
  expect(lb.textContent).toContain("Last 14 days:");
  expect(lb.all().some((n: any) => n.tagName === "svg")).toBe(true);
  for (const view of ["Today", "Year to date"]) await pg.press(lb.children[1], new RegExp("^" + view + "$"));
  expect(lb.children[1].textContent).toContain("Total pay");
  expect(lb.children[2].textContent).toContain("Ann Lee");

  const jt = pg.mk("div"); pg.tabs["sales/jobs"](jt); await pg.tick();
  expect(jt.textContent).toContain("Ann Lee0.6 jobs closed, $600, $180 paid so far");
  await pg.press(jt, /^nothing$/);
  expect(jt.textContent).toContain("60% of $1,000");
  expect(jt.textContent).toContain("Ann Lee 60% ($600), Bo 40% ($400)");
  const search = jt.all().find((n: any) => n.tagName === "input"); search.value = "#101"; search.oninput(); await pg.tick();
  expect(jt.textContent).toContain("2 closed jobs found");
  await pg.press(jt, /^Edit split$/);
  expect(jt.textContent).toContain("Quote #101: shared sale");
  await pg.press(jt, /^Save split$/);
  expect(pg.posts[0]).toEqual(["sales/split", { id: "101", seller: "Ann Lee", partner: "Bo", mode: "pct", pct: "40", usd: "400", full: 1000 }]);
  expect(splitRows(pg.posts[0][1])).toEqual([{ external_id: "101", salesperson: "Ann Lee", share: 0.6 }, { external_id: "101", salesperson: "Bo", share: 0.4 }]);
  await pg.press(jt, /^Edit split$/); await pg.press(jt, /^Remove split$/);
  expect(pg.posts.some((x) => x[0] === "sales/unsplit" && x[1].id === "101")).toBe(true);

  const pt = pg.mk("div"); pg.tabs["sales/pay"](pt); await pg.tick();
  expect(pt.textContent).toContain("Pay statements");
  expect(pt.textContent).toContain("#101");
  await pg.press(pt, /^Add a person$/); await pg.press(pt, /^Save sales pay$/);
  const saved = pg.posts.find((x) => x[0] === "sales/comp")![1];
  expect(compPatch(saved.terms)).toMatchObject({ threshold: 5000, weekly_allowance: 700, company_rate: 0.1, self_rate: 0.2, self_sources: "Referral", change_from: null, after_threshold: null });
  expect(peopleSave(people, saved.people).map((x) => [x.name, x.start_date, x.end_date, x.on_agreement, x.sort])).toEqual([["Ann", "2026-11-01", null, true, 1], ["Bo", null, null, false, 2], ["Cy", "2026-10-01", "2026-11-15", true, 3]]);
  await pg.press(pt, /^Save$/);
  expect(pg.posts.some((x) => x[0] === "sales/pay")).toBe(true);

  const wt = pg.mk("div"); pg.tabs["sales/week"](wt); await pg.tick(); await pg.press(wt, /^nothing$/);
  expect(wt.textContent).toContain("Weekly goal $8,000");
  expect(wt.textContent).toContain("Goal met");
  expect(wt.textContent).toContain("$5,000 more for the minimum");

  const rt = pg.mk("div"); pg.tabs["sales/rep"](rt); await pg.tick();
  expect(rt.textContent).toContain("of this week's sales target");
  expect(rt.textContent).toContain("Unlocking commission");
  await pg.press(rt, /^Ann Lee$/); await pg.tick();
  expect(rt.textContent).toContain("Ann Lee: every week");
  expect(rt.textContent).toContain("Ann Lee: the jobs sold, and who to");
  expect(rt.textContent).toContain("60% of $1,000");
  for (const t of [lb, jt, pt, wt, rt]) { expect(t.textContent).not.toContain("undefined"); expect(t.textContent).not.toContain("NaN"); expect(t.textContent).not.toContain("[object"); }
});
