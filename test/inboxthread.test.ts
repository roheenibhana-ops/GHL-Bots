import { describe, expect, it } from "vitest";
import { buildInbox, markJobDone, type InboxRow } from "../src/dash";
import { agentStage, attachmentUrls, botLabel, ghlOutboundLabel, kindOf, mergeThread, ourThread, type OurMsg } from "../src/inboxthread";

const conv = (id: string, status: string, facts: object) => ({ contact_id: id, account: "dunzo" as const, status, facts, updated_at: "2026-12-01T10:00:00Z" });

describe("inbox with agent customers", () => {
  it("lists customers the other agents texted, with their own account, and leaves promo only contacts out", () => {
    const rows = buildInbox(
      [conv("g", "active", { firstName: "Gary" })],
      [
        { contact_id: "g", direction: "outbound", status: "sent", campaign: "pilot-2", body: "promo", created_at: "2026-12-01T09:00:00Z", sent_at: "2026-12-01T09:00:00Z" },
        { contact_id: "p", direction: "outbound", status: "sent", campaign: "pilot-2", body: "promo only", created_at: "2026-12-01T09:00:00Z", sent_at: "2026-12-01T09:00:00Z" },
      ],
      [
        { contact_id: "l", direction: "outbound", status: "sent", campaign: "agent", segment: "photos:request", account: "lights", body: "Send us a photo", created_at: "2026-12-02T09:00:00Z", sent_at: "2026-12-02T09:01:00Z", contact_name: "Lucy Lou" },
        { contact_id: "d", direction: "outbound", status: "pending_approval", campaign: "agent", segment: "qb:ask", account: "dunzo", body: "How many stories?", created_at: "2026-12-03T09:00:00Z", contact_name: "Dan Dee" },
        { contact_id: "d", direction: "outbound", status: "sent", campaign: "agent", segment: "followup:confirm", account: "dunzo", body: "Quote is in", created_at: "2026-12-02T08:00:00Z", sent_at: "2026-12-02T08:00:00Z" },
        // Gus's customer is not listed twice.
        { contact_id: "g", direction: "outbound", status: "sent", campaign: "agent", segment: "approved", account: "dunzo", body: "Thanks", created_at: "2026-12-04T09:00:00Z", sent_at: "2026-12-04T09:00:00Z" },
      ],
    );
    expect(rows.map((r) => r.contactId)).toEqual(["d", "l", "g"]);
    expect(rows.find((r) => r.contactId === "p")).toBeUndefined();
    expect(rows[0]).toMatchObject({ name: "Dan", account: "dunzo", status: "agent", stage: "Quote draft", pending: true, lastBy: "Quote draft", waiting: false });
    expect(rows[1]).toMatchObject({ name: "Lucy", account: "lights", stage: "Photo request", lastBy: "Rudolph photo request", pending: false });
  });

  it("flags an agent customer who wrote back as waiting", () => {
    const rows = buildInbox([], [
      { contact_id: "x", direction: "inbound", status: "received", campaign: "agent", body: "yes please", created_at: "2026-12-05T10:00:00Z" },
    ], [
      { contact_id: "x", direction: "outbound", status: "sent", campaign: "agent", segment: "photos:request", account: "dunzo", body: "Photos?", created_at: "2026-12-05T09:00:00Z", sent_at: "2026-12-05T09:00:00Z" },
      { contact_id: "x", direction: "inbound", status: "received", campaign: "agent", account: "dunzo", body: "yes please", created_at: "2026-12-05T10:00:00Z" },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ waiting: true, lastFrom: "inbound", last: "yes please", stage: "Photo request" });
  });

  it("names each sender and stage", () => {
    expect(botLabel({ campaign: "bot" })).toBe("Gus");
    expect(botLabel({ campaign: "human" })).toBe("You");
    expect(botLabel({ campaign: "pilot-2" })).toBe("Promo");
    expect(botLabel({ campaign: "followup" })).toBe("Dash follow up");
    expect(botLabel({ campaign: "agent", segment: "photos:remind", account: "dunzo" })).toBe("Flash photo request");
    expect(botLabel({ campaign: "agent", segment: "followup:nudge", account: "lights" })).toBe("Dasher quote follow up");
    expect(botLabel({ campaign: "agent", segment: "approved" })).toBe("Thank you on approval");
    expect(botLabel({ campaign: "agent", segment: "qb:done" })).toBe("Quote draft");
    expect(agentStage({ campaign: "agent", segment: "approved" })).toBe("Approved");
    expect(agentStage(undefined)).toBe("Agent texts");
  });
});

