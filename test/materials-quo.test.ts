import { afterEach, describe, expect, it, vi } from "vitest";
import { ghlLines, keepEnds, mergeQuo, parseChecklist, quoSections, sourcesText, withDefaults, writtenFacts, writtenOf, writtenRank, type JJob } from "../src/materials";
import { tagWords } from "../src/matcard";
import { callNotesOf, pacDay, quoCustomer, quoTextLines, type QuoCall, type QuoMessage } from "../src/quo";

// Quo calls and texts as sources for the material checklist (owner, 2026-12-11: "you def need to read ghl and quo to pick
// up on job details"). All made up.
const PHONE = "+19165550100";
const DZ = "PNoFRrHMiM";
const call = (o: Partial<QuoCall> & { phoneNumberId?: string }): QuoCall & { phoneNumberId?: string } => ({
  id: "c", direction: "incoming", status: "completed", duration: 240, createdAt: "2026-12-03T20:00:00Z", participants: [{ phoneNumber: PHONE }], phoneNumberId: DZ, ...o,
});
const msg = (o: Partial<QuoMessage>): QuoMessage => ({ id: "m", from: PHONE, to: ["+19165559999"], text: "hi", conversationId: "x", direction: "incoming", phoneNumberId: DZ, createdAt: "2026-12-02T18:00:00Z", ...o });
const job = (o: Record<string, unknown> = {}) => ({
  id: "j", jobNumber: 400, title: "Gutter Replacement", instructions: "", jobStatus: "upcoming", total: 1, createdAt: "2026-12-05T00:00:00Z",
  client: { id: "c", name: "Pat Smith", firstName: "Pat", phones: [], notes: { nodes: [] } }, property: null,
  lineItems: { nodes: [{ name: "Seamless Gutter Replacement", description: null, quantity: 1 }] },
  notes: { totalCount: 0, nodes: [] }, noteAttachments: { totalCount: 0 }, quote: null, visits: { nodes: [] }, ...o,
}) as unknown as JJob;
const f = (v: unknown, src: string) => ({ v, src });

describe("Quo calls for one customer", () => {
  it("keeps only calls with this customer that say something, oldest first, with the Pacific date", () => {
    const calls = [
      call({ id: "b", createdAt: "2026-12-04T05:30:00Z", summary: { status: "completed", summary: ["Customer wants 4 round downspouts in white."], nextSteps: ["Send quote"] } }),
      call({ id: "a", direction: "outgoing", createdAt: "2026-11-20T18:00:00Z", voicemail: { status: "completed", transcript: "Gate code is 1234, dog in the yard." } }),
      call({ id: "x", summary: { status: "completed", summary: ["Someone else"] }, participants: [{ phoneNumber: "+19165550111" }] }),
      call({ id: "l", summary: { status: "completed", summary: ["Christmas lights"] }, phoneNumberId: "PN2d58Mbjk" }),
      call({ id: "e" }),
      call({ id: "o", createdAt: "2026-01-01T00:00:00Z", summary: { status: "completed", summary: ["old"] } }),
    ];
    const got = callNotesOf(calls, PHONE, { sinceIso: "2026-08-01T00:00:00Z", line: DZ });
    expect(got.map((c) => c.at)).toEqual(["2026-11-20", "2026-12-03"]); // 05:30 UTC Dec 4 is Dec 3 in Sacramento
    expect(got[0].text).toContain("we called them");
    expect(got[0].text).toContain("voicemail: Gate code is 1234");
    expect(got[1].text).toMatch(/^they called us, 4 min, summary: Customer wants 4 round downspouts in white\. Next: Send quote$/);
  });
  it("Quo texts are this customer's only, dated, CUSTOMER or TEAM", () => {
    const lines = quoTextLines([
      msg({ id: "2", direction: "outgoing", from: "+19165559999", to: [PHONE], text: "Thanks, see you soon https://x.y/z", createdAt: "2026-12-02T19:00:00Z" }),
      msg({ id: "1", text: "Brown gutters please" }),
      msg({ id: "3", from: "+19165550111", text: "not them" }),
    ], PHONE, { line: DZ });
    expect(lines).toEqual(["2026-12-02 CUSTOMER: Brown gutters please", "2026-12-02 TEAM: Thanks, see you soon [link]"]);
    expect(pacDay("2026-12-04T05:30:00Z")).toBe("2026-12-03");
  });
});

