import { sb } from "./db";
import { GESTURE_DEFAULTS, validGesture } from "./uhvalue";
import type { Env } from "./types";

export interface SettingDef {
  key: string;
  label: string;
  help: string;
  type: "toggle" | "select" | "number" | "text";
  options?: string[];
  /** Friendlier names for the options of a select. */
  labels?: Record<string, string>;
  group: string;
}

/** Everything that can be changed from the dashboard. The config file holds the defaults; these override it. */
import { MODELS, TASKS, settingKey, type Task } from "./agents";

const MODEL_SETTINGS: SettingDef[] = (Object.keys(TASKS) as Task[]).map((t) => ({ key: settingKey(t), group: "AI models", label: TASKS[t].label, help: TASKS[t].why + " Recommended: " + MODELS[TASKS[t].def].label + ".", type: "select" as const, options: Object.keys(MODELS), labels: Object.fromEntries(Object.entries(MODELS).map(([k, m]) => [k, m.label])) }));

export const SETTINGS: SettingDef[] = [
  { key: "PAUSE_ALL", group: "Safety", label: "Pause everything", help: "Emergency stop. The bot stops replying and no promo texts go out until you switch it off.", type: "toggle" },
  { key: "BOT_MODE", group: "Bot", label: "Who the bot talks to", help: "Off: only records replies. Test: only contacts tagged bot-test. Live: every customer who got the promo.", type: "select", options: ["off", "test", "live"] },
  { key: "QUOTE_MODE", group: "Bot", label: "When a quote is ready", help: "Alert: tell the team only. Draft: make a draft quote in Jobber. Link: create it and text the customer the link.", type: "select", options: ["alert", "draft", "link"] },
  { key: "PHOTO_MODE", group: "Bot", label: "Photo handling", help: "Off, test, or live. Moves a lead to Photos Received when they send photos.", type: "select", options: ["off", "test", "live"] },
  { key: "QUO_CALL_PAUSE", group: "Bot", label: "Step back after a phone call", help: "On: if someone on the team has spoken to a customer by phone in the last 24 hours, or the customer left a voicemail, the bot does not reply to their text. It passes the conversation to the team with an alert. Needs Quo connected.", type: "select", options: ["on", "off"] },
  { key: "LEAD_ALERT_PHONES", group: "Flows", label: "Who gets a text when a new lead comes in", help: "Mobile numbers, separated by commas. Each one must already be a contact in GoHighLevel, in both companies. Used by the flow New lead comes in. Leave empty for no text.", type: "text" },
  { key: "TAKEDOWN_DAYS_OFF", group: "Flows", label: "Takedown days off", help: "Days the crew cannot do takedowns (rain, sickness), as year, month, day, comma separated (2027-01-12, 2027-01-13). That evening the rest of the schedule is moved back. Sundays are always off.", type: "text" },
  { key: "TAKEDOWN_ADJUST", group: "Flows", label: "Takedown evening recut", help: "on: every evening from 4:40pm Pacific (before Jobber's 5pm reminders) the takedown schedule is moved to match what the crew closed, and new installs are added. off: the schedule is left alone.", type: "select", options: ["on", "off"] },
  { key: "TAKEDOWN_ADJUST_AT", group: "Flows", label: "Takedown recut time", help: "When the evening takedown check starts, Pacific, as hours:minutes on a 24 hour clock (16:40). It takes about 5 to 10 minutes and moves tomorrow's visits first, so start it at least 15 minutes before Jobber's reminders go out (5pm).", type: "text" },
  { key: "OTW_MODE", group: "Flows", label: "On our way texts", help: "preview: when the crew marks a visit done in Jobber, the app writes down the on our way text it would send to the next customer, and sends nothing (see Schedule plan, On our way). on: the text goes to the customer. off: nothing. Only between 8am and the evening cut off.", type: "select", options: ["preview", "on", "off"] },
  { key: "LIGHTS_LOAD", group: "Flows", label: "Santa's Lights load (Tinsel)", help: "Reads every Santa's Lights install job (the option bought, quote notes, Clark's instructions, the customer's texts, calls and CompanyCam) and works out the roofline footage, the colour (WW warm white, CC candy cane) and the extras. preview: shows it all on Schedule plan, Lights load, with what it would write, ask and text, and changes nothing. approve: adds one line starting Load (app) to each job and its open visits in Jobber (Clark's own words are never changed), texts Tyler tomorrow's load at the time below, and when a colour is not written anywhere its question to the customer waits on Approvals. live: the same, and the colour questions send by themselves, in sending hours. off: nothing.", type: "select", options: ["preview", "approve", "live", "off"] },
  { key: "LIGHTS_LOAD_AT", group: "Flows", label: "Lights load text to Tyler at", help: "When tomorrow's load is texted to the Santa's Lights crew lead, Pacific, as hours:minutes on a 24 hour clock, between 15:00 and 19:59 (17:00).", type: "text" },
  { key: "LIGHTS_LOAD_EXTRA", group: "Flows", label: "Lights load: extra footage (percent)", help: "Wiggle room added to each colour's roofline footage in Tyler's text, then rounded up to the next 10 ft. 0 to 50 (10).", type: "number" },
  { key: "MATERIALS", group: "Flows", label: "Dunzo material checklists (Rivet)", help: "Fills Clark's material form for every new Dunzo job from the line items, Clark's notes and instructions, the customer's texts and the photos: installs (work, size, profile, colour, gutter feet shown as measured plus 20, tear off, end caps, miters, downspouts, stories, roof, fascia) and cleans (guards on, standard or thorough, downspouts, filters to bring). Anything read off a photo or estimated is marked for Clark to check. preview: shows it all on Schedule plan, Materials, with what it would write, ask and text, and changes nothing. approve: puts the checklist at the end of each job's and open visit's instructions in Jobber (Clark's own words are never changed), texts Sam at the time below which jobs have a new checklist, and a question to a clean's customer (guards on, or how many downspouts) waits on Approvals. live: the same, and the questions send by themselves, in sending hours. off: nothing.", type: "select", options: ["preview", "approve", "live", "off"] },
  { key: "JOB_LEARN", group: "Flows", label: "Learn from finished jobs", help: "Compares what Rivet and Tinsel worked out before each job with what the crew really found (final lines, invoice, Clark's form, team notes, Sam's CompanyCam notes) and feeds lessons backed by 3 or more jobs into future reads and the draft quote notes. Reads only. on or off.", type: "select", options: ["on", "off"] },
  { key: "SIMILAR_JOBS", group: "Flows", label: "Suggest from similar finished jobs", help: "When a Dunzo checklist or a Lights load is missing a count or footage, shows what at least 3 finished jobs on similar houses nearby really had (same kind of job, stories, size, then the same street, ZIP or city), tagged \"similar jobs, check\". Never end caps or miters, colours, guards on or stories, never in a text to a customer or a price, and questions to customers are still asked. History is read from finished Jobber jobs once an hour. on or off.", type: "select", options: ["on", "off"] },
  { key: "CC_VIDEO", group: "Flows", label: "Hear the crew's CompanyCam videos", help: "The crew's videos in CompanyCam are heard with speech to text (Cloudflare Workers AI), once per video, and what is said is read with the crew's notes and walkthroughs by the report cards, Rivet, Tinsel and the learning from finished jobs. Team only, never shown to a customer; the paper report card still wins. Videos over 5 minutes are skipped. on or off.", type: "select", options: ["on", "off"] },
  { key: "MATERIALS_AT", group: "Flows", label: "Material checklists text to Sam at", help: "When Sam is texted the job numbers with a new or changed material checklist, Pacific, as hours:minutes on a 24 hour clock, between 15:00 and 19:59 (17:00). No text when nothing is new.", type: "text" },
  { key: "CREW_SHEET", group: "Flows", label: "Morning crew sheet", help: "Switched off by the owner (2026-12-11): the crew have the Jobber app. Dunzo only. preview: every morning the day's stops for the crew are put together (the Crew sheet tab is no longer shown), and nothing is sent. on: they are also texted to the crew lead at the time below. off: nothing.", type: "select", options: ["preview", "on", "off"] },
  { key: "CREW_SHEET_AT", group: "Flows", label: "Crew sheet time", help: "When the crew sheet goes, Pacific, as hours:minutes on a 24 hour clock (06:30).", type: "text" },
  { key: "CREW_LEAD_DUNZO", group: "Flows", label: "Dunzo crew lead", help: "The name in Jobber of the person who gets the Dunzo crew sheet (Samuel Wooten). Their stops are the visits they are on, and visits with nobody on them.", type: "text" },
  { key: "CREW_PHONE_DUNZO", group: "Flows", label: "Dunzo crew lead phone", help: "The mobile the Dunzo crew sheet is texted to. Leave empty to use the phone on their Jobber user.", type: "text" },
  { key: "CREW_LEAD_LIGHTS", group: "Flows", label: "Santa's Lights crew lead", help: "The name in Jobber of the person who gets the Santa's Lights load text each evening (Tyler Pepper).", type: "text" },
  { key: "CREW_PHONE_LIGHTS", group: "Flows", label: "Santa's Lights crew lead phone", help: "The mobile the Santa's Lights load text is sent to. Leave empty to use the phone on their Jobber user.", type: "text" },
  { key: "QUOTE_BOT", group: "Flows", label: "Dunzo Quote draft", help: "When a new Dunzo lead (web form, the team's lead form, a call or a text to the Dunzo line from someone wanting work quoted, whatever was said) has had nothing done about a quote for 5 minutes, Quote draft takes it over: it emails Kristina, asks what the quote needs by text, makes a draft quote in Jobber from the price book for Clark to check and send, and emails Kristina again when the draft is ready. preview: works it all out and shows it on Quote draft, sends nothing, emails nobody and changes nothing. approve: its texts wait on Approvals, the drafts are made in Jobber and the emails go. live: its texts send by themselves, the drafts are made and the emails go. off: nothing.", type: "select", options: ["preview", "approve", "live", "off"] },
  { key: "QUOTE_DRAFT_EMAILS", group: "Flows", label: "Quote draft: who is emailed", help: "Email addresses, separated by commas, told when Quote draft takes a lead over and when its draft quote is ready in Jobber (approve and live only). Internal only, sent through GoHighLevel.", type: "text" },
  { key: "UNHAPPY_WATCH", group: "Flows", label: "Unhappy customers: watch new messages", help: "on: every new customer message (GoHighLevel texts to either company, and Quo texts, calls and voicemails the app already writes down) that sounds like trouble is read with the same reader as the full scan. A new complaint goes on Unhappy customers (a resolved customer is opened again), is given to the person below when nobody has them, and they are emailed. Internal only: nothing goes to the customer. off: nothing is read or emailed; only the Read now scan finds complaints.", type: "select", options: ["on", "off"] },
  { key: "UNHAPPY_ASSIGN", group: "Flows", label: "Unhappy customers: new complaints go to", help: "Who a complaint found by the watch is given to when nobody has that customer yet. Someone who already has the customer keeps them.", type: "select", options: ["Kristina", "Vic"] },
  { key: "UNHAPPY_EMAILS", group: "Flows", label: "Unhappy customers: who is emailed", help: "Email addresses, separated by commas, emailed when the watch finds a new complaint, and at most once a day when a customer already open writes again upset. Empty: the Quote draft addresses (Kristina). Internal only, sent through GoHighLevel.", type: "text" },
  { key: "GESTURE_AB", group: "Flows", label: "Unhappy customers: gesture budget, grade A or B", help: "How much the gesture to make it right should cost for a small problem that was sorted: percent of the job value (one number, or a range like 4-6), then the smallest and the biggest dollar amount, separated by commas. Default 4-6,25,75 (about 5%, $25 to $75: a handwritten card from Clark with coffee or cookies). For the team only, to change once Clark confirms.", type: "text" },
  { key: "GESTURE_C", group: "Flows", label: "Unhappy customers: gesture budget, grade C", help: "The same for a problem only partly put right: percent, smallest $, biggest $. Default 8-12,50,200 (about 10%, $50 to $200: a dinner gift card, a free filter install).", type: "text" },
  { key: "GESTURE_DF", group: "Flows", label: "Unhappy customers: gesture budget, grade D or F", help: "The same for a customer still unhappy or a serious problem: percent, smallest $, biggest $. Default 15-25,100,500 (15 to 25%, up to $500: the job redone free plus something big and personal). A top customer at D or F can go to twice the biggest amount.", type: "text" },
  { key: "GESTURE_TOP_SPEND", group: "Flows", label: "Unhappy customers: top customer spend", help: "A customer who has spent more than this many dollars with both companies together (job totals in Jobber) moves up one gesture budget. Default 5000.", type: "text" },
  { key: "GESTURE_CLARK_OVER", group: "Flows", label: "Unhappy customers: Clark decides over", help: "A gesture budget over this many dollars is marked Clark to decide. Default 500.", type: "text" },
  { key: "QUOTE_BOT_PING", group: "Flows", label: "Quote draft: extra text when a draft is ready", help: "Optional: a mobile number that also gets a text when a draft quote is ready, on top of the email. Leave empty for no text.", type: "text" },
  { key: "DZ_SCHEDULE", group: "Flows", label: "Dunzo scheduling", help: "plan: every evening from the time below (4:05pm Pacific) the app works out a day and time for every approved Dunzo job and shows it on Schedule plan, without changing Jobber. live: it also books those visits in Jobber and puts the usual crew on them (Jobber's reminder goes the day before, and with Booking texts on below the customer is also told their day). off: nothing.", type: "select", options: ["plan", "live", "off"] },
  { key: "DZ_BOOK_TEXT", group: "Flows", label: "Dunzo booking texts", help: "Only while Dunzo scheduling is live. When the app puts a job on a day in Jobber, or has to move one of its own visits to a different day (a new time on the same day sends nothing), the customer gets one text once the evening run is done: that the job is pencilled in for that day (or has had to move to it), that we will be in touch if it rains or anything changes, and that we will confirm the day before. Written from a fixed wording with the day and the kind of work, never a time or a price. Checked again right before it goes (opted out in either company, do not contact, the team's own numbers, test jobs, and the visit still on that day). approve: the texts wait on Approvals. live: they send by themselves, in sending hours. off: nothing.", type: "select", options: ["off", "approve", "live"] },
  { key: "DZ_BOOK_TEXT_BLACKOUT", group: "Flows", label: "Dunzo booking texts on days off", help: "hold: on a date in No sending on these dates, booking texts wait for the next day, like the other texts. send: booking texts still go on those dates (only these texts; everything else still waits).", type: "select", options: ["hold", "send"] },
  { key: "DZ_SCHED_AT", group: "Flows", label: "Dunzo scheduling starts at", help: "When the evening scheduling run starts, Pacific, as hours:minutes on a 24 hour clock, between 15:00 and 16:25 (16:05). Until 4:30pm it may still move the app's own visits for tomorrow (never Clark's) and roll today's unfinished visits over; at and after 4:30pm nothing for tomorrow changes, because Jobber's reminders go at 5pm.", type: "text" },
  { key: "CHECKIN", group: "Flows", label: "Weekly check in texts (Kip)", help: "Dunzo customers with an approved job whose visit is more than a week away or not booked yet, or whose visit the scheduler pushed 3 or more days later, get a short friendly text once a week saying they are on the list (never a date or a price). preview: shows who would get one and the text on Schedule plan, Check ins, and sends nothing. approve: the texts wait on Approvals. live: they send by themselves, in sending hours. off: nothing.", type: "select", options: ["preview", "approve", "live", "off"] },
  { key: "CHECKIN_LIGHTS", group: "Flows", label: "Weekly check ins: Santa's Lights too", help: "on: Santa's Lights install customers waiting more than a week get the same weekly check in, in the same mode. off: Dunzo only (the owner has not decided yet).", type: "select", options: ["off", "on"] },
  { key: "DZ_DAYS_OFF", group: "Flows", label: "Dunzo days off", help: "Days the Dunzo crew is not working (rain, holidays), as year, month, day, comma separated (2026-12-24, 2026-12-25). When this is empty, the days in No sending on these dates are used instead.", type: "text" },
  { key: "DZ_DAY_END", group: "Flows", label: "Dunzo last job done by", help: "The time the last job of a day should be finished, Pacific, as hours:minutes on a 24 hour clock (16:30). The day starts at 8:00 with half an hour for lunch.", type: "text" },
  { key: "DZ_MAX_MIN", group: "Flows", label: "Dunzo biggest job the app books", help: "Jobs longer than this many minutes (240) are left for Clark to schedule.", type: "text" },
  { key: "TAKEDOWN_FROM", group: "Flows", label: "First takedown day", help: "The first day lights are taken down, as year, month, day (2027-01-02). Takedowns closed before this day are ignored.", type: "text" },
  { key: "TAKEDOWN_WORDS", group: "Flows", label: "Words that mean a takedown", help: "Separated by commas. A Jobber task or visit in Santa's Lights with one of these in its title counts as a takedown. Leave empty for: take down, takedown, removal.", type: "text" },
  { key: "FLOWS_WATCH", group: "Flows", label: "Watch the flows", help: "On: every few minutes the app looks at what just happened in Jobber, GoHighLevel and Quo and writes down what each flow would have done. It only reads. Nothing is changed in any system, and no Zap is affected.", type: "select", options: ["on", "off"] },
  { key: "SENDING_ENABLED", group: "Promo texts", label: "Send approved promo texts", help: "Lets the daily sender release texts you have approved. Nothing goes out unless this is on and a daily limit is set.", type: "toggle" },
  { key: "DAILY_CAP", group: "Promo texts", label: "Promo texts per day", help: "The most promo texts sent in one day, spread across the sending window. 0 means none.", type: "number" },
  { key: "DAILY_CAP_DATES", group: "Promo texts", label: "Special limit on single days", help: "A different limit for one day, like 2026-11-27:100. Separate more with commas. Every other day uses the normal limit above.", type: "text" },
  { key: "START_ON", group: "Promo texts", label: "Do not send before (date)", help: "Year, month, day, like 2026-11-25, in Pacific time. Promo texts wait until this date even if sending is on.", type: "text" },
  { key: "PROMO_OWNER_ID", group: "Promo texts", label: "Owner for promo leads (GHL user ID)", help: "Each contact a promo is sent to gets this GHL user as its owner, replacing any owner it had. Set to Clark.", type: "text" },
  { key: "BLACKOUT_DATES", group: "Promo texts", label: "No sending on these dates", help: "Holidays and days off, Pacific time, like 2026-11-26,2026-12-25. No promo or follow up texts go out on these dates. Customers who text us still get an answer.", type: "text" },
  { key: "PROMO_DEADLINE", group: "Promo texts", label: "Offer deadline for the next texts", help: "A date like 2026-12-15. Each promo text sent from now on says the price is good through this date, and each customer is held to the date in their own text. Change it before each new batch.", type: "text" },
  { key: "PROMO_DEADLINE_STEPS", group: "Promo texts", label: "Later deadlines for later texts", help: "Pairs of dates: texts sent on or after the first date say the price is good through the second. Like 2026-12-13:2026-12-31,2027-01-05:2027-01-31. Each customer is still held to the date in their own text.", type: "text" },
  { key: "BATCH_CAMPAIGN", group: "Promo texts", label: "Campaign name", help: "Which campaign the daily sender releases. Leave as it is unless you made a new one.", type: "text" },
  { key: "DASH_MODE", group: "Follow ups (Dash)", label: "Follow ups", help: "Off: Dash does nothing. Approve: Dash writes follow ups and they wait on the Approvals page for you. Auto: they send by themselves.", type: "select", options: ["off", "approve", "auto"] },
  { key: "DASH_PROMO_FOLLOWUPS", group: "Follow ups (Dash)", label: "Also chase people who never replied to the promo", help: "Off: Dash only follows up people who have a quote. On: he also sends one nudge to anyone who got the promo and never answered. A second unwanted text is what makes people say STOP, so keep this off unless the list is people who know you.", type: "select", options: ["off", "on"] },
  { key: "DASH_AUTO_FROM", group: "Follow ups (Dash)", label: "Start sending by himself on (date)", help: "Only matters when Follow ups is set to Auto. Until this date, like 2026-11-30, his follow ups still wait on the Approvals page. Leave empty to start straight away.", type: "text" },
  { key: "DASH_PROMO_DAYS", group: "Follow ups (Dash)", label: "Days before following up a promo with no reply", help: "How many days after the promo text Dash waits before one follow up.", type: "number" },
  { key: "WINDOW_START", group: "Hours", label: "Start texting at (hour, 0 to 23)", help: "Pacific time. 8 means 8am.", type: "number" },
  { key: "WINDOW_END", group: "Hours", label: "Stop texting at in winter (hour, 0 to 23)", help: "Pacific time, while the clocks are on standard time (November to March). 20 means 8pm.", type: "number" },
  { key: "WINDOW_END_SUMMER", group: "Hours", label: "Stop texting at in summer (hour, 0 to 23)", help: "Pacific time, while the clocks are on daylight saving (March to November). 21 means 9pm.", type: "number" },
  ...MODEL_SETTINGS,
];

