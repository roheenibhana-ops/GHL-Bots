import { expect, it } from "vitest";
import { AGENT_FLOWS, AGENT_TEXT, FLOWS, planClient, planJob, planNewLead, planPhotos, planQuoMessage, planQuote } from "../src/flows";

const p = { name: "Pat Smith", phone: "+19165550100", email: "pat@example.com", address: "12 Oak St, Sacramento, CA" };
const since = "2026-11-25T10:00:00Z";

it("has a flow for every Zap", () => {
  expect(FLOWS).toHaveLength(37);
  expect(new Set(FLOWS.map((f) => f.key + f.account)).size).toBe(37);
  for (const f of FLOWS) { expect(f.zap.length).toBeGreaterThan(5); expect(f.steps.length).toBeGreaterThan(0); }
});

it("plans quotes the way the Zaps do", () => {
  const q = { id: "q1", quoteNumber: "1055", quoteStatus: "awaiting_response", sentAt: "2026-11-25T11:00:00Z", updatedAt: "2026-11-25T11:00:00Z", total: 219, items: [{ name: "Gutter cleaning", totalPrice: 219 }], person: p };
  const sent = planQuote("dunzo", q, since);
  expect(sent.map((x) => x.flow)).toEqual(["quote_sent", "ag_followup"]);
  expect(sent[0].stage).toBe("Quote Sent");
  expect(sent[0].steps.join(" ")).toContain("Quote Number 1055");
  expect(planQuote("dunzo", { ...q, sentAt: "2026-11-20T11:00:00Z" }, since)).toEqual([]); // sent before this look
  expect(planQuote("lights", { ...q, quoteStatus: "approved" }, since).map((x) => x.flow)).toEqual(["quote_sent", "ag_followup", "sb_quote", "quote_approved", "ag_approved", "sb_sold"]);
});

