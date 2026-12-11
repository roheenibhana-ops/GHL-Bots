import { beforeEach, describe, expect, it, vi } from "vitest";

// The card page reads one saved record; the database is faked so nothing leaves the test.
const db = vi.hoisted(() => ({ rows: [] as { id: number; body: unknown }[], paths: [] as string[] }));
vi.mock("../src/db", () => ({
  sb: async (_env: unknown, _m: string, path: string) => { db.paths.push(path); return db.rows; },
  sbAll: async () => db.rows,
}));

import {
  CARD_LINE, MARKER, applyForm, blockCore, blockIn, blockOf, cardKey, cardKeyOk, cardUrl, formFeet, formFits, formIn, parseChecklist, parseForm, samItems,
  withDefaults, writtenFacts, type Checklist, type MatRec,
} from "../src/materials";
import { lfText, matCardHtml, serveMatCard } from "../src/matcard";
import type { Env } from "../src/types";

const env = { ADMIN_TOKEN: "test-admin-token-long-and-random" } as unknown as Env;
const f = (v: unknown, src = "clark") => ({ v, src });
const install = (o: Record<string, unknown> = {}) => parseChecklist(JSON.stringify({
  work: f(["replacement"], "quote"), size: f(7, "quote"), profile: f("fascia", "photo"), gutterColour: f("Musket Brown"), gutterFt: f(40),
  downspouts: f(3), stories: f(1), roof: f("shingle", "photo"), fascia: f("good", "photo"), notes: ["haul away debris"], sources: "x", unsure: null, ...o,
}), "install")!;
const rec = (list: Checklist | null, o: Partial<MatRec> = {}): MatRec => ({
  jobId: "Z2lkOi8vSm9iYmVyL0pvYi8x", jobNumber: 320, client: "Pat Smith", last: "Smith", first: "Pat", phone: "+19165550142", contactId: "ghlContact123",
  street: "1 Elm Street", title: "Gutter replacement", kind: list?.kind, dates: ["2026-12-14"], open: true, list, madeAt: "2026-12-11T23:05:00Z",
  asked: "Hi Pat, a quick one about your gutter clean", ...o,
});
/** The labels and big values on the What to bring panel, as plain text per line. */
const bring = (html: string) => [...(html.split('<section class="bring">')[1] ?? "").split("</section>")[0].matchAll(/<li class="it">([^]*?)<\/li>/g)].map((m) => m[1].replace(/<span class="tag[^"]*">[^<]*<\/span>/g, "").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim());
const section = (html: string, h: string) => (html.split(`<h2>${h}</h2>`)[1] ?? "").split("<h2>")[0];

describe("the install card (owner: like the report card, not a form)", () => {
  it("puts what to bring first, with the gutter feet as measured plus 20", () => {
    const html = matCardHtml(rec(install()));
    const order = ["What to bring", "The house", "Notes for the crew", "Still to check on site"].map((h) => html.indexOf(`<h2>${h}</h2>`));
    expect(order.every((x, i) => x > 0 && (i === 0 || x > order[i - 1]))).toBe(true);
    expect(bring(html)).toEqual(['Gutter 40 + 20 ft 7" Fascia Musket Brown', "Downspouts 3 × 3x4 Musket Brown"]);
    expect(html).not.toMatch(/\b60 \+ 20|<b[^>]*>60\b/);
    for (const s of ["Dunzo Gutters", "Crew card", "Pat Smith", "1 Elm Street", "Job #320", "Visit Mon, Dec 14", "Updated Dec 11, 3:05 PM PT", "Team only. Not for customers."]) expect(html).toContain(s);
  });
  it("is not a form: no inputs, buttons, checkboxes or blank rows", () => {
    const html = matCardHtml(rec(install({ endCapsLeft: f(null, "unknown") })));
    // The one input is the dark mode switch: nothing to fill in (owner, 2026-12-12).
    expect(html.match(/<input[^>]*>/g)).toEqual(['<input type="checkbox" id="dk" class="dk" aria-label="Switch dark mode">']);
    expect(html.replace(/<input type="checkbox" id="dk"[^>]*>/, "")).not.toMatch(/<input|<button|<form|<textarea|<select|class="box"|class="blank|class="opt/);
    expect(html).toContain("Type or say it in a note on the job in Jobber, or snap a photo of the paper or the house onto a note.");
  });
  it("lists what is not known under Still to check on site, and tags only where it matters", () => {
    const c = install({ gutterFt: f(160, "estimate"), gutterColour: f(null, "unknown"), stories: f(null, "unknown"), unsure: "Check the back corner for rot" });
    const html = matCardHtml(rec(c));
    const check = section(html, "Still to check on site");
    for (const s of ["Gutter colour", "End caps and miters: count", "Gutter feet is an estimate: measure before ordering", "Stories", "Check the back corner for rot"]) expect(check).toContain(s);
    expect(html).toContain('<b class="ft">approx 160 + 20 ft</b> <span class="tag t-estimate">estimate</span>');
    expect(html).toContain('<b>Fascia</b> <span class="tag t-photo">from photo, check</span>');
    // Clark's note and the quote line carry no tag.
    expect(html).toContain('<span class="pt"><b>7&quot;</b></span>');
    expect(lfText({ v: 40, src: "clark" })).toBe("40 + 20");
    expect(lfText({ v: null, src: "unknown" })).toBe("");
  });
  it("puts gate and dog notes with the house and the rest under notes for the crew", () => {
    const html = matCardHtml(rec(install({ notes: ["Gate code 4411", "haul away debris"] })));
    expect(section(html, "The house")).toContain("<li>Gate code 4411</li>");
    expect(section(html, "Notes for the crew")).toContain("<li>Haul away debris</li>");
  });
  it("shows nothing about the customer beyond this job: no phone, contact, texts or questions", () => {
    const html = matCardHtml(rec(install()));
    for (const s of ["5550142", "+1916", "ghlContact123", "quick one", "Z2lkOi8v"]) expect(html).not.toContain(s);
  });
  it("is noindex with no scripts or outside files, light and dark, and prints on letter", () => {
    const html = matCardHtml(rec(install()));
    expect(html).toContain('name="robots" content="noindex,nofollow"');
    expect(html).not.toMatch(/<script|<img|<link|https?:\/\//);
    expect(html).toContain("@page{size:letter");
    expect(html).toContain("prefers-color-scheme:dark");
  });
});

describe("clean and parts cards", () => {
  it("a clean: filters to bring first, the clean and guards as chips", () => {
    const c = parseChecklist(JSON.stringify({ guardsOn: f(false, "photo"), downspouts: f(6), stories: f(2), roof: f("tile"), extras: ["patio cover"], notes: ["gate code 1234"] }), "clean")!;
    const html = matCardHtml(rec(c, { title: "Gutter clean" }));
    expect(bring(html)).toEqual(["Downspout filters 6 One per downspout, no guards on"]);
    expect(html).toContain('<b>6</b> <span class="tag t-default">default</span>');
    expect(html).toContain("<b>Standard</b> clean");
    expect(html).toContain('Guards <b>off</b> <span class="tag t-photo">from photo, check</span>');
    expect(html).toContain("patio cover");
    expect(html).toContain("<li>Gate code 1234</li>");
    expect(html).not.toContain("Gutter feet");
    expect(html.replace(/<input type="checkbox" id="dk"[^>]*>/, "")).not.toMatch(/<input|class="box"/);
  });
  it("a clean with nothing to bring says so, and an unknown guard state is to check", () => {
    const c = parseChecklist(JSON.stringify({ guardsOn: f(true), stories: f(1) }), "clean")!;
    expect(matCardHtml(rec(c))).toContain("Nothing extra: a standard clean kit.");
    const u = parseChecklist(JSON.stringify({ stories: f(1) }), "clean")!;
    const check = section(matCardHtml(rec(u)), "Still to check on site");
    expect(check).toContain("Guards on or off");
    expect(check).toContain("Downspouts: count");
  });
  it("a parts job lists its parts and filters", () => {
    const w = writtenFacts([], [{ name: "Clog Hog Downspout Filter", quantity: 4 }, { name: "Elbow", quantity: 2 }]);
    const c = parseChecklist(JSON.stringify({ stories: f(1) }), "parts", w)!;
    const html = matCardHtml(rec(c, { title: "Filters" }));
    expect(bring(html)).toEqual(["Downspout filters 4", "Parts 2 x Elbow"]);
    expect(html).toContain("Parts job, no gutter clean");
  });
  it("a job not read yet says so", () => {
    expect(matCardHtml(rec(null, { kind: "install" }))).toContain("has not been read yet");
  });
});

describe("Clark's paper form", () => {
  const raw = (form: unknown) => JSON.stringify({ work: f(["replacement"]), form });
  const photos = ["https://s3.example/form.jpg?sig=9", "https://cc.example/p2.jpg"];
  const dave = { photo: 1, customer: "Dave Carnes", address: "10926 Scotsman Way", preparedBy: "Clark", work: ["Replacement"], removeOldGuards: "No", size: '7"', profile: "Fascia", gutterColour: "Musket Brown", gutterFt: "25'", endCapsLeft: 1, endCapsRight: 1, downspouts: 1, downspoutSize: "2x3", downspoutColour: "Musket Brown", stories: 1, roof: "Shingle", fascia: "Good", notes: ["Afternoon Install 12/7", "Haul away Debris"] };

  it("is transcribed with the measured feet only and the photo it came from", () => {
    const r = formIn(raw({ ...dave, gutterFt: "40 + 20" }), photos, "2026-12-11T20:00:00Z")!;
    expect(r.photo).toBe("https://s3.example/form.jpg");
    expect(r.values.gutterFt).toBe(40);
    expect("tearOff" in r.values).toBe(false);
    expect(r.values).toMatchObject({ size: 7, profile: "Fascia", removeOldGuards: false, work: ["replacement"], downspoutSize: "2x3", stories: 1, roof: "shingle", fascia: "good" });
    expect(formFeet("40' + 20")).toBe(40);
    expect(formFeet(25)).toBe(25);
    expect(formIn(raw(null), photos, "x")).toBeNull();
    expect(parseForm({ photo: 1, customer: "Dave" }, photos, "x")).toBeNull();
  });
  it("beats photo reads, estimates, defaults and written values, and carries no tags", () => {
    const form = parseForm(dave, photos, "2026-12-11T20:00:00Z")!;
    const w = { ...writtenFacts([{ text: "5 inch gutters in white, 3x4 downspouts", src: "clark" }]), form: form.values };
    const c = parseChecklist(JSON.stringify({ work: f(["replacement"]), size: f(5, "photo"), profile: f("OG", "photo"), gutterFt: f(160, "estimate"), endCapsLeft: f(3, "photo"), stories: f(2, "photo"), notes: ["dog in yard"] }), "install", w)!;
    expect(c.size).toEqual({ v: 7, src: "clark_form" });
    expect(c.profile).toEqual({ v: "Fascia", src: "clark_form" });
    expect(c.gutterFt).toEqual({ v: 25, src: "clark_form" });
    expect(c.gutterColour).toEqual({ v: "Musket Brown", src: "clark_form" });
    expect(c.downspoutSize).toEqual({ v: "2x3", src: "clark_form" });
    expect(c.endCapsLeft).toEqual({ v: 1, src: "clark_form" });
    expect(c.stories).toEqual({ v: 1, src: "clark_form" });
    expect(c.notes.slice(0, 3)).toEqual(["Afternoon Install 12/7", "Haul away Debris", "dog in yard"]);
    // Applied again on a later check it stays the same.
    expect(withDefaults(c, w)).toEqual(c);
    const html = matCardHtml(rec(c, { form, client: "Dave Carnes", street: "10926 Scotsman Way" }));
    expect(html).toContain("From Clark's form.");
    expect(bring(html)).toEqual(['Gutter 25 + 20 ft 7" Fascia Musket Brown', "End caps 1 left 1 right", "Downspouts 1 × 2x3 Musket Brown"]);
    // Nothing from his form is tagged; only the tear off he left blank shows the owner's default (a replacement tears off).
    const tags = [...html.split("</header>")[1].matchAll(/class="tag t-(\w+)"/g)].map((m) => m[1]);
    expect(tags).toEqual([]);
    expect(html).toContain('Tear off <b>yes, haul away</b> <span class="tag t-default">default</span>');
    // His notes say they are from his form; the app's own note carries no tag.
    expect(html).toContain("<li>Haul away Debris <span class=\"tag\">Clark's form</span></li>");
    expect(html).toContain("<li>Dog in yard</li>");
  });
  it("a form with nothing the app filled shows no tags", () => {
    const values = { tearOff: "Yes", downspoutSize: "2x3", downspoutColour: "White" };
    const c = applyForm(install({ fascia: f("good", "clark"), roof: f("shingle", "clark"), profile: f("fascia", "clark") }), values);
    const form = { at: "2026-12-11T20:00:00Z", photo: "x", values };
    const html = matCardHtml(rec(c, { form }));
    expect(html).toContain("From Clark's form.");
    expect(html).not.toMatch(/class="tag t-(photo|estimate|default)"/);
  });

  it("a form for another customer or address is not this job's", () => {
    const v = { customer: "Dave Carnes", address: "10926 Scotsman Way", size: 7 };
    expect(formFits(v, "Dave Carnes", "10926 Scotsman Way")).toBe(true);
    expect(formFits(v, "David Carnes", "10926 Scotsman Way")).toBe(true);
    // A different house number is another job, whoever the customer is.
    expect(formFits(v, "Dave Carnes", "10930 Scotsman Way")).toBe(false);
    // Another customer at another address (a neighbour's form).
    expect(formFits({ customer: "Jo Brown", address: "12 Oak Ave", size: 6 }, "Dave Carnes", "10926 Scotsman Way")).toBe(false);
    expect(formFits({ customer: "Jo Brown", size: 6 }, "Dave Carnes", "10926 Scotsman Way")).toBe(false);
    // A new owner at the same address: the address decides.
    expect(formFits({ customer: "Jo Brown", address: "10926 Scotsman Wy", size: 6 }, "Dave Carnes", "10926 Scotsman Way")).toBe(true);
    // Blank customer and address fit.
    expect(formFits({ size: 6 }, "Dave Carnes", "10926 Scotsman Way")).toBe(true);
  });

  it("applyForm leaves fields the form left blank", () => {
    const c = applyForm(install(), { size: 6 });
    expect(c.size).toEqual({ v: 6, src: "clark_form" });
    expect(c.gutterColour).toEqual({ v: "Musket Brown", src: "clark" });
  });
});

describe("the link in the Jobber block", () => {
  it("is the first line after the marker, with the full worker address", async () => {
    const url = (await cardUrl(env, 320))!;
    expect(url).toMatch(/^https:\/\/ghl-bots\.roheeni-bhana\.workers\.dev\/m\/320\/[0-9a-f]{32}$/);
    expect(await cardUrl(env, 320)).toBe(url);
    const b = blockOf(install(), url)!;
    const lines = b.split("\n");
    expect(lines[0]).toBe(MARKER);
    expect(lines[1]).toBe(`${CARD_LINE} ${url}`);
    expect(lines[2]).toMatch(/^Work: replacement/);
    expect(blockIn(`Clark's words\n\n${b}`)!.block).toBe(b);
    expect(blockCore(b)).toBe(blockOf(install()));
    expect((await cardUrl({ ...env, PUBLIC_URL: "https://x.example/" } as Env, 7))!.startsWith("https://x.example/m/7/")).toBe(true);
    expect(await cardUrl({} as Env, 7)).toBeNull();
  });
  it("adding the link is not news for Sam", async () => {
    const old = blockOf(install())!;
    const told = samItems([rec(install(), { block: old })], {}, "preview").keys;
    const withLink = blockOf(install(), await cardUrl(env, 320))!;
    expect(samItems([rec(install(), { block: withLink })], told, "preview").items).toEqual([]);
  });
});

describe("the card's key", () => {
  beforeEach(() => { db.rows = []; db.paths = []; });
  it("opens only with the job's own key", async () => {
    const k = await cardKey(env, 320);
    expect(await cardKeyOk(env, "320", k)).toBe(true);
    expect(await cardKeyOk(env, "321", k)).toBe(false);
    expect(await cardKeyOk(env, "320", k.replace(/.$/, (x) => (x === "0" ? "1" : "0")))).toBe(false);
    expect(await cardKeyOk({} as Env, "320", k)).toBe(false);
  });
  it("a wrong key is a 404 and never reads the database", async () => {
    db.rows = [{ id: 1, body: rec(install()) }];
    const r = await serveMatCard(env, "/m/320/0123456789abcdef0123456789abcdef");
    expect(r.status).toBe(404);
    expect(r.headers.get("x-robots-tag")).toContain("noindex");
    expect(db.paths).toEqual([]);
    expect((await serveMatCard(env, "/m/320")).status).toBe(404);
    expect((await serveMatCard(env, `/m/320/${await cardKey(env, 320)}/x`)).status).toBe(404);
  });
  it("the right key shows the card, uncached, with a strict policy", async () => {
    db.rows = [{ id: 1, body: rec(install()) }];
    const r = await serveMatCard(env, `/m/320/${await cardKey(env, 320)}`);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(r.headers.get("content-security-policy")).toContain("default-src 'none'");
    const text = await r.text();
    expect(text).toContain("<h2>What to bring</h2>");
    expect(r.headers.get("content-security-policy")).toBe("default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    expect(r.headers.get("referrer-policy")).toBe("no-referrer");
    expect(r.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(r.headers.get("cache-control")).toBe("no-store, private");
    expect(db.paths[0]).toContain("body->>jobNumber=eq.320");
  });
  it("a job with no record is a 404", async () => {
    expect((await serveMatCard(env, `/m/999/${await cardKey(env, 999)}`)).status).toBe(404);
  });
});

describe("jobberBlock (owner: only the card link goes into Jobber)", () => {
  it("keeps only the marker and the card line when there is a link", async () => {
    const { jobberBlock } = await import("../src/materials");
    const full = "Materials (app):\nChecklist card: https://x.example/m/12/abc\nWork: replacement\nGutter 40 ft + 20";
    expect(jobberBlock(full)).toBe("Materials (app):\nChecklist card: https://x.example/m/12/abc");
  });
  it("keeps the full block when there is no link", async () => {
    const { jobberBlock } = await import("../src/materials");
    const full = "Materials (app):\nWork: replacement\nGutter 40 ft + 20";
    expect(jobberBlock(full)).toBe(full);
    expect(jobberBlock(null)).toBe(null);
  });
});

describe("card review fixes (2026-12-11)", () => {
  const rec = (list: unknown, o: Record<string, unknown> = {}) => ({ jobId: "x", jobNumber: 320, client: "Pat Smith", street: "1 Elm", title: "Gutter replacement", kind: (list as { kind: string }).kind, dates: [], open: true, list, ...o }) as never;
  const P = (o: Record<string, unknown>, kind: "install" | "clean" = "install") => parseChecklist(JSON.stringify({ work: { v: ["replacement"], src: "quote" }, size: { v: 7, src: "quote" }, notes: [], sources: "x", ...o }), kind)!;
  it("every house tile shown as ? is on the Still to check list", () => {
    const html = matCardHtml(rec(P({ stories: { v: 2, src: "clark" } })));
    const ck = section(html, "Still to check on site");
    expect(ck).toContain("Roof type");
    expect(ck).toContain("Fascia condition");
    expect(ck).not.toContain("<li>Stories</li>");
    const cl = matCardHtml(rec(P({ stories: { v: 1, src: "clark" }, roof: { v: "tile", src: "clark" }, guardsOn: { v: true, src: "clark" }, downspouts: { v: 4, src: "clark" } }, "clean")));
    expect(section(cl, "Still to check on site")).toContain("High roof: yes or no");
  });
  it("a missing miter or end cap direction is flagged", () => {
    const html = matCardHtml(rec(P({ mitersInside: { v: 2, src: "clark" }, endCapsLeft: { v: 1, src: "clark" } })));
    const ck = section(html, "Still to check on site");
    expect(ck).toContain("Miters outside: count");
    expect(ck).toContain("End caps right: count");
  });
  it("downspouts read as one unit with the tags after it", () => {
    const html = matCardHtml(rec(P({ downspouts: { v: 6, src: "team note" }, downspoutSize: { v: "3x4", src: "default" } })));
    expect(html).toMatch(/<b>6 × 3x4<\/b> <span class="tag t-team">[^<]*<\/span> <span class="tag t-default">size default<\/span>/);
  });
  it("tree notes stay with the crew notes, gate notes go with getting in", () => {
    const html = matCardHtml(rec(P({ notes: ["Trees over the back roof", "Gate code 4411"] })));
    expect(section(html, "Notes for the crew")).toContain("Trees over the back roof");
    expect(section(html, "The house")).toContain("Gate code 4411");
  });
});
