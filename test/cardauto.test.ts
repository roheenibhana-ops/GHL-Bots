import { expect, it } from "vitest";
import { checkupText, waitingLine, watchStep } from "../src/cardauto";

it("waits a moment after the last upload before reading a job's new photos, oldest job first", () => {
  const now = 1_000_000_000_000, min = 60_000;
  const w = { since: now - 60 * min, pending: {} };
  const photos = [{ id: "a", project: "J1", at: now - 30 * min, url: "u1" }, { id: "b", project: "J1", at: now - 20 * min, url: "u2" }, { id: "c", project: "J2", at: now - 3 * min, url: "u3" }, { id: "old", project: "J3", at: now - 90 * min, url: "u4" }];
  const s = watchStep(w, photos, now);
  expect(s.ready).toBe("J1");
  expect(s.w.pending.J1.photos).toEqual(["u1", "u2"]);
  expect(s.w.pending.J2).toBeTruthy();
  expect(s.w.pending.J3).toBeUndefined();
  expect(s.w.since).toBe(now - 3 * min);
  expect(watchStep({ since: now, pending: {} }, photos, now).ready).toBeNull();
});

it("words the reminder and the checkup text plainly, with no dashes or hyphens", () => {
  expect(waitingLine(["Checked", "Checked", "Priced", null])).toBe("2 to check, 1 to price");
  const t = checkupText("Sam", "https://x.dev/c/abc123");
  expect(t).toBe("Hi Sam, here is your Dunzo Health Report Card, with photos of what we found: https://x.dev/c/abc123 The Dunzo Gutters team");
  expect(checkupText(null, "https://x.dev/c/abc123").startsWith("Hi, here is")).toBe(true);
  expect(t.replace(/https?:\S+/, "")).not.toMatch(/[\u2013\u2014-]/);
});

it("writes the customer email in house style and keeps the link whole", async () => {
  const { checkupEmailHtml } = await import("../src/cardauto");
  const html = checkupEmailHtml("Victoria", "https://ghl-bots.example-site.dev/c/abc");
  expect(html).toContain("Hi Victoria,");
  expect(html).toContain('href="https://ghl-bots.example-site.dev/c/abc"');
  expect(html).toContain("The Dunzo Gutters team");
  const words = html.replace(/<[^>]+>/g, " ").replace(/https:\S+/g, "");
  expect(words).not.toMatch(/[‒-―]|\w-\w/);
});

it("sends the checkup straight away for a visit only to quote, and waits for the close when a job is on", async () => {
  const { jobState } = await import("../src/cardauto");
  const now = Date.parse("2026-12-02T20:00:00Z"), h = 3600_000;
  const iso = (ms: number) => new Date(ms).toISOString();
  expect(jobState([], now)).toBe("send");
  expect(jobState([{ jobStatus: "archived", startAt: iso(now - 300 * 24 * h), completedAt: iso(now - 299 * 24 * h) }], now)).toBe("send");
  expect(jobState([{ jobStatus: "today", startAt: iso(now - 2 * h), completedAt: null }], now)).toBe("wait");
  expect(jobState([{ jobStatus: "requires_invoicing", startAt: iso(now - 3 * h), completedAt: iso(now - h) }], now)).toBe("send");
  expect(jobState([{ jobStatus: "upcoming", startAt: iso(now + 30 * 24 * h), completedAt: null }], now)).toBe("send");
});

import { crewNotes } from "../src/cardauto";
it("passes on what the crew wrote by hand and skips plain counts", () => {
  const card = { recommendations: [{ why: "6", area: "Downspouts" }, { why: "Missing 1 tile", area: "Roof Cleaning" }, { why: null, area: "Pressure Washing" }] };
  expect(crewNotes(card)).toEqual(['The crew wrote "Missing 1 tile" under Roof Cleaning. It is not on the quote: add a line if it needs one']);
  expect(crewNotes(null)).toEqual([]);
});

import { dueSoon } from "../src/cardauto";
it("under the soon rule a report card goes after half an hour, longest wait first", () => {
  const now = 1_800_000_000_000, min = 60_000;
  expect(dueSoon({ a: { at: now - 10 * min } }, now)).toBeNull();
  expect(dueSoon({ a: { at: now - 31 * min }, b: { at: now - 50 * min }, c: { at: now - 5 * min } }, now)).toBe("b");
  expect(dueSoon({}, now)).toBeNull();
});

import { emailBlocked } from "../src/cardauto";
it("a STOP to a text does not block email, but an email opt out or a blanket do not disturb does", () => {
  expect(emailBlocked({ dnd: true, dndSettings: { SMS: { status: "permanent" }, RCS: { status: "permanent" } } })).toBe(false);
  expect(emailBlocked({ dnd: true, dndSettings: { SMS: { status: "permanent" }, Email: { status: "active" } } })).toBe(true);
  expect(emailBlocked({ dnd: false, dndSettings: { Email: { status: "permanent" } } })).toBe(true);
  expect(emailBlocked({ dnd: true, dndSettings: {} })).toBe(true);
  expect(emailBlocked({ dnd: true })).toBe(true);
  expect(emailBlocked({ dnd: false })).toBe(false);
  expect(emailBlocked({ dnd: true, dndSettings: { SMS: { status: "inactive" } } })).toBe(true);
});