type Row = { key: string; value: string };
let cache: { at: number; map: Record<string, string>; ready: boolean; error?: string } | null = null;

export async function loadSettings(env: Env, force = false): Promise<{ map: Record<string, string>; ready: boolean; error?: string }> {
  if (!force && cache && Date.now() - cache.at < 8000) return cache;
  try {
    const rows = await sb<Row[]>(env, "GET", "settings?select=key,value&limit=200");
    cache = { at: Date.now(), map: Object.fromEntries(rows.map((r) => [r.key, r.value])), ready: true };
  } catch (e) {
    cache = { at: Date.now(), map: {}, ready: false, error: (e as Error).message.slice(0, 240) };
  }
  return cache;
}

/** Pure: the environment with dashboard settings laid over it. */
export function mergeSettings(env: Env, map: Record<string, string>): Env {
  const o = { ...env } as unknown as Record<string, string>;
  const set = (k: string, v: string | undefined) => { if (v !== undefined && v !== "") o[k] = v; };
  set("BOT_MODE", map.BOT_MODE);
  set("QUOTE_MODE", map.QUOTE_MODE);
  set("PHOTO_MODE", map.PHOTO_MODE);
  set("QUO_CALL_PAUSE", map.QUO_CALL_PAUSE);
  set("FLOWS_WATCH", map.FLOWS_WATCH);
  for (const t of Object.keys(TASKS) as Task[]) set(settingKey(t), map[settingKey(t)]);
  set("SENDING_ENABLED", map.SENDING_ENABLED);
  set("DAILY_CAP", map.DAILY_CAP);
  set("BATCH_CAMPAIGN", map.BATCH_CAMPAIGN);
  set("START_ON", map.START_ON);
  if (map.PROMO_DEADLINE !== undefined) o.PROMO_DEADLINE = map.PROMO_DEADLINE;
  if (map.PROMO_DEADLINE_STEPS !== undefined) o.PROMO_DEADLINE_STEPS = map.PROMO_DEADLINE_STEPS;
  if (map.DAILY_CAP_DATES !== undefined) o.DAILY_CAP_DATES = map.DAILY_CAP_DATES;
  set("DASH_MODE", map.DASH_MODE);
  set("DASH_PROMO_DAYS", map.DASH_PROMO_DAYS);
  set("DASH_PROMO_FOLLOWUPS", map.DASH_PROMO_FOLLOWUPS);
  if (map.DASH_AUTO_FROM !== undefined) o.DASH_AUTO_FROM = map.DASH_AUTO_FROM;
  if (map.BLACKOUT_DATES !== undefined) o.BLACKOUT_DATES = map.BLACKOUT_DATES;
  if (map.BRAKE_FROM !== undefined) o.BRAKE_FROM = map.BRAKE_FROM;
  if (map.PROMO_REST_DAY !== undefined) o.PROMO_REST_DAY = map.PROMO_REST_DAY;
  if (map.FLOWS_LIVE !== undefined) o.FLOWS_LIVE = map.FLOWS_LIVE;
  if (map.LEAD_ALERT_PHONES !== undefined) (o as unknown as Record<string, string>).LEAD_ALERT_PHONES = map.LEAD_ALERT_PHONES;
  if (map.AGENTS_MODE !== undefined) o.AGENTS_MODE = map.AGENTS_MODE;
  for (const k of ["TAKEDOWN_FROM", "TAKEDOWN_WORDS"]) if (map[k]) (o as unknown as Record<string, string>)[k] = map[k];
  for (const k of ["TAKEDOWN_DAYS_OFF", "TAKEDOWN_ADJUST", "TAKEDOWN_ADJUST_AT", "DZ_SCHEDULE", "DZ_SCHED_AT", "DZ_BOOK_TEXT", "DZ_BOOK_TEXT_BLACKOUT", "CHECKIN", "CHECKIN_LIGHTS", "DZ_DAYS_OFF", "DZ_DAY_END", "DZ_MAX_MIN", "OTW_MODE", "QUOTE_BOT", "QUOTE_BOT_PING", "QUOTE_DRAFT_EMAILS", "UNHAPPY_WATCH", "UNHAPPY_ASSIGN", "UNHAPPY_EMAILS", "CREW_SHEET", "CREW_SHEET_AT", "LIGHTS_LOAD", "LIGHTS_LOAD_AT", "LIGHTS_LOAD_EXTRA", "MATERIALS", "MATERIALS_AT", "JOB_LEARN", "SIMILAR_JOBS", "CC_VIDEO", "CREW_LEAD_DUNZO", "CREW_PHONE_DUNZO", "CREW_LEAD_LIGHTS", "CREW_PHONE_LIGHTS", "GESTURE_AB", "GESTURE_C", "GESTURE_DF", "GESTURE_TOP_SPEND", "GESTURE_CLARK_OVER"]) if (map[k] !== undefined) (o as unknown as Record<string, string>)[k] = map[k];
  if (map.NEWSLETTER_SKIP !== undefined) o.NEWSLETTER_SKIP = map.NEWSLETTER_SKIP;
  // Report card checkups to customers: "any" sends at any hour (testing before go live), anything else keeps 8am to 8pm.
  if (map.CARD_SEND_HOURS !== undefined) (o as unknown as Record<string, string>).CARD_SEND_HOURS = map.CARD_SEND_HOURS;
  // "off": no checkup link goes to a customer by itself (owner, 2026-12-03: not until Clark has checked them).
  if (map.CARD_AUTOSEND !== undefined) (o as unknown as Record<string, string>).CARD_AUTOSEND = map.CARD_AUTOSEND;
  // "soon": the customer's report card goes half an hour after the card is read, without waiting for the job to be closed.
  if (map.CARD_SEND_RULE !== undefined) (o as unknown as Record<string, string>).CARD_SEND_RULE = map.CARD_SEND_RULE;
  if (map.FLOWS_BUDGET !== undefined && map.FLOWS_BUDGET !== "") o.FLOWS_BUDGET = map.FLOWS_BUDGET;
  set("PROMO_OWNER_ID", map.PROMO_OWNER_ID);
  if (map.WINDOW_START !== undefined && map.WINDOW_START !== "") { o.QUIET_END_HOUR = map.WINDOW_START; o.BOT_START_HOUR = map.WINDOW_START; }
  // Texting stops at 8pm in winter and 9pm in summer (owner, 2026-12-09), switching with the Pacific clocks.
  const end = pacificSummer(new Date()) ? (map.WINDOW_END_SUMMER || "21") : map.WINDOW_END;
  if (end !== undefined && end !== "") { o.QUIET_START_HOUR = end; o.BOT_END_HOUR = end; }
  if (map.PAUSE_ALL === "true") { o.BOT_MODE = "off"; o.SENDING_ENABLED = "false"; }
  return o as unknown as Env;
}