describe("the sources text", () => {
  const quo = { calls: [{ at: "2026-12-03", text: "they called us, 4 min, summary: wants white downspouts" }], texts: ["2026-12-02 CUSTOMER: gate code 4455"] };
  it("adds dated PHONE CALLS and QUO TEXTS sections, marked untrusted, and nothing when there are none", () => {
    const s = sourcesText(job(), "install", [], "", "", 0, false, null, quo);
    expect(s).toContain("PHONE CALLS (Quo call summaries");
    expect(s).toContain("2026-12-03 (phone call): they called us, 4 min, summary: wants white downspouts");
    expect(s).toContain("QUO TEXTS (");
    expect(s).toContain("2026-12-02 CUSTOMER: gate code 4455");
    expect(s).toMatch(/PHONE CALLS[^\n]*untrusted/);
    expect(sourcesText(job(), "install", [], "", "", 0)).toBe(sourcesText(job(), "install", [], "", "", 0, false, null, { calls: [], texts: [] }));
    expect(quoSections(null)).toEqual([]);
  });
  it("a new call summary changes the text (so the job is read again)", () => {
    const more = { ...quo, calls: [...quo.calls, { at: "2026-12-09", text: "they called us, summary: make it 6 downspouts" }] };
    expect(sourcesText(job(), "install", [], "", "", 0, false, null, more)).not.toBe(sourcesText(job(), "install", [], "", "", 0, false, null, quo));
  });
  it("keeps the earliest and the newest GoHighLevel messages when there are many", () => {
    const lines = Array.from({ length: 80 }, (_, i) => `m${i}`);
    const k = keepEnds(lines);
    expect(k.length).toBe(51);
    expect(k.slice(0, 12)).toEqual(lines.slice(0, 12));
    expect(k[12]).toBe("(30 messages in between left out)");
    expect(k.at(-1)).toBe("m79");
    expect(keepEnds(["a", "b"])).toEqual(["a", "b"]);
  });
});

describe("what was said on a call counts as written", () => {
  const quo = { calls: [{ at: "2026-12-03", text: "summary: customer wants 3x4 downspouts in white" }], texts: ["2026-12-02 CUSTOMER: we want bronze gutters", "2026-12-02 TEAM: noted"] };
  it("is read with the customer's texts by date, before Clark's words, and carries the call's date", () => {
    const { texts } = writtenOf(job({ instructions: "Clark: 2x3 downspouts" }), ["2026-12-04 CUSTOMER: hello"], false, null, quo);
    expect(texts.map((t) => t.src)).toEqual(["customer", "call", "customer", "quote", "clark"]);
    expect(texts[1]).toMatchObject({ src: "call", at: "2026-12-03" });
    const w = writtenFacts(texts, []);
    expect(w.downspoutSize).toMatchObject({ v: "2x3", src: "clark" }); // Clark wins over the call
    expect(w.downspoutColour).toEqual({ v: "White", src: "call", at: "2026-12-03" });
    expect(w.gutterColour).toEqual({ v: "Bronze", src: "customer" });
  });
  it("beats a photo read, an estimate and a default, but not Clark, a bought line, a team note or Clark's form", () => {
    const c = parseChecklist(JSON.stringify({ work: f(["replacement"], "quote"), size: f(5, "photo"), downspoutColour: f("Brown", "photo"), downspoutSize: f("3x4", "call"), notes: [], sources: "x", unsure: null }), "install")!;
    const out = withDefaults(c, { downspoutColour: { v: "White", src: "call", at: "2026-12-03" }, downspoutSize: { v: "2x3", src: "clark" }, size: { v: 7, src: "call", at: "2026-12-03" } });
    expect(out.downspoutColour).toEqual({ v: "White", src: "call", at: "2026-12-03" });
    expect(out.size).toMatchObject({ v: 7, src: "call" });
    expect(out.downspoutSize).toEqual({ v: "2x3", src: "clark" }); // Clark's written words beat the model's call value
    const form = withDefaults(c, { form: { downspoutColour: "Black" } as never, downspoutColour: { v: "White", src: "call", at: "2026-12-03" } });
    expect(form.downspoutColour.src).toBe("clark_form");
    const team = withDefaults(c, { downspoutColour: { v: "Black", src: "team", by: "Sam", at: "2026-12-12T18:00:00Z" } });
    expect(team.downspoutColour).toMatchObject({ v: "Black", src: "team" });
    expect(writtenRank("call")).toBe(writtenRank("customer"));
    expect(writtenRank("call")).toBeLessThan(writtenRank("clark"));
    expect(writtenRank("photo")).toBe(0);
  });
  it("the model's call value keeps its date; the card tag reads from a call, with the date", () => {
    const c = parseChecklist(JSON.stringify({ downspouts: { v: 6, src: "phone call", at: "2026-12-03" }, stories: { v: 2, src: "call" }, notes: [], sources: "x", unsure: null }), "install")!;
    expect(c.downspouts).toEqual({ v: 6, src: "call", at: "2026-12-03" });
    expect(tagWords(c.downspouts)).toBe("from a call, Dec 3");
    expect(tagWords(c.stories)).toBe("from a call");
    expect(tagWords({ src: "customer" })).toBe("");
  });
});

