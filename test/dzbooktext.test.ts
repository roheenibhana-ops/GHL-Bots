import { describe, expect, it, vi, beforeEach } from "vitest";

// A tiny store for the app's visit record (library kind dzbooked), and Jobber visits that sit where the record says.
let store: Record<string, Record<string, unknown>> = {};
let job: unknown = null;
// The messages table: id -> status.
let msgs: Record<string, string> = {};
vi.mock("../src/db", () => ({
  sb: vi.fn(async (_e: unknown, method: string, path: string, body?: { body?: unknown; status?: string }) => {
    if (/dzbooked/.test(path) && method === "GET") return [{ id: 1, body: JSON.parse(JSON.stringify(store)) }];
    if (/library\?id=eq\.1/.test(path) && method === "PATCH") { store = JSON.parse(JSON.stringify(body?.body)); return []; }
    if (/^messages\?id=in\./.test(path) && method === "GET") {
      const ids = decodeURIComponent(path.match(/in\.\(([^)]*)\)/)![1]).split(",");
      return ids.filter((id) => msgs[id]).map((id) => ({ id, status: msgs[id] }));
    }
    if (/^messages\?id=eq\./.test(path) && method === "PATCH") {
      const id = decodeURIComponent(path.match(/id=eq\.([^&]+)/)![1]);
      if (/status=in\.\(pending_approval,approved\)/.test(path) && !["pending_approval", "approved"].includes(msgs[id])) return [];
      msgs[id] = body?.status ?? msgs[id];
      return [{ id }];
    }
    return [];
  }),
  sbAll: vi.fn(async () => []),
}));
const at = (date: string, start: number) => new Date(Date.parse(`${date}T08:00:00Z`) + start * 60_000).toISOString(); // Pacific winter: midnight is 08:00Z
vi.mock("../src/jobber", () => ({
  gql: vi.fn(async (_e: unknown, _a: string, q: string, v?: Record<string, unknown>) => {
    if (/job\(id/.test(q)) return { job };
    if (/visit\(id/.test(q)) {
      const ids = [...q.matchAll(/visit\(id: "([^"]+)"\)/g)].map((m) => m[1]);
      return Object.fromEntries(ids.map((id, k) => {
        const o = Object.values(store).find((x) => x.visitId === id) as { date: string; start: number } | undefined;
        return [`v${k}`, { id, startAt: o ? at(o.date, o.start) : null, isComplete: false }];
      }));
    }
    if (/visitEditSchedule/.test(q)) return { visitEditSchedule: { visit: { id: v?.id }, userErrors: [] } };
    return {};
  }),
}));

// The customer side of btTick: found in GoHighLevel, nothing blocks them, and queue() writes the message.
const queued: { segment: string; body: string; id?: string }[] = [];
let queueFails = false;
vi.mock("../src/ghl", () => ({ credsFor: () => ({ locationId: "L" }), ghlRaw: async () => ({ contact: { id: "c1" } }), getContact: async () => ({ id: "c1", phone: "+19165550000", tags: ["promo"] }) }));
vi.mock("../src/checkin", () => ({ teamPhones: () => [], stoppedAnywhere: async () => null }));
vi.mock("../src/agentlive", () => ({
  unsafe: async () => null,
  isPromo: () => true,
  queue: async (_e: unknown, _a: string, _ct: unknown, segment: string, body: string, _m: string, _f: boolean, id?: string) => {
    if (queueFails) throw new Error("supabase down");
    queued.push({ segment, body, id }); if (id) msgs[id] = "approved"; return "it sends in the next few minutes";
  },
}));

import { bookText, checkBookText, dayWords, visitDayWords, ordinal, workPhrase, firstName, nextTell, dueTells, visitWhy, sendCheck, holdToday, settleTold, knownDay, btTick } from "../src/dzbooktext";
import { bookPlan } from "../src/dzsched";

const env = { DZ_BOOK_TEXT: "live" } as never;
const noon = Date.parse("2026-12-14T20:00:00Z"); // Monday Dec 14, 12pm Pacific
const stop = (jobId: string, visitId: string, startMin: number, kind: string) => ({ jobId, visitId, jobNumber: jobId, client: jobId, city: "", street: "", lat: null, lng: null, min: 60, startMin, driveMin: 0, kind, by: "2026-12-30", late: false, why: "" });
const planOn = (date: string, stops: ReturnType<typeof stop>[]) => ({ at: "", mode: "live", today: "2026-12-14", firstDate: "2026-12-15", tomorrowOpen: true, held: [], unplaced: [], counts: {}, rules: [], blocked: [],
  days: [{ date, fixed: [], endMin: 0, driveMin: 0, stops }] });
const rec = (date: string, start: number, extra: Record<string, unknown> = {}) => ({ visitId: "vX", jobNumber: "320", client: "X", date, start, min: 60, crew: true, ...extra });

describe("the booking text", () => {
  it("is written from the template and passes its own checks, for both kinds", () => {
    const b = bookText("booked", "Gregory", "gutter clean", "2026-12-14");
    expect(b).toBe("Hi Gregory, good news, your gutter clean is pencilled in for Monday the 14th. If it rains or anything changes we will be in touch, and we will confirm the day before. The Dunzo Gutters team");
    const m = bookText("moved", "there", "gutter guard install", "2026-12-22");
    expect(m).toBe("Hi there, a quick heads up, we have had to move your gutter guard install to Tuesday the 22nd. Sorry for the change. If it rains or anything else changes we will be in touch, and we will confirm the day before. The Dunzo Gutters team");
    for (const t of [b, m]) expect(checkBookText(t)).toEqual([]);
    for (const d of ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-11", "2026-12-21", "2026-12-31"]) expect(checkBookText(bookText("booked", "Ann", "job", d))).toEqual([]);
  });
  it("refuses hyphens, dashes, prices, links, times and any number but the day", () => {
    const ok = bookText("booked", "Ann", "roof wash", "2026-12-15");
    expect(checkBookText(ok.replace("roof wash", "roof-wash"))).toContain("it has a dash or hyphen");
    expect(checkBookText(ok.replace("good news,", "good news —"))).toContain("it has a dash or hyphen");
    expect(checkBookText(ok.replace("roof wash", "roof wash ($200)")).join(" ")).toMatch(/price|number/);
    expect(checkBookText(ok.replace("Tuesday the 15th", "Tuesday the 15th at 8"))).toContain("it has a number other than the day, which could read as a time or a price");
    expect(checkBookText(ok.replace("Tuesday the 15th", "Tuesday the 15th in the morning"))).toContain("it names a time of day");
    expect(checkBookText(ok + " https://x.co")).toContain("it has a link");
    expect(checkBookText(ok.replace("The Dunzo Gutters team", "Clark"))).toContain("it is not signed The Dunzo Gutters team");
  });
  it("names the work in plain words with no numbers or hyphens, and a safe first name", () => {
    expect(workPhrase("Gutter Cleaning", ["Gutter clean 2 story"])).toBe("gutter clean");
    expect(workPhrase("Gutter Guards", ["Gutter guard install 120 ft"])).toBe("gutter guard install");
    expect(workPhrase("Seamless 5\" gutters", [])).toBe("new gutter install");
    expect(workPhrase("Roof wash", [])).toBe("roof wash");
    expect(workPhrase("", ["Repair leak at corner"])).toBe("gutter repair");
    expect(workPhrase(null, [])).toBe("job");
    for (const w of ["gutter clean", "gutter guard install", "new gutter install", "roof wash", "gutter repair", "downspout work", "solar panel clean", "window clean", "pressure wash", "job"]) expect(w).toMatch(/^[a-z ]+$/);
    expect(firstName("mary-jane")).toBe("Mary Jane");
    expect(firstName("")).toBe("there");
    expect(firstName("Test")).toBe("there");
    expect(firstName("J0hn")).toBe("there");
  });
});

describe("the day, in Pacific time", () => {
  it("formats the weekday and ordinal", () => {
    expect(dayWords("2026-12-14")).toBe("Monday the 14th");
    expect(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "31st"]).toEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 31].map(ordinal));
  });
  it("uses the visit's Pacific date across midnight UTC", () => {
    expect(visitDayWords("2026-12-15T03:00:00Z")).toBe("Monday the 14th"); // 7pm Monday in Sacramento, Tuesday in UTC
    expect(visitDayWords("2026-12-15T08:00:00Z")).toBe("Tuesday the 15th"); // midnight Pacific
    expect(visitDayWords("2027-07-01T06:30:00Z")).toBe("Wednesday the 30th"); // summer: 11:30pm June 30 Pacific
  });
});

describe("what is left to tell", () => {
  it("keeps one mark per visit, nothing for a new time on the same day, nothing when back on the told day", () => {
    expect(nextTell(undefined, "2026-12-16", "t1")).toEqual({ date: "2026-12-16", at: "t1" });
    expect(nextTell({ date: "2026-12-16" }, "2026-12-16", "t2")).toBeUndefined();
    expect(nextTell({ date: "2026-12-16", tell: { date: "2026-12-16", at: "t1" } }, "2026-12-16", "t2")).toEqual({ date: "2026-12-16", at: "t1" });
    const told = { date: "2026-12-16", kind: "booked" as const, at: "", mode: "live" as const, msg: "m", text: "" };
    expect(nextTell({ date: "2026-12-17", told, tell: { date: "2026-12-17", at: "t1" } }, "2026-12-16", "t2")).toBeUndefined();
    expect(nextTell({ date: "2026-12-16", told }, "2026-12-18", "t3")).toEqual({ date: "2026-12-18", at: "t3" });
  });
  it("works only marks for a day after today, oldest first", () => {
    const o = { a: { ...rec("2026-12-16", 480), tell: { date: "2026-12-16", at: "2" } }, b: { ...rec("2026-12-17", 480), tell: { date: "2026-12-17", at: "1" } }, c: { ...rec("2026-12-14", 480), tell: { date: "2026-12-14", at: "0" } }, d: rec("2026-12-18", 480) };
    expect(dueTells(o as never, "2026-12-14").map((x) => x.jobId)).toEqual(["b", "a"]);
  });
  it("holds on a day off unless set to send", () => {
    const dec14 = Date.parse("2026-12-14T20:00:00Z");
    expect(holdToday({ BLACKOUT_DATES: "2026-12-14" } as never, dec14)).toBe(true);
    expect(holdToday({ BLACKOUT_DATES: "2026-12-14", DZ_BOOK_TEXT_BLACKOUT: "send" } as never, dec14)).toBe(false);
    expect(holdToday({ BLACKOUT_DATES: "2026-12-25" } as never, dec14)).toBe(false);
  });
});

describe("bookPlan marks the customer's text only for a new day", () => {
  beforeEach(() => { store = {}; });
  it("one mark per visit in an evening, with the final day", async () => {
    store = { jX: rec("2026-12-15", 480) };
    await bookPlan(env, planOn("2026-12-16", [stop("jX", "vX", 480, "move")]) as never, [], 6, () => noon);
    expect((store.jX as { tell?: { date: string } }).tell?.date).toBe("2026-12-16");
    await bookPlan(env, planOn("2026-12-17", [stop("jX", "vX", 480, "move")]) as never, [], 6, () => noon + 60_000);
    expect((store.jX as { date: string; tell?: { date: string } })).toMatchObject({ date: "2026-12-17", tell: { date: "2026-12-17" } });
    expect(dueTells(store as never, "2026-12-14")).toHaveLength(1);
  });
  it("no mark for a new time on the same day", async () => {
    store = { jX: rec("2026-12-15", 480, { told: { date: "2026-12-15", kind: "booked", at: "", mode: "live", msg: "m1", text: "" } }) };
    await bookPlan(env, planOn("2026-12-15", [stop("jX", "vX", 600, "move")]) as never, [], 6, () => noon);
    expect(store.jX).toMatchObject({ date: "2026-12-15", start: 600 });
    expect((store.jX as { tell?: unknown }).tell).toBeUndefined();
    expect((store.jX as { told?: { msg: string } }).told?.msg).toBe("m1"); // what was texted is kept
  });
  it("a new booking is marked; nothing is marked while the texts are off", async () => {
    store = {};
    await bookPlan(env, planOn("2026-12-16", [stop("jN", "vN", 480, "new")]) as never, [], 6, () => noon);
    expect((store.jN as { tell?: { date: string } }).tell?.date).toBe("2026-12-16");
    store = {};
    await bookPlan({} as never, planOn("2026-12-16", [stop("jN", "vN", 480, "new")]) as never, [], 6, () => noon);
    expect((store.jN as { tell?: unknown }).tell).toBeUndefined();
  });
});

describe("the check right before sending", () => {
  const jobWith = (startAt: string | null, isComplete = false, id = "vX") => ({ id: "jX", jobNumber: 320, title: "Gutter clean", client: { name: "Greg Smith", firstName: "Greg", phones: [] }, lineItems: { nodes: [] }, visits: { nodes: [{ id, startAt, isComplete }] } });
  const told = { date: "2026-12-17", kind: "booked", at: "", mode: "live", msg: "m1", text: "" };
  const ct = { id: "c1", phone: "+19165550000" } as never;
  const body = bookText("booked", "Greg", "gutter clean", "2026-12-17");
  it("visitWhy refuses a moved, complete or gone visit, and the day itself", () => {
    expect(visitWhy({ id: "v", startAt: at("2026-12-18", 480), isComplete: false }, "2026-12-17", "2026-12-14")).toMatch(/stale/);
    expect(visitWhy({ id: "v", startAt: at("2026-12-17", 480), isComplete: true }, "2026-12-17", "2026-12-14")).toMatch(/complete/);
    expect(visitWhy(undefined, "2026-12-17", "2026-12-14")).toMatch(/gone/);
    expect(visitWhy({ id: "v", startAt: at("2026-12-17", 480), isComplete: false }, "2026-12-17", "2026-12-17")).toMatch(/day has come/);
    expect(visitWhy({ id: "v", startAt: at("2026-12-17", 480), isComplete: false }, "2026-12-17", "2026-12-14")).toBeNull();
  });
  it("refuses a text whose visit moved again in Jobber", async () => {
    store = { jX: rec("2026-12-17", 480, { told }) };
    job = jobWith(at("2026-12-18", 480));
    expect(await sendCheck(env, { id: "m1", body }, ct, noon)).toMatch(/no longer on 2026-12-17/);
  });
  it("refuses a text whose visit is complete", async () => {
    store = { jX: rec("2026-12-17", 480, { told }) };
    job = jobWith(at("2026-12-17", 480), true);
    expect(await sendCheck(env, { id: "m1", body }, ct, noon)).toMatch(/complete/);
  });
  it("refuses a text replaced by a newer one, or one marked to move again", async () => {
    store = { jX: rec("2026-12-17", 480, { told: { ...told, msg: "m2" } }) };
    expect(await sendCheck(env, { id: "m1", body }, ct, noon)).toMatch(/newer text|no longer the app/);
    store = { jX: rec("2026-12-18", 480, { told, tell: { date: "2026-12-18", at: "" } }) };
    expect(await sendCheck(env, { id: "m1", body }, ct, noon)).toMatch(/moved again/);
  });
  it("refuses a test job", async () => {
    store = { jX: rec("2026-12-17", 480, { told }) };
    job = { ...jobWith(at("2026-12-17", 480)), client: { name: "Vic Testing 1234", firstName: "Vic", phones: [] } };
    expect(await sendCheck(env, { id: "m1", body }, ct, noon)).toMatch(/test job/);
  });
});

describe("what reached the customer", () => {
  const T = (msg: string, date: string, extra: Record<string, unknown> = {}) => ({ date, kind: "booked" as const, at: "2026-12-14T01:00:00.000Z", mode: "live" as const, msg, text: "", ...extra });
  it("a sent text sets the day they heard; a lost one is marked to tell once more, once per day", () => {
    const o: Record<string, any> = { a: { ...rec("2026-12-16", 480), told: T("m1", "2026-12-16") }, b: { ...rec("2026-12-17", 480), told: T("m2", "2026-12-17") } };
    expect(settleTold(o, ["m1", "m2"], { m1: "sent", m2: "skipped" }, noon, "2026-12-14")).toBe(true);
    expect(o.a).toMatchObject({ heard: { date: "2026-12-16" }, told: { state: "sent" } });
    expect(o.a.tell).toBeUndefined();
    expect(o.b).toMatchObject({ told: { state: "lost" }, tell: { date: "2026-12-17" }, retried: "2026-12-17" });
    // The second try is lost too: not tried a third time.
    delete o.b.tell; o.b.told = T("m3", "2026-12-17");
    settleTold(o, ["m3"], { m3: "failed" }, noon, "2026-12-14");
    expect(o.b.tell).toBeUndefined();
  });
  it("a text the owner rejected, or one already on the day they heard, is not tried again; a never written one is lost after 15 minutes", () => {
    const o: Record<string, any> = { a: { ...rec("2026-12-16", 480), told: T("m1", "2026-12-16", { state: "rejected" }) }, b: { ...rec("2026-12-16", 480), heard: { date: "2026-12-16", at: "" }, told: T("m2", "2026-12-18") }, c: { ...rec("2026-12-16", 480), told: T("m4", "2026-12-16") } };
    settleTold(o, ["m2", "m4"], {}, noon, "2026-12-14");
    expect(o.a.tell).toBeUndefined();
    expect(o.b).toMatchObject({ told: { state: "lost" } });
    expect(o.b.tell).toBeUndefined(); // still on the day they heard of
    expect(o.c).toMatchObject({ told: { state: "lost" }, tell: { date: "2026-12-16" } });
    expect(knownDay(o.a)).toBeUndefined();
    expect(knownDay(o.b)).toBe("2026-12-16");
    // A lost text does not count as told: moving back onto its day is told again.
    expect(nextTell({ date: "2026-12-18", told: T("m9", "2026-12-16", { state: "lost" }) }, "2026-12-16", "t")).toEqual({ date: "2026-12-16", at: "t" });
  });
});

describe("btTick", () => {
  const live = { DZ_BOOK_TEXT: "live", DZ_SCHEDULE: "live", BOT_START_HOUR: "8", BOT_END_HOUR: "20" } as never;
  const jobOn = (date: string) => ({ id: "jX", jobNumber: 320, title: "Gutter clean", client: { name: "Greg Smith", firstName: "Greg", phones: [{ number: "9165550000", primary: true }] }, lineItems: { nodes: [] }, visits: { nodes: [{ id: "vX", startAt: at(date, 480), isComplete: false }] } });
  beforeEach(() => { store = {}; msgs = {}; queued.length = 0; queueFails = false; });
  it("a first text that never reached them leaves the next one \"booked\", not \"moved\"", async () => {
    msgs = { A: "skipped" };
    store = { jX: rec("2026-12-16", 480, { told: { date: "2026-12-14", kind: "booked", at: "", mode: "approve", msg: "A", text: "" }, tell: { date: "2026-12-16", at: "1" } }) };
    job = jobOn("2026-12-16");
    expect(await btTick(live, noon, { force: true })).toBe(true);
    expect(queued.map((q) => q.segment)).toEqual(["sched:booked"]);
    expect(queued[0].body).toMatch(/pencilled in for Wednesday the 16th/);
  });
  it("after a text that was sent, a new day is \"moved\", and promo customers are told too", async () => {
    msgs = { A: "sent" };
    store = { jX: rec("2026-12-16", 480, { told: { date: "2026-12-14", kind: "booked", at: "", mode: "live", msg: "A", text: "" }, tell: { date: "2026-12-16", at: "1" } }) };
    job = jobOn("2026-12-16");
    await btTick(live, noon, { force: true });
    expect(queued.map((q) => q.segment)).toEqual(["sched:moved"]);
    expect(store.jX).toMatchObject({ heard: { date: "2026-12-14" }, told: { date: "2026-12-16", kind: "moved" } });
    expect((store.jX as { tell?: unknown }).tell).toBeUndefined();
  });
  it("a waiting text is withdrawn and the new one is \"booked\" when they never heard a day", async () => {
    msgs = { A: "pending_approval" };
    store = { jX: rec("2026-12-16", 480, { told: { date: "2026-12-15", kind: "booked", at: new Date(noon).toISOString(), mode: "approve", msg: "A", text: "" }, tell: { date: "2026-12-16", at: "1" } }) };
    job = jobOn("2026-12-16");
    await btTick(live, noon, { force: true });
    expect(msgs.A).toBe("skipped");
    expect(queued.map((q) => q.segment)).toEqual(["sched:booked"]);
  });
  it("when the message cannot be written, the claim is undone and the next run tries again", async () => {
    store = { jX: rec("2026-12-16", 480, { tell: { date: "2026-12-16", at: "1" } }) };
    job = jobOn("2026-12-16");
    queueFails = true;
    await btTick(live, noon, { force: true });
    expect(store.jX).toMatchObject({ tell: { date: "2026-12-16" } });
    expect((store.jX as { told?: unknown }).told).toBeUndefined();
    queueFails = false;
    await btTick(live, noon, { force: true });
    expect(queued.map((q) => q.segment)).toEqual(["sched:booked"]);
    expect((store.jX as { told?: { msg: string } }).told?.msg).toBe(queued[0].id);
  });
  it("a text dropped before sending (two days off, skipped) is marked and written once more", async () => {
    msgs = { A: "skipped" };
    store = { jX: rec("2026-12-16", 480, { told: { date: "2026-12-16", kind: "booked", at: "", mode: "live", msg: "A", text: "" } }) };
    job = jobOn("2026-12-16");
    await btTick(live, noon, { force: true });
    expect(queued.map((q) => q.segment)).toEqual(["sched:booked"]);
    expect(store.jX).toMatchObject({ retried: "2026-12-16", told: { date: "2026-12-16" } });
  });
  it("waits while tonight's run has not finished", async () => {
    store = { jX: rec("2026-12-16", 480, { tell: { date: "2026-12-16", at: "1" } }) };
    job = jobOn("2026-12-16");
    const evening = Date.parse("2026-12-15T01:00:00Z"); // 5pm Pacific Dec 14, no run done today
    expect(await btTick(live, evening, { force: true })).toBe(false);
    expect(queued).toHaveLength(0);
  });
});
