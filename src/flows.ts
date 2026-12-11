import type { Account } from "./types";

/**
 * Flows: the app's own copy of each Zap (see docs/zap-map.md).
 * Each flow is described here step by step so the dashboard can draw it, and has a planner that turns one real event
 * into the list of things the flow would do. In watch mode that plan is only written down. Nothing is changed anywhere.
 */
export type AppName = "GoHighLevel" | "Jobber" | "Quo" | "CompanyCam" | "Scoreboard" | "AI" | "Filter" | "Clock" | "You";
export interface FlowStep { app: AppName; title: string; detail?: string; paths?: { label: string; steps: FlowStep[] }[] }
export interface FlowDef { key: string; account: Account; title: string; zap: string; what: string; trigger: FlowStep; steps: FlowStep[]; kind?: "zap" | "agent"; ours?: string }

const NAME = { dunzo: "Dunzo Gutters", lights: "Santa's Lights" } as const;
const PIPELINE = { dunzo: "Lead Nurture Pipeline 2027", lights: "the Santa's Lights pipeline" } as const;
/** Full stage ids, exactly as the live Zaps use them (docs/zap-map.md). */
export const STAGE_IDS: Record<Account, { pipeline: string; quoteSent: string; quoteApproved: string; jobScheduled: string; jobUnscheduled: string; lost: string }> = {
  dunzo: { pipeline: "zsWyKWFJMybbPdMehZFE", quoteSent: "f52cb263-87c1-44e8-960e-cc98cded9a9a", quoteApproved: "5458517f-9c63-4a76-ad72-71baf2807190", jobScheduled: "84a0da26-172e-4b29-a4ab-f2d8b4652aef", jobUnscheduled: "5cdeb439-5a5f-4401-a09b-ecd67bd3b8cb", lost: "092b835e-90cb-4146-a2ab-12510de4b176" },
  lights: { pipeline: "wfoJW8c5BbVDhZ7BiKo6", quoteSent: "904ff8d0-e002-44a0-8b1e-6f033fd1fa33", quoteApproved: "1e5570bf-692f-479c-a642-dbe960640482", jobScheduled: "3d0ccc37-1635-48e6-9fdb-56ccf7fa3f1a", jobUnscheduled: "c387daa8-a192-4af1-8343-2f13c640a0e6", lost: "8c3828b4-45e6-4ac4-b76e-40b9df4a010c" },
};
/** Every Zap flow that can go live (the agent flows stay with their own agents). */
export const LIVE_FLOWS = ["new_lead", "quote_sent", "quote_approved", "job_created", "job_schedule", "job_completed", "archived_lost", "contact_update", "quo_out", "quo_in", "quo_transcript", "cc_project", "booking_made", "booking_off", "lead_lost", "lead_intake", "td_bistro", "sb_lead", "sb_quote", "sb_sold", "sb_installed"];
/** Stage ids from the live Zaps, kept for the day a flow goes live. */
export const STAGES: Record<Account, Record<string, string>> = {
  dunzo: { pipeline: "zsWyKWFJMybbPdMehZFE", newLead: "86aa38d0-656c-46b5-bbad-c2b5cc6fd36a", quoteSent: "f52cb263", quoteApproved: "5458517f-9c63-4a76-ad72-71baf2807190", jobScheduled: "84a0da26", jobUnscheduled: "5cdeb439", lost: "092b835e-90cb-4146-a2ab-12510de4b176" },
  lights: { pipeline: "wfoJW8c5BbVDhZ7BiKo6", newLead: "4aa2b2ed", quoteSent: "904ff8d0", quoteApproved: "1e5570bf", jobScheduled: "3d0ccc37", jobUnscheduled: "c387daa8", lost: "8c3828b4-45e6-4ac4-b76e-40b9df4a010c" },
};

const ghlContact = (tag: string): FlowStep => ({ app: "GoHighLevel", title: "Add or update the contact", detail: `Name, phone, email and address from Jobber. Adds the tag ${tag}.` });
const ghlStage = (stage: string, extra = ""): FlowStep => ({ app: "GoHighLevel", title: `Move the lead to ${stage}`, detail: extra || undefined });