describe("thread merge", () => {
  const ours = (o: Partial<OurMsg>): OurMsg => ({ contact_id: "c", direction: "outbound", status: "sent", campaign: "agent", body: "", created_at: "2026-12-05T09:00:00Z", ...o });

  it("draws a text in both places once, with our name for the sender, and keeps the ones GoHighLevel does not have", () => {
    const ghl = [
      { direction: "outbound", body: "Hi Ann, could you send a photo of the gutters?", dateAdded: "2026-12-05T09:00:20Z", messageType: "TYPE_SMS", source: "api" },
      { direction: "inbound", body: "Sure", dateAdded: "2026-12-05T09:05:00Z", messageType: "TYPE_SMS", attachments: ["https://img.example/a.jpg", "javascript:alert(1)"] },
      { direction: "outbound", body: "On it, thanks", dateAdded: "2026-12-05T09:10:00Z", messageType: "TYPE_SMS", userId: "u1", source: "app" },
      { direction: "inbound", body: "", dateAdded: "2026-12-05T09:20:00Z", messageType: "TYPE_CALL", meta: { call: { duration: 125, status: "completed" } } },
      { direction: "outbound", body: "<p>Your quote</p><p>is attached</p>", dateAdded: "2026-12-05T09:30:00Z", messageType: "TYPE_EMAIL", meta: { email: { subject: "Quote" } } },
    ];
    const mine = [
      ours({ body: "Hi Ann,  could you send a photo of the gutters?", segment: "photos:request", account: "dunzo", sent_at: "2026-12-05T09:00:00Z" }),
      ours({ direction: "inbound", status: "received", body: "Sure", created_at: "2026-12-05T09:05:03Z" }),
      ours({ body: "Thanks for the photos", segment: "photos:thanks", status: "pending_approval", created_at: "2026-12-05T09:40:00Z" }),
    ];
    const t = mergeThread(ghl, mine);
    expect(t).toHaveLength(6);
    expect(t[0]).toMatchObject({ label: "Flash photo request", from: "both" });
    expect(t[1]).toMatchObject({ label: "Customer", attachments: ["https://img.example/a.jpg"], from: "both" });
    expect(t[2]).toMatchObject({ label: "Team", from: "ghl" });
    expect(t[3]).toMatchObject({ kind: "call", body: "Call from the customer, 2 min" });
    expect(t[4].kind).toBe("email");
    expect(t[4].body).toContain("Email: Quote");
    expect(t[4].body).not.toContain("<p>");
    expect(t[5]).toMatchObject({ status: "pending_approval", from: "app", label: "Flash photo thanks" });
  });

  it("does not match the same words far apart in time, and an unsent text is never merged", () => {
    const ghl = [{ direction: "outbound", body: "Thanks!", dateAdded: "2026-12-01T09:00:00Z", userId: "u" }];
    const t = mergeThread(ghl, [ours({ campaign: "human", body: "Thanks!", sent_at: "2026-12-05T09:00:00Z" }), ours({ body: "Thanks!", status: "pending_approval", created_at: "2026-12-01T09:00:00Z" })]);
    expect(t).toHaveLength(3);
    expect(t.map((x) => x.label)).toEqual(["Team", "Agent", "You"]);
  });

  it("shows a text GoHighLevel could not deliver as failed, once, when our own row failed too", () => {
    const ghl = [
      { direction: "outbound", body: "Your quote is ready", dateAdded: "2026-12-05T09:00:10Z", messageType: "TYPE_SMS", status: "undelivered" },
      { direction: "outbound", body: "Second try", dateAdded: "2026-12-05T10:00:00Z", messageType: "TYPE_SMS", status: "delivered" },
    ];
    const t = mergeThread(ghl, [ours({ body: "Your quote is ready", status: "failed", campaign: "followup", created_at: "2026-12-05T09:00:00Z" })]);
    expect(t).toHaveLength(2);
    expect(t[0]).toMatchObject({ status: "failed", from: "both", label: "Dash follow up" });
    expect(t[1]).toMatchObject({ status: "sent", from: "ghl" });
  });

  it("falls back to our own rows", () => {
    const t = ourThread([ours({ campaign: "bot", body: "yo", sent_at: "2026-12-05T09:00:00Z" })]);
    expect(t).toEqual([expect.objectContaining({ label: "Gus", from: "app", body: "yo" })]);
  });

  it("reads message kinds and senders", () => {
    expect(kindOf({ messageType: "TYPE_SMS" })).toBe("sms");
    expect(kindOf({ messageType: "TYPE_CALL" })).toBe("call");
    expect(kindOf({ messageType: "TYPE_FACEBOOK" })).toBe("other");
    expect(ghlOutboundLabel({ source: "workflow" })).toBe("GoHighLevel automation");
    expect(ghlOutboundLabel({ source: "api" })).toBe("Sent by an app");
    expect(attachmentUrls([{ url: "https://x.example/p.png" }, "http://insecure/x.png"])).toEqual(["https://x.example/p.png"]);
  });
});

