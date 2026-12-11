# What this is

A sales and marketing system that runs on a Cloudflare Worker with Supabase, driving GoHighLevel (GHL) and Jobber, with Claude through the Anthropic API. It texts a promo to old leads, an agent ("Gus") holds the conversation, a Jobber quote is created and the link is texted, and a second agent ("Dash") writes follow ups. The control panel is at `/dashboard` ("The Nest").

This copy runs two Sacramento companies with one owner: Dunzo Gutters and Santa's Lights. The repo is also the base for copies made for other clients (see the end).

# Working agreements

- Commit on the assigned `claude/...` branch and push to `main` as well, without asking. Cloudflare deploys `main` automatically in about two minutes.
- Before every push run `npx tsc --noEmit` and `npx vitest run`, and check the exit code. Do not pipe test output through `tail`, it hides failures.
- Secrets live in Cloudflare as type Secret. Never put them in the repo, in `wrangler.toml`, or in chat, and never ask the owner to paste one. The exceptions are the keys on the Connections section of Settings (Claude, GoHighLevel, Jobber, Quo, CompanyCam), which can also be saved from Settings in the dashboard: it is stored encrypted in the `settings` table, never returned to the browser, and overrides the Cloudflare one.
- Never send a real text to a real person unless the owner asked for that send. Drafts and dry runs are fine.
- Report only what was checked. Say plainly what is untested.
- The owner is in New Zealand. All sending is in Pacific time (Sacramento). Double check dates and times against Pacific before setting anything.

# Rules for anything a customer reads