function forCompany(a: Account): FlowDef[] {
  const n = NAME[a], lostTag = a === "dunzo" ? "dunzo lost" : "lights lost";
  const f = (key: string, title: string, zap: string, what: string, trigger: FlowStep, steps: FlowStep[]): FlowDef => ({ key, account: a, title, zap, what, trigger, steps });
  return [
    f("new_lead", "New lead to Jobber", a === "dunzo" ? "Dunzo 2027 New Lead Stage to Jobber Client Creation" : "Santas Lights - New Lead Created or Existing Client Lead From GHL To Jobber Coming In From Website",
      "A new lead from the website form or the phone form is copied into Jobber, with its tags and the summary of what they asked for.",
      { app: "GoHighLevel", title: "A lead moves to New Lead", detail: `In ${PIPELINE[a]}.` },
      [{ app: "Jobber", title: "Find the client, or create them", detail: "Matches by phone number as well as email, so no duplicate clients. The Zap matches by email only." },
       { app: "Jobber", title: "Add the lead's tags to the client", detail: "Every tag on the GoHighLevel contact." },
       { app: "Jobber", title: "Add the quote request summary as a note", detail: "From the latest_quote_summary field. Skipped if the same note is already there, so no duplicates." }]),
    f("booking_made", a === "dunzo" ? "Appointment booked" : "Walkthrough booked", a === "dunzo" ? "GoHighLevel workflow: 01B. Update Pipeline When A Booking Is Made" : "GoHighLevel workflow: 03A. Update Pipeline When A Booking Is Made - Lights",
      "When a customer books on one of the booking calendars, the lead goes to Appointment Set and the booking reaches Jobber. The GoHighLevel workflow only moved the stage, so a lead who booked from the website chat never reached Jobber.",
      { app: "GoHighLevel", title: "A visit is booked on a booking calendar", detail: "Read from the calendars themselves. Team tasks that sit on the calendar are ignored." },
      [{ app: "GoHighLevel", title: "Move the lead to Appointment Set", detail: "Only from an earlier stage. A lead that already has a quote is never pulled back. If there is no lead, one is created with Clark as owner." },
       { app: "GoHighLevel", title: "Take off the cancelled and no show tags" },
       { app: "Jobber", title: "Find the client, or create them", detail: "A new client goes through the same steps as any new lead, spam check included." },
       { app: "Jobber", title: "Add the visit time as a note", detail: "Skipped if the same note is already there." }]),
    f("booking_off", a === "dunzo" ? "Appointment cancelled or missed" : "Walkthrough cancelled or missed", a === "dunzo" ? "GoHighLevel workflow: 03B. Update Pipeline When A Booking Is Cancelled" : "GoHighLevel workflow: 03B. Update Pipeline When A Booking Is Cancelled - Lights",
      "When a booking is cancelled or the customer does not show, the lead is tagged and noted so it shows on the walkthroughs waiting list. The GoHighLevel workflow moved it to a stage that has been removed.",
      { app: "GoHighLevel", title: "A booking is cancelled or marked no show" },
      [{ app: "Filter", title: "Do they already have another visit booked?", detail: "Then they only moved the time, and nothing is done." },
       { app: "GoHighLevel", title: "Tag the contact appointment cancelled or no show", detail: "The lead stays in Appointment Set. It is not moved back to New Lead, because that would start the photo requests again." },
       { app: "Jobber", title: "Add a note on the client" }]),
    f("lead_intake", "New lead comes in", a === "dunzo" ? "GoHighLevel workflows: 01A. New Web Lead (its team texts) and 01B. Internal Lead Capture - Dunzo" : "GoHighLevel workflows: 01A. Quote Requested From Website Or Internal Lead and 01B. Internal Lead Capture - Lights",
      "Every new lead gets Clark as owner, the tags from the team's lead form, the right stage, and a text to the team. The GoHighLevel workflows did this in two places with a copy of the same steps for every service.",
      { app: "GoHighLevel", title: "A lead is created", detail: "In New Lead, Photos Received, or the stage the team's lead form drops it in. Once per lead." },
      [{ app: "GoHighLevel", title: "Make Clark the owner and the assigned user", detail: "If a person changes it afterwards, the app never changes it back." },
       { app: "GoHighLevel", title: "Add the service and lead source from the team's lead form as tags", detail: "Plus internal lead. Only for leads the team took themselves." },
       { app: "GoHighLevel", title: "Move a lead from the team's form to its stage", detail: "Photos Received if the form has photos on it, otherwise New Lead." },
       { app: "GoHighLevel", title: "Write the quote request summary on the contact", detail: "For a lead from the team's form that has none. It reaches Jobber as a note with the rest." },
       { app: "GoHighLevel", title: "Text the team that a lead has come in", detail: "To the numbers on the Settings page. No numbers there, no text." }]),
    f("lead_lost", "Lead marked lost", `GoHighLevel workflow: 05A. Objection Handling${a === "dunzo" ? "" : " - Lights"}`,
      "When a lead is put in Lost or marked lost, by a person or by the app, its tags are tidied, its open quotes in Jobber are archived and it is taken off the board. The GoHighLevel workflow fixed the tags and deleted the lead, and Jobber was left with the quote still open.",
      { app: "GoHighLevel", title: "A lead lands in the Lost stage" },
      [{ app: "GoHighLevel", title: `Tag the contact ${lostTag}`, detail: "And take off quote sent, quote approved and the job tags." },
       { app: "Jobber", title: "Is anything live for them?", detail: "An approved quote, or a job that is booked or underway. If so nothing is archived and the lead is left in Lost for a person to look at." },
       { app: "Jobber", title: "Archive their open quotes", detail: "Drafts and quotes still waiting on an answer. The client and their history stay." },
       { app: "Jobber", title: "Add a note on the client", detail: "The date, and which quotes were archived." },
       { app: "GoHighLevel", title: "Mark the lead lost", detail: "It leaves the open pipeline but keeps its history. The GoHighLevel workflow deleted it." }]),
    f("quote_sent", "Quote sent", `${a === "dunzo" ? "Dunzo 2027 -  Quote Sent From Jobber to GHL" : "Santas Lights- Quote Sent From Jobber to GHL"}`,
      "When a quote goes out in Jobber, the lead moves to Quote Sent and the quote details are noted on it.",
      { app: "Jobber", title: "A quote is sent" },
      [{ ...ghlContact("quote sent"), detail: "Name, phone, email and address from Jobber, the Jobber client link, the date, and the tag quote sent." },
       ghlStage("Quote Sent", "Adds a note with the quote number, each item, its description and the price.")]),
    f("quote_approved", "Quote approved", `${a === "dunzo" ? "Dunzo 2027- Quote Approved from Jobber To GHL" : "Santas Lights- Quote Approved from Jobber To GHL"}`,
      "When the customer approves a quote in Jobber, the lead moves to Quote Approved.",
      { app: "Jobber", title: "A quote is approved" }, [ghlContact("quote approved"), ghlStage("Quote Approved", "Notes the quote number.")]),
    f("job_created", "Job created", `${a === "dunzo" ? "Dunzo 2027 - Job Created & Scheduled from Jobber To GHL" : "Santas Lights - Job Created & Scheduled from Jobber To GHL"}`,
      "When a job is created in Jobber, the lead moves to Job Scheduled.",
      { app: "Jobber", title: "A new job is created" }, [ghlContact("job scheduled"), ghlStage("Job Scheduled")]),
    f("job_schedule", "Job scheduled or unscheduled", `${a === "dunzo" ? "Dunzo 2027 - Scheduled And UnScheduled Jobs In Jobber" : "Santas Lights - Scheduled And UnScheduled Jobs In Jobber"}`,
      "Keeps the lead in step when a job's schedule changes in Jobber.",
      { app: "Jobber", title: "A job changes" },
      [{ app: "Filter", title: "Which way did it change?", paths: [
        { label: "It now has a date", steps: [ghlContact("job scheduled"), { app: "GoHighLevel", title: "Take off the tag job unscheduled" }, ghlStage("Job Scheduled")] },
        { label: "Its date was removed", steps: [ghlContact("job unscheduled"), { app: "GoHighLevel", title: "Take off the tag job scheduled" }, ghlStage("Job Unscheduled")] }] }]),
    f("job_completed", "Job completed", `${a === "dunzo" ? "Dunzo 2027 - Job Completed Jobber To GHL" : "Santas Lights - Job Completed Jobber To GHL"}`,
      "When a job is closed in Jobber, the customer is tagged as won and the lead is finished. This also does what the GoHighLevel workflow Job Closed did.",
      { app: "Jobber", title: "A job is completed" }, [{ ...ghlContact("job closed"), detail: `Name, phone, email and address from Jobber, and the tags job closed and ${a === "dunzo" ? "dunzo won" : "lights won"}.` },
       { app: "Jobber", title: "Do they have another job still to be done?", detail: "If so the lead stays where it is until the last job closes. The GoHighLevel workflow removed it on the first." },
       { app: "GoHighLevel", title: "Take off the old status tags", detail: "Quote sent, quote approved, job scheduled, job unscheduled, lost, photos received and new lead. The won tag, lead sources and services stay." },
       { app: "GoHighLevel", title: "Mark the lead won", detail: "It leaves the open pipeline but keeps its history. The GoHighLevel workflow deleted it." }]),
    f("archived_lost", "Archived to Lost", `${a === "dunzo" ? "Dunzo 2027 Jobber Archived Lead To Lost In GHL" : "Santas Lights Jobber Archived Lead To Lost In GHL"}`,
      "When a job is archived in Jobber, the lead is marked Lost. Careful: finished jobs get archived too, so the Zap marks paying customers as Lost.",
      { app: "Jobber", title: "A job changes" },
      [{ app: "Filter", title: "Only carry on if the job is archived", detail: "The app also checks whether the job was actually completed. If it was, this is a finished customer, not a lost lead, and it would stop here." },
       ghlStage("Lost", `Adds the tag ${lostTag}.`)]),
    f("contact_update", "Contact details updated", `${a === "dunzo" ? "Dunzo 2027- Update Contact Details From Jobber To GHL" : "Santas Lights- Update Contact Details From Jobber To GHL"}`,
      "When a client's details are edited in Jobber, the GoHighLevel contact is brought up to date.",
      { app: "Jobber", title: "A client is edited" }, [{ app: "GoHighLevel", title: "Update the contact", detail: "Name, phone, email and address. Adds the tag contact details updated." }]),
    f("quo_out", "Text sent from Quo", `${a === "dunzo" ? "Dunzo 2027- Outgoing Message From Quo To GHL Trigger" : "Santas Lights - Outgoing Message From Quo To GHL Trigger"}`,
      "A text the team sends from the Quo line is saved on the customer's GoHighLevel contact.",
      { app: "Quo", title: "The team sends a text", detail: `On the ${n} line.` }, [{ app: "GoHighLevel", title: "Save the text as a note on the contact", detail: "Finds the contact by the customer's number. An unknown number is only added when Jobber knows who it is, so suppliers and wrong numbers never become nameless contacts." }]),
    f("quo_in", "Text received in Quo", `${a === "dunzo" ? "Dunzo 2027- Incoming Message From Quo To GHL Trigger" : "Santas Lights- Incoming Message From Quo To GHL Trigger"}`,
      "Every text a customer sends to the Quo line is saved on their GoHighLevel contact. The Zap paid an AI to label each one positive or negative and only kept those. That step is gone.",
      { app: "Quo", title: "A customer sends a text", detail: `To the ${n} line.` },
      [{ app: "GoHighLevel", title: "Save the text as a note on the contact", detail: "Finds the contact by the customer's number. An unknown number is only added when Jobber knows who it is, so suppliers and wrong numbers never become nameless contacts." }]),
    f("quo_transcript", "Call transcript from Quo", `${a === "dunzo" ? "Dunzo 2027 Quo Transcript to LeadConnector Contact Update" : "Santas Lights Quo Transcript to LeadConnector Contact Update"}`,
      "When Quo finishes transcribing a phone call, the transcript is saved on the customer's GoHighLevel contact.",
      { app: "Quo", title: "A call is transcribed", detail: `On the ${n} line.` }, [{ app: "GoHighLevel", title: "Save the transcript as a note on the contact", detail: "Finds the contact by the caller's number. An unknown number is only added when Jobber knows who it is, so suppliers and wrong numbers never become nameless contacts." }]),
    f("cc_project", "New client to CompanyCam", `${a === "dunzo" ? "Dunzo 2027 - Jobber new client to CompanyCam project" : "Jobber new client to CompanyCam project - Santas Lights"}`,
      "Every new Jobber client gets a CompanyCam project, ready for the crew's photos.",
      { app: "Jobber", title: "A new client is created" }, [{ app: "CompanyCam", title: "Create a project", detail: "Named after the client, with their street, city and postcode. Skipped if a project with that name and address already exists." }]),
  ];
}

