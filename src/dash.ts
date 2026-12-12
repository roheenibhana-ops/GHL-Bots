import { reportOrigin } from "./links";
import { CLARK_PHOTO } from "./brand";
import { lastDeadline } from "./deadline";
import { pacificMsSinceMidnight } from "./batch";
import { directorReport } from "./director";
import { clearAgentCache, DEFAULTS, DIAL_DEFS, EDITABLE_AGENTS, loadAgent, type Dials } from "./playbook";
import { runPack } from "./testpack";
import { LANES, ROADMAP, TOOLS } from "./roadmap";
import { draftContent } from "./content";
import { coachHistory, coachMerge, coachReview } from "./coach";
import { DASH_CAMPAIGN, writeFollowUp } from "./chaser";
import { runAgent } from "./agents";
import { systemPrompt, type BotFacts } from "./bot";
import { sb, sbAll } from "./db";
import { AGENT_CAMPAIGNS, agentStage, botLabel, mergeThread, ourThread, type OurMsg } from "./inboxthread";
import { thread } from "./agentlive";
import { WORKFLOWS } from "./workflows";
import { addTags, credsFor, getContact, ghlRaw, getPipelines, removeTags, sendSms, upsertByPhone, type GhlContactFull } from "./ghl";
import { JOBBER_BUSY, errorText, gql, isThrottled } from "./jobber";
import { BUSINESS_KNOWLEDGE } from "./knowledge";
import { isSmsDnd, normalizePhone } from "./safety";
import { effectiveValues, loadSettings, SETTINGS, saveSetting, validSetting } from "./settings";
import type { Account, Env } from "./types";

type Conv = { contact_id: string; account: Account; status: string; facts: (BotFacts & { lastAlertAt?: number; approvedAt?: string }) | null; updated_at: string };
type Msg = { contact_id: string; direction: "inbound" | "outbound"; status: string; campaign: string; body: string | null; created_at: string; sent_at?: string | null; contact_name?: string | null; account?: Account | null; segment?: string | null; phone_e164?: string | null };

type AgentRow = { id: string; status: string; instructions: string; dials: Dials | null; note: string | null; created_at: string; published_at: string | null };

/** A top level `error` that is Jobber's throttle error becomes the friendly line (the dashboard shows `error` as it is). Pure. */
export const friendlyBody = (data: unknown): unknown => {
  const o = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  return o && typeof o.error === "string" && isThrottled(o.error) ? { ...o, error: JOBBER_BUSY } : data;
};
const json = (data: unknown, status = 200): Response => new Response(JSON.stringify(friendlyBody(data)), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** A plain label for how far a conversation has got. */
export function stageOf(c: Pick<Conv, "status" | "facts">): string {
  const f = c.facts ?? {};
  if (f.approvedAt) return "Approved";
  if (f.quoteId) return "Quote sent";
  if (c.status === "handed_off") return "With the team";
  if (c.status === "closed") return "Closed";
  if (f.email) return "Got email";
  if (f.addressConfirmed) return "Confirmed address";
  if (f.stories) return "Chose home size";
  return "Just started";
}

export interface InboxRow { contactId: string; name: string; account: Account; status: string; stage: string; waiting: boolean; last: string; lastAt: string; lastFrom: "inbound" | "outbound"; lastBy?: string; pending?: boolean; failed?: boolean; phone?: string | null; jobDone?: boolean }

/** Our texts that have not gone yet (a failed one is shown as failed, not as waiting). */
const NOT_SENT = new Set(["pending_approval", "approved", "sending", "queued_hours"]);

/**
 * Joins conversations with their latest message, and adds everyone the other agents have texted or queued a text
 * for (photo requests, quote follow ups, thank yous, Quote draft and the rest), who have no conversation row.
 * Pure, so it can be tested.
 */
export function buildInbox(convs: Conv[], msgs: Msg[], agentMsgs: Msg[] = []): InboxRow[] {
  const latest = new Map<string, Msg>();
  // A promo is drafted days before it is sent, so go by when it actually went out.
  const at = (m: Msg) => m.sent_at ?? m.created_at;
  for (const m of msgs) { const cur = latest.get(m.contact_id); if (!cur || at(m) > at(cur)) latest.set(m.contact_id, m); }
  const rows: InboxRow[] = convs.filter((c) => latest.has(c.contact_id)).map((c) => {
    const m = latest.get(c.contact_id);
    const waiting = !!m && m.direction === "inbound" && c.status !== "closed";
    return {
      contactId: c.contact_id,
      name: c.facts?.firstName || m?.contact_name || "Customer",
      account: c.account,
      status: c.status,
      stage: stageOf(c),
      waiting,
      last: (m?.body ?? "").slice(0, 140),
      lastAt: (m ? at(m) : null) ?? c.updated_at,
      lastFrom: m?.direction ?? "outbound",
      lastBy: m ? (m.direction === "inbound" ? "Customer" : botLabel(m)) : undefined,
    };
  });
  // Everyone else the agents have texted: no conversation row, so Gus is not on them.
  const talked = new Set(convs.map((c) => c.contact_id));
  const byContact = new Map<string, Msg[]>();
  for (const m of agentMsgs) {
    if (talked.has(m.contact_id) || !AGENT_CAMPAIGNS.includes(m.campaign)) continue;
    const l = byContact.get(m.contact_id) ?? [];
    l.push(m);
    byContact.set(m.contact_id, l);
  }
  for (const [id, own] of byContact) {
    // Their other texts (a promo, a reply, a text from the dashboard) count for what came last.
    const all = [...own, ...msgs.filter((m) => m.contact_id === id)];
    const last = all.reduce((a, b) => (at(b) > at(a) ? b : a));
    const lastAgent = own.filter((m) => m.direction === "outbound").reduce<Msg | undefined>((a, b) => (!a || at(b) > at(a) ? b : a), undefined);
    const account = (own.find((m) => m.account)?.account ?? all.find((m) => m.account)?.account ?? "dunzo") as Account;
    rows.push({
      contactId: id,
      name: (all.find((m) => m.contact_name)?.contact_name ?? "").split(" ")[0] || "Customer",
      account,
      status: "agent",
      stage: agentStage(lastAgent),
      waiting: last.direction === "inbound",
      last: (last.body ?? "").slice(0, 140),
      lastAt: at(last),
      lastFrom: last.direction,
      lastBy: last.direction === "inbound" ? "Customer" : botLabel(last),
      pending: last.direction === "outbound" && NOT_SENT.has(last.status),
      failed: last.direction === "outbound" && last.status === "failed",
    });
  }
  // Their phone, from any of our texts, so a job closed in Jobber can be matched to them.
  const phones = new Map<string, string>();
  for (const m of [...msgs, ...agentMsgs]) if (m.phone_e164 && !phones.has(m.contact_id)) phones.set(m.contact_id, m.phone_e164);
  for (const r of rows) r.phone = phones.get(r.contactId) ?? null;
  return rows.sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1));
}

const last10 = (p: string | null | undefined) => (p ?? "").replace(/\D/g, "").slice(-10);
/** Texts the closed job itself sets off (the report card checkup, the photo report): they still count as done. */
const AFTER_JOB = new Set(["Check up", "Report"]);
const AFTER_JOB_MS = 7 * 86_400_000;
/**
 * Marks the conversations whose customer has had a job closed in Jobber since (owner, 2026-12-11: once the job is
 * closed, take the conversation off the Inbox). Only the app's list changes: nothing in GoHighLevel is touched. Any
 * text after the close, from the customer or from us (a repeat quote, a clean reminder, a follow up on a new quote),
 * brings the conversation back, except the checkup or report the job close itself sends within a week. Pure.
 */
export function markJobDone(rows: InboxRow[], done: { account: string; phone: string | null; at: string | null }[]): InboxRow[] {
  const closed = new Map<string, string>();
  for (const d of done) {
    const k = last10(d.phone);
    if (k.length < 10 || !d.at) continue;
    const key = d.account + ":" + k;
    if (!closed.has(key) || d.at > closed.get(key)!) closed.set(key, d.at);
  }
  return rows.map((r) => {
    const at = closed.get(r.account + ":" + last10(r.phone));
    if (!at) return r;
    const since = Date.parse(r.lastAt) - Date.parse(at);
    const afterJob = r.lastFrom === "outbound" && AFTER_JOB.has(r.lastBy ?? "") && since < AFTER_JOB_MS;
    return !(since > 0) || afterJob ? { ...r, jobDone: true } : r;
  });
}