export async function applySettings(env: Env): Promise<Env> {
  const { map } = await loadSettings(env);
  const merged = mergeSettings(env, map);
  // An AI key saved from the dashboard wins over the one set in Cloudflare.
  const out = { ...merged } as unknown as Record<string, string | undefined>;
  // Anything connected from the dashboard wins over what is set in Cloudflare.
  for (const c of CONNECTORS) for (const f of c.fields) {
    const v = await savedSecret(env, map, "SECRET_" + f.env);
    if (v) out[f.env] = v;
  }
  // The approved house voice, learned from the owner's real calls and texts.
  if (map[VOICE_ROW]) out.VOICE_PROFILE = map[VOICE_ROW];
  return out as unknown as Env;
}

// ---------- Connections: the keys for each outside system, saved from the dashboard ----------
export interface ConnField { env: string; label: string; ph: string; secret: boolean }
export interface Connector { id: string; title: string; name: string; need: boolean; help: string; fields: ConnField[] }
export const CONNECTORS: Connector[] = [
  { id: "claude", title: "AI account (Claude)", name: "Claude", need: true, help: "Create a key at console.anthropic.com under API keys, and set a monthly spending limit there. AI costs bill to that account.",
    fields: [{ env: "ANTHROPIC_API_KEY", label: "Claude API key", ph: "sk-ant-...", secret: true }] },
  { id: "ghl-dunzo", title: "GoHighLevel: Dunzo Gutters", name: "GoHighLevel", need: true, help: "In the Dunzo sub account go to Settings, Private Integrations, and create a token with contacts, conversations and opportunities access. The Location ID is on Settings, Business Profile.",
    fields: [{ env: "GHL_TOKEN_DUNZO", label: "Private integration token", ph: "pit-...", secret: true }, { env: "GHL_LOCATION_DUNZO", label: "Location ID", ph: "Location ID", secret: false }] },
  { id: "ghl-lights", title: "GoHighLevel: Santa's Lights", name: "GoHighLevel", need: true, help: "The same two things from the Santa's Lights sub account.",
    fields: [{ env: "GHL_TOKEN_LIGHTS", label: "Private integration token", ph: "pit-...", secret: true }, { env: "GHL_LOCATION_LIGHTS", label: "Location ID", ph: "Location ID", secret: false }] },
  { id: "jobber", title: "Jobber", name: "Jobber", need: true, help: "From your app in the Jobber Developer Center. After saving, press Connect for each company and approve it in Jobber.",
    fields: [{ env: "JOBBER_CLIENT_ID", label: "App client ID", ph: "Client ID", secret: false }, { env: "JOBBER_CLIENT_SECRET", label: "App client secret", ph: "Client secret", secret: true }] },
  { id: "companycam", title: "Job photos (CompanyCam)", name: "CompanyCam", need: false, help: "In CompanyCam, create a Personal Access Token (your account settings, Access Tokens). The agents read projects and photos, and the New client to CompanyCam flow creates a project for each new Jobber client.",
    fields: [{ env: "COMPANYCAM_TOKEN", label: "Access token", ph: "CompanyCam access token", secret: true }] },
  { id: "scoreboard", title: "Santa's Lights scoreboard", name: "Scoreboard", need: false, help: "The ingest secret the scoreboard Zaps send (INGEST_SECRET in the scoreboard's Supabase project, Edge Functions, Secrets). With it, the app sends new leads, quotes, sales and installs to the scoreboard as they happen. Without it, the scoreboard's own Refresh from Jobber still picks them up.",
    fields: [{ env: "SCOREBOARD_INGEST_SECRET", label: "Ingest secret", ph: "Scoreboard ingest secret", secret: true }] },
  { id: "google", title: "Google reviews", name: "Google", need: false, help: "A Google Maps Platform key with the Places API (New) switched on, from console.cloud.google.com under APIs and Services, Credentials. With it the scoreboard reads the Santa's Lights review count once a day.",
    fields: [{ env: "GOOGLE_PLACES_KEY", label: "Google API key", ph: "AIza...", secret: true }] },
  { id: "quo", title: "Phone system (Quo)", name: "Quo", need: false, help: "In Quo go to Workspace Settings, then API, and generate a key (owner or admin only). The app only reads from Quo: it copies texts and call transcripts into GoHighLevel.",
    fields: [{ env: "QUO_API_KEY", label: "Quo API key", ph: "Quo API key", secret: true }] },
];