const sb = (key: string, title: string, zap: string, trigger: string, stage: string, sum: boolean): FlowDef => ({
  key, account: "lights", title, zap, what: `Tells the marketing scoreboard about each ${trigger.toLowerCase()}, so ad spend can be matched to real sales. Santa's Lights only.`,
  trigger: { app: "Jobber", title: trigger },
  steps: [...(sum ? [{ app: "Filter" as const, title: "Add up the line item prices" }] : []), { app: "Scoreboard", title: `Send it to the scoreboard as "${stage}"`, detail: "Name, phone, email, address and the amount." }],
});

/** Santa's Lights only: what hangs off a takedown being closed (owner, 2026-12-08). */
const TAKEDOWN_BISTRO: FlowDef = { key: "td_bistro", account: "lights", title: "Takedown: bistro lighting draft", zap: "New: not in Zapier or GoHighLevel",
  what: "When a takedown is closed, the crew's photos are looked at for an outdoor living space where bistro lighting would suit. If there is one, a bistro quote is made in Jobber and left as a draft with no prices. Nothing goes to the customer, and the draft is marked not to be sent before March 1.",
  trigger: { app: "Jobber", title: "A takedown task or visit is closed", detail: "From the first takedown day (January 2). Once per customer per season." },
  steps: [{ app: "CompanyCam", title: "Find the photos from the takedown", detail: "Waits up to two hours for them. No photos, nothing is done." },
    { app: "Filter", title: "Do they already have a bistro quote or bistro lighting?", detail: "Then nothing is done." },
    { app: "AI", title: "Is there a patio, deck, pergola or backyard seating area that would suit?", detail: "Only a clear yes counts." },
    { app: "Jobber", title: "Make a draft quote from the Bistro Lighting template", detail: "Left as a draft, with a pinned note saying where, why, and not before March 1." },
    { app: "GoHighLevel", title: "Tag the contact bistro opportunity" }] };