export const MATES = [
  { unit: "ceo", emoji: "👤", name: "Clark", role: "Owner and CEO", state: "human", label: "Owner", tone: "b", photo: CLARK_PHOTO, does: "Owns Dunzo Gutters and Santa's Lights. Sets the direction, approves anything that spends money or goes out to many people, and has the final say. The only person on this chart: everyone else is an AI agent working for him." },
  { keys: ["ag_audit", "ag_rehash"], always: true, unit: "director", agent: "maverick", emoji: "🦅", name: "Maverick", role: "Sales and Marketing Director", state: "live", does: "Heads the whole marketing and sales department across both companies. Reads the week's numbers, tells Clark what is working and what is not, and sets the plan: which campaigns to run, when to cross sell, what each writer should focus on. Writes the daily lead report every evening and the monthly review of old leads that are worth another go (Rehash). Anything that spends money or goes out to many people waits for your approval." },
  { unit: "opsdirector", emoji: "🧊", name: "Iceman", role: "Operations Director", state: "live", does: "Heads operations across both companies: everything that happens after the visit. His operations report on the Director page shows where every report card is up to, what is stuck and why (cards waiting to be checked, sizes missing for a price, links not approved, drafts not sent from Jobber), the quotes in Jobber, and what needs a manager or the team. Built from the real records, so every number is exact. Next: reminding the team himself when something sits too long. He leads Scout, Lens, Penny and Doc at Dunzo, and Twinkle, Prancer and Blitzen at Santa's Lights." },
  { unit: "dunzo", team: "Sales", agent: "gus", emoji: "🧢", name: "Gus", role: "Promo Closer", state: "live", does: "Texts the winter cleaning offer, answers questions, works objections, gets the address and email, creates the Jobber quote and sends the link. When someone wants to talk to Clark, he sends the booking link or offers Clark's open times and books the one they pick. Funny, quick and honest." },
  { keys: ["ag_photos"], unit: "dunzo", team: "Sales", emoji: "📸", name: "Flash", role: "Photos and Repairs", state: "live", does: "The Dunzo photo agent: asks new leads for photos of the house (and the address if it is missing), reminds them on days 1, 2, 4, 6, 9, 12 and 17, thanks them when the photos come in by text or through Quo, moves the lead to Photos Received and alerts the team. A lead outside the area gets a polite no that waits on your Approvals." },
  { unit: "dunzo", team: "Sales", emoji: "🤝", name: "Relay", role: "Hand off to the team", state: "live", does: "Passes anything it should not decide to a person, with an alert: windows pricing, angry customers, out of area, Lights interest." },
  { keys: ["ag_followup", "ag_approved", "ag_details"], unit: "dunzo", team: "Sales", agent: "dash", emoji: "🏃", name: "Dash", role: "Quote Chaser", state: "live", does: "Follows up with people who have gone quiet: one nudge to anyone who never answered the offer, and up to two to anyone sitting on a quote. Also checks a new Jobber quote arrived and nudges while it stays open, thanks customers when they approve a quote, and texts the quote details to a brand new lead. Every message is fresh and adds something new, and he stops the moment they reply, approve, or say no." },
  { unit: "dunzo", team: "Sales", emoji: "🏔️", name: "Summit", role: "Big job booker", state: "planned", does: "Qualifies large jobs and gives Clark a short briefing note before he meets them. Booking the time with Clark is already live with Cal." },
  { unit: "dunzo", team: "Marketing", agent: "scoop", kind: "newsletter", emoji: "📰", name: "Scoop", role: "Weekly newsletter", state: "live", does: "Writes the weekly Dunzo Gutters newsletter in this app. It reads the last issues that went out so it carries on in the same voice, picks real job photos from CompanyCam, and saves the finished issue into GoHighLevel as an email template. You schedule it there. The app never sends it." },
  { unit: "dunzo", team: "Marketing", agent: "chirp", kind: "social", emoji: "🐦", name: "Chirp", role: "Social posts", state: "live", does: "Writes the week's Facebook and Instagram posts for Dunzo, with photo ideas and local hashtags. Drafts only." },
  { unit: "dunzo", team: "Marketing", emoji: "☀️", name: "Sunny", role: "Aftercare and rebooking", state: "live", keys: ["ag_clean", "ag_upgrade"], does: "After the job, for Dunzo: one reminder when a customer is due for their six month clean and has nothing booked, and 60 days after a report card quote, one text about the upgrades they left out, naming what the crew saw. Never a second one. The review request and referral ask are still planned." },
  { unit: "dunzo", team: "Marketing", emoji: "⛈️", name: "Stormy", role: "Seasonal campaigns", state: "planned", does: "Storm season, leaf drop and spring campaigns to past customers and old leads." },
  { unit: "dunzo", team: "Marketing", emoji: "🔦", name: "Beacon", role: "Ads", state: "planned", does: "Google and Facebook ad ideas and copy for Dunzo, judged on sold jobs, not clicks." },
  { unit: "dunzo", team: "Marketing", agent: "quill", kind: "blog", emoji: "✍️", name: "Quill", role: "SEO", state: "live", does: "Live, run by your own Claude and its SEO team: it looks after the Dunzo Gutters website and its search results, and writes and publishes the blogs. That work happens in your Claude, not in this app, so there is nothing to set up here." },
  { unit: "dunzo", team: "Marketing", agent: "pin", kind: "gmb", emoji: "📍", name: "Pin", role: "Google Business posts", state: "live", does: "Writes the week's Google Business Profile posts for Dunzo: short, local, with a photo idea and a button. Drafts only." },
  { unit: "dunzo", team: "Marketing", emoji: "📷", name: "Shutter", role: "Gallery and content", state: "planned", does: "Turns finished gutter jobs into before and after galleries, photos and video ideas." },
  { unit: "dunzo", team: "Operations", emoji: "🔍", name: "Scout", role: "Report card reader", state: "live", does: "Reads the paper Gutter Health Report Card the crew photographs into CompanyCam: the grades, the ticks and the tech's handwriting. Pairs the front and back by when they were taken and flags anything unclear or a grade that disagrees with what was recommended, for a person to check. Open Job reports to use it." },
  { unit: "dunzo", team: "Operations", emoji: "🖼️", name: "Lens", role: "Photo picker", state: "live", does: "Looks at the CompanyCam photos from the visit and picks the clearest shot of each problem, plus before and after shots, with a caption a kid could read. Anything the company does not fix, like missing roof shingles, becomes a note for the team and stays out of the customer report." },
  { unit: "dunzo", team: "Operations", emoji: "🧮", name: "Penny", role: "Estimator", state: "live", does: "Prices each report card from the Dunzo price book: minimums, guards with cleaning included, free filters, roof moss by walkability, the maintenance plan and complex access. Uses the price book only, never guesses a price, and says what she still needs and what needs a manager. Makes the draft quote in Jobber, never sends it." },
  { unit: "dunzo", team: "Operations", emoji: "🩺", name: "Doc", role: "Dunzo Health Report Card", state: "live", does: "Turns a checked report card into the customer's Dunzo Health Report Card: colours, pictures and plain words a 9 year old understands, worst news first, with their own photos. The link only works once a person approves it." },
  { unit: "dunzo", team: "Sales", emoji: "📝", name: "Sketch", role: "Quote draft", state: "live", mode: "QUOTE_BOT", does: "Takes over any new Dunzo lead nobody has acted on within 5 minutes (web form, the team's lead form, a call or a text to the Dunzo line). Emails Kristina that it is on it, asks the customer one question at a time until the price book has what it needs (photos only for repairs, replacements, installs, guards, damage and roofs), then makes a DRAFT quote in Jobber for Clark to check and send, and emails Kristina the quote number and total. On a clean it always asks whether guards are on; with none on, a $60 downspout filter goes on for each downspout. On replacements, repairs and guards, once the photos are in it asks the crew questions too (whole house or part, where the trouble is, colour, access, anything else), one at a time, up to 8 asks. It never asks for footage: the profile, size and length are read from the photos. The quote is kept vague: no footage, sizes or counts, just the price. It never sends the quote. Open Quote draft to watch it." },
  { unit: "dunzo", team: "Operations", emoji: "🔩", name: "Rivet", role: "Material checklists", state: "live", mode: "MATERIALS", does: "Fills Clark's material form for every new Dunzo job: for installs, replacements, guards and repairs the work, gutter size, profile, colour and feet (shown as measured plus 20, the supplier adds the 20), tear off, end caps, miters, downspouts, stories, roof and fascia; for cleans, guards on, standard or thorough, downspouts and the filters to bring. Reads the line items, Clark's notes and instructions, the customer's texts and the photos, and marks anything read off a photo or estimated for Clark to check. Puts it at the end of the job's instructions in Jobber without touching Clark's words, with a link to a printable checklist card laid out like Clark's paper form (a photo of his own filled in form wins over everything), asks the customer once when guards or the downspout count are missing on a clean, and at 5pm Pacific texts Sam the job numbers with a new checklist. In preview it shows all of it on Schedule plan, Materials, and writes and sends nothing. After each job it compares its checklist with what the crew really found (final lines, invoice, Clark's form, team and CompanyCam notes), and lessons backed by 3 or more jobs go into its next reads (What the Nest has learned, on Materials)." },
  { unit: "dunzo", team: "Operations", emoji: "🗺️", name: "Atlas", role: "Dunzo scheduling", state: "live", mode: "DZ_SCHEDULE", does: "Every evening from 4:05pm Pacific (DZ_SCHED_AT) gives every approved Dunzo job a day and time by route, around Clark's own visits, within 2 weeks of approval. Today is locked; until 4:30pm the app may still move its own visits for tomorrow, and at and after 4:30pm nothing for tomorrow changes (Jobber's reminders go at 5pm). A visit the app booked for today that the crew did not finish rolls over to the next open slot, pushing later app visits on, and the same visit is moved in Jobber. Big jobs, return visits and timing notes are left for Clark. In trial it only shows the plan on Schedule plan; live books the visits in Jobber. With Dunzo booking texts on (DZ_BOOK_TEXT), the customer is told when their job is pencilled in for a day or has had to move to another day, one text with the final day once the evening run is done." },
  { unit: "dunzo", team: "Customer care", emoji: "🪁", name: "Kip", role: "Weekly check ins", state: "live", mode: "CHECKIN", does: "Keeps in touch with Dunzo customers who are waiting for their job: once a week, starting a week after they approve, anyone whose visit is more than a week away or not booked yet gets a short friendly text naming their job, saying they are on the list, that they will hear from us the day before, and that they can reply with questions. Anyone the scheduler pushes 3 or more days later hears straight away. Never a date or a price, never twice in a week, and never to someone who opted out, a promo customer, or anyone who texted with us in the last 5 days. In preview it shows who would get one and the text on Schedule plan, Check ins, and sends nothing. Santa's Lights only when Check ins for Santa's Lights is switched on." },
  { unit: "shared", emoji: "📋", name: "Chalk", role: "Morning crew sheet", state: "live", mode: "CREW_SHEET", does: "Switched off by the owner (2026-12-11): the crew have the Jobber app, so the morning crew sheet is not needed and its tab is gone from Schedule plan. When it was on, at 6:30am Pacific it put together the day's stops from Jobber, in order with notes, phones and a Google Maps route, for the Dunzo crew lead (Samuel). Team only, never customers." },
  { unit: "shared", emoji: "🚐", name: "Honk", role: "On our way texts", state: "live", mode: "OTW_MODE", does: "Switched off by the owner (2026-12-11): the crew text customers from their own phones, because they know when they are running late. It was built to tell the next customer the crew is on the way when a visit is marked done in Jobber." },
  { unit: "lights", team: "Sales", emoji: "💡", name: "Pixel", role: "Permanent lighting", state: "planned", does: "Year round permanent smart lighting: scenes, the app, pricing and booking." },
  { unit: "lights", team: "Sales", emoji: "🔴", name: "Rudolph", role: "Lights Concierge", state: "live", keys: ["ag_photos", "ag_details"], does: "Greets every new Santa's Lights lead first: asks for photos of the house (and the address if it is missing), reminds them on a set schedule, thanks them when the photos arrive, and texts the quote details to a brand new lead. A lead outside the area gets a polite no that waits on your Approvals. Guided by the nose." },
  { unit: "lights", team: "Sales", emoji: "💨", name: "Dasher", role: "Lights Quote Chaser", state: "live", keys: ["ag_followup", "ag_approved", "ag_requote", "ag_resend"], does: "Follows up on Santa's Lights quotes: checks the quote arrived, then nudges while it stays open, with a fresh message each time, and thanks customers when they approve. After each takedown he makes next season's repeat quote (same display, same price, $100 deposit) and sends it by text and email. From August 2 he resends the January quotes that are still open, with a few check ins until Thanksgiving." },
  { unit: "lights", team: "Sales", emoji: "💃", name: "Dancer", role: "Bistro, commercial and events", state: "live", keys: ["td_bistro"], does: "Bistro lighting: looks at each home's takedown photos and, where bistro lights would suit the yard, drafts a bistro lighting quote in Jobber that is held until March. HOA, commercial and event enquiries are still planned." },
  { unit: "lights", team: "Operations", emoji: "✨", name: "Prancer", role: "Takedowns and install planning", state: "live", does: "Runs the Santa's Lights takedowns every January. Plans the route for the crew (first removal at 7am, a 30 minute lunch around noon, last removal done by 4pm), books each home as a $0 Removal job in Jobber that never invoices, puts Tyler and Sergio on every visit, moves the visits when the plan changes, and closes each finished job every evening so it is archived. Keeps takedowns out of GoHighLevel and the scoreboard, and copies a customer into Dunzo when their report card is filled in at the takedown. Booking the install week is still planned." },
  { unit: "lights", team: "Operations", emoji: "🎄", name: "Tinsel", role: "Lights load and job notes", state: "live", mode: "LIGHTS_LOAD", does: "As soon as a Santa's Lights quote is approved, reads everything about the job (the option bought, the quote notes, Clark's instructions, the customer's texts, Quo calls and CompanyCam) and adds one line to the job and its visits in Jobber with the roofline footage and colour (WW warm white, CC candy cane) and the extras, in Clark's style, without touching Clark's own words. Keeps checking for changes. When the colour is not written anywhere it asks the customer once. At 5pm Pacific texts Tyler tomorrow's load: feet per colour with a little extra, wreaths and other extras, and the permanent jobs. In preview it shows all of it on Schedule plan, Lights load, and writes and sends nothing. After each install it compares its footage, colour and extras with what the crew really found (lines, invoice, team and CompanyCam notes, takedown photos in January), and lessons backed by 3 or more jobs go into its next reads (What the Nest has learned, on Lights load)." },
  { unit: "lights", team: "Operations", emoji: "🌩️", name: "Blitzen", role: "Service calls", state: "planned", does: "A light went out? Takes the call or text, tells the crew, and gets it fixed within one business day." },
  { unit: "lights", team: "Operations", emoji: "🌟", name: "Twinkle", role: "Lighting design preview", state: "live", does: "Draws the lights onto photos of the customer's home from CompanyCam, so they can see the design before they say yes. A person checks and approves it before the customer can see it. Open Job reports and choose Lighting design preview." },
  { unit: "lights", team: "Marketing", agent: "comet", kind: "newsletter", emoji: "☄️", name: "Comet", role: "Weekly newsletter", state: "live", does: "Writes the weekly Santa's Lights newsletter in this app. It reads the last issues that went out so it carries on in the same voice, picks real job photos from CompanyCam, and saves the finished issue into GoHighLevel as an email template. You schedule it there. The app never sends it." },
  { unit: "lights", team: "Marketing", agent: "vixen", kind: "social", emoji: "🦊", name: "Vixen", role: "Social posts", state: "live", does: "Writes the week's Facebook and Instagram posts for Santa's Lights, with photo ideas and hashtags. Drafts only." },
  { unit: "lights", team: "Marketing", emoji: "💘", name: "Cupid", role: "Reviews and referrals", state: "planned", does: "Asks happy customers for reviews and referrals." },
  { unit: "lights", team: "Marketing", emoji: "❄️", name: "Frosty", role: "Seasonal campaigns", state: "planned", does: "Early bird and last chance Christmas campaigns, plus holiday scenes through the year." },
  { unit: "lights", team: "Marketing", emoji: "⚡", name: "Donner", role: "Ads", state: "planned", does: "Google and Facebook ad ideas and copy for Santa's Lights, judged on sold jobs, not clicks." },
  { unit: "lights", team: "Marketing", agent: "holly", kind: "blog", emoji: "🌿", name: "Holly", role: "SEO", state: "live", does: "Live, run by your own Claude and its SEO team: it looks after the Santa's Lights website and its search results, and writes and publishes the blogs. That work happens in your Claude, not in this app, so there is nothing to set up here." },
  { unit: "lights", team: "Marketing", agent: "north", kind: "gmb", emoji: "⭐", name: "North", role: "Google Business posts", state: "live", does: "Writes the week's Google Business Profile posts for Santa's Lights. Drafts only." },
  { unit: "lights", team: "Marketing", emoji: "📷", name: "Snap", role: "Gallery and content", state: "planned", does: "Turns finished lighting jobs into gallery entries, photos and video ideas." },
  { unit: "shared", emoji: "🎧", name: "Viper", role: "Sales Manager: call grades", state: "live", does: "Listens to every phone call in Quo, in and out, for both companies. Marks each sales call against the Service Discovery Playbook: what was expected, what happened and how it ended, with a grade, the one thing done well and the one thing to fix. Tracks calls nobody picked up until someone rings back. Only reads: never calls or texts anyone. Open Call grades to see the day." },
  { unit: "shared", emoji: "🎓", name: "Mentor", role: "Teaches every agent", state: "live", does: "Reads real conversations, compares what won with what lost, and suggests specific changes for you to approve in the studio. Has had a head start from your GHL history. Open Gus and choose the Mentor tab to use him." },
  { unit: "shared", emoji: "🐘", name: "Memo", role: "Customer memory", state: "live", does: "One record of every customer across both companies: history, notes, quotes, what they were offered. Never forgets. Keeps GoHighLevel, Jobber and Quo in step through the live flows that replaced the Zaps: new leads, quotes sent and approved, jobs, lost leads, contact changes, and every call and text noted on the customer." },
  { unit: "shared", emoji: "🛡️", name: "Sheriff", role: "Compliance", state: "live", does: "Opt outs, send hours, no double texting, quiet hours and alerts. Applies to everything every agent does, and nobody can talk it out of it." },
  { unit: "shared", emoji: "📅", name: "Cal", role: "Clark's calendar", state: "live", keys: ["ag_rebook", "booking_made", "booking_off", "ag_followup", "ag_photos", "bot"], does: "Books time with Clark for both companies. When anyone asks to talk to Clark, for a consult or for a walkthrough, Gus and Echo send that company's booking link (Dunzo: a 30 minute video consult, Santa's Lights: a 15 minute video walkthrough), offer Clark's real open times from GoHighLevel, and book the one the customer picks after checking it is still free. GoHighLevel sends the confirmation. Watches both calendars: a new booking moves the lead to Appointment Set and is noted in Jobber, and a cancel or no show gets one text with the link to pick a new time. Booking the job itself in Jobber is still planned." },
  { unit: "shared", emoji: "💬", name: "Echo", role: "Answers every message", state: "live", keys: ["ag_followup", "ag_photos"], does: "Every customer who writes in gets an answer within 5 minutes when nobody on the team has replied: leads, open quotes, booked and past customers, in both companies (promo customers are Gus's). Reads the whole conversation and the team's notes first, answers what they actually asked, and tells the team straight away. A bare ok or thanks, opt outs, do not contact notes and the team's own numbers get no reply, and after the evening cut off it answers at 8am." },
  { unit: "shared", emoji: "📊", name: "Tally", role: "Reporting", state: "live", does: "The numbers on the Overview and the scoreboards, and the directors' reports on the Director page. Takedown removal jobs are left out, so they never count as sales or installs." },
  { unit: "shared", emoji: "📚", name: "Sage", role: "Knowledge base", state: "live", does: "Everything from both websites that the agents are allowed to say, including approved prices and page links." },
];

const SAFETY_RULES = [
  "A STOP, unsubscribe or take me off is always obeyed first, and it applies to both companies.",
  "Texts only go out between your set hours (8am to 8pm Pacific by default).",
  "The agent can only state prices that are in its knowledge. Anything else is blocked and rewritten.",
  "It can only share links from the approved list of pages. Any other link is blocked.",
  "It never promises a specific day or time for the work.",
  "It never denies being automated if someone sincerely asks, and it never claims to be Clark.",
  "Anyone sensitive, upset or asking for a person is handed to the team.",
  "Notes and alerts for the team are never sent to customers.",
  "The house voice: every agent talks like a mate, names what the customer shared, takes their side, and offers a phone call to anyone who finds texting or apps hard.",
];

/** The account of the latest of our own texts for this contact, or null. */
async function lastAccount(env: Env, contactId: string): Promise<Account | null> {
  const r = await sb<{ account: Account | null }[]>(env, "GET", `messages?contact_id=eq.${encodeURIComponent(contactId)}&account=not.is.null&order=created_at.desc&limit=1&select=account`).catch(() => []);
  return r[0]?.account ?? null;
}

/**
 * Which company's GoHighLevel a contact lives in: the conversation row's account, else our texts' account, else
 * whichever of Dunzo and Santa's Lights finds the contact. Returns the contact too when it was read.
 */
export async function contactAccount(env: Env, contactId: string, convAccount: Account | null, msgAccount: Account | null): Promise<{ account: Account; contact: GhlContactFull | null }> {
  const tries: Account[] = [];
  for (const a of [convAccount, msgAccount, "dunzo", "lights"] as (Account | null)[]) if ((a === "dunzo" || a === "lights") && !tries.includes(a)) tries.push(a);
  for (const a of tries) {
    try { return { account: a, contact: await getContact(credsFor(env, a), contactId) }; } catch { /* try the other company */ }
    // A known account is kept even when the read failed, so the page still shows our own texts for it.
    if (a === convAccount || a === msgAccount) return { account: a, contact: null };
  }
  return { account: tries[0], contact: null };
}