describe("inbox failed texts", () => {
  it("labels a failed last text as failed, not waiting to send", () => {
    const rows = buildInbox([], [], [
      { contact_id: "f", direction: "outbound", status: "failed", campaign: "agent", segment: "photos:request", account: "dunzo", body: "Photos?", created_at: "2026-12-05T09:00:00Z" },
    ]);
    expect(rows[0]).toMatchObject({ failed: true, pending: false });
  });
});

describe("job done", () => {
  const row = (o: Partial<InboxRow>): InboxRow => ({ contactId: "c", name: "Ann", account: "dunzo", status: "agent", stage: "Agent texts", waiting: false, last: "hi", lastAt: "2026-12-01T10:00:00Z", lastFrom: "outbound", lastBy: "Agent", phone: "+19165550101", ...o });
  const closed = (o: Partial<{ account: string; phone: string | null; at: string | null }> = {}) => ({ account: "dunzo", phone: "(916) 555-0101", at: "2026-12-03T20:00:00Z", ...o });

  it("hides a conversation whose last text came before the job closed, matching Jobber's phone format", () => {
    expect(markJobDone([row({})], [closed()])[0].jobDone).toBe(true);
    expect(markJobDone([row({ lastFrom: "inbound", lastBy: "Customer" })], [closed()])[0].jobDone).toBe(true);
  });

  it("keeps a conversation with any text after the close, from the customer or from us", () => {
    expect(markJobDone([row({ lastFrom: "inbound", lastBy: "Customer", lastAt: "2026-12-04T10:00:00Z" })], [closed()])[0].jobDone).toBeUndefined();
    // A repeat quote, a clean reminder or a follow up on a new quote, weeks later.
    expect(markJobDone([row({ lastBy: "Repeat quote", lastAt: "2027-01-05T18:00:00Z" })], [closed()])[0].jobDone).toBeUndefined();
    expect(markJobDone([row({ lastBy: "Sunny clean reminder", lastAt: "2027-06-01T18:00:00Z" })], [closed()])[0].jobDone).toBeUndefined();
  });

  it("still counts the checkup and report the job close sends as done, within a week", () => {
    expect(markJobDone([row({ lastBy: "Check up", lastAt: "2026-12-04T18:00:00Z" })], [closed()])[0].jobDone).toBe(true);
    expect(markJobDone([row({ lastBy: "Report", lastAt: "2026-12-06T18:00:00Z" })], [closed()])[0].jobDone).toBe(true);
    expect(markJobDone([row({ lastBy: "Report", lastAt: "2026-12-20T18:00:00Z" })], [closed()])[0].jobDone).toBeUndefined();
  });

  it("uses the latest close, and never matches the other company, a missing phone or a missing date", () => {
    expect(markJobDone([row({ lastAt: "2026-12-10T10:00:00Z" })], [closed(), closed({ at: "2026-12-11T01:00:00Z" })])[0].jobDone).toBe(true);
    expect(markJobDone([row({ account: "lights" })], [closed()])[0].jobDone).toBeUndefined();
    expect(markJobDone([row({ phone: null })], [closed({ phone: null })])[0].jobDone).toBeUndefined();
    expect(markJobDone([row({})], [closed({ at: null })])[0].jobDone).toBeUndefined();
    expect(markJobDone([row({})], [closed({ phone: "555-0101" })])[0].jobDone).toBeUndefined();
  });
});