export const FLOWS: FlowDef[] = [
  ...forCompany("dunzo"), ...forCompany("lights"), TAKEDOWN_BISTRO,
  sb("sb_lead", "Scoreboard: new lead", "Jobber new client to Webhooks", "A new client is created", "lead", false),
  sb("sb_quote", "Scoreboard: quote sent", "scoreboard - quote sent", "A quote is sent", "quote", true),
  sb("sb_sold", "Scoreboard: quote approved", "scoreboard - quote approved", "A quote is approved", "sold", true),
  sb("sb_installed", "Scoreboard: job closed", "scoreboard - job closed", "A job is completed", "installed", true),
];

// ---------- The GoHighLevel Agent Studio agents, rebuilt (see docs/ghl-agents/SUMMARY.md) ----------
/** The fixed wording the GHL agents send today, kept word for word where it is fixed. */
export const AGENT_TEXT = {
  dunzo: {
    photoRequest: "Thanks for requesting a quote. Could you please send through a few pictures so we can give you an accurate price?",
    photoThanks: "Awesome, thank you so much for sending those photos over! We got them, and our team will take a look so we can get your quote sorted. We really appreciate it!",
    outOfArea: "Thanks for reaching out. We only serve in and around Sacramento, so unfortunately we would not be able to help with this address.",
    // Roheeni, 2026-12-11: say we are booked out about 2 weeks, go by route and text the day before (Jobber's reminder).
    approved: (first: string) => `Hi${first ? " " + first : ""}, thank you for approving your quote! We're booked out about 2 weeks at the moment and we go by route, so we'll text you the day before we come out. You don't need to be home as long as the crew can get to the outside of the house and any gates.`,
  },
  lights: {
    photoRequest: "Thanks for requesting a quote. Could you please send through a few pictures so we can prepare it accurately? Photos of the front, left side, right side and back of the house are helpful. If you only need work on a specific part of the house, just send clear photos of that area.",
    photoThanks: "Awesome, thank you so much for sending those photos over! We got them, and our team will take a look so we can move your lighting project to the next step. We really appreciate it!",
    outOfArea: "Thanks for reaching out. We only serve in and around Sacramento, so unfortunately we would not be able to help with this address.",
    approved: (first: string) => `Hi${first ? " " + first : ""}, this is the Santa's Lights team. Thank you for approving your lighting quote! We're already working on getting your job scheduled and will be in touch soon with the next steps.`,
  },
} as const;

const SAFE: FlowStep = { app: "Filter", title: "Is it safe to text this person right now?", detail: "Not opted out, not on do not disturb, between 8am and 8pm, nobody on the team has just phoned them, and they have not had this message already. The GoHighLevel agents skip most of these checks." };

