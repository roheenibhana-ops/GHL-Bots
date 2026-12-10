# Santa's Lights takedowns: every year

Do this every December for the January takedowns. It was first done this way for the 2027 season (Dec 2026), and Clark signed off on each rule below.

## The rules (Clark, 2026-12-10)

- Each takedown is a **$0 job in Jobber titled "Removal"**, one per home, with one visit. Never tasks, and never a visit added to the original install job (that would reopen paid, archived jobs).
- Every takedown job is set to **"Don't remind me to invoice"** (invoicing schedule NEVER). No invoices, no payment requests, nothing to QuickBooks.
- The **first removal each day starts at 7am** (the crew leaves the shop in time to be there), there is a **30 minute lunch gap around noon**, and the **last removal is done by 4pm**; the drive back is after that. The goal is as many homes as fit by 4pm. The times are a guide: the crew is ahead on some homes and behind on others and it evens out (Clark, 2026-12-10). `ONSITE=1` in the planner does all of this.
- Clark's Jobber **visit reminder stays on** for takedowns (text 1 day before at 5pm): customers must know the crew is coming to take the lights down (Clark, 2026-12-10). Do not ask about switching it off. It shows the visit time, so the visits must be at the planned times before the first reminder goes out.
- **Permanent lighting customers get no takedown** (Clark, 2026-12-10: Trista Drake was removed). The list builder skips a job titled permanent or Minleon even when one line mentions recouping their old Christmas lights. A permanent job that also sold real seasonal lines (a SEASONAL roofline, wreaths) stays on the list: check those with Clark before booking.
- **What a customer has is what they ticked on the approved quote**, not the quote heading. Optional lines they did not tick are not copied to the job, and a $0 option (such as "FREE Seasonal Christmas Lights w/ Permanent Lighting") is only theirs if it is on the job. Each December, check every approved quote and job of the season against the list, including jobs with no visits and installs booked after the plan was made.
- **3 year agreements** ("3-YEAR LOYALTY SAVINGS": 2026, 2027 and 2028, 10% off in years 2 and 3; also "3-YEAR PRICE PROTECTION PLAN"): the takedown is the same, but the repeat quote after the takedown is held for these customers (`threeYearLine` in `src/takedown.ts`) until Clark says how year 2 is quoted.
- The crew uses the visit as normal: "on my way" texts and start/stop timers.
- The crew closes each takedown job in Jobber when it is done, as at Dunzo. The app never closes or completes a takedown (Clark, 2026-12-10).
- Every evening from 4:40pm Pacific (`src/tdadjust.ts`, the `TAKEDOWN_ADJUST_AT` setting) the app reads which takedown jobs were closed and which are still open, and recuts the rest of the schedule from the next working day in the same area order: left over homes go first the next day, work done early moves everything up. It then moves the visits in Jobber and texts the team a short summary. Rain or sick days: put the date in the `TAKEDOWN_DAYS_OFF` setting (comma separated, YYYY-MM-DD) and that evening the days after it are recut. `TAKEDOWN_ADJUST=off` stops it.
- The same evening run looks for new Christmas installs (a job with seasonal lines whose install is on the calendar or done before the first takedown day) that are not on the list yet, adds each after the last home of its area, books its Removal job and puts the crew on it. It starts a month before the first takedown day.
- Jobber's visit reminder goes the day before at 5pm. The evening run starts at 4:40pm and moves tomorrow's visits first, so the reminders carry the new day and time. Keep the run at least 15 minutes before the reminder time. A job the crew closes after 4:40pm is picked up the next evening.
- Takedown jobs never go to **GoHighLevel** (it is the CRM, a takedown is just work) and the **scoreboard** ignores them. Both filter on a $0 job titled Removal, takedown or take down.
- The app itself texts and emails nothing about the schedule unless Clark asks. Jobber's own visit reminder (above) is what tells each customer.

## Steps

1. **Ask Clark** how many crews, what hours (2027: one crew, Monday to Saturday with Sundays off, first removal 7am, 30 minute lunch, last removal done by 4pm), the last day (2027: Jan 28), and who is on the crew.
2. **Settings**: set `TAKEDOWN_FROM` (Flows group) to the first takedown day. The booking, crew, close and clean up steps only count bookings on or after it, so last year's are left alone. Update the dates in `scripts/takedown/hoa.json`.
3. **Pull the jobs** (in a scratch folder, not the repo: the files hold customer details and gate codes). `ADMIN_TOKEN` is the dashboard admin token, from the environment, never typed into a file.
   - `python3 scripts/takedown/pull.py <YEAR>-09-15T00:00:00Z <YEAR>-12-31T00:00:00Z season.json`
   - `python3 scripts/takedown/pull.py <YEAR-1>-09-15T00:00:00Z <YEAR>-02-28T00:00:00Z last.json`
   - `python3 scripts/takedown/tdlist.py` makes `tdlist.json`.