import { stillNoCard } from "../src/cardauto";
it("a job with no report card stays listed until its card is read", () => {
  const at = Date.parse("2026-12-04T16:51:00Z");
  const jobs = [{ project: "120162437", name: "Lawrence Gonzi", address: "1509 17th St", at, photos: 10 }];
  expect(stillNoCard(jobs, [])).toHaveLength(1);
  expect(stillNoCard(jobs, [{ project_id: "999", created_at: "2026-12-04T18:00:00Z" }])).toHaveLength(1);
  expect(stillNoCard(jobs, [{ project_id: 120162437, created_at: "2026-12-04T18:00:00Z" }])).toHaveLength(0);
  expect(stillNoCard(jobs, [{ project_id: "120162437", created_at: "2026-11-25T18:00:00Z" }])).toHaveLength(1);
});

import { noCardDue } from "../src/cardauto";
it("a job with no card is due half an hour after its last photo, once, oldest first", () => {
  const now = 1_800_000_000_000, min = 60_000;
  const j = (project: string, ago: number, emailed?: number) => ({ project, name: project, address: "", at: now - ago * min, photos: 3, emailed, scheduled: true });
  // A project that is not confirmed on the day's Jobber schedule is never chased.
  expect(noCardDue([{ ...j("x", 90), scheduled: undefined }], now)).toBeNull();
  expect(noCardDue([j("a", 29)], now)).toBeNull();
  expect(noCardDue([j("a", 31)], now)?.project).toBe("a");
  expect(noCardDue([j("a", 31), j("b", 90)], now)?.project).toBe("b");
  expect(noCardDue([j("a", 61, now - min)], now)).toBeNull();
  expect(noCardDue([j("a", 25 * 60)], now)).toBeNull();
});

it("matches a CompanyCam project to the day's Jobber visits by street or by surname", async () => {
  const { matchesVisit } = await import("../src/cardauto");
  const key = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
  const visits = [{ client: "Lawrence Gonzi", street: "1507 17th Street" }, { client: "Jackie Turrubia", street: "1140 35th Street" }];
  expect(matchesVisit("Lawerence Gonzi ", "1509 17th St", visits, key)).toBe(true); // surname, though the street differs
  expect(matchesVisit("J Smith", "1140 35th Street", visits, key)).toBe(true); // street
  expect(matchesVisit("Tony Lead", "", visits, key)).toBe(false);
  expect(matchesVisit("Ken Ez", "9857 Wexford Cir", visits, key)).toBe(false); // a two letter surname never matches by name
});

it("lists scheduled jobs that nothing has come in for yet", async () => {
  const { stillWaiting } = await import("../src/cardauto");
  const key = (s: string) => s.toLowerCase().replace(/\bstreet\b|\bst\b\.?/g, "st").replace(/[^a-z0-9]/g, "");
  const visits = [{ client: "Lawrence  Gonzi", street: "1507 17th Street" }, { client: "Al Ahlm", street: "7317 Santa Juanita Avenue" }, { client: "Al Ahlm", street: "7317 Santa Juanita Avenue" }, { client: "Joel Joyce", street: "1625 53rd St." }];
  const seen = [{ name: "Lawerence Gonzi ", street: "1509 17th St" }, { name: "Joel Joyce", street: "1625 53rd St" }];
  expect(stillWaiting(visits, seen, key)).toEqual([{ client: "Al Ahlm", street: "7317 Santa Juanita Avenue" }]);
  expect(stillWaiting(visits, [], key).length).toBe(3);
});

it("keeps a visit that was taken off Jobber during the day, marked removed", async () => {
  const { mergeSchedule } = await import("../src/cardauto");
  const stored = [{ client: "Joel Joyce", street: "1625 53rd St.", at: 1 }, { client: "Al Ahlm", street: "7317 Santa Juanita Avenue", at: 2 }];
  const live = [{ client: "Joel Joyce", street: "1625 53rd St.", at: 1 }, { client: "Nadene Uys", street: "107 Kerwin Way", at: 3 }];
  expect(mergeSchedule(stored, live)).toEqual([{ client: "Joel Joyce", street: "1625 53rd St.", at: 1 }, { client: "Al Ahlm", street: "7317 Santa Juanita Avenue", at: 2, removed: true }, { client: "Nadene Uys", street: "107 Kerwin Way", at: 3 }]);
  // Put back on the schedule: the flag goes.
  expect(mergeSchedule(mergeSchedule(stored, live), [...live, stored[1]]).some((v) => v.removed)).toBe(false);
});