function agentsFor(a: Account): FlowDef[] {
  const dz = a === "dunzo";
  const T = AGENT_TEXT[a];
  const f = (key: string, title: string, ours: string, zap: string, what: string, trigger: FlowStep, steps: FlowStep[]): FlowDef => ({ key, account: a, title, zap, what, trigger, steps, kind: "agent", ours });
  const list: FlowDef[] = [
    f("ag_photos", "Photos: ask, remind, thank", dz ? "Flash" : "Rudolph", dz ? "01. Take Off and 02. Dunzo KB Photo Assistant" : "01. Take Off and 02. Mr Photos Received",
      "Asks a new lead for photos so the team can quote, reminds them, and thanks them when the photos arrive. Two GoHighLevel agents do this today and can both thank the same customer. Here it is one agent.",
      { app: "GoHighLevel", title: "A new lead arrives in New Lead" },
      [{ app: "Filter", title: "Should this lead be left alone?", detail: "Stops if they used the AI visualizer on the website, if photos are already there, or if they are part of a promo.", paths: [
          { label: "Address is clearly outside the area", steps: [{ app: "GoHighLevel", title: "Text a polite no", detail: `"${T.outOfArea}"` }, { app: "GoHighLevel", title: "Tag ghost and move to Lost" }] },
          { label: "Photos are already there", steps: [{ app: "GoHighLevel", title: "Tag photos received, move to Photos Received", detail: "No message." }] },
          { label: "No photos yet", steps: [SAFE, { app: "GoHighLevel", title: "Text the photo request", detail: `"${T.photoRequest}" plus what to photograph for that service.` }, { app: "Clock", title: "Remind at 9am", detail: "Next morning, then daily for 2 days, every second day for the rest of week 1, twice in week 2, once in week 3, then stop and tell the team. The GoHighLevel version has no end." }] }] },
       { app: "GoHighLevel", title: "When photos arrive: thank them once", detail: `"${T.photoThanks}" Then tag photos received and move to Photos Received.` }]),
    f("ag_followup", "Follow up after a quote", dz ? "Dash" : "Dasher", dz ? "03.Lead Follow-Up" : "03. Post Quote Lead Follow-Up",
      "Checks the quote arrived, answers questions, and follows up while the quote is open. Written fresh each time, as the team." + (dz ? " The GoHighLevel version writes as Clark by name." : ""),
      { app: "Jobber", title: "A quote is sent" },
      [{ app: "Clock", title: "Wait 10 minutes" }, SAFE,
       { app: "AI", title: "Text a short check that the quote came through", detail: "Once per quote and household. Skipped if anyone has already confirmed it with them." },
       { app: "AI", title: "Answer questions from what is approved", detail: "Free quotes, firm price before work, licensed and insured, the guarantee. Anything about exact price, availability, refunds or a complaint goes to the team." },
       { app: "Clock", title: "Follow up while the quote is open", detail: "No more than one message in 3 hours and never the same purpose twice in a day. Holds off for a week if they ask for time." }]),
    f("ag_approved", "Thank you when a quote is approved", dz ? "Dash" : "Dasher", "04. Quote Approval SMS",
      "One thank you text when a customer approves their quote. The wording is fixed, so it needs no AI.",
      { app: "Jobber", title: "A quote is approved" },
      [SAFE, { app: "GoHighLevel", title: "Text the thank you, once", detail: `"${T.approved("{first name}")}"` }]),
    f("ag_rehash", "Monthly review of old leads", "Maverick", dz ? "05.Rehash Reviewer (not published in GoHighLevel)" : "06. Rehash Follow-Up Reviewer (not published in GoHighLevel)",
      "On the 1st of each month, reads the leads sitting in Rehash and writes a follow up plan for the team. It never texts a customer.",
      { app: "Clock", title: "The 1st of the month, 9am" },
      [{ app: "GoHighLevel", title: "Read every lead in Rehash", detail: "Notes, conversation and quote history." }, { app: "AI", title: "Write a follow up plan", detail: "Who is worth another try, why, and a suggested message for a person to send." }, { app: "You", title: "Shown on the Director page for you to act on" }]),
    f("ag_audit", "Daily lead report", "Maverick", dz ? "06.Daily Sales Auditor (not published in GoHighLevel)" : "05. Daily Audit Police (not published in GoHighLevel)",
      "Each evening, checks every open lead and reports what moved, what is stuck, and what the agents and flows did that day.",
      { app: "Clock", title: `Every day, ${dz ? "8pm" : "9pm"}` },
      [{ app: "GoHighLevel", title: "Read today's leads, stages and messages" }, { app: "AI", title: "Write the bottom line", detail: "What moved, what is stuck, what needs a person tomorrow." }, { app: "You", title: "Shown on the Director page" }]),
  ];
  list.push(f("ag_details", "Quote details to a new lead", dz ? "Dash" : "Rudolph", dz ? "GoHighLevel workflow: 01A. New Web Lead (its customer text)" : "GoHighLevel workflow: 01A. Quote Requested From Website Or Internal Lead (its customer text and email)",
    "When a new lead comes in, they get one text with the details of the quote they asked for, and the same by email when the agent is set to send by itself. Signed as the team: the GoHighLevel one signed as Clark.",
    { app: "GoHighLevel", title: "A lead is created", detail: "Two minutes after, so its details are in place." },
    [{ app: "Filter", title: "Have their details already gone out?", detail: "From GoHighLevel, the team or the app. Then nothing is sent, so nobody gets it twice while the GoHighLevel workflow is still on." }, SAFE,
     { app: "GoHighLevel", title: "Text their quote details", detail: "Fixed wording around what they asked for. A summary with a price that is not approved is left out." },
     { app: "GoHighLevel", title: "Email the same", detail: "Only when the agent is on auto." }]));
  list.push(f("ag_rebook", "Rebook after a cancelled or missed visit", "Cal", "New: not in GoHighLevel",
    "When a customer cancels a visit or does not show, one text with the link to pick a new time. GoHighLevel's own calendar still sends its standard confirmation and reminder texts.",
    { app: "GoHighLevel", title: "A booking is cancelled or marked no show" },
    [{ app: "Filter", title: "Do they already have another visit booked?", detail: "Then nothing is sent." }, SAFE,
     { app: "GoHighLevel", title: "Text one line with the booking link", detail: "Fixed wording, signed as the team. Once per booking, and never for a visit that fell through more than two days ago." }]));
  if (!dz) list.push(
    f("ag_requote", "Takedown: repeat quote for next season", "Dasher", "New: not in GoHighLevel",
      "When a takedown is closed, the customer gets the same display quoted for next Christmas at the same price, with a $100 deposit to hold their place. It goes by text and email. On approve, the draft waits in Jobber for a person to send it.",
      { app: "Jobber", title: "A takedown task or visit is closed", detail: "From the first takedown day (January 2). Once per customer per season." },
      [{ app: "Jobber", title: "Find this season's Christmas job", detail: "Stops if there is none with a price, or if they already have a quote for next season." }, SAFE,
       { app: "Jobber", title: "Make the repeat quote with a $100 deposit", detail: "The same lines and prices as this season's job." },
       { app: "GoHighLevel", title: "Text and email the quote link", detail: "Fixed wording, signed as the team. Once only." }]));
  if (!dz) list.push(
    f("ag_resend", "August: resend the January quotes", "Dasher", "New: not in GoHighLevel",
      "What Clark did by hand every August. Repeat customers who have not taken their January quote get it again on August 2, then a check in on Aug 23, Sep 13, Oct 4, Oct 25 and Nov 15. Nothing after Thanksgiving. Each customer stops as soon as they book, say no, or the quote is no longer waiting.",
      { app: "Clock", title: "August 2 to Thanksgiving, 5pm to 8pm Pacific" },
      [{ app: "Jobber", title: "Christmas quotes made January to July that are still waiting", detail: "Skips anyone who took another Christmas quote or has a Christmas job booked this year." }, SAFE,
       { app: "GoHighLevel", title: "August 2: the quote link again", detail: "Fixed wording, signed as the team." },
       { app: "AI", title: "Then five check ins, three weeks apart", detail: "Written fresh from the conversation, with the quote link. No price and no install date. A missed one is never sent late." }]));
  if (dz) list.push(
    f("ag_upgrade", "Upgrades they left, 60 days on", "Sunny", "New: not in GoHighLevel",
      "When a customer approves a report card quote but leaves some of the upgrades, one text 60 days later asks about what they left. Written fresh from what the crew saw on their house. Once only.",
      { app: "Clock", title: "60 days after a report card quote is approved" },
      [{ app: "Jobber", title: "Which upgrades did they leave?", detail: "Stops if they took everything, or if anything has been quoted or booked since." }, SAFE,
       { app: "AI", title: "Text one check in about what they left", detail: "Names the upgrade and what the crew saw. No price and no date. Never a second one." }]),
    f("ag_clean", "Six month clean reminder", "Sunny", "New: not in GoHighLevel",
      "Six months after a clean, one text to say it is about due again. Only for customers who have had nothing done or booked since and are not on a repeating plan.",
      { app: "Clock", title: "Six months after a clean is finished" },
      [{ app: "Jobber", title: "Has anything happened since?", detail: "Stops if a later job is done or booked, they are on a repeating plan, or they have an open quote." }, SAFE,
       { app: "AI", title: "Text one reminder that the clean is about due", detail: "No price and no date. Once only." }]),
  );
  if (!dz) list.push(f("ag_review_post", "Install and review post", "Snap", "Install Review Publisher",
    "After a job is won, drafts a social post from the install photos and the customer's Google review, for you to approve. The GoHighLevel version asks for approval but has nobody to ask.",
    { app: "GoHighLevel", title: "The tag lights won is added" },
    [{ app: "Clock", title: "Wait until the install is finished", detail: "The GoHighLevel version waits a flat 2 days, which can be before the install." }, { app: "CompanyCam", title: "Pick the best install photos" }, { app: "AI", title: "Draft the post", detail: "Only quotes a real review. Never invents one." }, { app: "You", title: "Waits on your Approvals page", detail: "Nothing is published unless you approve it." }]));
  return list;
}
export const AGENT_FLOWS: FlowDef[] = [...agentsFor("dunzo"), ...agentsFor("lights")];
export const ALL_FLOWS = (): FlowDef[] => [...FLOWS.map((x) => ({ ...x, kind: "zap" as const })), ...AGENT_FLOWS];