/** All the dashboard's data and actions. Returns null when the path is not a dashboard path. */
export async function handleDash(req: Request, env: Env, url: URL, rawEnv: Env = env): Promise<Response | null> {
  const p = url.pathname;
  if (!p.startsWith("/admin/dash/")) return null;
  const enc = encodeURIComponent;
  const acct = url.searchParams.get("account");
  const af = acct === "dunzo" || acct === "lights" ? "&account=eq." + acct : "";

  try {
    if (p === "/admin/dash/overview") {
      const { map, ready } = await loadSettings(env, true);
      const eff = effectiveValues(env, map);
      const dayStart = new Date(Date.now() - pacificMsSinceMidnight(new Date())).toISOString();
      const [convs, today, queue] = await Promise.all([
        sb<Conv[]>(env, "GET", "conversations?select=contact_id,account,status,facts,updated_at&order=updated_at.desc&limit=500" + af),
        sb<{ direction: string; status: string; campaign: string }[]>(env, "GET", `messages?or=(created_at.gte.${dayStart},sent_at.gte.${dayStart})&status=neq.archived&select=direction,status,campaign&limit=2000${af}`),
        sbAll<{ status: string; account: string; segment: string | null; contact_id: string }>(env, `messages?campaign=eq.${enc(eff.BATCH_CAMPAIGN)}&select=status,account,segment,contact_id&order=id.asc${af}`),
      ]);
      const stops = new Set((await sbAll<{ contact_id: string }>(env, "optouts?select=contact_id&order=contact_id.asc").catch(() => [])).map((o) => o.contact_id));
      const talked = new Set(convs.map((c) => c.contact_id));
      const byStatus: Record<string, number> = {};
      for (const c of convs) byStatus[c.status] = (byStatus[c.status] ?? 0) + 1;
      const q: Record<string, number> = {};
      for (const m of queue) q[m.status] = (q[m.status] ?? 0) + 1;
      const quotes = convs.filter((c) => c.facts?.quoteId).length;
      const approved = convs.filter((c) => c.facts?.approvedAt).length;
      return json({
        settingsReady: ready,
        settings: eff,
        today: {
          textsSent: today.filter((m) => m.direction === "outbound" && m.status === "sent").length,
          replies: today.filter((m) => m.direction === "inbound").length,
          promoSent: today.filter((m) => m.campaign === eff.BATCH_CAMPAIGN && m.status === "sent").length,
        },
        conversations: { total: convs.length, active: byStatus.active ?? 0, withTeam: byStatus.handed_off ?? 0, closed: byStatus.closed ?? 0, quotes, approved },
        sources: promoSources(queue, talked, stops),
        queue: { waiting: q.pending_approval ?? 0, approved: q.approved ?? 0, sent: q.sent ?? 0, held: q.held ?? 0, failed: q.failed ?? 0, skipped: q.skipped ?? 0 },
      });
    }

    if (p === "/admin/dash/inbox") {
      const [convs, msgs, agentMsgs] = await Promise.all([
        sb<Conv[]>(env, "GET", "conversations?select=contact_id,account,status,facts,updated_at&order=updated_at.desc&limit=300" + af),
        sb<Msg[]>(env, "GET", "messages?status=in.(sent,received,queued_hours)&direction=in.(inbound,outbound)&order=created_at.desc&limit=900&select=contact_id,direction,status,campaign,body,created_at,sent_at,contact_name,account,segment,phone_e164" + af),
        // Everyone the other agents have texted or queued a text for. The latest 900 rows, so the list stays one read.
        sb<Msg[]>(env, "GET", `messages?campaign=in.(${AGENT_CAMPAIGNS.join(",")})&status=in.(pending_approval,approved,sending,sent,received,queued_hours,failed)&direction=in.(inbound,outbound)&order=created_at.desc&limit=900&select=contact_id,direction,status,campaign,body,created_at,sent_at,contact_name,account,segment,phone_e164${af}`).catch(() => [] as Msg[]),
      ]);
      const opted = new Set((await sbAll<{ contact_id: string }>(env, "optouts?select=contact_id&order=contact_id.asc").catch(() => [])).map((o) => o.contact_id));
      // Jobs closed in Jobber in the last 6 months, as the flow watcher saw them (it reads Jobber whether or not the flow is live).
      const since = new Date(Date.now() - 183 * 86_400_000).toISOString();
      const done = await sbAll<{ account: string; phone: string | null; at: string | null }>(env, `flow_runs?flow=eq.job_completed&created_at=gte.${since}&select=account,phone:plan->data->person->>phone,at:plan->data->>completedAt&order=id.asc`).catch(() => []);
      return json({ rows: markJobDone(buildInbox(convs, msgs, agentMsgs), done).map((r) => ({ ...r, optedOut: opted.has(r.contactId) })) });
    }

    // Read only: who sent each recent outbound message in GoHighLevel (time, source, user), and our own rows, to trace a double reply.
    // Read only: would the photo agent treat this contact as a lead? What they wrote, and the model's answer.
    if (p === "/admin/dash/asked-check") {
      const A = await import("./agentlive");
      const account = url.searchParams.get("account") === "dunzo" ? "dunzo" : "lights";
      const th = await A.thread(credsFor(env, account), url.searchParams.get("contactId") ?? "");
      return json({ wrote: A.theirWords(th), answer: await A.askedForWork(env, account, th) });
    }
    if (p === "/admin/dash/sender-trace") {
      const id = (url.searchParams.get("contactId") ?? "").slice(0, 40);
      const acct = (url.searchParams.get("account") === "lights" ? "lights" : "dunzo") as Account;
      if (!id) return json({ error: "contactId needed" }, 400);
      const A = await import("./agentlive");
      const c = credsFor(env, acct);
      const th = await A.thread(c, id, { limit: 30 });
      const users = await ghlRaw<{ users?: { id: string; name?: string; firstName?: string }[] }>(c, "GET", `/users/?locationId=${c.locationId}`).then((u) => Object.fromEntries((u.users ?? []).map((x) => [x.id, x.name || x.firstName || x.id]))).catch(() => ({} as Record<string, string>));
      const ours = await sb<{ direction: string; status: string; campaign: string; segment: string | null; created_at: string; sent_at: string | null; body: string }[]>(env, "GET", `messages?contact_id=eq.${enc(id)}&order=created_at.desc&limit=12&select=direction,status,campaign,segment,created_at,sent_at,body`);
      return json({
        ghl: th.slice(-10).map((m) => ({ at: m.dateAdded, dir: m.direction, type: m.messageType, source: m.source ?? null, user: m.userId ? (users[m.userId] ?? m.userId) : null, text: (m.body ?? "").slice(0, 70) })),
        ours: ours.map((o) => ({ ...o, body: o.body.slice(0, 70) })),
      });
    }
    if (p === "/admin/dash/conversation") {
      const id = url.searchParams.get("contactId") ?? "";
      if (!id) return json({ error: "contactId needed" }, 400);
      const [msgs, [conv]] = await Promise.all([
        sb<OurMsg[]>(env, "GET", `messages?contact_id=eq.${enc(id)}&status=in.(sent,received,sending,approved,queued_hours,pending_approval,failed)&order=created_at.desc&limit=300&select=contact_id,direction,status,campaign,body,created_at,sent_at,segment,account`),
        sb<Conv[]>(env, "GET", `conversations?contact_id=eq.${enc(id)}&select=contact_id,account,status,facts,updated_at&limit=1`),
      ]);
      msgs.reverse();
      const found = await contactAccount(env, id, conv?.account ?? null, msgs.find((m) => m.account)?.account ?? null);
      const account: Account = found.account;
      let contact: Record<string, unknown> = {};
      const c = found.contact;
      if (c) contact = { name: [c.firstName, c.lastName].filter(Boolean).join(" "), phone: c.phone, email: c.email, tags: c.tags ?? [], dnd: isSmsDnd(c), owner: c.assignedTo ?? null };
      // The whole conversation from GoHighLevel (up to 300 messages), with our own texts it does not have yet.
      let messages = ourThread(msgs), note: string | null = null;
      try {
        if (!found.contact) throw new Error("contact not found");
        const th = await thread(credsFor(env, account), id, { limit: 100, pages: 3 });
        messages = mergeThread(th, msgs);
      } catch {
        note = "GoHighLevel could not be read just now, so this shows only the texts the app sent and stored.";
      }
      const f = conv?.facts ?? {};
      return json({
        account, status: conv?.status ?? "none", stage: conv ? stageOf(conv) : agentStage([...msgs].reverse().find((m) => m.direction === "outbound" && AGENT_CAMPAIGNS.includes(m.campaign))) , contact, messages, note,
        known: { homeSize: f.stories ? f.stories + " story" : null, address: f.address ? [f.address.street1, f.address.city].filter(Boolean).join(", ") : null, email: f.email ?? null, quoteNumber: f.quoteNumber ?? null },
        background: f.profile ?? null,
      });
    }

    if (p === "/admin/dash/contact-action" && req.method === "POST") {
      const b = (await req.json()) as { contactId?: string; action?: string };
      if (!b.contactId) return json({ error: "contactId needed" }, 400);
      const [conv] = await sb<Conv[]>(env, "GET", `conversations?contact_id=eq.${enc(b.contactId)}&select=contact_id,account,status,facts,updated_at&limit=1`);
      const { account } = await contactAccount(env, b.contactId, conv?.account ?? null, await lastAccount(env, b.contactId));
      const creds = credsFor(env, account);
      const setStatus = (status: string) => sb(env, "PATCH", `conversations?contact_id=eq.${enc(b.contactId!)}`, { status, updated_at: new Date().toISOString() }, "return=minimal");
      if (b.action === "pause") { await addTags(creds, b.contactId, ["bot-paused"]); return json({ ok: true }); }
      if (b.action === "resume") { await removeTags(creds, b.contactId, ["bot-paused", "bot-needs-human"]).catch(() => undefined); if (conv) await setStatus("active"); return json({ ok: true }); }
      if (b.action === "handled") {
        if (!conv) return json({ error: "Only Gus's promo conversations can be marked handled. Reply or pause the bots instead." }, 400);
        await setStatus("closed"); return json({ ok: true });
      }
      return json({ error: "unknown action" }, 400);
    }

    if (p === "/admin/dash/send" && req.method === "POST") {
      const b = (await req.json()) as { contactId?: string; message?: string; keepBot?: boolean };
      const message = (b.message ?? "").trim();
      if (!b.contactId || !message || message.length > 600) return json({ error: "A contact and a message under 600 characters are needed" }, 400);
      const [conv] = await sb<Conv[]>(env, "GET", `conversations?contact_id=eq.${enc(b.contactId)}&select=contact_id,account,status,facts,updated_at&limit=1`);
      const found = await contactAccount(env, b.contactId, conv?.account ?? null, await lastAccount(env, b.contactId));
      const account: Account = found.account;
      const creds = credsFor(env, account);
      const c = found.contact ?? (await getContact(creds, b.contactId));
      if (isSmsDnd(c)) return json({ error: "That customer opted out of texts. Not sending." }, 409);
      const out = await sb<{ contact_id: string }[]>(env, "GET", `optouts?contact_id=eq.${enc(b.contactId)}&select=contact_id&limit=1`).catch(() => null);
      // STOP comes first: if the opt out list cannot be read, nothing is sent.
      if (!out) return json({ error: "Could not check the opt out list. Not sending, try again in a minute." }, 503);
      if (out.length) return json({ error: "That customer opted out of texts. Not sending." }, 409);
      await sendSms(creds, b.contactId, message);
      await sb(env, "POST", "messages", { account, contact_id: b.contactId, direction: "outbound", body: message, status: "sent", campaign: b.keepBot ? "bot" : "human", sent_at: new Date().toISOString() }, "return=minimal");
      // A nudge sent on the bot's behalf: the bot keeps the conversation, so it answers their reply.
      if (b.keepBot) return json({ ok: true, botKeepsIt: true });
      // A person has joined in: the bot stays quiet on this customer until someone resumes it.
      await addTags(creds, b.contactId, ["bot-paused"]).catch(() => undefined);
      if (conv) await sb(env, "PATCH", `conversations?contact_id=eq.${enc(b.contactId)}`, { status: "handed_off", updated_at: new Date().toISOString() }, "return=minimal");
      return json({ ok: true });
    }

    if (p === "/admin/dash/settings") {
      if (req.method === "POST") {
        const b = (await req.json()) as { key?: string; value?: string };
        const bad = validSetting(b.key ?? "", String(b.value ?? ""));
        if (bad) return json({ error: bad }, 400);
        const { ready, error } = await loadSettings(env, true);
        if (!ready) return json({ error: "Settings could not be saved: " + (error ?? "table not found") }, 409);
        await saveSetting(env, b.key!, String(b.value));
      }
      const { map, ready, error } = await loadSettings(env, true);
      return json({ ready, error, defs: SETTINGS, values: effectiveValues(env, map) });
    }

    if (p === "/admin/dash/ai-key") {
      const { loadSettings: ls, aiKeyStatus, aiKeyLooksRight, encryptSecret, AI_KEY_ROW } = await import("./settings");
      if (req.method === "POST") {
        const value = String(((await req.json()) as { value?: string }).value ?? "").trim();
        const { ready, error } = await ls(env, true);
        if (!ready) return json({ error: "The key could not be saved: " + (error ?? "settings table not found") }, 409);
        if (value !== "") {
          if (!aiKeyLooksRight(value)) return json({ error: "That does not look like a Claude API key. It should start with sk-ant-" }, 400);
          // Prove the key works before saving it, so a typo can never take the agents down.
          const test = await fetch("https://api.anthropic.com/v1/models?limit=1", { headers: { "x-api-key": value, "anthropic-version": "2023-06-01" } }).catch(() => null);
          if (!test) return json({ error: "Could not reach Claude to check the key. Try again." }, 502);
          if (test.status === 401 || test.status === 403) return json({ error: "Claude did not accept that key. Check it was copied in full and is still active." }, 400);
          if (!test.ok) return json({ error: "Claude answered with an error (" + test.status + ") while checking the key. Nothing was changed." }, 502);
        }
        await saveSetting(env, AI_KEY_ROW, value === "" ? "" : await encryptSecret(rawEnv, value));
      }
      const { map } = await ls(env, true);
      return json(await aiKeyStatus(rawEnv, map));
    }

    if (p === "/admin/dash/connections" || p === "/admin/dash/connection") {
      const S = await import("./settings");
      const raw = rawEnv as unknown as Record<string, string | undefined>;
      if (p === "/admin/dash/connection" && req.method === "POST") {
        const b = (await req.json()) as { id?: string; values?: Record<string, string>; remove?: boolean };
        const c = S.CONNECTORS.find((x) => x.id === b.id);
        if (!c) return json({ error: "Unknown connection" }, 400);
        const { ready, error, map } = await S.loadSettings(env, true);
        if (!ready) return json({ error: "Could not be saved: " + (error ?? "settings table not found") }, 409);
        if (b.remove) {
          for (const f of c.fields) await saveSetting(env, "SECRET_" + f.env, "");
        } else {
          const given: Record<string, string> = {};
          for (const f of c.fields) { const v = String(b.values?.[f.env] ?? "").trim(); if (v) given[f.env] = v; }
          if (!Object.keys(given).length) return json({ error: "Nothing to save. Paste a value first." }, 400);
          // What the connection would use after this save: new values over the current ones.
          const next: Record<string, string> = {};
          for (const f of c.fields) next[f.env] = given[f.env] ?? (await S.savedSecret(rawEnv, map, "SECRET_" + f.env)) ?? raw[f.env] ?? "";
          const missing = c.fields.filter((f) => !next[f.env]).map((f) => f.label);
          if (missing.length) return json({ error: "Also needed: " + missing.join(", ") }, 400);
          if (Object.values(given).some((v) => v.length > 400 || /\s/.test(v))) return json({ error: "That does not look right. Check it was copied without spaces." }, 400);
          // Prove it works before saving, so a typo can never take a live system down.
          let problem: string | null = null;
          try {
            if (c.id === "claude") {
              if (!S.aiKeyLooksRight(next.ANTHROPIC_API_KEY)) problem = "That does not look like a Claude API key. It should start with sk-ant-";
              else { const t = await fetch("https://api.anthropic.com/v1/models?limit=1", { headers: { "x-api-key": next.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" } }); if (!t.ok) problem = t.status === 401 || t.status === 403 ? "Claude did not accept that key." : "Claude answered with an error (" + t.status + ")."; }
            } else if (c.id === "quo") {
              const t = await (await import("./quo")).quoCheckKey(next.QUO_API_KEY);
              if (!t.ok) problem = t.status === 401 || t.status === 403 ? "Quo did not accept that key." : "Could not check the key with Quo (" + (t.status || "no answer") + ").";
            } else if (c.id === "companycam") {
              const t = await (await import("./companycam")).ccCheckToken(next.COMPANYCAM_TOKEN);
              if (!t.ok) problem = t.status === 401 || t.status === 403 ? "CompanyCam did not accept that token." : "Could not check the token with CompanyCam (" + (t.status || "no answer") + ").";
            } else if (c.id === "ghl-dunzo" || c.id === "ghl-lights") {
              const acct = c.id === "ghl-dunzo" ? "dunzo" : "lights";
              const up = acct.toUpperCase();
              await getPipelines({ account: acct, token: next["GHL_TOKEN_" + up], locationId: next["GHL_LOCATION_" + up] });
            }
          } catch (e) { problem = c.name + " did not accept those details: " + (e as Error).message.slice(0, 140); }
          if (problem) return json({ error: problem + " Nothing was changed." }, 400);
          for (const [k, v] of Object.entries(given)) await saveSetting(env, "SECRET_" + k, await S.encryptSecret(rawEnv, v));
        }
      }
      const { map } = await S.loadSettings(env, true);
      const list = await Promise.all(S.CONNECTORS.map(async (c) => ({ id: c.id, title: c.title, name: c.name, need: c.need, help: c.help, fields: await S.connectionFields(rawEnv, map, c) })));
      return json({ connections: list });
    }

    // ---------- The library: what every agent learns from real conversations ----------
    if (p.startsWith("/admin/dash/library")) {
      const L = await import("./library");
      const b = req.method === "POST" ? ((await req.json().catch(() => ({}))) as { fresh?: boolean; company?: string; on?: boolean; voice?: string }) : {};
      const co = b.company === "lights" ? "lights" : "dunzo";
      try {
        if (p === "/admin/dash/library-start" && req.method === "POST") await L.libraryStart(env, b.fresh !== false);
        if (p === "/admin/dash/library-step" && req.method === "POST") return json(await L.libraryStep(env));
        if (p === "/admin/dash/library-build" && req.method === "POST") await L.libraryBuild(env, co);
        if (p === "/admin/dash/library-publish" && req.method === "POST") await L.libraryPublish(env, co, b.on !== false, b.voice);
        const { quoKey } = await import("./quo");
        return json({ connected: !!quoKey(env), ...(await L.libraryStatus(env)) });
      } catch (e) { return json({ error: errorText(e, 500) }, 502); }
    }

    // ---------- Call grades: Quo calls marked against the sales playbook ----------
    // The scoreboard inside the app: its page, and its own read of Jobber (a dry run unless write=1).
    if (p.startsWith("/admin/dash/sbd")) {
      try {
        if (p.startsWith("/admin/dash/sbd/")) {
          const [group, name] = p.slice("/admin/dash/sbd/".length).split("/");
          const h = await (await import("./sbd/api")).sbdHandler(group ?? "", name ?? "");
          return h ? json(await h((await import("./sbd/data")).forUnit(env, url.searchParams.get("unit")), req, url)) : json({ error: "not found" }, 404);
        }
        if (p === "/admin/dash/sbd") return json(await (await import("./sbd/board")).board((await import("./sbd/data")).forUnit(env, url.searchParams.get("unit"))));
        // Read only: one client's jobs as Jobber has them right now, for checking a number that differs from the old scoreboard.
        if (p === "/admin/dash/sbd-look") {
          const { sbdGql } = await import("./sbd/run");
          const out: unknown[] = [];
          for (const id of (url.searchParams.get("clients") ?? "").split(",").filter(Boolean).slice(0, 12)) {
            const r = await sbdGql(env)(`query($id:EncodedId!){ client(id:$id){ name jobs(first:20){ nodes{ jobNumber jobStatus jobType startAt endAt completedAt total } } } }`, { id });
            out.push(r.errors ? { id, errors: r.errors } : (r.data as { client: unknown }).client);
          }
          return json(out);
        }
        if (p === "/admin/dash/sbd-sync") {
          const q = url.searchParams;
          return json(await (await import("./sbd/run")).sbdSync(env, { since: q.get("since") ?? undefined, until: q.get("until") ?? undefined, types: (q.get("types")?.split(",").filter(Boolean) as never) ?? undefined, write: q.get("write") === "1", maxPages: q.get("pages") ? Number(q.get("pages")) : undefined, byUpdated: q.get("by") === "updated", skipCancelledJobs: q.get("nocancelled") === "1", account: q.get("account") === "dunzo" ? "dunzo" : "lights" }));
        }
      } catch (e) { return json({ error: errorText(e, 500) }, 500); }
    }
    if (p === "/admin/dash/mkplan" && req.method === "GET") return json((await (await import("./mkplan")).mkGet(env)) ?? { year: 2027, promos: [], pillars: [], rhythm: [], months: [], posts: [] });
    if (p === "/admin/dash/mkplan" && req.method === "POST") { const b = (await req.json()) as { plan: Record<string, unknown> }; return json(await (await import("./mkplan")).mkSave(env, b.plan ?? {})); }
    if (p === "/admin/dash/mkplan/write" && req.method === "POST") {
      const b = (await req.json()) as { co?: string; week?: string; n?: number; note?: string };
      const week = /^\d{4}-\d{2}-\d{2}$/.test(b.week ?? "") ? b.week! : new Date().toISOString().slice(0, 10);
      return json(await (await import("./mkplan")).mkWritePosts(env, b.co === "lights" ? "lights" : "dunzo", week, Math.min(8, Math.max(1, b.n ?? 5)), String(b.note ?? "").slice(0, 500)));
    }
    if (p === "/admin/dash/tdplan") {
      const [row] = await sb<{ body: unknown }[]>(env, "GET", "library?kind=eq.tdplan&company=eq.lights&select=body&order=id.desc&limit=1");
      return json(row?.body ?? { days: [] });
    }
    if (p === "/admin/dash/routes") {
      try { return json(await (await import("./routeplan")).routePlanCached(env, url.searchParams.get("co") === "lights" ? "lights" : "dunzo", url.searchParams.get("fresh") === "1")); }
      catch (e) { return json({ error: errorText(e) }, 500); }
    }
    // Dunzo Quote draft: its leads (GET), and one find plus one step in preview now, whatever the mode (POST, reads only).
    if (p === "/admin/dash/quotebot") {
      const Q = await import("./quotebot");
      try { return json({ mode: Q.qbMode(env), leads: await Q.qbLeads(env, 40) }); }
      catch (e) { return json({ error: errorText(e) }, 500); }
    }
    if (p === "/admin/dash/quotebot-run" && req.method === "POST") {
      const Q = await import("./quotebot");
      try { return json({ ran: await Q.qbTick(env, Date.now(), { mode: "preview", force: true }) }); }
      catch (e) { return json({ error: errorText(e) }, 500); }
    }
    // On our way texts: today's log (what went, or would have gone in preview).
    if (p === "/admin/dash/otw") {
      const O = await import("./otw");
      try { const log = await O.otwLog(env); const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date()); return json({ mode: O.otwMode(env), log: log?.date === today ? log : { date: today, entries: [] } }); }
      catch (e) { return json({ error: errorText(e) }, 500); }
    }
    // The morning crew sheet: built from Jobber now for today or tomorrow (reads only), and what went this morning.
    if (p === "/admin/dash/crewsheet") {
      const C = await import("./crewsheet");
      try {
        const a = url.searchParams.get("co") === "lights" ? "lights" : "dunzo";
        const today = C.pDate(new Date());
        const date = url.searchParams.get("day") === "tomorrow" ? new Date(Date.parse(today + "T12:00:00Z") + 86_400_000).toISOString().slice(0, 10) : today;
        const [sheet, log] = await Promise.all([C.readSheet(env, a, date), C.lastLog(env)]);
        return json({ sheet, mode: C.sheetMode(env), at: C.clock(C.sheetAt(env)), sent: log?.date === today ? log.done[a] ?? null : null });
      } catch (e) { return json({ error: errorText(e) }, 500); }
    }
    // Dunzo material checklists (Rivet): each job's checklist as it would go into Jobber, and the text to Sam.
    if (p === "/admin/dash/materials") {
      // The day by day board (src/loadboard.ts): jobs with a visit today or later, by day. fresh=1 reads Jobber's visits again.
      const B = await import("./loadboard");
      try { return json(await B.matBoardPage(env, Date.now(), url.searchParams.get("fresh") === "1")); } catch (e) { return json({ error: errorText(e) }, 500); }
    }
    // Read only: does Quo narrow /calls to one customer? Counts only, no call content.
    if (p === "/admin/dash/quo-filter-check") {
      const Q = await import("./quo");
      const phone = (url.searchParams.get("phone") ?? "").replace(/[^\d+]/g, "").slice(0, 16);
      const ten = phone.replace(/\D/g, "").slice(-10);
      const count = async (path: string, params: Record<string, string | number>) => {
        try { const r = await Q.quoGet<{ data: Record<string, unknown>[] }>(env, path, { ...params, limit: 50 }, undefined, 0); const d = r.data ?? []; return { n: d.length, theirs: d.filter((c) => JSON.stringify([c.participants, c.from, c.to]).replace(/\D/g, "").includes(ten)).length }; }
        catch (e) { return { error: String((e as Error).message).slice(0, 200) }; }
      };
      const line = Q.QUO_LINE_ID.dunzo;
      return json({
        calls: await count("/calls", { participant: phone }),
        msgFrom: await count("/messages", { phoneNumberId: line, from: phone }),
        msgTo: await count("/messages", { phoneNumberId: line, to: phone }),
        msgParticipant: await count("/messages", { participant: phone }),
        msgLineParticipant: await count("/messages", { phoneNumberId: line, participant: phone }),
        msgLineParticipants: await count("/messages", { phoneNumberId: line, participants: phone }),
        ...(await (async () => {
          try {
            const cv = await Q.quoGet<{ data: { id: string; phoneNumberId?: string; participants?: unknown[] }[] }>(env, "/conversations", { participant: phone, limit: 20 }, undefined, 0);
            const all = cv.data ?? [];
            const mine = all.filter((c) => JSON.stringify(c.participants ?? []).replace(/\D/g, "").includes(ten));
            const first = mine[0];
            return { convs: { n: all.length, theirs: mine.length, keys: Object.keys(all[0] ?? {}).slice(0, 20) }, convMsgs: first ? await count("/messages", { conversationId: first.id }) : null };
          } catch (e) { return { convs: { error: String((e as Error).message).slice(0, 240) } }; }
        })()),
      });
    }
    // What the Nest has learned (src/joblearn.ts): lessons from finished jobs, with their comparisons. Reads only.
    if (p === "/admin/dash/joblearn") {
      const JL = await import("./joblearn");
      try { return json(await JL.jlSummary(env, url.searchParams.get("co") === "lights" ? "lights" : "dunzo")); } catch (e) { return json({ error: errorText(e) }, 500); }
    }
    // Switches one lesson off (or on again), so a wrong lesson stops being used in new reads.
    if (p === "/admin/dash/joblearn-off" && req.method === "POST") {
      const JL = await import("./joblearn");
      const b = (await req.json().catch(() => ({}))) as { id?: string; off?: boolean };
      if (!b.id || typeof b.id !== "string") return json({ error: "id needed" }, 400);
      try { return json(await JL.setLessonOff(env, b.id.slice(0, 40), b.off !== false)); } catch (e) { return json({ error: errorText(e) }, 500); }
    }
    // Compares the next finished job now (one job, reads only), or builds the lessons again (rebuild: one model call at most).
    if (p === "/admin/dash/joblearn-run" && req.method === "POST") {
      const JL = await import("./joblearn");
      const b = (await req.json().catch(() => ({}))) as { co?: string; job?: string; rebuild?: boolean };
      try { return json({ ran: await JL.jlTick(env, Date.now(), { force: true, co: b.co === "lights" ? "lights" : b.co === "dunzo" ? "dunzo" : undefined, only: b.job ? String(b.job).slice(0, 40) : undefined, rebuild: !!b.rebuild }) }); }
      catch (e) { return json({ error: errorText(e) }, 500); }
    }
    // Similar finished jobs (src/similar.ts): one history step now for a company (fold in the records, or one page of 25
    // finished Jobber jobs). Reads only: no Jobber writes, no texts.
    if (p === "/admin/dash/similar-run" && req.method === "POST") {
      const SJ = await import("./similar");
      const b = (await req.json().catch(() => ({}))) as { co?: string };
      try { return json({ ran: await SJ.simTick(env, Date.now(), { force: b.co === "lights" ? "lights" : "dunzo" }) }); }
      catch (e) { return json({ error: errorText(e) }, 500); }
    }
    if (p === "/admin/dash/materials-run" && req.method === "POST") {
      const M = await import("./materials");
      try { const b = (await req.json().catch(() => ({}))) as { job?: string }; return json({ ran: await M.matTick(env, Date.now(), { force: true, only: b.job ? String(b.job).slice(0, 40) : undefined }) }); }
      catch (e) { return json({ error: errorText(e) }, 500); }
    }
    // Santa's Lights load (Tinsel): every install job with its footage, colour and extras, and tomorrow's text to Tyler.
    // run: one batch now, always in preview (writes nothing to Jobber, asks and texts nobody).
    if (p === "/admin/dash/lightsload") {
      const B = await import("./loadboard");
      try { return json(await B.llBoardPage(env, Date.now(), url.searchParams.get("fresh") === "1")); } catch (e) { return json({ error: errorText(e) }, 500); }
    }
    if (p === "/admin/dash/lightsload-run" && req.method === "POST") {
      const L = await import("./lightsload");
      try { const b = (await req.json().catch(() => ({}))) as { job?: string }; return json({ ran: await L.llTick(env, Date.now(), { force: true, only: b.job ? String(b.job).slice(0, 40) : undefined }) }); }
      catch (e) { return json({ error: errorText(e) }, 500); }
    }
    // Dunzo: the app's own schedule for approved jobs (Roheeni, 2026-12-11). GET reads the saved plan; run works it out again now (reads Jobber only).
    // Archives one empty duplicate Jobber client (owner, 2026-12-11: "go clean it out", for the empty leads beside Nadene
    // Uys and Vijay Singh). Only when it has no jobs, quotes, requests or invoices, AND another client with the same
    // phone or email has work. Archived, never deleted, so it can be brought back in Jobber. Dry run unless apply.
    if (p === "/admin/dash/jobber-dup-archive" && req.method === "POST") {
      const b = (await req.json().catch(() => ({}))) as { account?: string; clientId?: string; apply?: boolean };
      const a = b.account === "lights" ? "lights" : "dunzo";
      if (!b.clientId) return json({ error: "clientId needed" }, 400);
      type C = { id: string; name: string; isArchived: boolean; phones: { number: string }[]; emails: { address: string }[]; jobs: { totalCount: number }; quotes: { totalCount: number }; requests: { totalCount: number }; invoices: { totalCount: number } };
      const bits = "id name isArchived phones { number } emails { address } jobs { totalCount } quotes { totalCount } requests { totalCount } invoices { totalCount }";
      const c = (await gql<{ client: C | null }>(env, a, `query($id: EncodedId!) { client(id: $id) { ${bits} } }`, { id: b.clientId })).client;
      if (!c) return json({ error: "no such client" }, 404);
      const work = (x: C) => x.jobs.totalCount + x.quotes.totalCount + x.requests.totalCount + x.invoices.totalCount;
      if (c.isArchived) return json({ name: c.name, result: "already archived" });
      if (work(c)) return json({ name: c.name, result: "kept: it has jobs, quotes, requests or invoices" });
      const digits = (n: string) => n.replace(/\D/g, "").slice(-10);
      const phone = digits(c.phones[0]?.number ?? ""), email = (c.emails[0]?.address ?? "").trim().toLowerCase();
      const term = phone || email;
      if (!term) return json({ name: c.name, result: "kept: no phone or email to find its twin by" });
      const others = (await gql<{ clients: { nodes: C[] } }>(env, a, `query($q: String!) { clients(searchTerm: $q, first: 10) { nodes { ${bits} } } }`, { q: term })).clients.nodes
        .filter((x) => x.id !== c.id && !x.isArchived && ((phone && x.phones.some((y) => digits(y.number) === phone)) || (email && x.emails.some((y) => y.address.trim().toLowerCase() === email))));
      const twin = others.find((x) => work(x) > 0);
      if (!twin) return json({ name: c.name, result: "kept: no other client with the same phone or email has work" });
      if (!b.apply) return json({ name: c.name, result: "would archive", keeps: { id: twin.id, name: twin.name } });
      const r = await gql<{ clientArchive: { userErrors: { message: string }[] } }>(env, a, `mutation($id: EncodedId!) { clientArchive(clientId: $id) { userErrors { message } } }`, { id: c.id });
      return json({ name: c.name, result: r.clientArchive.userErrors.length ? "not archived: " + r.clientArchive.userErrors.map((e) => e.message).join("; ") : "archived", keeps: { id: twin.id, name: twin.name } });
    }
    // One Dunzo visit put on a day and time by hand from here (owner, 2026-12-11: Gregory Butler was promised Monday and
    // came off the calendar). The same rules as Atlas: never today, tomorrow only before 4:30pm Pacific, the visit is
    // read first and one that is complete is not touched. Atlas sees it as a person's visit and never moves it.
    if (p === "/admin/dash/dz-visit-set" && req.method === "POST") {
      const b = (await req.json().catch(() => ({}))) as { visitId?: string; date?: string; start?: string; min?: number; crew?: string[]; dryRun?: boolean };
      const D = await import("./dzsched");
      if (!b.visitId || !/^\d{4}-\d{2}-\d{2}$/.test(b.date ?? "") || !/^\d{1,2}:\d{2}$/.test(b.start ?? "")) return json({ error: "visitId, date (YYYY-MM-DD) and start (HH:MM) are needed" }, 400);
      if (!D.mayChange(b.date!, Date.now())) return json({ error: "that day is locked: never today, and tomorrow only before 4:30pm Pacific" }, 400);
      const [h, m] = b.start!.split(":").map(Number);
      const mins = Math.max(15, Math.min(600, Number(b.min) || 60));
      // Jobber takes a date, a time and a time zone, the way Atlas sends it.
      const iso = (t: number) => ({ date: b.date!, time: `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}:00`, timezone: "America/Los_Angeles" });
      const startAt = iso(h * 60 + m), endAt = iso(Math.min(h * 60 + m + mins, 23 * 60 + 59));
      const cur = await gql<{ visit: { id: string; visitStatus: string; startAt: string | null; job: { jobNumber: number; client: { name: string } | null } | null } | null }>(env, "dunzo", `query($id: EncodedId!) { visit(id: $id) { id visitStatus startAt job { jobNumber client { name } } } }`, { id: b.visitId });
      if (!cur.visit) return json({ error: "no such visit" }, 404);
      if (/complete/i.test(cur.visit.visitStatus)) return json({ error: "the visit is complete, so it was not changed" }, 400);
      const users = b.crew?.length ? (await gql<{ users: { nodes: { id: string; name: { full: string } }[] } }>(env, "dunzo", `query { users(first: 50) { nodes { id name { full } } } }`)).users.nodes : [];
      const crewIds = (b.crew ?? []).map((n) => users.find((u) => u.name.full.toLowerCase().startsWith(n.toLowerCase()))?.id).filter((x): x is string => !!x);
      if ((b.crew?.length ?? 0) !== crewIds.length) return json({ error: "a crew name was not found in Jobber", crew: b.crew, found: crewIds.length }, 400);
      const plan = { visit: cur.visit, startAt, endAt, crewIds };
      if (b.dryRun) return json({ dryRun: true, ...plan });
      const e = await gql<{ visitEditSchedule: { visit: { id: string } | null; userErrors: { message: string }[] } }>(env, "dunzo", `mutation($id: EncodedId!, $i: VisitEditScheduleInput!) { visitEditSchedule(id: $id, input: $i) { visit { id } userErrors { message } } }`, { id: b.visitId, i: { startAt, endAt } });
      if (!e.visitEditSchedule.visit) return json({ error: e.visitEditSchedule.userErrors.map((x) => x.message).join("; ") }, 400);
      let crew = null as unknown;
      if (crewIds.length) crew = (await gql<{ visitEditAssignedUsers: { visit: { id: string } | null; userErrors: { message: string }[] } }>(env, "dunzo", `mutation($id: EncodedId!, $i: VisitEditAssignedUsersInput!) { visitEditAssignedUsers(visitId: $id, input: $i) { visit { id } userErrors { message } } }`, { id: b.visitId, i: { assignedUserIds: crewIds } })).visitEditAssignedUsers;
      return json({ ok: true, ...plan, crew });
    }
    if (p === "/admin/dash/dzsched" || p === "/admin/dash/dzsched-run") {
      const D = await import("./dzsched");
      try {
        if (p.endsWith("-run")) { const { plan } = await D.workOut(env); await D.savePlan(env, plan); return json(plan); }
        const [plan, run, texts] = await Promise.all([D.loadPlan(env), D.loadRun(env).catch(() => null), (await import("./dzbooktext")).btLog(env).catch(() => null)]);
        const at = D.clock(D.schedAt(env));
        // Tonight's changes in Jobber, when the run that made them is the one for this plan's day.
        const log = run && plan && run.day === plan.today ? { log: run.log, runErrors: run.errors, replanned: run.replanned, booked: run.booked } : {};
        return json(plan ? { ...plan, ...log, texts, mode: D.schedMode(env), schedAt: at } : { none: true, texts, mode: D.schedMode(env), schedAt: at });
      } catch (e) { return json({ error: errorText(e) }, 500); }
    }
    // Weekly check ins (Kip, 2026-12-11). GET reads who is waiting, who is due and what went; run reads Jobber again now (reads only, sends nothing).
    if (p === "/admin/dash/checkin" || p === "/admin/dash/checkin-run") {
      const C = await import("./checkin");
      try {
        if (p.endsWith("-run")) await C.ciTick(env, Date.now(), { force: true });
        return json(await C.ciPage(env));
      } catch (e) { return json({ error: errorText(e) }, 500); }
    }
    // Unhappy customers from Quo and GoHighLevel, graded A to F, with how to make it right (Roheeni, 2026-12-11). Read only.
    if (p.startsWith("/admin/dash/unhappy")) {
      const C = await import("./complaints");
      try {
        if (p === "/admin/dash/unhappy") return json(await C.complaintsList(env, url.searchParams.get("co") ?? "all"));
        if (p === "/admin/dash/unhappy-start" && req.method === "POST") return json(await C.complaintsStart(env).then((s) => ({ startedAt: s.startedAt })));
        if (p === "/admin/dash/unhappy-step" && req.method === "POST") return json(await C.complaintsStep(env));
        if (p === "/admin/dash/unhappy-mark" && req.method === "POST") { const b = await req.json() as { ck?: string; field?: string; value?: boolean; who?: string }; return json(await C.complaintsMark(env, b.ck ?? "", b.field ?? "", b.value === true, b.who)); }
        // Who has this customer (Vic, Kristina or nobody), a team update, and a fresh read of their conversations (reads only).
        if (p === "/admin/dash/unhappy-assign" && req.method === "POST") { const b = await req.json() as { ck?: string; name?: string; who?: string }; return json(await C.complaintsAssign(env, b.ck ?? "", b.name ?? "", b.who)); }
        if (p === "/admin/dash/unhappy-note" && req.method === "POST") { const b = await req.json() as { ck?: string; text?: string; who?: string }; return json(await C.complaintsNote(env, b.ck ?? "", String(b.text ?? ""), b.who)); }
        if (p === "/admin/dash/unhappy-refresh" && req.method === "POST") { const b = await req.json() as { ck?: string }; return json(await C.complaintsRefresh(env, b.ck ?? "")); }
        // Suggest gestures again: one customer's value (read from Jobber when not read today) and one small model call for
        // new ideas that fit the gesture budget. Team only; nothing goes to the customer.
        if (p === "/admin/dash/unhappy-gestures" && req.method === "POST") { const b = await req.json() as { ck?: string }; return json(await C.complaintsGestures(env, b.ck ?? "")); }
        // The live watch now, out of its minute (the same as the cron: a complaint found is saved, assigned and emailed to the team).
        if (p === "/admin/dash/unhappy-watch" && req.method === "POST") return json(await (await import("./uhwatch")).uwTick(env, Date.now(), { force: true }));
      } catch (e) { return json({ error: errorText(e) }, 502); }
    }
    if (p.startsWith("/admin/dash/calls")) {
      const CG = await import("./callgrade");
      try {
        if (p === "/admin/dash/calls") return json(await CG.callDay(env, url.searchParams.get("day") ?? undefined, url.searchParams.get("co") ?? "all"));
        if (p === "/admin/dash/calls-run" && req.method === "POST") return json({ did: await CG.gradeCallsNext(env) });
        if (p === "/admin/dash/calls-peek") { const Q = await import("./quo"); const cs = await Q.quoCalls(env, { sinceIso: new Date(Date.now() - 6 * 3600_000).toISOString(), maxPages: 1 }); return json({ users: await Q.quoUsers(env), calls: cs.slice(0, 12).map((c) => ({ ...c, participants: (c.participants ?? []).length, summary: undefined, voicemail: c.voicemail ? { status: c.voicemail.status } : undefined })) }); }
        if (p === "/admin/dash/calls-tidy" && req.method === "POST") return json(await CG.tidyCalls(env));
        if (p === "/admin/dash/calls-playbook") return json({ cards: (await import("./callplaybook")).PLAYBOOK });
      } catch (e) { return json({ error: errorText(e, 500) }, 502); }
    }

    // ---------- Photo reports, from CompanyCam ----------
    if (p.startsWith("/admin/dash/cc-") || p.startsWith("/admin/dash/report") || p.startsWith("/admin/dash/card")) {
      const CC = await import("./companycam");
      const R = await import("./report");
      try {
        if (p === "/admin/dash/cc-projects") {
          if (!CC.ccToken(env)) return json({ connected: false, projects: [] });
          const list = await CC.ccSearchProjects(env, url.searchParams.get("q") ?? "");
          return json({ connected: true, projects: list.map((x) => ({ id: x.id, name: x.name, address: CC.addressLine(x), photos: x.photo_count ?? 0, last: x.last_activity_at ?? x.created_at ?? null })) });
        }
        if (p === "/admin/dash/cc-walks") {
          const r = await CC.projectWalks(env, [url.searchParams.get("project") ?? ""].filter((x) => /^\d+$/.test(x)), { maxFetch: 3, ...(url.searchParams.get("videos") === "1" ? { videos: 5, videoQueue: 3 } : {}) });
          return json(r);
        }
        // CompanyCam videos heard with speech to text (owner, 2026-12-12): one step of ccvTick now (looks for new videos on the
        // projects with new photos, then transcribes the oldest queued one and caches it), and the cache as it stands.
        if (p === "/admin/dash/cc-video-run" && req.method === "POST") return json({ result: (await (await import("./ccvideo")).ccvTick(env, Date.now(), rawEnv, true)) || "nothing to do" });
        if (p === "/admin/dash/cc-videos") {
          const rows = await sb<{ id: number; body: import("./ccvideo").VidBody }[]>(env, "GET", "library?kind=eq.ccvid&company=eq.all&select=id,body&order=id.desc&limit=100");
          return json({ videos: rows.map((r) => ({ id: r.id, video: r.body.videoId, project: r.body.projectId, status: r.body.status, tries: r.body.tries, by: r.body.by, at: r.body.at, secs: r.body.secs, words: r.body.words ?? null, err: r.body.err ?? null, why: r.body.why ?? null, retryAt: r.body.retryAt ?? null, text: (r.body.text ?? "").slice(0, 600) })) });
        }
        // Feasibility probe, kept as an admin tool: one CompanyCam video through Workers AI speech to text (reads only, writes nothing, returns the text).
        if (p === "/admin/dash/cc-video-try" && req.method === "POST") {
          const b = await req.json().catch(() => ({})) as { project?: string; video?: string; model?: string; mode?: string; maxMb?: number; headOnly?: boolean; url?: string; ct?: string; rangeMb?: number; sample?: boolean; opts?: Record<string, unknown> };
          if (!/^\d+$/.test(String(b.project ?? "")) || !/^\d+$/.test(String(b.video ?? ""))) return json({ error: "project and video ids" }, 400);
          return json(await (await import("./ccvideo")).tryVideo(env, rawEnv, { project: String(b.project), video: String(b.video), model: b.model, mode: b.mode, maxMb: b.maxMb, headOnly: !!b.headOnly, url: b.url, ct: b.ct, rangeMb: b.rangeMb, sample: !!b.sample, opts: b.opts }));
        }
        if (p === "/admin/dash/cc-photos") {
          const list = await CC.ccProjectPhotos(env, url.searchParams.get("project") ?? "", 60);
          return json({ photos: list.map((x) => ({ id: x.id, thumb: CC.photoUrl(x, "thumb"), sizes: (x.uris ?? []).map((u) => u.type), note: x.description?.plain_text_content ?? "", taken: x.captured_at ?? null })).filter((x) => x.thumb) });
        }
        if (p === "/admin/dash/reports") return json({ reports: await R.listReports(env) });
        if (p === "/admin/dash/card-learn") return json(await (await import("./quotelearn")).learnSummary(env));
        if (p === "/admin/dash/card-learn-run") return json((await (await import("./quotelearn")).learnNext(env, url.searchParams.get("id") ?? undefined)) ?? { nothing: "no quote is due a look" });
        if (p === "/admin/dash/cards") {
          const RC = await import("./reportcard");
          const { priceCard, PRICE_BOOK } = await import("./pricebook");
          const cards = await RC.listCards(env, url.searchParams.get("project") ?? undefined);
          const noCards = url.searchParams.get("project") ? [] : await (await import("./cardauto")).listNoCards(env, cards).catch(() => []);
          const ro = (await import("./links")).reportOrigin(env);
          // A card made from photo notes is not sent to the customer, but the team can still open its report (owner, 2026-12-04).
          const previews: Record<string, string> = {};
          const CN = await import("./cardnotes");
          for (const c of cards) if (c.card?.fromNotes && !(c as { shared?: boolean }).shared) previews[c.id] = `${url.origin}/k/${c.id}/${await CN.approveKey(env, c.id)}/report`;
          // Jobs on today's Dunzo schedule that nothing has come in for yet. Left out quietly when Jobber cannot be read.
          let waiting: { client: string; street: string; at: number | null; removed?: true }[] = [];
          const visitAt: Record<string, number | null> = {};
          const offJobber: Record<string, boolean> = {};
          let noCardsOut: unknown[] = noCards;
          if (!url.searchParams.get("project")) {
            try {
              const CA = await import("./cardauto");
              const { addressKey } = await import("./quote");
              const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
              const day = (x: string | number | undefined) => (x ? new Date(x).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }) : "");
              const seen = [
                ...cards.filter((c) => day(c.created_at) === today).map((c) => ({ name: c.project_name ?? "", street: (c.address ?? "").split(",")[0] })),
                ...(noCards as { name: string; address: string; at: number }[]).filter((j) => day(j.at) === today).map((j) => ({ name: j.name, street: (j.address ?? "").split(",")[0] })),
              ];
              const visits = await CA.daySeen(env);
              const key = (x: string) => addressKey(x, "").split("|")[0];
              // A visit taken off Jobber during the day was not done that day (the crew ran out of time), so it leaves the list (owner, 2026-12-04).
              waiting = CA.stillWaiting(visits.filter((v) => !v.removed), seen, key);
              // Each of today's jobs carries the time its visit starts, so the day's list runs in the order of the schedule.
              const gone = visits.filter((v) => v.removed);
              for (const c of cards) if (day(c.created_at) === today) { visitAt[c.id] = CA.visitTime(c.project_name ?? "", (c.address ?? "").split(",")[0], visits, key); offJobber[c.id] = CA.matchesVisit(c.project_name ?? "", (c.address ?? "").split(",")[0], gone, key); }
              noCardsOut = (noCards as { name: string; address: string; at: number }[]).map((j) => (day(j.at) === today ? { ...j, visitAt: CA.visitTime(j.name, (j.address ?? "").split(",")[0], visits, key), offJobber: CA.matchesVisit(j.name, (j.address ?? "").split(",")[0], gone, key) } : j));
              noCardsOut = (noCardsOut as { offJobber?: boolean }[]).filter((j) => !j.offJobber);
              // Past days too: a job taken off that day's schedule stays off that day's list.
              const byDay = await CA.removedByDay(env);
              for (const c of cards) { const g = byDay[day(c.created_at)]; if (g?.length && CA.matchesVisit(c.project_name ?? "", (c.address ?? "").split(",")[0], g, key)) offJobber[c.id] = true; }
              noCardsOut = (noCardsOut as { name: string; address: string; at: number }[]).filter((j) => { const g = byDay[day(j.at)]; return !(g?.length && CA.matchesVisit(j.name, (j.address ?? "").split(",")[0], g, key)); });
            } catch { waiting = []; }
          }
          // A visit back for work from an earlier report card is tagged as that, not as a job with no card (owner, 2026-12-07).
          const back = (project: string, address: string, at: number) => CN.earlierCard(cards as never, project, (address ?? "").split(",")[0], at);
          noCardsOut = (noCardsOut as { project: string; address: string; at: number }[]).map((j) => ({ ...j, earlier: back(j.project, j.address, j.at) }));
          return json({ priceBook: PRICE_BOOK.version, noCards: noCardsOut, waiting, cards: cards.filter((c) => !(offJobber[c.id] && c.card?.fromNotes)).map((c) => { const s = c as { shared?: boolean; share_id?: string | null }; const pv = previews[c.id]; return { ...c, earlier: c.card?.fromNotes ? back(String(c.project_id ?? ""), c.address ?? "", Date.parse(c.created_at ?? "")) : null, visitAt: visitAt[c.id] ?? null, reportLink: s.shared && s.share_id ? `${ro}/c/${s.share_id}` : pv ?? null, reportNotSent: !(s.shared && s.share_id) && !!pv, priced: priceCard(c.card, RC.cleanFacts(c.quote_facts ?? {})) }; }) });
        }
        if (p === "/admin/dash/report") { const r = await R.getReport(env, url.searchParams.get("id") ?? ""); return r ? json({ report: r, link: url.origin + "/r/" + r.id }) : json({ error: "Report not found" }, 404); }
        if (p === "/admin/dash/report-preview") { const r = await R.getReport(env, url.searchParams.get("id") ?? ""); return r ? json({ html: R.reportHtml(r) }) : json({ error: "Report not found" }, 404); }
        if (req.method === "POST") {
          const b = (await req.json()) as { kind?: string; projectId?: string; photoIds?: string[]; id?: string; body?: unknown; approve?: boolean; phone?: string };
          if (p === "/admin/dash/cards-read") {
            const RC = await import("./reportcard");
            const { priceCard } = await import("./pricebook");
            const r = await RC.readCards(env, String(b.projectId ?? ""), Array.isArray(b.photoIds) ? b.photoIds.map(String).slice(0, 20) : undefined);
            return json({ ...r, cards: r.cards.map((c) => ({ ...c, priced: priceCard(c.card, RC.cleanFacts(c.quote_facts ?? {})) })) });
          }
          if (p === "/admin/dash/card-photos" || p === "/admin/dash/card-photos-save") {
            const RC = await import("./reportcard");
            const { priceCard } = await import("./pricebook");
            const c = p === "/admin/dash/card-photos" ? await RC.pickJobPhotos(env, String(b.id ?? "")) : await RC.saveJobPhotos(env, String(b.id ?? ""), Array.isArray((b as { changes?: unknown }).changes) ? ((b as { changes: { id: string; chosen?: boolean; area?: string }[] }).changes).slice(0, 60) : []);
            return c ? json({ card: { ...c, priced: priceCard(c.card, RC.cleanFacts(c.quote_facts ?? {})) } }) : json({ error: "Card not found" }, 404);
          }
          if (p === "/admin/dash/card-share") {
            const CQ = await import("./cardquote");
            const r = await CQ.shareCard(env, String(b.id ?? ""), (b as { on?: boolean }).on === true);
            return json({ ...r, link: r.shareId ? reportOrigin(env) + "/c/" + r.shareId : null });
          }
          if (p === "/admin/dash/card-autoread" && req.method === "POST") return json(await (await import("./cardauto")).autoReadCards(env));
          // Dry run of the two aftercare agents: who is due and the text that would be written. Nothing is saved or sent.
          if (p === "/admin/dash/card-aftercare-preview") { const A = await import("./agentlive"); const k = (b as { kind?: string }).kind; const n = Math.min(3, Number((b as { max?: number }).max) || 2); const at = Date.now() + (Number((b as { daysAhead?: number }).daysAhead) || 0) * 86_400_000; if (k === "resend") return json(await A.augustResend(env, n, true, /^\d{4}-\d{2}-\d{2}$/.test(String((b as { today?: string }).today)) ? String((b as { today?: string }).today) : undefined)); return json(k === "clean" ? await A.cleanReminders(env, n, true, at) : await A.upgradeFollowups(env, n, true, at, (b as { only?: string }).only)); }
          if (p === "/admin/dash/card-autoquote") return json(await (await import("./cardauto")).autoQuote(env, String(b.id ?? ""), Array.isArray((b as { to?: string[] }).to) ? (b as { to?: string[] }).to : undefined, (b as { pick?: { clientId: string; propertyId: string } }).pick));
          if (p === "/admin/dash/card-schedule") return json({ visits: await (await import("./cardauto")).daySchedule(env) });
          if (p === "/admin/dash/card-on-schedule") return json({ onSchedule: await (await import("./cardauto")).onSchedule(env, String((b as { name?: string }).name ?? ""), String((b as { street?: string }).street ?? "")) });
          if (p === "/admin/dash/card-closed-look") return json(await (await import("./cardauto")).closedLook(env, (b as { card?: string }).card));
          if (p === "/admin/dash/card-line-photos-add") return json(await (await import("./cardquote")).addLinePhotos(env, String(b.id ?? "")));
          if (p === "/admin/dash/card-line-photos") return json(await (await import("./cardquote")).finishLinePhotos(env, String(b.id ?? "")));
          if (p === "/admin/dash/card-notes-approve") return json(await (await import("./cardnotes")).approveNotes(env, String(b.id ?? "")));
          if (p === "/admin/dash/card-notes-make") { const d = await (await import("./cardnotes")).draftFromNotes(env, String((b as { project?: string }).project ?? "")); return json(d ? { made: d.id, card: d.card, flags: d.flags } : { made: null }); }
          if (p === "/admin/dash/card-takedown-preview") {
            const T = await import("./takedown");
            const o = b as unknown as { clientId?: string; season?: number; photos?: string[] };
            if (o.photos?.length) return json(await T.lookForBistro(env, o.photos.slice(0, 12)));
            const season = Number(o.season) || T.seasonOf(new Date().toISOString());
            const plan = await T.requotePlan(env, String(o.clientId ?? ""), season);
            if (!("lines" in plan)) return json({ problem: plan.problem });
            return json({ client: plan.client.name ?? `${plan.client.firstName} ${plan.client.lastName}`, fromJob: plan.job.jobNumber, total: plan.total, deposit: T.REQUOTE_DEPOSIT, lines: plan.lines.map((l) => ({ name: l.name, quantity: l.quantity, unitPrice: l.unitPrice })), quoteMessage: T.requoteMessage(season), text: T.requoteText(plan.client.firstName, season, "https://clienthub.getjobber.com/..."), });
          }
          // The owner says a report made from photos is not to go to its customer. Written as not sent, so the sender skips it (owner, 2026-12-11).
          if (p === "/admin/dash/card-notes-hold") { const id = String((b as { id?: string }).id ?? ""); if (!/-notes$/.test(id)) return json({ error: "only a card made from photos can be held this way" }, 400); const why = String((b as { why?: string }).why ?? "held by the owner").slice(0, 200); const r = await sb<{ id: string }[]>(env, "PATCH", `report_cards?id=eq.${encodeURIComponent(id)}&sent=is.null&shared=eq.false`, { sent: { at: new Date().toISOString(), how: ["not sent: " + why] } }, "return=representation"); return json({ held: r.map((x) => x.id) }); }
          if (p === "/admin/dash/card-notes-due") { const A = await import("./cardauto"); if ((b as { allow?: boolean }).allow === true && b.id) return json({ allowed: await A.allowNotes(env, String(b.id)) }); return json((await A.sendNotesNext(env, true, b.id ? String(b.id) : undefined)) ?? { nothing: "no card made from photos is waiting" }); }
          if (p === "/admin/dash/card-send-held") return json(await (await import("./cardauto")).sendHeld(env, String(b.id ?? ""), (b as { client?: string }).client || undefined, typeof (b as { textDone?: string }).textDone === "string" ? "text: sent to " + String((b as { textDone?: string }).textDone).replace(/[^+\d]/g, "").slice(0, 16) : undefined));
          if (p === "/admin/dash/card-send") return json(await (await import("./cardauto")).sendCheckup(env, String(b.id ?? ""), url.origin, (b as { dryRun?: boolean }).dryRun === true));
          if (p === "/admin/dash/card-requote") {
            // Rewrites the card's own draft quote in Jobber from the card as it now stands: same quote number, new lines.
            const CQ = await import("./cardquote");
            const [q] = await sb<{ quote?: { id: string; quoteNumber: string; jobberWebUri: string } | null }[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(String(b.id ?? ""))}&select=quote&limit=1`);
            if (!q?.quote?.id) return json({ error: "That card has no quote yet." }, 400);
            return json(await CQ.cardQuote(env, String(b.id ?? ""), true, url.origin, { partial: true, into: q.quote }));
          }
          if (p === "/admin/dash/card-quote") {
            const CQ = await import("./cardquote");
            return json(await CQ.cardQuote(env, String(b.id ?? ""), (b as { create?: boolean }).create === true, url.origin, { partial: (b as { partial?: boolean }).partial === true }));
          }
          if (p === "/admin/dash/card-report") {
            const RC = await import("./reportcard");
            const { cardReportHtml } = await import("./cardreport");
            const [rc] = await sb<import("./reportcard").ReportCard[]>(env, "GET", `report_cards?id=eq.${encodeURIComponent(String(b.id ?? ""))}&limit=1`);
            void RC;
            return rc ? json({ html: cardReportHtml(rc) }) : json({ error: "Card not found" }, 404);
          }
          if (p === "/admin/dash/card-price") {
            const RC = await import("./reportcard");
            const r = await RC.priceSaved(env, String(b.id ?? ""), ((b as { facts?: Record<string, unknown> }).facts ?? {}));
            return r ? json({ card: { ...r.card, priced: r.priced } }) : json({ error: "Card not found" }, 404);
          }
          if (p === "/admin/dash/card-save") {
            const RC = await import("./reportcard");
            const c = await RC.saveCard(env, String(b.id ?? ""), (b as { card?: unknown }).card, (b as { status?: string }).status === "checked" ? "checked" : (b as { status?: string }).status === "draft" ? "draft" : undefined);
            const { priceCard } = await import("./pricebook");
            return c ? json({ card: { ...c, priced: priceCard(c.card, RC.cleanFacts(c.quote_facts ?? {})) } }) : json({ error: "Card not found" }, 404);
          }
          if (p === "/admin/dash/report-create") {
            const r = await R.createReport(env, { kind: b.kind === "lights" ? "lights" : "gutter", projectId: String(b.projectId ?? ""), photoIds: Array.isArray(b.photoIds) ? b.photoIds.map(String).slice(0, 20) : undefined });
            return json({ report: r, link: url.origin + "/r/" + r.id });
          }
          if (p === "/admin/dash/report-save") {
            const r = await R.saveReport(env, String(b.id ?? ""), b.body, b.approve === true ? "approved" : b.approve === false ? "draft" : undefined);
            return r ? json({ report: r, link: url.origin + "/r/" + r.id }) : json({ error: "Report not found" }, 404);
          }
          if (p === "/admin/dash/report-send") {
            const r = await R.getReport(env, String(b.id ?? ""));
            if (!r) return json({ error: "Report not found" }, 404);
            if (r.status === "draft") return json({ error: "Approve the report before sending it." }, 400);
            const phone = normalizePhone(b.phone ?? r.contact?.phone ?? "");
            if (!phone) return json({ error: "That phone number does not look right." }, 400);
            const creds = credsFor(env, r.account);
            const { contact } = await upsertByPhone(creds, phone);
            const full = await getContact(creds, contact.id);
            if (isSmsDnd(full) || (full.tags ?? []).map((t) => t.toLowerCase()).includes("bot-opted-out")) return json({ error: "This customer has opted out of texts, so it was not sent. You can still copy the link and share it another way." }, 400);
            const first = (full.firstName || r.contact?.name || "").split(" ")[0];
            const co = r.account === "lights" ? "Santa's Lights" : "Dunzo Gutters";
            const text = `Hi${first ? " " + first : ""}, it's the team at ${co}. ${r.kind === "lights" ? "Here is your lighting design preview" : "Here is your Gutter Health Report with photos"}: ${url.origin}/r/${r.id}`;
            await sendSms(creds, contact.id, text);
            await sb(env, "PATCH", `reports?id=eq.${enc(r.id)}`, { status: "sent", sent_at: new Date().toISOString() }, "return=minimal");
            await sb(env, "POST", "messages", { account: r.account, contact_id: contact.id, direction: "outbound", body: text, status: "sent", sent_at: new Date().toISOString(), campaign: "report", contact_name: full.firstName ?? null, phone_e164: phone }, "return=minimal").catch(() => undefined);
            return json({ sent: true, text });
          }
        }
      } catch (e) { return json({ error: errorText(e, 500) }, 502); }
    }

    // ---------- The test checklist: every case for the whole app, with your ticks saved ----------
    if (p === "/admin/dash/checklist") {
      const { CHECKLIST } = await import("./checklist");
      const rows = await sb<{ id: number; body: Record<string, { s: string; note?: string; at: string }> }[]>(env, "GET", "library?kind=eq.checks&select=id,body&order=id.desc&limit=1").catch(() => []);
      const marks = rows[0]?.body ?? {};
      if (req.method === "POST") {
        const b = (await req.json()) as { id?: string; state?: string; note?: string };
        const known = CHECKLIST.some((sec) => sec.cases.some((x) => x.id === b.id));
        if (!known) return json({ error: "Unknown test" }, 400);
        if (b.state === "pass" || b.state === "fail") marks[b.id!] = { s: b.state, note: String(b.note ?? "").slice(0, 300) || undefined, at: new Date().toISOString() };
        else delete marks[b.id!];
        if (rows[0]) await sb(env, "PATCH", `library?id=eq.${rows[0].id}`, { body: marks }, "return=minimal");
        else await sb(env, "POST", "library", { company: "all", kind: "checks", body: marks }, "return=minimal");
      }
      return json({ sections: CHECKLIST, marks });
    }

    // ---------- Zapier: a saved snapshot of the Zaps that are running ----------
    // The Worker cannot read Zapier itself, so the list is saved here whenever it is checked.
    // ---------- Flows: the app's own copy of each Zap, in watch mode ----------
    if (p === "/admin/dash/flows") { const F = await import("./flowwatch"); return json(await F.flowsOverview(env)); }
    if (p === "/admin/dash/flow-live" && req.method === "POST") {
      const b = (await req.json()) as { key?: string; on?: boolean };
      const { LIVE_FLOWS } = await import("./flows");
      const { liveSet } = await import("./flowlive");
      const cur = liveSet(env);
      if (b.key === "all") { if (b.on) LIVE_FLOWS.forEach((k) => cur.add(k)); else cur.clear(); }
      else if (b.key && LIVE_FLOWS.includes(b.key)) { if (b.on) cur.add(b.key); else cur.delete(b.key); }
      else return json({ error: "That flow cannot go live" }, 400);
      const { saveSetting } = await import("./settings");
      await saveSetting(env, "FLOWS_LIVE", LIVE_FLOWS.filter((k) => cur.has(k)).join(","));
      return json({ live: LIVE_FLOWS.filter((k) => cur.has(k)) });
    }
    if (p === "/admin/dash/agent-mode" && req.method === "POST") {
      const b = (await req.json()) as { key?: string; mode?: string };
      const A = await import("./agentlive");
      if (!b.key || !A.AGENT_KEYS.includes(b.key) || !["off", "approve", "auto"].includes(b.mode ?? "")) return json({ error: "That agent cannot be switched" }, 400);
      const cur = A.agentModes((env as unknown as Record<string, string | undefined>).AGENTS_MODE);
      if (b.mode === "off") delete cur[b.key]; else cur[b.key] = (A.REPORT_AGENTS.includes(b.key) ? "auto" : b.mode) as "approve" | "auto";
      const { saveSetting } = await import("./settings");
      await saveSetting(env, "AGENTS_MODE", Object.entries(cur).map(([k, m]) => `${k}:${m}`).join(","));
      return json({ modes: cur });
    }
    // ---------- The weekly newsletter ----------
    if (p.startsWith("/admin/dash/newsletter")) {
      const N = await import("./newsletter");
      try {
        if (p === "/admin/dash/newsletters") return json(await N.newsletters(env));
        if (p === "/admin/dash/newsletter-photos") return json(await N.photoLook(env, url.searchParams.get("account") === "lights" ? "lights" : "dunzo"));
        const b = (await req.json().catch(() => ({}))) as { account?: string; note?: string; id?: number; issue?: unknown; week?: string; ownTemplate?: boolean };
        if (p === "/admin/dash/newsletter-write" && req.method === "POST") return json(await N.draftNewsletter(env, b.account === "lights" ? "lights" : "dunzo", { force: true, note: b.note, week: b.week, ownTemplate: b.ownTemplate }));
        if (p === "/admin/dash/newsletter-edit" && req.method === "POST") return json(await N.editNewsletter(env, Number(b.id), b.issue as never));
        if (p === "/admin/dash/newsletter-add-photos" && req.method === "POST") return json(await N.addPhotos(env, Number(b.id)));
        if (p === "/admin/dash/newsletter-save" && req.method === "POST") return json(await N.saveNewsletter(env, Number(b.id)));
      } catch (e) { return json({ error: errorText(e) }, 502); }
    }
    if (p === "/admin/dash/walkthroughs") { const B = await import("./booking"); try { return json({ waiting: await B.walkthroughsWaiting(env, url.searchParams.get("account") === "lights" ? "lights" : "dunzo") }); } catch (e) { return json({ error: errorText(e, 200) }, 502); } }
    if (p === "/admin/dash/agent-reports") { const A = await import("./agentlive"); return json(await A.agentReports(env, url.searchParams.get("account") === "lights" ? "lights" : "dunzo")); }
    if (p === "/admin/dash/agent-report-run" && req.method === "POST") {
      const b = (await req.json()) as { type?: string; account?: string };
      const A = await import("./agentlive");
      const a = b.account === "lights" ? "lights" : "dunzo";
      return json({ result: b.type === "rehash" ? await A.rehashReview(env, a) : await A.dailyAudit(env, a, true) });
    }
    if (p === "/admin/dash/flow-runs") { const F = await import("./flowwatch"); return json({ runs: await F.flowRuns(env, url.searchParams.get("flow") ?? "", url.searchParams.get("account") ?? "") }); }
    if (p === "/admin/dash/flow-look" && req.method === "POST") {
      const F = await import("./flowwatch");
      try { const r = await F.watchFlows(env); const checked = await F.checkFlows(env).catch(() => 0); return json({ ...r, checked }); } catch (e) { return json({ error: errorText(e, 500) }, 502); }
    }

    // ---------- What the AI is costing, by job ----------
    // A tiny test call, to see which thinking settings a model accepts and what a short reply uses.
    if (p === "/admin/dash/ai-probe") {
      const { MODELS } = await import("./agents");
      const m = MODELS[url.searchParams.get("model") ?? "sonnet"] ?? MODELS.sonnet;
      const mode = url.searchParams.get("thinking") ?? "";
      const res = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: m.id, max_tokens: 3000, messages: [{ role: "user", content: "A customer texts: can you do my gutters before it rains? Reply in one short friendly sentence." }], ...(mode ? { thinking: { type: mode } } : {}) }) });
      const j = (await res.json()) as { usage?: unknown; content?: { type: string }[]; error?: { message?: string } };
      return json({ model: m.id, thinking: mode || "(not set)", status: res.status, blocks: j.content?.map((b) => b.type), usage: j.usage, error: j.error?.message?.slice(0, 200) });
    }

    if (p === "/admin/dash/ai-costs") {
      const { MODELS, TASKS } = await import("./agents");
      const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
      const rows = await sbAll<{ at: string; task: string; model: string; input_tokens: number; output_tokens: number; cache_read: number; cache_write: number }>(env, `ai_usage?at=gte.${since}&select=at,task,model,input_tokens,output_tokens,cache_read,cache_write&order=id.asc`).catch(() => []);
      const price = (model: string) => Object.values(MODELS).find((m) => m.id === model) ?? MODELS.sonnet;
      const cost = (r: (typeof rows)[number]) => { const m = price(r.model); return (r.input_tokens * m.inPerM + r.cache_write * m.inPerM * 2 + r.cache_read * m.inPerM * m.readX + r.output_tokens * m.outPerM) / 1_000_000; };
      const day = new Date(Date.now() - pacificMsSinceMidnight(new Date())).toISOString();
      const by: Record<string, { calls: number; cost: number; today: number }> = {};
      for (const r of rows) { const x = (by[r.task] = by[r.task] ?? { calls: 0, cost: 0, today: 0 }); const c = cost(r); x.calls++; x.cost += c; if (r.at >= day) x.today += c; }
      const tasks = Object.entries(TASKS).map(([k, t]) => ({ key: k, label: t.label, calls: by[k]?.calls ?? 0, cost: by[k]?.cost ?? 0, today: by[k]?.today ?? 0 }));
      const last = rows.slice(-6).map((r) => ({ task: r.task, model: r.model, input: r.input_tokens, cached: r.cache_read, written: r.cache_write, output: r.output_tokens, cost: Number(cost(r).toFixed(4)) }));
      // Where each job's money goes: fresh input, cached input, or output (output includes the model's thinking).
      const split: Record<string, { calls: number; input: number; cached: number; written: number; output: number; inputCost: number; outputCost: number }> = {};
      const hours: Record<string, number[]> = {};
      for (const r of rows) {
        if (r.at < day) continue;
        const m = price(r.model);
        const x = (split[r.task] = split[r.task] ?? { calls: 0, input: 0, cached: 0, written: 0, output: 0, inputCost: 0, outputCost: 0 });
        x.calls++; x.input += r.input_tokens; x.cached += r.cache_read; x.written += r.cache_write; x.output += r.output_tokens;
        x.inputCost += (r.input_tokens * m.inPerM + r.cache_write * m.inPerM * 2 + r.cache_read * m.inPerM * m.readX) / 1_000_000;
        x.outputCost += (r.output_tokens * m.outPerM) / 1_000_000;
        const h = Math.floor((Date.parse(r.at) - Date.parse(day)) / 3600_000);
        (hours[r.task] = hours[r.task] ?? Array(24).fill(0))[Math.min(23, Math.max(0, h))]++;
      }
      return json({ since: rows[0]?.at ?? null, total: tasks.reduce((n, t) => n + t.cost, 0), today: tasks.reduce((n, t) => n + t.today, 0), tasks, last, todaySplit: split, todayCallsByPacificHour: hours });
    }

    if (p === "/admin/dash/zaps") {
      const rows = await sb<{ id: number; body: unknown }[]>(env, "GET", "library?kind=eq.zaps&select=id,body&order=id.desc&limit=1").catch(() => []);
      if (req.method === "POST") {
        const b = (await req.json()) as { zaps?: { name?: string; group?: string; on?: boolean; does?: string; app?: string }[] };
        const zaps = (Array.isArray(b.zaps) ? b.zaps : []).filter((z) => typeof z.name === "string").slice(0, 200).map((z) => ({ name: String(z.name).slice(0, 160), group: String(z.group ?? "Other").slice(0, 60), on: z.on !== false, does: String(z.does ?? "").slice(0, 300), app: String(z.app ?? "").slice(0, 300) }));
        const body = { checkedAt: new Date().toISOString(), zaps };
        if (rows[0]) await sb(env, "PATCH", `library?id=eq.${rows[0].id}`, { body }, "return=minimal");
        else await sb(env, "POST", "library", { company: "all", kind: "zaps", body }, "return=minimal");
        return json(body);
      }
      return json(rows[0]?.body ?? { checkedAt: null, zaps: [] });
    }

    if (p === "/admin/dash/quo-key") {
      const S = await import("./settings");
      if (req.method === "POST") {
        const value = String(((await req.json()) as { value?: string }).value ?? "").trim();
        const { ready, error } = await S.loadSettings(env, true);
        if (!ready) return json({ error: "The key could not be saved: " + (error ?? "settings table not found") }, 409);
        if (value !== "") {
          if (!/^[A-Za-z0-9_-]{16,200}$/.test(value)) return json({ error: "That does not look like a Quo API key." }, 400);
          const { quoCheckKey } = await import("./quo");
          const t = await quoCheckKey(value);
          if (t.status === 401 || t.status === 403) return json({ error: "Quo did not accept that key. Check it was copied in full." }, 400);
          if (!t.ok) return json({ error: "Could not check the key with Quo (" + (t.status || "no answer") + "). Nothing was changed." }, 502);
        }
        await saveSetting(env, S.QUO_KEY_ROW, value === "" ? "" : await S.encryptSecret(rawEnv, value));
      }
      const { map } = await (await import("./settings")).loadSettings(env, true);
      return json(await S.quoKeyStatus(rawEnv, map));
    }

    // ---------- The house voice, learned from Quo ----------
    if (p === "/admin/dash/voice" || p === "/admin/dash/voice-study" || p === "/admin/dash/voice-publish") {
      const S = await import("./settings");
      const state = async () => {
        const { map } = await S.loadSettings(env, true);
        let draft: unknown = null;
        try { draft = map[S.VOICE_DRAFT_ROW] ? JSON.parse(map[S.VOICE_DRAFT_ROW]) : null; } catch { draft = null; }
        return { connected: (await S.quoKeyStatus(rawEnv, map)).source !== "none", live: map[S.VOICE_ROW] ?? "", draft };
      };
      if (p === "/admin/dash/voice-study" && req.method === "POST") {
        const b = (await req.json().catch(() => ({}))) as { userId?: string; days?: number };
        const { studyVoice } = await import("./voice");
        try {
          const study = await studyVoice(env, { userId: b.userId || undefined, days: Math.min(Math.max(Number(b.days ?? 120), 7), 365) });
          await saveSetting(env, S.VOICE_DRAFT_ROW, JSON.stringify(study));
        } catch (e) { return json({ error: errorText(e, 500) }, 502); }
      }
      if (p === "/admin/dash/voice-publish" && req.method === "POST") {
        const text = String(((await req.json()) as { text?: string }).text ?? "").trim().slice(0, 4000);
        await saveSetting(env, S.VOICE_ROW, text); // an empty text switches the learned voice off
      }
      const st = await state();
      let users: { id: string; name: string }[] = [];
      if (st.connected && p === "/admin/dash/voice") {
        const { quoUsers } = await import("./quo");
        users = (await quoUsers(env).catch(() => [])).map((u) => ({ id: u.id, name: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email || u.id }));
      }
      return json({ ...st, users });
    }

    if (p === "/admin/dash/plan") {
      const { map } = await loadSettings(env);
      const eff = effectiveValues(env, map);
      const { buildPlan, pacificDate } = await import("./plan");
      const rows = await sbAll<{ status: string; sent_at: string | null }>(env, `messages?campaign=eq.${enc(eff.BATCH_CAMPAIGN)}&direction=eq.outbound&select=status,sent_at&order=id.asc`);
      const now = new Date();
      const hour = pacificMsSinceMidnight(now) / 3_600_000;
      return json({ campaign: eff.BATCH_CAMPAIGN, ...buildPlan({
        rows, today: pacificDate(now), windowOpen: hour < Number(env.BOT_END_HOUR ?? eff.WINDOW_END),
        cap: Number(eff.DAILY_CAP), capDates: eff.DAILY_CAP_DATES, blackout: eff.BLACKOUT_DATES, startOn: eff.START_ON, deadline: lastDeadline(eff.PROMO_DEADLINE, eff.PROMO_DEADLINE_STEPS) ?? undefined,
        sending: eff.PAUSE_ALL !== "true" && eff.SENDING_ENABLED === "true",
      }) });
    }

    if (p === "/admin/dash/activity") {
      const rows = await sb<Msg[]>(env, "GET", "messages?status=in.(sent,received)&order=created_at.desc&limit=40&select=contact_id,direction,status,campaign,body,created_at,sent_at,contact_name" + af);
      return json({ rows: rows.map((m) => ({ ...m, body: (m.body ?? "").slice(0, 160) })) });
    }


    // ---------- Agent Studio ----------
    if (p === "/admin/dash/agent") {
      const key = url.searchParams.get("agent") ?? "";
      if (!EDITABLE_AGENTS.includes(key)) return json({ error: "That agent is not editable yet" }, 404);
      let rows: AgentRow[] = []; let ready = true; let error: string | undefined;
      try { rows = await sb<AgentRow[]>(env, "GET", `agent_versions?agent=eq.${enc(key)}&order=created_at.asc&select=id,status,instructions,dials,note,created_at,published_at&limit=200`); }
      catch (e) { ready = false; error = (e as Error).message.slice(0, 200); }
      const published = [...rows].reverse().find((r) => r.status === "published");
      const draft = rows.find((r) => r.status === "draft");
      return json({
        agent: key, ready, error, defaultInstructions: DEFAULTS[key], dialDefs: DIAL_DEFS, safety: SAFETY_RULES,
        published: published ? { id: published.id, instructions: published.instructions, dials: published.dials ?? {}, n: rows.indexOf(published) + 1 } : null,
        draft: draft ? { id: draft.id, instructions: draft.instructions, dials: draft.dials ?? {}, savedAt: draft.created_at } : null,
        versions: rows.filter((r) => r.status !== "draft").map((r) => ({ id: r.id, n: rows.indexOf(r) + 1, status: r.status, note: r.note, createdAt: r.created_at, publishedAt: r.published_at })).reverse(),
      });
    }

    if (p === "/admin/dash/agent-version") {
      const id = url.searchParams.get("id") ?? "";
      const [r] = await sb<AgentRow[]>(env, "GET", `agent_versions?id=eq.${enc(id)}&select=id,status,instructions,dials,note&limit=1`);
      return r ? json(r) : json({ error: "not found" }, 404);
    }

    if (p === "/admin/dash/agent-save" && req.method === "POST") {
      const b = (await req.json()) as { agent?: string; instructions?: string; dials?: Dials; note?: string };
      const key = b.agent ?? "";
      if (!EDITABLE_AGENTS.includes(key)) return json({ error: "That agent is not editable yet" }, 400);
      const text = (b.instructions ?? "").trim();
      if (text.length < 40 || text.length > 24000) return json({ error: "The instructions must be between 40 and 24000 characters" }, 400);
      const [existing] = await sb<AgentRow[]>(env, "GET", `agent_versions?agent=eq.${enc(key)}&status=eq.draft&select=id&limit=1`);
      const dialsIn = { ...(b.dials ?? {}) } as Dials;
      if (dialsIn.reference) dialsIn.reference = dialsIn.reference.slice(0, 12000);
      const body = { agent: key, status: "draft", instructions: text, dials: dialsIn, note: (b.note ?? "").slice(0, 200) };
      if (existing) await sb(env, "PATCH", `agent_versions?id=eq.${existing.id}`, { ...body, created_at: new Date().toISOString() }, "return=minimal");
      else await sb(env, "POST", "agent_versions", body, "return=minimal");
      // Read it back: only say saved if the database really holds it.
      const [back] = await sb<AgentRow[]>(env, "GET", `agent_versions?agent=eq.${enc(key)}&status=eq.draft&select=id,instructions&limit=1`);
      return json({ confirmed: !!back && back.instructions === text, id: back?.id });
    }

    if (p === "/admin/dash/agent-publish" && req.method === "POST") {
      const b = (await req.json()) as { agent?: string; id?: string };
      const key = b.agent ?? "";
      if (!EDITABLE_AGENTS.includes(key) || !b.id) return json({ error: "Unknown agent or version" }, 400);
      const [target] = await sb<AgentRow[]>(env, "GET", `agent_versions?id=eq.${enc(b.id)}&agent=eq.${enc(key)}&select=id,status,instructions&limit=1`);
      if (!target) return json({ error: "That version was not found" }, 404);
      await sb(env, "PATCH", `agent_versions?agent=eq.${enc(key)}&status=eq.published`, { status: "archived" }, "return=minimal");
      await sb(env, "PATCH", `agent_versions?id=eq.${enc(b.id)}`, { status: "published", published_at: new Date().toISOString() }, "return=minimal");
      clearAgentCache();
      const live = await loadAgent(env, key, true);
      return json({ confirmed: live.version === b.id });
    }

    if (p === "/admin/dash/agent-edit" && req.method === "POST") {
      const b = (await req.json()) as { agent?: string; request?: string; instructions?: string };
      const key = b.agent ?? "";
      if (!EDITABLE_AGENTS.includes(key) || !(b.request ?? "").trim() || !(b.instructions ?? "").trim()) return json({ error: "An agent, a request and the current instructions are needed" }, 400);
      const system = "You edit the instructions of a sales text agent. You are given its CURRENT instructions and a plain English REQUEST from the owner. Apply the request faithfully. Rules: keep every part the request does not touch exactly as it is; write instructions as guidance and principles, never as sample lines the agent could copy word for word; never add anything that tells the agent to promise dates, invent prices, hide that it is automated, ignore STOP, or pressure someone who has said no (the owner cannot ask for that, and those rules are enforced elsewhere); keep the same plain style. Reply in exactly this format. First line: SUMMARY: one plain sentence describing what you changed. Then a line containing only ---. Then the complete revised instructions and nothing else.";
      const raw = await runAgent(env, { name: "studio", system, maxTokens: 4500, model: env.BOT_MODEL }, [{ role: "user", content: "CURRENT INSTRUCTIONS:\n" + b.instructions + "\n\nREQUEST:\n" + b.request }]);
      const head = raw.match(/^\s*SUMMARY:\s*([^\n]*)\n([\s\S]*)$/);
      const m = head ? [head[0], head[1], head[2].replace(/^\s*-{3,}\s*\n/, "").trim()] : null;
      if (!m || m[2].trim().length < 40) return json({ error: "The builder did not return usable instructions, so nothing was changed. Try rewording the request.", debug: { start: raw.slice(0, 160), end: raw.slice(-160), chars: raw.length } }, 502);
      return json({ summary: m[1].trim(), instructions: m[2].trim() });
    }

    if (p === "/admin/dash/agent-testpack" && req.method === "POST") {
      const b = (await req.json()) as { agent?: string; instructions?: string; dials?: Dials };
      if (b.agent !== "gus") return json({ error: "The test pack is for Gus. Use the sample report for Maverick." }, 400);
      const live = await loadAgent(env, "gus", true);
      const draft = { instructions: (b.instructions ?? "").trim() || live.instructions, dials: b.dials ?? {} };
      return json({ results: await runPack(env, { instructions: live.instructions, dials: live.dials }, draft) });
    }

    if (p === "/admin/dash/content-draft" && req.method === "POST") {
      const b = (await req.json()) as { agent?: string; instructions?: string; dials?: Dials };
      const key = b.agent ?? "";
      const base = await loadAgent(env, key);
      return json(await draftContent(env, key, { instructions: (b.instructions ?? "").trim() || base.instructions, dials: b.dials ?? base.dials }));
    }

    if (p === "/admin/dash/agent-sample" && req.method === "POST") {
      const b = (await req.json()) as { instructions?: string; dials?: Dials };
      const r = await directorReport(env, acct === "dunzo" || acct === "lights" ? acct : null, { instructions: (b.instructions ?? "").trim() || DEFAULTS.maverick, dials: b.dials ?? {} });
      return json(r);
    }

    if (p === "/admin/dash/systems") {
      const check = async (fn: () => Promise<unknown>): Promise<string> => { try { await fn(); return "ok"; } catch (e) { return "error: " + (e as Error).message.slice(0, 90); } };
      const [ghlDunzo, ghlLights, jobberDunzo, jobberLights, database] = await Promise.all([
        check(() => getPipelines(credsFor(env, "dunzo"))),
        check(() => getPipelines(credsFor(env, "lights"))),
        check(() => gql(env, "dunzo", "{ account { name } }")),
        check(() => gql(env, "lights", "{ account { name } }")),
        check(() => sb(env, "GET", "settings?select=key&limit=1")),
      ]);
      const { quoKey, quoUsers } = await import("./quo");
      const quo = quoKey(env) ? await check(() => quoUsers(env)) : undefined;
      const { ccToken, ccGet } = await import("./companycam");
      const companycam = ccToken(env) ? await check(() => ccGet(env, "/companies/current")) : undefined;
      return json({ checks: { ghlDunzo, ghlLights, jobberDunzo, jobberLights, database, quo, companycam } });
    }

    if (p === "/admin/dash/agent-coach") return json(await coachReview(env));
    if (p === "/admin/dash/agent-coach-history") return json(await coachHistory(env, Number(url.searchParams.get("before") ?? 0) || undefined));
    if (p === "/admin/dash/agent-coach-merge" && req.method === "POST") {
      const b = (await req.json()) as { batches?: never[]; total?: number };
      return json(await coachMerge(env, b.batches ?? [], Number(b.total ?? 0)));
    }

    if (p === "/admin/dash/sent") {
      const camp = url.searchParams.get("campaign") ?? effectiveValues(env, (await loadSettings(env)).map).BATCH_CAMPAIGN;
      const rows = await sb<{ contact_id: string; contact_name: string | null; phone_e164: string | null; body: string | null; status: string; sent_at: string | null; account: string }[]>(env, "GET", `messages?campaign=eq.${enc(camp)}&status=in.(sent,failed,skipped,sending)&order=sent_at.desc.nullslast&limit=300&select=contact_id,contact_name,phone_e164,body,status,sent_at,account`);
      const ids = rows.map((r) => r.contact_id);
      const replied = new Set<string>();
      if (ids.length) {
        const inb = await sb<{ contact_id: string }[]>(env, "GET", `messages?direction=eq.inbound&contact_id=in.(${ids.slice(0, 150).map(enc).join(",")})&select=contact_id&limit=1000`);
        inb.forEach((x) => replied.add(x.contact_id));
      }
      return json({ campaign: camp, rows: rows.map((r) => ({ ...r, replied: replied.has(r.contact_id) })) });
    }

    if (p === "/admin/dash/followups") {
      const rows = await sb<unknown[]>(env, "GET", `messages?campaign=eq.${url.searchParams.get("campaign") === "agent" ? "agent" : DASH_CAMPAIGN}&direction=eq.outbound&status=in.(pending_approval,approved,sent,skipped,failed)&order=created_at.desc&limit=60&select=id,account,contact_id,contact_name,phone_e164,body,status,segment,created_at,sent_at`);
      return json({ rows });
    }
    if (p === "/admin/dash/followup-action" && req.method === "POST") {
      const b = (await req.json()) as { id?: string; action?: string; body?: string };
      if (!b.id) return json({ error: "id needed" }, 400);
      if (b.action === "approve") {
        const patch: Record<string, string> = { status: "approved" };
        if (typeof b.body === "string" && b.body.trim()) patch.body = b.body.trim().slice(0, 320);
        await sb(env, "PATCH", `messages?id=eq.${enc(b.id)}&campaign=in.(${DASH_CAMPAIGN},agent)&status=eq.pending_approval`, patch, "return=minimal");
        return json({ ok: true });
      }
      if (b.action === "skip") {
        const gone = await sb<{ id: string; segment: string | null }[]>(env, "PATCH", `messages?id=eq.${enc(b.id)}&campaign=in.(${DASH_CAMPAIGN},agent)&status=in.(pending_approval,approved)&select=id,segment`, { status: "skipped" }, "return=representation");
        // A Dunzo booking text the owner skipped is not tried again (src/dzbooktext.ts).
        if (gone.some((m) => (m.segment ?? "").startsWith("sched:"))) await (await import("./dzbooktext")).markRejected(env, b.id).catch(() => undefined);
        return json({ ok: true });
      }
      return json({ error: "unknown action" }, 400);
    }
    if (p === "/admin/dash/dash-sample" && req.method === "POST") {
      const b = (await req.json()) as { instructions?: string; dials?: Dials };
      const o = { instructions: (b.instructions ?? "").trim() || DEFAULTS.dash, dials: b.dials ?? {} };
      const promo = await writeFollowUp(env, { kind: "promo", firstName: "Dave", nth: 1, history: ["US: Hi Dave, it's Dunzo Gutters. Before the rains: gutter cleaning is $259 for a single story home or $359 for two stories. Reply 1 or 2 and we'll text you a quote to approve and pay online."] }, o);
      const quote = await writeFollowUp(env, { kind: "quote", firstName: "Dave", nth: 1, stories: 1, history: ["US: Hi Dave, it's Dunzo Gutters. Before the rains: gutter cleaning is $259 for a single story home or $359 for two stories.", "CUSTOMER: 1", "US: Single story, got it. Is the job at 12 Oak Ave?", "CUSTOMER: yes, my wife says the back gutter overflows", "US: Sorted, here's your quote: [link]"] }, o);
      return json({ promo, quote });
    }

    if (p === "/admin/dash/roadmap") return json({ lanes: LANES, items: ROADMAP, tools: TOOLS });

    if (p === "/admin/dash/sales-report") {
      const { salesReport } = await import("./salesreport");
      const { map } = await loadSettings(env);
      return json(await salesReport(env, effectiveValues(env, map).BATCH_CAMPAIGN));
    }
    if (p === "/admin/dash/ops-report") {
      const { opsReport } = await import("./opsreport");
      return json(await opsReport(env));
    }
    if (p === "/admin/dash/director") {
      const r = await directorReport(env, acct === "dunzo" || acct === "lights" ? acct : null);
      return json(r);
    }

    if (p === "/admin/dash/agents") {
      // Show what is really switched on right now, not just what has been built.
      const eff = effectiveValues(env, (await loadSettings(env)).map);
      const paused = eff.PAUSE_ALL === "true";
      const by = (mode: string, what: string) => paused ? { label: "Paused", tone: "o", note: "Everything is paused." }
        : mode === "live" || mode === "auto" ? { label: "Live", tone: "g", note: "" }
        : mode === "approve" ? { label: "Live, you approve", tone: "g", note: "Writes follow ups that wait on your Approvals page." }
        : mode === "test" ? { label: "Test only", tone: "o", note: `Built and working, but ${what} is set to Test in Settings, so it only acts on contacts tagged bot-test.` }
        : { label: "Switched off", tone: "", note: `Built, but ${what} is switched off in Settings.` };
      const { dashMode: dashModeNow } = await import("./chaser");
      // The agents and flows each one runs are switched on from the Flows page: the card says what is really on.
      const { agentModes } = await import("./agentlive");
      const { liveSet } = await import("./flowlive");
      const am = agentModes(eff.AGENTS_MODE), fl = liveSet({ ...env, FLOWS_LIVE: eff.FLOWS_LIVE } as Env);
      const byKeys = (m: { keys?: string[]; always?: boolean }) => {
        if (!m.keys?.length) return null;
        // "bot" is Gus himself (Settings, the bot): live, or test, counts as on for the agents that work through him.
        const on = m.keys.map((k) => k === "bot" ? (eff.BOT_MODE === "live" || eff.BOT_MODE === "test" ? "auto" : "off") : am[k] ?? (fl.has(k) ? "auto" : "off"));
        if (paused) return by("off", "");
        if (on.every((x) => x === "off")) return m.always ? { label: "Live", tone: "g", note: "Some of this is switched off on the Flows page." } : { label: "Switched off", tone: "", note: "Built, but switched off on the Flows page." };
        const part = on.includes("off") ? " Some of this is still switched off on the Flows page." : "";
        return on.includes("auto") ? { label: "Live", tone: "g", note: part.trim() } : { label: "Live, you approve", tone: "g", note: ("Its texts wait on your Approvals page." + part).trim() };
      };
      const mates = MATES.map((m) => {
        if (m.state !== "live") return m;
        // Agents with one switch of their own: shown as that switch is set (preview and trial are not live yet).
        const mode = (m as { mode?: string }).mode;
        if (mode) {
          const v = String((eff as unknown as Record<string, string>)[mode] ?? "");
          const st = v === "live" || v === "on" ? { label: "Live", tone: "g" } : v === "approve" ? { label: "Live, you approve", tone: "g", note: "Its texts wait on your Approvals page." } : v === "off" ? { label: "Switched off", tone: "" } : { label: v === "plan" ? "Trial" : "Preview", tone: "o", note: "Running in preview: it works everything out and shows it in the app, but sends and changes nothing." };
          return { ...m, ...st };
        }
        const legacy = m.name === "Gus" || m.name === "Relay" ? by(eff.BOT_MODE, "the bot") : m.name === "Flash" ? by(eff.PHOTO_MODE, "photo handling") : m.name === "Dash" ? by(dashModeNow(eff.DASH_MODE, eff.DASH_AUTO_FROM, new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date())), "follow ups") : null;
        const k = byKeys(m as { keys?: string[]; always?: boolean });
        // Two switches (Flash, Dash): whichever is on wins.
        // Test only or paused on the old switch is always shown as it is; otherwise whichever switch is on wins.
        const st = legacy && k ? (legacy.tone !== "" || k.tone === "" ? legacy : k) : legacy ?? k;
        return st ? { ...m, ...st } : m;
      });
      return json({ mates, flows: WORKFLOWS, safety: SAFETY_RULES, prompt: systemPrompt({ firstName: "Customer" } as BotFacts), knowledge: BUSINESS_KNOWLEDGE });
    }

    return json({ error: "not found" }, 404);
  } catch (e) {
    return json({ error: errorText(e, 500) }, 502);
  }
}