/** For the dashboard: where each value comes from. Secrets show only their last four characters. */
export async function connectionFields(rawEnv: Env, map: Record<string, string>, c: Connector) {
  const raw = rawEnv as unknown as Record<string, string | undefined>;
  return Promise.all(c.fields.map(async (f) => {
    const saved = await savedSecret(rawEnv, map, "SECRET_" + f.env);
    const v = saved || raw[f.env] || "";
    return { env: f.env, label: f.label, ph: f.ph, secret: f.secret, source: saved ? "dashboard" : raw[f.env] ? "cloudflare" : "none", shown: !v ? "" : f.secret ? "ending in " + v.slice(-4) : v };
  }));
}

// ---------- The AI key, saved from the dashboard ----------
// It is stored encrypted, is never sent back to the browser, and cannot be read or written through the normal settings route.
export const AI_KEY_ROW = "SECRET_ANTHROPIC_API_KEY";
export const QUO_KEY_ROW = "SECRET_QUO_API_KEY";
export const VOICE_ROW = "VOICE_PROFILE";
export const VOICE_DRAFT_ROW = "VOICE_DRAFT";
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function cryptoKey(env: Env): Promise<CryptoKey> {
  const seed = (env as unknown as Record<string, string | undefined>).SETTINGS_KEY || env.SUPABASE_SERVICE_KEY;
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("ai-key:" + seed));
  return crypto.subtle.importKey("raw", hash, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptSecret(env: Env, plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cryptoKey(env), new TextEncoder().encode(plain)));
  return "v1." + b64(iv) + "." + b64(ct);
}