// ---------- Planners: one real event in, the list of things the flow would do out. All pure. ----------
export interface Person { name: string; firstName?: string; lastName?: string; phone?: string | null; email?: string | null; address?: string | null; street?: string | null; city?: string | null; province?: string | null; postalCode?: string | null; jobberId?: string | null; jobberUrl?: string | null }
/** data carries the event itself, so a live flow can act on it later. */
export interface Plan { flow: string; account: Account; key: string; subject: string; summary: string; steps: string[]; stage?: string; at: string; data?: Record<string, unknown> }
const who = (p: Person) => p.name || p.phone || p.email || "Unknown";
const first = (p: Person) => (p.name || "").trim().split(/\s+/)[0] || "";
const money = (n: number | null | undefined) => (typeof n === "number" ? "$" + n.toLocaleString("en-US", { maximumFractionDigits: 2 }) : "");

/** optional: the customer can choose it (an option). recommended: the option the team suggests. textOnly: a line of words with no price. */
export interface QItem { name: string; description?: string | null; totalPrice?: number | null; optional?: boolean; recommended?: boolean | null; textOnly?: boolean }
export interface JQuote { id: string; quoteNumber: string; quoteStatus: string; sentAt?: string | null; approvedAt?: string | null; createdAt?: string | null; updatedAt: string; title?: string | null; total?: number | null; items: QItem[]; person: Person }
export interface JJob { id: string; jobNumber: number; jobStatus: string; title?: string | null; createdAt: string; updatedAt: string; completedAt?: string | null; startAt?: string | null; total?: number | null; person: Person }
export interface JClientEvent { id: string; createdAt: string; updatedAt: string; person: Person }

const usd = (n: number) => "$" + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const price = (i: QItem) => i.totalPrice ?? 0;

/**
 * What a quote is worth as one number. Jobber's own total when it has one. When every priced line is an option to choose
 * between (permanent or Christmas, roofline or roofline plus trees), the total is zero until the customer picks, so the
 * recommended option is used, or the cheapest one. Options are never added together. Pure.
 */
export function quoteValue(q: { total?: number | null; items: QItem[] }): number {
  if (typeof q.total === "number" && q.total > 0) return q.total;
  const items = q.items ?? [];
  const fixed = items.filter((i) => !i.optional && price(i) > 0).reduce((t, i) => t + price(i), 0);
  const opts = items.filter((i) => i.optional && price(i) > 0);
  if (!opts.length) return fixed;
  const pick = opts.find((i) => i.recommended) ?? opts.slice().sort((x, y) => price(x) - price(y))[0];
  return fixed + price(pick);
}

/**
 * The note saved on the contact when a quote is sent. What is included in the price, the options the customer can choose
 * between (never added together), what comes free, and the price as it stands.
 * It still starts with "Quote Number" so everything that looks for the quote note keeps finding it. Pure.
 */
export function quoteNote(q: Pick<JQuote, "quoteNumber" | "sentAt" | "createdAt" | "total" | "items"> & { person?: Person }): string {
  const when = q.sentAt ?? q.createdAt;
  const day = when ? new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric" }).format(new Date(when)) : "";
  const items = (q.items ?? []).filter((i) => (i.name ?? "").trim());
  const fixed = items.filter((i) => !i.optional && price(i) > 0), opts = items.filter((i) => i.optional && price(i) > 0), free = items.filter((i) => !(price(i) > 0));
  const line = (i: QItem, star = false) => {
    const d = (i.description ?? "").replace(/\s+/g, " ").trim();
    return [`- ${i.name.trim()}: ${usd(price(i))}${star ? " (recommended)" : ""}`, ...(d ? [`  ${d.slice(0, 220)}${d.length > 220 ? "..." : ""}`] : [])];
  };
  const out = [`Quote Number ${q.quoteNumber}${day ? ", sent " + day : ""}`];
  if (fixed.length) out.push("", opts.length ? "In the price:" : "Quoted:", ...fixed.flatMap((i) => line(i)));
  if (opts.length) out.push("", opts.length > 1 ? "Options for the customer to choose from:" : "Optional extra:", ...opts.flatMap((i) => line(i, !!i.recommended)));
  if (!fixed.length && !opts.length) out.push("", "No priced items on the quote.");
  if (free.length) out.push("", `Included at no extra cost: ${free.map((i) => i.name.trim()).join("; ")}`);
  const base = fixed.reduce((t, i) => t + price(i), 0);
  const lo = opts.length ? Math.min(...opts.map(price)) : 0, hi = opts.length ? Math.max(...opts.map(price)) : 0;
  out.push("");
  if (!opts.length) out.push(`Total: ${usd(typeof q.total === "number" && q.total > 0 ? q.total : base)}`);
  else if (!fixed.length) out.push(opts.length > 1 ? `Price depends on the option they choose: ${usd(lo)} to ${usd(hi)}. Nothing is chosen yet.` : `Price if they take it: ${usd(hi)}. Not chosen yet.`);
  else out.push(`Total before options: ${usd(base)}. Options add ${lo === hi ? usd(hi) : usd(lo) + " to " + usd(hi)} if chosen.`);
  if (q.person?.jobberUrl) out.push("", `Client in Jobber: ${q.person.jobberUrl}`);
  return out.join("\n");
}