/** Which list a promo text came from, by the account it goes from and its segment. Pure. */
export function sourceOf(account: string, segment: string | null): string {
  const seg = segment ?? "";
  if (seg.startsWith("import-dunzo")) return "Dunzo Jobber, added to GoHighLevel";
  if (seg.startsWith("import-lights")) return "Santa's Lights Jobber, added to GoHighLevel";
  if (seg.startsWith("lights-") || account === "lights") return "Santa's Lights Jobber, already in GoHighLevel";
  return "Dunzo GoHighLevel list";
}

export const SOURCE_ORDER = ["Dunzo GoHighLevel list", "Santa's Lights Jobber, already in GoHighLevel", "Dunzo Jobber, added to GoHighLevel", "Santa's Lights Jobber, added to GoHighLevel"];

/** Promo counts for each list: sent, still to send, held back, replied (has a conversation) and opted out. Pure. */
export function promoSources(rows: { status: string; account: string; segment: string | null; contact_id: string }[], talked: Set<string>, stops: Set<string>) {
  const by = new Map<string, { source: string; sent: number; toSend: number; held: number; replied: number; optedOut: number }>();
  for (const name of SOURCE_ORDER) by.set(name, { source: name, sent: 0, toSend: 0, held: 0, replied: 0, optedOut: 0 });
  for (const r of rows) {
    const name = sourceOf(r.account, r.segment);
    const x = by.get(name) ?? { source: name, sent: 0, toSend: 0, held: 0, replied: 0, optedOut: 0 };
    by.set(name, x);
    if (r.status === "sent") {
      x.sent++;
      if (stops.has(r.contact_id)) x.optedOut++;
      else if (talked.has(r.contact_id)) x.replied++;
    } else if (r.status === "approved" || r.status === "sending") x.toSend++;
    else if (r.status === "held" || r.status === "parked" || r.status === "failed") x.held++;
  }
  return [...by.values()].filter((x) => x.sent + x.toSend + x.held > 0);
}