- No em dashes and no hyphens. Sign as the team, never as an individual.
- The agents talk like a mate, not a script. No sample lines in prompts. They name what the customer actually shared.
- Agents do not announce they are automated. If a customer raises it, they acknowledge it honestly and offer a person. They never deny it and never claim to be a named human.
- Internal notes never go to customers.
- Prices and links are limited to the approved lists in `src/knowledge.ts`. Agents never promise a date for the work.
- Sending window is 8am to 8pm Pacific in winter and 8am to 9pm in summer (while the Pacific clocks are on daylight saving), seven days a week (owner, 2026-12-09). Nothing goes at night. Days off are in the `BLACKOUT_DATES` setting.
- Always check Jobber right before a promo goes out: no promo to someone with an open quote, a cleaning quote, or a recent or unfinished job.
- STOP is honoured first, in every mode, and carried across both companies.
- Every customer message gets acknowledged by one of the bots within 5 minutes if no one on the team has replied (owner, 2026-12-09). Leads, quotes, booked and past customers alike; promo customers are Gus's. Only opt outs, do not contact notes, the team's own numbers and a bare "ok" or "thanks" get no reply. Messages after the evening cut off are answered at 8am.
- The promo bot does not move pipeline stages (`PROMO_PIPELINE = "off"`). The live flows do, exactly as the Zaps they replace did (owner's decision, 2026-11-29, when Zapier ran out of tasks).

# How it fits together

- `src/index.ts`: routes, and the cron (every 10 minutes): queued replies, approvals, the daily promo sender, Dash.
- `src/batch.ts`: daily promo sender. Limits, special days, days off, Jobber check, deadline line, owner.
- `src/pilot.ts`: builds a campaign list from GHL contacts as drafts, and removes duplicates.
- `src/convo.ts`, `src/bot.ts`, `src/playbook.ts`, `src/knowledge.ts`: the conversation agent, its rules, voice and business knowledge.
- `src/quote.ts`, `src/jobber.ts`, `src/check.ts`: Jobber quotes and the customer history check.
- `src/quo.ts`: read only client for Quo, the phone system. `src/voice.ts`: studies real calls and texts to learn the house voice, which the owner approves before agents use it.
- `src/library.ts`: the library. Reads thousands of Quo texts and calls in batches, merges them into one playbook per company, and once the owner switches it on every agent learns from it (sales agents: voice and what customers ask; marketing writers: questions, customer wording and post ideas).
- `src/companycam.ts`: read only client for CompanyCam job photos. `src/report.ts`: photo reports (Gutter Health Report, lighting design preview). An agent drafts from the photos, a person approves, and only then is the customer page at `/r/<id>` visible.
- `src/flows.ts`: the app's own copy of every Zap, step by step, with a planner for each. `src/flowwatch.ts`: a second cron looks at what just happened in Jobber, GoHighLevel and Quo and writes each event to `flow_runs` (watch mode only reads). `src/flowlive.ts`: does the job for flows that are switched live.
- `src/agentlive.ts`: the agents brought across from GoHighLevel Agent Studio (thank you on approval, photo request and reminders, quote follow up, daily lead report, monthly Rehash review). A third cron runs them. Every text is checked when written and again before sending.
- `src/takedown.ts`: Santa's Lights takedowns (from January 2). When a takedown task or visit is closed in Jobber: a repeat quote for next season with a $100 deposit goes by text and email (`ag_requote`), and the takedown photos are looked at for a bistro lighting draft quote that is not sent before March (`td_bistro`). A Lights customer whose report card is filled in at the takedown is copied into Dunzo's Jobber first.
- Takedowns every January: follow `docs/takedown-yearly.md` each December (the plan scripts are in `scripts/takedown/`). Takedowns are $0 Removal jobs set to never invoice, closed by the crew (never by the app), recut every evening from 4:40pm Pacific (before Jobber's 5pm reminders) by `src/tdadjust.ts`, and kept out of GoHighLevel and the scoreboard.
- `src/dzsched.ts`: Dunzo scheduling (Roheeni, 2026-12-11). Every evening from 4:40pm Pacific every approved Dunzo job gets a day and time by route, around Clark's own visits (never moved), with today and tomorrow locked, within 2 weeks of approval. `DZ_SCHEDULE`: plan (shown on Schedule plan only), live (books the visits in Jobber with the usual crew) or off. Big jobs, return visits and timing notes are left for Clark. Moving to live writes real visits that trigger Jobber reminders to customers: only on the owner's say so.
- `src/crewsheet.ts`: the morning crew sheet (Roheeni, 2026-12-11). At 6:30am Pacific the day's stops from Jobber, in order with notes, phones and a Google Maps route, for the crew lead (Dunzo: Samuel, Santa's Lights: Tyler). `CREW_SHEET`: preview (shown on Schedule plan, Crew sheet; sends nothing), on (texted to the lead) or off. Team only.
- `src/quotebot.ts`: Quote draft (the owner's name for it; internally `quotebot`, kind `qb`), Dunzo only (Roheeni, 2026-12-11). Any new Dunzo lead, whatever was said (owner: "if no action in 5 mins you're taking over"): GoHighLevel opportunities in New Lead or Photos Received, Quo calls and texts to the Dunzo line from someone who wants Dunzo work quoted (a model reads the call or texts, at most one read a run; suppliers, spam, Santa's Lights and existing customers about a booked or done job are not leads). When no one on the team has acted within 5 minutes (no reply, call, Jobber quote, job or stage move) it takes the lead over and emails Kristina (`QUOTE_DRAFT_EMAILS`, through GoHighLevel, internal only), asks one question at a time by text (photos only for repairs, replacements, installs, guards, damage and roofs) until the price book (`priceCard`) has what it needs (at most 5 asks), then makes a Jobber DRAFT quote (never sent, never moved to awaiting response) priced from the price book, with Clark's items at $0, and emails Kristina the quote number, total, Jobber link and what Clark still has to check or price. Each email goes once per lead. `QUOTE_BOT_PING` is an optional extra text. One record per contact in `library` (kind `qb`). `QUOTE_BOT`: preview (shown on the Quote draft page; sends, emails and writes nothing, and shows "Would email Kristina"), approve (texts wait on Approvals, drafts are written, emails go), live or off. In approve and live it takes over the photo request and photo reminders for its leads and answers their messages; a message it ends up not answering is passed to the usual answer. Leads worked in preview are never carried into approve or live. Going to approve or live texts customers, emails the team and writes Jobber drafts: only on the owner's say so.
- `src/otw.ts`: "on our way" texts (Roheeni, 2026-12-11). Every two minutes in the sending window, when the crew marks a visit done in Jobber, the next customer of that crew is told the crew is on the way (the first visit: when the crew should leave the shop). `OTW_MODE`: preview (logged on Schedule plan, On our way; sends nothing), on, or off. Switching it on texts real customers: only on the owner's say so.
- `src/consult.ts` with `src/booking.ts`: consults with Clark (owner, 2026-12-10). When a customer asks for Clark, a consult or a walkthrough, Gus and the reply agent send that company's GoHighLevel booking link, offer his real open times (never holidays or days off) and book the one picked. The writer never types a time: it writes [[1]] and the code fills it in after the reply checks. Nothing is booked at night, and the reply agent books only when its answer actually sends.
- `src/chaser.ts`: Dash, the follow up writer. `src/coach.ts`: the Mentor. `src/director.ts`: the weekly report.
- `src/deadline.ts`: the offer deadline. Each customer is held to the date printed in the text they received.
- `src/plan.ts`: the day by day send plan shown on the Overview.
- `src/settings.ts`: everything that can be changed from the dashboard. These override `wrangler.toml`.
- `src/sbd/`: the scoreboard. Santa's Lights keeps its numbers in the `sbd_` tables and Dunzo Gutters in `sbz_` (same shape). The pages always read `sbd_...`; `src/sbd/data.ts` swaps the table name when the request is for Dunzo (`unit=dunzo`, the Dunzo button at the top of the dashboard), so the two never mix. Each has its own Jobber sync.
- `src/dash.ts`: the dashboard's data endpoints. `src/dashboard.ts`: the dashboard page itself.

The Zaps have been replaced by live flows (`src/flowlive.ts`), switched on per flow from the Flows page (`FLOWS_LIVE` setting). The watcher queues each event as a pending run in `flow_runs`; the runner does it within the Cloudflare call limit and records what it did. No flow texts a customer. Notes are only added when the same note is not already there, so a Zap that is still on cannot double them. `docs/zap-map.md` has every Zap step by step. The owner switches the Zaps off in Zapier: never change, pause or delete a live Zap yourself. The GoHighLevel Agent Studio agents have their own versions in `src/agentlive.ts`, each with a switch on the Flows page (`AGENTS_MODE` setting): off, approve (texts wait on Approvals) or auto. The owner switches the GoHighLevel agent off: never do that yourself.

The GoHighLevel Agent Studio agents have come across too (the Install Review Publisher has not). `docs/ghl-agents/` holds all 13 as read from GoHighLevel (instructions, triggers, settings) and `SUMMARY.md` says what each does. These files, `docs/zap-map.md`, `docs/takedown-yearly.md` and `scripts/takedown/`, are this client's own data: leave them out of the base and out of any other client's copy. Some of the exported instructions contain real customer names.

Things that bite:

- The dashboard page script sits inside a `String.raw` template in `src/dashboard.ts`. It must not contain backticks or `${`. Check visual changes with a Playwright screenshot.
- Supabase returns at most 1000 rows per request. Use `sbAll` from `src/db.ts` for anything that can grow.
- The Cloudflare free plan allows 50 outbound calls per run, so batch sizes are kept small. Admin jobs over big lists run in chunks.
- Model thinking can use the whole token budget and return no text. `runAgent` handles this; keep it that way.

# Setting up a copy for another client

The rule for every client: the client owns their data (customers, conversations, calls, their library, their business details and their keys). They do not own the system. Their data never goes into another client's copy or into the base.

1. Duplicate this repo into a new private repo for the client. Never share a Worker, a database or keys between clients.
2. Create a Cloudflare Worker and a Supabase project for them. Run `supabase/schema.sql`, then the numbered files in order.
3. Add the secrets in Cloudflare: GHL token and location id, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `ANTHROPIC_API_KEY` (the client's own key from their own Claude Console account, so AI costs bill to them, with a spending limit set there), a long random `ADMIN_TOKEN`, `WEBHOOK_SECRET`, and the Jobber app id and secret if they use Jobber.
4. Change the business details. They are still spread through the code, mainly: the account names (`dunzo`, `lights`) in `src/types.ts` and `src/ghl.ts`, business knowledge, prices and links in `src/knowledge.ts`, agent playbooks in `src/playbook.ts`, the quote step in `src/quote.ts`, the follow up offer in `src/chaser.ts`, tag rules in `src/segments.ts`, and names and colours in `src/dashboard.ts`.
5. Point the client's GHL inbound message webhook at the Worker, then test with one contact tagged `bot-test` and `BOT_MODE` set to `test` before going live.

The planned improvement is to gather step 4 into a single business profile, so a new client means filling in one file.