export function planQuote(a: Account, q: JQuote, since: string): Plan[] {
  const out: Plan[] = [];
  const base = { account: a, subject: who(q.person), at: q.updatedAt, data: q as unknown as Record<string, unknown> };
  if (q.sentAt && q.sentAt > since) {
    const note = quoteNote(q).replace(/\n+/g, " | ");
    out.push({ ...base, flow: "quote_sent", key: `quote_sent:${a}:${q.id}`, stage: "Quote Sent", summary: `Quote ${q.quoteNumber} sent, ${money(q.total)}`,
      steps: [`Update the contact for ${who(q.person)} and add the tag quote sent`, "Move the lead to Quote Sent", `Add the note: ${note.slice(0, 220)}`] });
    out.push({ ...base, flow: "ag_followup", key: `ag_followup:${a}:${q.id}`, summary: `Quote ${q.quoteNumber} sent`, steps: ["Wait 10 minutes", "Check it is safe to text them", `Text ${first(q.person)} a short check that the quote came through, written fresh, as the team`, "Then follow up while the quote stays open"] });
    if (a === "lights") out.push({ ...base, flow: "sb_quote", key: `sb_quote:${q.id}`, summary: `Quote ${q.quoteNumber}, ${money(q.total)}`, steps: [`Send to the scoreboard as "quote" with ${money(q.total)}`] });
  }
  if (q.quoteStatus === "approved" || q.quoteStatus === "converted") {
    out.push({ ...base, flow: "quote_approved", key: `quote_approved:${a}:${q.id}`, stage: "Quote Approved", summary: `Quote ${q.quoteNumber} approved, ${money(q.total)}`,
      steps: [`Update the contact for ${who(q.person)} and add the tag quote approved`, "Move the lead to Quote Approved", `Note the quote number ${q.quoteNumber}`] });
    out.push({ ...base, flow: "ag_approved", key: `ag_approved:${a}:${q.id}`, summary: `Quote ${q.quoteNumber} approved`, steps: ["Check it is safe to text them", `Text: ${AGENT_TEXT[a].approved(first(q.person))}`] });
    if (a === "lights") out.push({ ...base, flow: "sb_sold", key: `sb_sold:${q.id}`, summary: `Quote ${q.quoteNumber}, ${money(q.total)}`, steps: [`Send to the scoreboard as "sold" with ${money(q.total)}`] });
  }
  return out;
}

/** prev is the status this job had the last time we looked, if we have seen it before. */
/** A Santa's Lights takedown job ("Removal" and the like). It is just work to do, so it never goes to GoHighLevel or the scoreboard (owner, 2026-12-10). Pure. */
export function isTakedownJob(a: Account, title: string | null | undefined, words = ["take down", "takedown", "removal"]): boolean {
  const t = (title ?? "").toLowerCase().replace(/\s+/g, " ");
  return a === "lights" && words.some((w) => w && t.includes(w));
}

export function planJob(a: Account, j: JJob, since: string, prev?: string, words?: string[]): Plan[] {
  const out: Plan[] = [];
  if (isTakedownJob(a, j.title, words)) return out;
  const base = { account: a, subject: who(j.person), at: j.updatedAt, data: j as unknown as Record<string, unknown> };
  if (j.createdAt > since) out.push({ ...base, flow: "job_created", key: `job_created:${a}:${j.id}`, stage: "Job Scheduled", summary: `Job ${j.jobNumber} created`,
    steps: [`Update the contact for ${who(j.person)} and add the tag job scheduled`, "Move the lead to Job Scheduled"] });
  if (prev !== undefined && prev !== j.jobStatus) {
    if (j.jobStatus === "upcoming" || j.jobStatus === "today") out.push({ ...base, flow: "job_schedule", key: `job_schedule:${a}:${j.id}:${j.updatedAt}`, stage: "Job Scheduled", summary: `Job ${j.jobNumber} now has a date`, steps: ["Path: it now has a date", "Add the tag job scheduled", "Move the lead to Job Scheduled"] });
    if (j.jobStatus === "unscheduled") out.push({ ...base, flow: "job_schedule", key: `job_schedule:${a}:${j.id}:${j.updatedAt}`, stage: "Job Unscheduled", summary: `Job ${j.jobNumber} lost its date`, steps: ["Path: its date was removed", "Add the tag job unscheduled", "Move the lead to Job Unscheduled"] });
    if (j.jobStatus === "archived") {
      const finished = !!j.completedAt;
      out.push({ ...base, flow: "archived_lost", key: `archived_lost:${a}:${j.id}`, stage: finished ? undefined : "Lost", summary: finished ? `Job ${j.jobNumber} archived after being completed` : `Job ${j.jobNumber} archived without being done`,
        steps: finished ? ["The job is archived, and it was completed", "STOP: this is a finished customer, not a lost lead. The Zap would mark them Lost here."] : ["The job is archived and was never completed", `Move the lead to Lost and add the tag ${a === "dunzo" ? "dunzo lost" : "lights lost"}`] });
    }
  }
  if (j.completedAt && j.completedAt > since) {
    out.push({ ...base, flow: "job_completed", key: `job_completed:${a}:${j.id}`, summary: `Job ${j.jobNumber} completed`, steps: [`Update the contact for ${who(j.person)} and add the tag job closed`] });
    if (a === "lights") out.push({ ...base, flow: "sb_installed", key: `sb_installed:${j.id}`, summary: `Job ${j.jobNumber}, ${money(j.total)}`, steps: [`Send to the scoreboard as "installed" with ${money(j.total)}`] });
  }
  return out;
}