it("does not mark a finished customer as lost, unlike the Zap", () => {
  const j = { id: "j1", jobNumber: 77, jobStatus: "archived", createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-25T12:00:00Z", completedAt: "2026-11-24T20:00:00Z", total: 219, person: p };
  const done = planJob("dunzo", j, since, "requires_invoicing").find((x) => x.flow === "archived_lost")!;
  expect(done.stage).toBeUndefined();
  expect(done.steps.join(" ")).toContain("STOP");
  const dead = planJob("dunzo", { ...j, completedAt: null }, since, "upcoming").find((x) => x.flow === "archived_lost")!;
  expect(dead.stage).toBe("Lost");
  expect(dead.steps.join(" ")).toContain("dunzo lost");
  expect(planJob("dunzo", j, since, "archived")).toEqual([]); // nothing changed since the last look
});

it("plans jobs, clients, new leads and texts", () => {
  const j = { id: "j2", jobNumber: 78, jobStatus: "upcoming", createdAt: "2026-11-25T11:00:00Z", updatedAt: "2026-11-25T11:00:00Z", completedAt: null, total: 319, person: p };
  expect(planJob("dunzo", j, since).map((x) => x.flow)).toEqual(["job_created"]);
  expect(planJob("dunzo", { ...j, createdAt: "2026-11-01T00:00:00Z", jobStatus: "unscheduled" }, since, "upcoming")[0].stage).toBe("Job Unscheduled");
  expect(planJob("lights", { ...j, createdAt: "2026-11-01T00:00:00Z", completedAt: "2026-11-25T12:00:00Z" }, since, "upcoming").map((x) => x.flow)).toEqual(["job_completed", "sb_installed"]);
  expect(planClient("dunzo", { id: "c1", createdAt: "2026-11-25T11:00:00Z", updatedAt: "2026-11-25T11:00:00Z", person: p }, since).map((x) => x.flow)).toEqual(["cc_project"]);
  expect(planClient("dunzo", { id: "c1", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-11-25T11:00:00Z", person: p }, since).map((x) => x.flow)).toEqual(["contact_update"]);
  expect(planNewLead("lights", { id: "o1", changedAt: "2026-11-25T11:00:00Z", person: p, tags: ["website lead"] }).steps[1]).toContain("website lead");
  expect(planQuoMessage("dunzo", { id: "m1", direction: "incoming", text: "yes please", other: "+19165550100", createdAt: since }).flow).toBe("quo_in");
});

it("rebuilds every GoHighLevel agent, and plans what each would send", () => {
  expect(AGENT_FLOWS.filter((f) => f.account === "dunzo")).toHaveLength(9); // 6 GHL agents, two merged into one, plus the two aftercare agents and the rebook text that are new here
  expect(AGENT_FLOWS.filter((f) => f.account === "lights")).toHaveLength(10); // 7 GHL agents, two merged into one, plus the rebook text
  for (const f of AGENT_FLOWS) { expect(f.kind).toBe("agent"); expect(f.ours).toBeTruthy(); }
  const lead = { id: "o1", changedAt: "2026-11-25T11:00:00Z", person: p, tags: ["website lead"] };
  expect(planPhotos("dunzo", lead).steps.join(" ")).toContain(AGENT_TEXT.dunzo.photoRequest);
  expect(planPhotos("lights", { ...lead, tags: ["ai visualizer"] }).steps[0]).toContain("STOP");
  expect(planPhotos("dunzo", { ...lead, tags: ["winter promo"] }).steps[0]).toContain("STOP");
  expect(planPhotos("dunzo", { ...lead, tags: ["photos received"] }).steps.join(" ")).toContain("No message");
  const q = { id: "q9", quoteNumber: "7", quoteStatus: "approved", sentAt: null, updatedAt: "2026-11-25T11:00:00Z", total: 219, items: [], person: p };
  const ap = planQuote("lights", q, since).find((x) => x.flow === "ag_approved")!;
  expect(ap.steps[1]).toContain("Hi Pat, this is the Santa's Lights team. Thank you for approving your lighting quote!");
  // customer wording keeps to the house rules: signed as the team, never as a named person
  expect(JSON.stringify(AGENT_TEXT)).not.toMatch(/Clark/);
});

import { quoteNote, quoteValue } from "../src/flows";
const OPTS = [
  { name: "ROOFLINE: Seasonal Christmas Lights", totalPrice: 799, optional: true, recommended: true, description: "Warm white C9 along the front roofline." },
  { name: "ROOFLINE + 2 tree trunks : Seasonal Christmas Lights", totalPrice: 1300, optional: true },
  { name: "3-YEAR LOYALTY SAVINGS", totalPrice: 0, textOnly: true }, { name: "FLEXIBLE FINANCING", totalPrice: 0 }];
it("writes the quote note with options kept apart, never added together", () => {
  const n = quoteNote({ quoteNumber: "2075", sentAt: "2026-11-30T17:37:00Z", total: 0, items: OPTS, person: { name: "Sam", jobberUrl: "https://secure.getjobber.com/clients/1" } });
  expect(n.startsWith("Quote Number 2075, sent Nov 30, 2026")).toBe(true);
  expect(n).toContain("Options for the customer to choose from:\n- ROOFLINE: Seasonal Christmas Lights: $799 (recommended)\n  Warm white C9 along the front roofline.");
  expect(n).toContain("- ROOFLINE + 2 tree trunks : Seasonal Christmas Lights: $1,300");
  expect(n).toContain("Included at no extra cost: 3-YEAR LOYALTY SAVINGS; FLEXIBLE FINANCING");
  expect(n).toContain("Price depends on the option they choose: $799 to $1,300. Nothing is chosen yet.");
  expect(n).not.toContain("2,099");
  expect(n).toContain("Client in Jobber: https://secure.getjobber.com/clients/1");
});
it("a plain quote shows its items and one total; a base price with an optional extra shows both", () => {
  expect(quoteNote({ quoteNumber: "1", total: 249, items: [{ name: "Gutter cleaning", totalPrice: 249 }] })).toContain("Quoted:\n- Gutter cleaning: $249\n\nTotal: $249");
  const n = quoteNote({ quoteNumber: "2", total: 249, items: [{ name: "Gutter cleaning", totalPrice: 249 }, { name: "Gutter guards", totalPrice: 900, optional: true }] });
  expect(n).toContain("In the price:\n- Gutter cleaning: $249");
  expect(n).toContain("Optional extra:\n- Gutter guards: $900");
  expect(n).toContain("Total before options: $249. Options add $900 if chosen.");
});
it("values a quote without adding its options together", () => {
  expect(quoteValue({ total: 0, items: OPTS })).toBe(799); // the recommended option
  expect(quoteValue({ total: 0, items: OPTS.map((i) => ({ ...i, recommended: false })) })).toBe(799); // else the cheapest
  expect(quoteValue({ total: 1300, items: OPTS })).toBe(1300); // Jobber's total once they have chosen
  expect(quoteValue({ total: null, items: [{ name: "a", totalPrice: 100 }, { name: "b", totalPrice: 50 }] })).toBe(150);
});
