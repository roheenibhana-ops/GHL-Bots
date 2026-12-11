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
/** The options shown ticked on the card, in order. */
const ticked = (html: string) => [...html.matchAll(/<span class="opt on"><span class="box" aria-hidden="true"><\/span>([^<]*)</g)].map((m) => m[1].replace(/&quot;/g, '"'));

describe("the install card", () => {
  it("mirrors Clark's form: sections, labels, ticked boxes and LF as measured plus 20", () => {
    const html = matCardHtml(rec(install()));
    for (const s of ["GUTTER INSTALL SCOPE &amp; MATERIAL PICK LIST", "Gutter installs only. We haul away all existing gutter material.", "THE PARTRIDGE STANDARD", "Office &amp; Production",
      ">01</span>Job<", ">02</span>Gutter &amp; downspout specs<", ">03</span>Property<", ">04</span>Scope &amp; site notes<", "Customer / Job", "Prepared by", "Remove old guards", "Gutter size", "Gutter color", "Gutter LF", "Tear-off", "End caps", "Miters", "Downspout color",
      "Runs, drainage direction, exclusions and anything the crew needs to know:", "Dunzo Gutters</b> | CA Lic. #1135420 | Measure twice. Order once.", "Job #320", "Updated Dec 11, 3:05 PM PT"]) expect(html).toContain(s);
    expect(ticked(html)).toEqual(["Replacement", '7"', "Fascia", "Yes", "3x4", "1", "Shingle", "Good"]);
    expect(html).toContain("<b>40 + 20</b>");
    expect(html).not.toMatch(/<b>60\b/);
    expect(html).toContain("Prepared by: <b>The Nest (app)</b>");
  });
  it("tags photo reads check and estimates Clark to check; unknown is left blank", () => {
    const c = install({ gutterFt: f(160, "estimate"), endCapsLeft: f(null, "unknown") });
    const html = matCardHtml(rec(c));
    expect(html).toContain('<b>approx 160 + 20</b></span> <span class="tag t-estimate">estimate, Clark to check</span>');
    expect(html).toMatch(/Fascia[^]*?<span class="tag t-photo">check<\/span>/);
    // End caps not known: blank lines, nothing written in them.
    expect(html).toMatch(/End caps<\/span><span class="val">Left <span class="blank short">&nbsp;<\/span> Right <span class="blank short">&nbsp;<\/span>/);
    expect(lfText({ v: 40, src: "clark" })).toBe("40 + 20");
    expect(lfText({ v: null, src: "unknown" })).toBe("");
  });
  it("shows nothing about the customer beyond this job: no phone, contact, texts or questions", () => {
    const html = matCardHtml(rec(install()));
    expect(html).toContain("Pat Smith / Gutter replacement");
    expect(html).toContain("1 Elm Street");
    for (const s of ["5550142", "+1916", "ghlContact123", "quick one", "Z2lkOi8v"]) expect(html).not.toContain(s);
  });
  it("is noindex with no scripts or outside files, and prints on letter", () => {
    const html = matCardHtml(rec(install()));
    expect(html).toContain('name="robots" content="noindex,nofollow"');
    expect(html).not.toMatch(/<script|<img|<link|https?:\/\//);
    expect(html).toContain("@page{size:letter");
    expect(html).toContain("prefers-color-scheme:dark");
  });
});

describe("clean and parts cards", () => {
  it("a clean gets the short card with its boxes and filters", () => {
    const c = parseChecklist(JSON.stringify({ guardsOn: f(false, "photo"), downspouts: f(6), stories: f(2), roof: f("tile"), extras: ["patio cover"], notes: ["gate code 1234"] }), "clean")!;
    const html = matCardHtml(rec(c, { title: "Gutter clean" }));
    expect(html).toContain("GUTTER CLEAN SCOPE &amp; PICK LIST");
    expect(html).toContain(">02</span>Clean &amp; pick list<");
    expect(ticked(html)).toEqual(["No", "Standard", "2", "Tile"]);
    expect(html).toContain('Filters to bring</span><span class="val"><span class="blank short"><b>6</b></span> <span class="tag t-default">default</span>');
    expect(html).toContain("<b>patio cover</b>");
    expect(html).toContain("gate code 1234");
    expect(html).not.toContain("Gutter LF");
  });
  it("a parts job lists its parts and filters", () => {
    const w = writtenFacts([], [{ name: "Clog Hog Downspout Filter", quantity: 4 }, { name: "Elbow", quantity: 2 }]);
    const c = parseChecklist(JSON.stringify({ stories: f(1) }), "parts", w)!;
    const html = matCardHtml(rec(c, { title: "Filters" }));
    expect(html).toContain("PARTS PICK LIST");
    expect(html).toContain('Filters to bring</span><span class="val"><span class="blank short"><b>4</b></span>');
    expect(html).toContain("<b>2 x Elbow</b>");
    expect(ticked(html)).toEqual(["1"]);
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
    expect(html).toContain("Prepared by: <b>Clark</b>");
    expect(html).toContain("From Clark's form.");
    expect(html).toContain("<b>25 + 20</b>");
    expect(ticked(html)).toEqual(["Replacement", "No", '7"', "Fascia", "Yes", "2x3", "1", "Shingle", "Good"]);
    // Nothing from his form is tagged; only the tear off he left blank shows the owner's default (a replacement tears off).
    const [card, legend] = html.split('<div class="legend">');
    expect(card).not.toMatch(/class="tag t-(photo|estimate)"/);
    expect(card.match(/class="tag t-default"/g)).toHaveLength(1);
    // ...so the legend still says what that tag means.
    expect(legend).toContain("the owner's rule");
    expect(html).toMatch(/Tear-off[^]*?<span class="tag t-default">default<\/span>/);
    // His notes carry no tag; the app's own note is marked.
    expect(html).toContain("<li>Haul away Debris</li>");
    expect(html).toContain('<li>dog in yard <span class="tag t-app">app</span></li>');
  });
  it("a form with nothing the app filled shows no legend", () => {
    const values = { tearOff: "Yes", downspoutSize: "2x3", downspoutColour: "White" };
    const c = applyForm(install({ fascia: f("good", "clark"), roof: f("shingle", "clark"), profile: f("fascia", "clark") }), values);
    const form = { at: "2026-12-11T20:00:00Z", photo: "x", values };
    const html = matCardHtml(rec(c, { form }));
    expect(html).toContain("From Clark's form.");
    expect(html).not.toMatch(/class="tag t-(photo|estimate|default)"/);
    expect(html).not.toContain("the owner's rule");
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
    expect(await r.text()).toContain("GUTTER INSTALL SCOPE");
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