export function planClient(a: Account, c: JClientEvent, since: string): Plan[] {
  const base = { account: a, subject: who(c.person), at: c.updatedAt, data: c as unknown as Record<string, unknown> };
  if (c.createdAt > since) {
    const out: Plan[] = [{ ...base, flow: "cc_project", key: `cc_project:${a}:${c.id}`, summary: "New client", steps: [`Create a CompanyCam project called ${who(c.person)}${c.person.address ? " at " + c.person.address : ""}`] }];
    if (a === "lights") out.push({ ...base, flow: "sb_lead", key: `sb_lead:${c.id}`, summary: "New client", steps: ['Send to the scoreboard as "lead"'] });
    return out;
  }
  return [{ ...base, flow: "contact_update", key: `contact_update:${a}:${c.id}:${c.updatedAt}`, summary: "Client edited in Jobber", steps: [`Update the GoHighLevel contact for ${who(c.person)} with the latest name, phone, email and address`, "Add the tag contact details updated"] }];
}

export function planNewLead(a: Account, o: { id: string; changedAt: string; person: Person; tags: string[]; contactId?: string }): Plan {
  return { flow: "new_lead", account: a, key: `new_lead:${a}:${o.id}:${o.changedAt}`, subject: who(o.person), at: o.changedAt, summary: "Moved to New Lead", data: o as unknown as Record<string, unknown>,
    steps: [`Find ${who(o.person)} in Jobber by phone or email, or create them`, o.tags.length ? `Add the tags: ${o.tags.join(", ")}` : "No tags to add", "Add the quote request summary as a note, unless it is already there"] };
}

/** What the photo agent would do for a brand new lead. */
export function planPhotos(a: Account, o: { id: string; changedAt: string; person: Person; tags: string[]; contactId?: string }): Plan {
  const tags = o.tags.map((t) => t.toLowerCase());
  const base = { flow: "ag_photos", account: a, key: `ag_photos:${a}:${o.id}`, subject: who(o.person), at: o.changedAt, data: o as unknown as Record<string, unknown> };
  if (tags.some((t) => t.replace(/-/g, " ") === "ai visualizer")) return { ...base, summary: "New lead who used the AI visualizer", steps: ["STOP: they used the AI visualizer, so no photo request is sent"] };
  if (tags.includes("photos received")) return { ...base, summary: "New lead with photos already", steps: ["Photos are already there", "Move the lead to Photos Received. No message."] };
  if (tags.includes("appointment cancelled") || tags.includes("no show")) return { ...base, summary: "Lead who cancelled or missed a visit", steps: ["STOP: they had a visit booked, so they are asked to rebook, not for photos"] };
  if (tags.includes("winter promo")) return { ...base, summary: "New lead from the promo", steps: ["STOP: this lead is part of the promo, so Gus has it"] };
  return { ...base, summary: "New lead, no photos yet", steps: ["Check the address is real and in the area", "Check it is safe to text them", `Text: ${AGENT_TEXT[a].photoRequest}`, "Remind at 9am on the set days until photos arrive, then stop after week 3"] };
}

export function planQuoMessage(a: Account, m: { id: string; direction: string; text: string; other: string; createdAt: string; media?: string[] }): Plan {
  const out = m.direction === "outgoing";
  return { flow: out ? "quo_out" : "quo_in", account: a, key: `${out ? "quo_out" : "quo_in"}:${m.id}`, subject: m.other, at: m.createdAt, summary: out ? "Team sent a text" : "Customer sent a text", data: m as unknown as Record<string, unknown>,
    steps: out ? [`Save the text as a note on the contact for ${m.other}`] : [`Save the text as a note on the contact for ${m.other}`] };
}

export function planQuoCall(a: Account, c: { id: string; other: string; duration: number; createdAt: string }): Plan {
  return { flow: "quo_transcript", account: a, key: `quo_transcript:${c.id}`, subject: c.other, at: c.createdAt, data: c as unknown as Record<string, unknown>, summary: `Call of about ${Math.max(1, Math.round(c.duration / 60))} min`, steps: [`Save the call transcript as a note on the contact for ${c.other}`] };
}

/** A lead that has just landed in Lost. Seen once per lead. Pure. */
export function planLost(a: Account, opps: { id: string; contactId?: string; lastStageChangeAt?: string; lastStatusChangeAt?: string; updatedAt?: string; contact?: { id?: string; name?: string; phone?: string; email?: string } }[], since: string): Plan[] {
  const when = (o: { lastStageChangeAt?: string; lastStatusChangeAt?: string; updatedAt?: string }) => [o.lastStageChangeAt, o.lastStatusChangeAt, o.updatedAt].filter(Boolean).sort().pop() ?? "";
  return opps.filter((o) => when(o) > since && (o.contactId ?? o.contact?.id)).map((o) => ({ flow: "lead_lost", account: a, key: `lead_lost:${a}:${o.id}`, subject: o.contact?.name || "A lead", at: when(o) || since, summary: "Marked lost",
    data: { id: o.id, contactId: o.contactId ?? o.contact?.id, person: { name: o.contact?.name ?? "", phone: o.contact?.phone, email: o.contact?.email } },
    steps: [`Tag the contact ${a === "dunzo" ? "dunzo lost" : "lights lost"} and take off the old status tags`, "Stop if they have an approved quote or a job still to be done", "Archive their open quotes in Jobber and note it on the client", "Take the lead off the board (the tag keeps the record)"] }));
}