4. **Quirks**: `POST /admin/takedown/quirks` in batches reads each customer's texts, calls and notes and writes what the crew should know on the Jobber client. Then `GET /admin/takedown/quirks-all`, keep the longest row per client, save as `quirks.json` keyed by client id.
5. **Plan, area by area** (Clark, 2026-12-10): **finish an area and never go back to it.** "You cannot do Serrano today, Roseville tomorrow and back to Serrano on Thursday." `AREAS=1` groups the homes into areas (a town, and Sacramento split into Natomas, East Sac and Midtown, Land Park and Curtis Park, Arden and College Greens, Pocket and South Sacramento), searches for the order of areas that meets every deadline with the least driving, and cuts the days from that order. An HOA covers its whole area, so an HOA area is done whole and early. A single customer's own wish to go first is lower priority: they are done when the crew reaches their area. Standing yearly rules go in `scripts/takedown/rules.json` (Clark, 2026-12-10):
   - Debbie Rapport, Newcastle: down by January 7 every year.
   - Serrano (El Dorado Hills HOA, the artist streets plus Gresham, Greenview, Moreau, Leighton) first, then the rest of El Dorado Hills and all of Folsom as one batch straight after, as early as possible, all by January 15 (HOA gated communities).
   - Gold River by January 10, done with that batch.
   - Land Park and Curtis Park not before January 20.
   An area rule can set `from` (not before), `by` (done by), `early` (as early as possible, higher is sooner), `group` (done as one batch with other areas) and `box` (an area drawn on the map inside a town, like Serrano).
   `AREAS=1 SEED=7 EARLYW=1500 JUMPW=80 ITERS=3000 OFFDAYS=Sun ONSITE=1 LUNCH=30 START=<first day> CUT=<last day> DAYMIN=540 ENDMIN=960 python3 scripts/takedown/plan.py tdlist.json quirks.json hoa.json`
   Try several SEED values and keep the one with no area visited twice, nobody past their date, and the least driving (2027: seed 7, 24 days, Jan 2 to Jan 29, IGNORE=jennings,jesswein: their day limits were for other visits).
   - Check: every home placed, last day on or before `CUT`, no HOA or customer date missed, the last removal of each day done by 4pm (`ENDMIN` is minutes after midnight). Try `DAYMIN` 525 to 570 and keep the one that finishes soonest without going past 4pm (2027 with Sundays off: 540, done Fri Jan 29). `OFFDAYS` is the crew's days off (Sundays, Clark 2026-12-10).
   - A day a customer was promised for another visit (a repair) is not a takedown rule: list them in `IGNORE=name,name`.
   - Save with `POST /admin/takedown/plan {plan}`, with `notes` and `summary` saying what was decided. It shows on the Schedule plan page.
6. **Book in Jobber** (only once Clark has looked at the plan): `POST /admin/takedown/book {"max":15,"dry":false}` until nothing is left. It makes the Removal jobs, never invoice, team not notified. Later changes to the plan: save the new plan, then `POST /admin/takedown/move` until nothing is left, then check every visit in Jobber with `POST /admin/takedown/move {"verify":true,"max":40,"skip":0}` (then skip 40, 80, ...): `moved` must be empty. Crew: `POST /admin/takedown/assign {"users":[Jobber user ids]}`. Each is a dry run unless `"dry":false`; try one first and check it in Jobber.
7. **Check**: count the Removal visits in Jobber against the plan, and check no takedown reached GoHighLevel (`flow_runs` for `job_created` stay empty for them).
8. **After the season** (February): `POST /admin/takedown/close-old {"max":12,"dry":false}` archives any of the season's takedown jobs still open. Ones in Requires invoicing can only be cleared in Jobber (Billing, Reminders, Delete); with never invoice set from the start there should be none.

The January requote (`ag_requote`, auto) and the bistro draft (`td_bistro`) run off the takedown visits by themselves.