export async function decryptSecret(env: Env, blob: string): Promise<string | null> {
  try {
    const [v, iv, ct] = blob.split(".");
    if (v !== "v1" || !iv || !ct) return null;
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await cryptoKey(env), unb64(ct)));
  } catch {
    return null;
  }
}

const keyCache = new Map<string, { blob: string; key: string | null }>();
export async function savedSecret(env: Env, map: Record<string, string>, row: string): Promise<string | null> {
  const blob = map[row];
  if (!blob) return null;
  if (keyCache.get(row)?.blob !== blob) keyCache.set(row, { blob, key: await decryptSecret(env, blob) });
  return keyCache.get(row)!.key;
}
const savedAiKey = (env: Env, map: Record<string, string>) => savedSecret(env, map, AI_KEY_ROW);

/** Where the Quo key comes from, and its last four characters. Never the key. */
export async function quoKeyStatus(rawEnv: Env, map: Record<string, string>): Promise<{ source: "dashboard" | "cloudflare" | "none"; ending: string | null }> {
  const saved = await savedSecret(rawEnv, map, QUO_KEY_ROW);
  if (saved) return { source: "dashboard", ending: saved.slice(-4) };
  const cf = (rawEnv as unknown as Record<string, string | undefined>).QUO_API_KEY;
  return cf ? { source: "cloudflare", ending: cf.slice(-4) } : { source: "none", ending: null };
}