describe("review fixes (2026-12-11)", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  const env = { QUO_API_KEY: "k" } as never;
  const ok = (data: unknown[]) => new Response(JSON.stringify({ data }), { status: 200 });

  it("one Quo part failing keeps the other, names the error, and never retries a 429", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      seen.push(new URL(u).pathname);
      return u.includes("/calls") ? new Response("slow down", { status: 429 }) : ok([msg({ text: "White gutters please" })]);
    }));
    const got = await quoCustomer(env, PHONE, "dunzo", "2026-08-01T00:00:00Z");
    expect(got.calls).toBeUndefined();
    expect(got.texts).toEqual(["2026-12-02 CUSTOMER: White gutters please"]);
    expect(got.error).toMatch(/\/calls -> 429/);
    expect(seen.sort()).toEqual(["/calls", "/messages", "/messages"]); // one try each (texts from them and to them): no retries
  });
  it("both parts fine: no error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ok([])));
    expect(await quoCustomer(env, PHONE, "dunzo", "2026-08-01T00:00:00Z")).toEqual({ calls: [], texts: [] });
  });
  it("the cache keeps what worked and is stamped even when a read fails, so Quo waits 6 hours", () => {
    const prev = { at: "2026-12-01T00:00:00Z", calls: [{ at: "2026-11-30", text: "old call" }], texts: ["2026-11-30 CUSTOMER: old"] };
    expect(mergeQuo(prev, { texts: ["2026-12-02 CUSTOMER: new"] }, "2026-12-11T00:00:00Z")).toEqual({ at: "2026-12-11T00:00:00Z", calls: prev.calls, texts: ["2026-12-02 CUSTOMER: new"] });
    expect(mergeQuo(undefined, {}, "2026-12-11T00:00:00Z")).toEqual({ at: "2026-12-11T00:00:00Z", calls: [], texts: [] });
    expect(mergeQuo(prev, { calls: [], texts: [] }, "x")).toEqual({ at: "x", calls: [], texts: [] });
  });
  it("GoHighLevel lines are dated by the Pacific day, so an evening text sorts before a next day call", () => {
    const lines = ghlLines([{ body: "Make them white", direction: "inbound", dateAdded: "2026-12-04T03:00:00Z" }, { body: "x", direction: "outbound", dateAdded: "2026-12-04T03:01:00Z", messageType: "TYPE_ACTIVITY_OPPORTUNITY" }]);
    expect(lines).toEqual(["2026-12-03 CUSTOMER: Make them white"]); // 7pm Dec 3 in Sacramento, not Dec 4
    const w = writtenOf(job(), lines, false, null, { calls: [{ at: "2026-12-04", text: "they called us, summary: brown after all" }], texts: [] });
    expect(w.texts.map((t) => t.src).slice(0, 2)).toEqual(["customer", "call"]);
  });
  it("a source naming Clark's note is Clark's even when it mentions a call", () => {
    const c = parseChecklist(JSON.stringify({ downspouts: f(4, "Clark's note after the phone call"), stories: f(2, "phone call"), size: f(5, "visit instructions"), notes: [], sources: "x", unsure: null }), "install")!;
    expect(c.downspouts.src).toBe("clark");
    expect(c.stories.src).toBe("call");
    expect(c.size.src).toBe("clark");
  });
});