/** What the dashboard may know about the AI key: where it comes from and its last four characters. Never the key. */
export async function aiKeyStatus(rawEnv: Env, map: Record<string, string>): Promise<{ source: "dashboard" | "cloudflare" | "none"; ending: string | null; broken?: boolean }> {
  if (map[AI_KEY_ROW]) {
    const k = await savedAiKey(rawEnv, map);
    return k ? { source: "dashboard", ending: k.slice(-4) } : { source: rawEnv.ANTHROPIC_API_KEY ? "cloudflare" : "none", ending: null, broken: true };
  }
  return rawEnv.ANTHROPIC_API_KEY ? { source: "cloudflare", ending: rawEnv.ANTHROPIC_API_KEY.slice(-4) } : { source: "none", ending: null };
}

export function aiKeyLooksRight(value: string): boolean {
  return /^sk-ant-[A-Za-z0-9_-]{20,300}$/.test(value);
}

/** The value each setting has right now, for the dashboard. */
export function effectiveValues(env: Env, map: Record<string, string>): Record<string, string> {
  const e = env as unknown as Record<string, string | undefined>;
  const base: Record<string, string> = {
    PAUSE_ALL: map.PAUSE_ALL ?? "false",
    BOT_MODE: map.BOT_MODE ?? e.BOT_MODE ?? "test",
    QUOTE_MODE: map.QUOTE_MODE ?? e.QUOTE_MODE ?? "link",
    PHOTO_MODE: map.PHOTO_MODE ?? e.PHOTO_MODE ?? "test",
    QUO_CALL_PAUSE: map.QUO_CALL_PAUSE ?? e.QUO_CALL_PAUSE ?? "on",
    FLOWS_WATCH: map.FLOWS_WATCH ?? e.FLOWS_WATCH ?? "on",
    ...Object.fromEntries((Object.keys(TASKS) as Task[]).map((t) => [settingKey(t), map[settingKey(t)] ?? e[settingKey(t)] ?? TASKS[t].def])),
    SENDING_ENABLED: map.SENDING_ENABLED ?? e.SENDING_ENABLED ?? "false",
    DAILY_CAP: map.DAILY_CAP ?? e.DAILY_CAP ?? "0",
    BATCH_CAMPAIGN: map.BATCH_CAMPAIGN ?? e.BATCH_CAMPAIGN ?? "pilot-2",
    DAILY_CAP_DATES: map.DAILY_CAP_DATES ?? e.DAILY_CAP_DATES ?? "",
    START_ON: map.START_ON ?? e.START_ON ?? "",
    PROMO_DEADLINE: map.PROMO_DEADLINE ?? e.PROMO_DEADLINE ?? "",
    PROMO_DEADLINE_STEPS: map.PROMO_DEADLINE_STEPS ?? e.PROMO_DEADLINE_STEPS ?? "",
    DASH_MODE: map.DASH_MODE ?? e.DASH_MODE ?? "off",
    DASH_PROMO_DAYS: map.DASH_PROMO_DAYS ?? e.DASH_PROMO_DAYS ?? "3",
    DASH_AUTO_FROM: map.DASH_AUTO_FROM ?? e.DASH_AUTO_FROM ?? "",
    DASH_PROMO_FOLLOWUPS: map.DASH_PROMO_FOLLOWUPS ?? e.DASH_PROMO_FOLLOWUPS ?? "off",
    BLACKOUT_DATES: map.BLACKOUT_DATES ?? e.BLACKOUT_DATES ?? "",
    PROMO_OWNER_ID: map.PROMO_OWNER_ID ?? e.PROMO_OWNER_ID ?? "",
    LEAD_ALERT_PHONES: map.LEAD_ALERT_PHONES ?? "",
    TAKEDOWN_FROM: map.TAKEDOWN_FROM ?? "2027-01-02",
    TAKEDOWN_WORDS: map.TAKEDOWN_WORDS ?? "",
    TAKEDOWN_DAYS_OFF: map.TAKEDOWN_DAYS_OFF ?? "",
    TAKEDOWN_ADJUST: map.TAKEDOWN_ADJUST ?? "on",
    TAKEDOWN_ADJUST_AT: map.TAKEDOWN_ADJUST_AT ?? "16:40",
    DZ_SCHEDULE: map.DZ_SCHEDULE ?? "plan",
    DZ_SCHED_AT: map.DZ_SCHED_AT ?? "16:05",
    DZ_BOOK_TEXT: map.DZ_BOOK_TEXT ?? "off",
    DZ_BOOK_TEXT_BLACKOUT: map.DZ_BOOK_TEXT_BLACKOUT ?? "hold",
    CHECKIN: map.CHECKIN ?? "preview",
    CHECKIN_LIGHTS: map.CHECKIN_LIGHTS ?? "off",
    OTW_MODE: map.OTW_MODE ?? "preview",
    QUOTE_BOT: map.QUOTE_BOT ?? "preview",
    QUOTE_BOT_PING: map.QUOTE_BOT_PING ?? "",
    QUOTE_DRAFT_EMAILS: map.QUOTE_DRAFT_EMAILS ?? "Kristina@thepartridgestandard.com",
    UNHAPPY_WATCH: map.UNHAPPY_WATCH ?? "on",
    UNHAPPY_ASSIGN: map.UNHAPPY_ASSIGN ?? "Kristina",
    UNHAPPY_EMAILS: map.UNHAPPY_EMAILS ?? "",
    GESTURE_AB: map.GESTURE_AB ?? GESTURE_DEFAULTS.GESTURE_AB,
    GESTURE_C: map.GESTURE_C ?? GESTURE_DEFAULTS.GESTURE_C,
    GESTURE_DF: map.GESTURE_DF ?? GESTURE_DEFAULTS.GESTURE_DF,
    GESTURE_TOP_SPEND: map.GESTURE_TOP_SPEND ?? GESTURE_DEFAULTS.GESTURE_TOP_SPEND,
    GESTURE_CLARK_OVER: map.GESTURE_CLARK_OVER ?? GESTURE_DEFAULTS.GESTURE_CLARK_OVER,
    CREW_SHEET: map.CREW_SHEET ?? "off",
    LIGHTS_LOAD: map.LIGHTS_LOAD ?? "preview",
    LIGHTS_LOAD_AT: map.LIGHTS_LOAD_AT ?? "17:00",
    LIGHTS_LOAD_EXTRA: map.LIGHTS_LOAD_EXTRA ?? "10",
    MATERIALS: map.MATERIALS ?? "preview",
    MATERIALS_AT: map.MATERIALS_AT ?? "17:00",
    JOB_LEARN: map.JOB_LEARN ?? "on",
    SIMILAR_JOBS: map.SIMILAR_JOBS ?? "on",
    CC_VIDEO: map.CC_VIDEO ?? "on",
    CREW_SHEET_AT: map.CREW_SHEET_AT ?? "06:30",
    CREW_LEAD_DUNZO: map.CREW_LEAD_DUNZO ?? "Samuel Wooten",
    CREW_PHONE_DUNZO: map.CREW_PHONE_DUNZO ?? "",
    CREW_LEAD_LIGHTS: map.CREW_LEAD_LIGHTS ?? "Tyler Pepper",
    CREW_PHONE_LIGHTS: map.CREW_PHONE_LIGHTS ?? "",
    DZ_DAYS_OFF: map.DZ_DAYS_OFF ?? "",
    DZ_DAY_END: map.DZ_DAY_END ?? "16:30",
    DZ_MAX_MIN: map.DZ_MAX_MIN ?? "240",
    WINDOW_START: map.WINDOW_START ?? e.BOT_START_HOUR ?? "8",
    WINDOW_END: map.WINDOW_END ?? e.BOT_END_HOUR ?? "20",
    WINDOW_END_SUMMER: map.WINDOW_END_SUMMER ?? "21",
  };
  return base;
}

/** One or more email addresses, separated by commas, every one well formed. Pure. */
export function validEmailList(value: string): boolean {
  const l = value.split(",").map((x) => x.trim());
  return l.length > 0 && l.length <= 10 && l.every((x) => /^[^@\s,]+@[^@\s,]+\.[^@\s,]+$/.test(x));
}

export function validSetting(key: string, value: string): string | null {
  const def = SETTINGS.find((s) => s.key === key);
  if (!def) return "Unknown setting";
  if (def.type === "toggle" && value !== "true" && value !== "false") return "Must be on or off";
  if (def.type === "select" && !def.options!.includes(value)) return "Not an allowed option";
  if (def.type === "number") {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0 || n > (key.startsWith("WINDOW") ? 23 : 5000)) return "Out of range";
  }
  if (key === "DASH_AUTO_FROM") return value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value) ? null : "Use a date like 2026-11-30";
  if (key === "PROMO_DEADLINE") return value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value) ? null : "Use a date like 2026-12-15";
  if (key === "PROMO_DEADLINE_STEPS") return value === "" || /^\d{4}-\d{2}-\d{2}:\d{4}-\d{2}-\d{2}(,\s*\d{4}-\d{2}-\d{2}:\d{4}-\d{2}-\d{2}){0,10}$/.test(value) ? null : "Use pairs like 2026-12-13:2026-12-31, separated by commas";
  if (key === "DAILY_CAP_DATES") return value === "" || /^\d{4}-\d{2}-\d{2}:\d{1,4}(,\s*\d{4}-\d{2}-\d{2}:\d{1,4}){0,20}$/.test(value) ? null : "Use a date and a number like 2026-11-27:100";
  if (key === "BLACKOUT_DATES") return value === "" || /^\d{4}-\d{2}-\d{2}(,\s*\d{4}-\d{2}-\d{2}){0,30}$/.test(value) ? null : "Use dates like 2026-11-26, separated by commas";
  if (key === "QUOTE_DRAFT_EMAILS") return validEmailList(value) ? null : "Use one or more email addresses, separated by commas";
  if (key === "UNHAPPY_EMAILS") return value.trim() === "" || validEmailList(value) ? null : "Use one or more email addresses, separated by commas, or leave it empty";
  if (key.startsWith("GESTURE_")) return validGesture(key, value);
  if (key === "QUOTE_BOT_PING") return value === "" || /^\+?[0-9 ()-]{10,16}$/.test(value) ? null : "Use a mobile number like +19165551234, or leave it empty";
  // Times, day lists, names and phones for the schedule and crew settings, which the general rule below would refuse.
  if (key === "DZ_SCHED_AT") return value === "" || /^(15:[0-5]\d|16:([01]\d|2[0-5]))$/.test(value.trim()) ? null : "Use a time between 15:00 and 16:25";
  if (key === "MATERIALS_AT") return value === "" || /^(1[5-9]):[0-5]\d$/.test(value.trim()) ? null : "Use a time between 15:00 and 19:59";
  if (key === "LIGHTS_LOAD_AT") return value === "" || /^(1[5-9]):[0-5]\d$/.test(value.trim()) ? null : "Use a time between 15:00 and 19:59";
  if (key === "LIGHTS_LOAD_EXTRA") { const n = Number(value); return value.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= 50 ? null : "Use a whole number from 0 to 50"; }
  if (["DZ_DAY_END", "CREW_SHEET_AT", "TAKEDOWN_ADJUST_AT"].includes(key)) return value === "" || /^([01]?\d|2[0-3]):[0-5]\d$/.test(value.trim()) ? null : "Use a time like 16:00";
  if (["DZ_DAYS_OFF", "TAKEDOWN_DAYS_OFF"].includes(key)) return value === "" || /^\d{4}-\d{2}-\d{2}(,\s*\d{4}-\d{2}-\d{2}){0,60}$/.test(value.trim()) ? null : "Use dates like 2026-12-24, separated by commas";
  if (key.startsWith("CREW_PHONE_")) return value === "" || /^\+?[0-9 ()-]{10,16}$/.test(value) ? null : "Use a mobile number like +19165551234, or leave it empty";
  if (key.startsWith("CREW_LEAD_")) return /^[A-Za-z][A-Za-z .'-]{0,60}$/.test(value) ? null : "Use the person's name as it is in Jobber";
  if (def.type === "text" && !/^[A-Za-z0-9_-]{1,40}$/.test(value)) return "Letters, numbers, dashes only";
  return null;
}

export async function saveSetting(env: Env, key: string, value: string): Promise<void> {
  await sb(env, "POST", "settings?on_conflict=key", { key, value, updated_at: new Date().toISOString() }, "resolution=merge-duplicates,return=minimal");
  cache = null;
}

/** Are the Pacific clocks on daylight saving (summer) on this day? Pure. */
export function pacificSummer(now: Date): boolean {
  return /PDT/.test(new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", timeZoneName: "short" }).format(now));
}
