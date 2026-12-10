/**
 * The workflow each agent follows, drawn as a flow diagram in the dashboard.
 * Keep these true to the code: when an agent's behaviour changes, change its flow here too.
 */
export interface FlowStep {
  /** start: what sets it off. step: something it does. check: a decision. hand: passes to another agent. end: the result. */
  k: "start" | "step" | "check" | "hand" | "end";
  t: string;
  d?: string;
  /** The tools touched in this step, shown as chips. */
  sys?: string[];
  /** For a hand off: the agent it goes to, so the diagram can link to their workflow. */
  to?: string;
  /** For a check: what happens on each side branch. The main path continues below. */
  br?: [string, string][];
}

const s = (t: string, d?: string, sys?: string[]): FlowStep => ({ k: "step", t, d, sys });
const start = (t: string, d?: string, sys?: string[]): FlowStep => ({ k: "start", t, d, sys });
const end = (t: string, d?: string, sys?: string[]): FlowStep => ({ k: "end", t, d, sys });
const check = (t: string, br: [string, string][], d?: string, sys?: string[]): FlowStep => ({ k: "check", t, d, br, sys });
const hand = (to: string, t: string, d?: string): FlowStep => ({ k: "hand", to, t, d });

const writer = (what: string, where: string): FlowStep[] => [
  start("You open the agent and ask for this week's " + what, "Nothing runs on a timer. It writes when you ask.", ["You"]),
  s("Reads its playbook and personality dials", "The instructions you can edit in its studio."),
  s("Reads what it is allowed to say", "Approved prices, page links and the season, so the copy fits the time of year.", ["Claude"]),
  s("Writes the drafts", "Fresh each time, with a photo idea for every post.", ["Claude"]),
  check("Checks its own work", [["A price or link is not on the approved list", "The draft is flagged so you can see it before using it"]], "Prices, links and punctuation are checked in code, not left to the AI."),
  end("Drafts are ready for you to copy", "You post them to " + where + " yourself. Nothing is published automatically.", ["You"]),
];

/** Work that is live, and done by the owner's own Claude setup, outside this app. */
const letter = (co: string): FlowStep[] => [
  start("Once a week, or when you press Write", "The weekly run writes the issue for the week ahead. Weeks marked as no newsletter are left alone."),
  s("Reads the last issues that went out", "So the voice and the running threads carry on, and no subject line is reused.", ["GoHighLevel"]),
  s("Picks real job photos", undefined, ["CompanyCam"]),
  s("Writes the " + co + " issue", "Checked against the writing rules. One that breaks a rule is written again."),
  check("Does it pass the rules?", [["No", "It stays in this app as a draft until it is fixed"]]),
  end("Saved into GoHighLevel as an email template", "You read it and schedule it there. The app never schedules or sends a newsletter.", ["GoHighLevel"]),
];
const yours = (what: string, how: string): FlowStep[] => [
  start("Your own Claude runs on its schedule", "This work is live. It is done in your own Claude, not in this app.", ["You"]),
  s("It looks after " + what, how),
  end("Nothing to set up or approve here", "It is on the chart so the whole department is visible in one place."),
];

export const WORKFLOWS: Record<string, FlowStep[]> = {
  Gus: [
    start("A promo text is approved and its turn comes up", "Between 8am and 8pm Sacramento time, inside the daily limit, never on a day off."),
    check("Is this person safe to text?", [
      ["Opted out, do not disturb, or paused", "Skipped. No text is sent"],
      ["Open quote, cleaning quote, or a recent or unfinished job", "Held back. No text is sent"],
      ["Already got this promo", "Skipped. Nobody is texted twice"],
    ], "Checked at the moment of sending, every time.", ["GHL", "Jobber"]),
    s("Sends the promo text", "With the price deadline on the end. Tags the contact winter promo and makes Clark the owner.", ["GHL"]),
    start("The customer replies", "Any time, any day. Replies outside 8am to 8pm are answered at 8am.", ["GHL"]),
    check("Did they say stop?", [["Stop, unsubscribe, take me off", "Opted out in both companies. The conversation closes"]], undefined, ["GHL"]),
    check("Has someone just been on the phone with them?", [["A real call in the last 24 hours, or they left a voicemail", "Gus steps back and alerts the team, so he never talks over a person"]], "Checked in the phone system every time they text.", ["Quo"]),
    s("Gets to know who he is talking to", "Their history, notes, past quotes and jobs, and everything already said.", ["GHL", "Jobber"]),
    s("Has the conversation", "Answers questions, works through objections, and talks like a mate. Finds out one or two stories, confirms the address, gets the email.", ["Claude"]),
    check("Is it something he should not decide?", [
      ["Windows pricing, an upset customer, out of area, wants a person", "Passed to the team with an alert. See Relay"],
      ["Interested in Christmas lights", "Referred across to Santa's Lights"],
      ["Sends a photo or asks about a repair", "Photos are handled. See Flash"],
      ["Wants to talk to Clark", "Offers Clark's open times or the booking link. See Cal"],
    ]),
    check("Is the reply safe to send?", [["Wrong price, unapproved link, a promised date", "The reply is blocked and rewritten or passed to the team"]], "Checked in code before anything is sent."),
    s("Creates the quote", "Client, property and quote from the Winter Promo template.", ["Jobber"]),
    s("Texts the quote link", "One message, with how to approve it and pay the deposit, and the ask for a referral.", ["GHL"]),
    s("The lead moves to Quote Sent", "The live flow does this when the quote goes out.", ["GHL"]),
    hand("Dash", "If they go quiet, Dash follows up", "After 20 hours with no answer."),
    end("The customer approves and pays the deposit", "In Jobber. The team then gets in touch to schedule the job.", ["Jobber"]),
  ],
  Dash: [
    start("Every 10 minutes during sending hours", "Only when follow ups are switched on in Settings."),
    s("Looks for people who have gone quiet", "Anyone who never answered the promo after 3 days, and anyone sitting on a quote for 20 hours or more."),
    check("Should this person be left alone?", [
      ["Opted out, with the team, or already approved", "Left alone"],
      ["The customer spoke last", "Left for Gus to answer"],
      ["Already followed up enough", "One nudge for a promo, two for a quote, then no more"],
    ]),
    s("Reads the whole conversation", "So the follow up fits what was actually said.", ["Claude"]),
    check("Did they ask for time?", [["Yes, they want to wait", "Holds off for a week, then comes back to them"]]),
    s("Writes a fresh follow up", "Never the same line twice. Mentions the price deadline once if there is one.", ["Claude"]),
    check("How are follow ups set?", [["Set to approve", "Waits on your Approvals page until you approve it"]], "Auto sends straight away.", ["You"]),
    s("Also follows up on every Jobber quote", "Checks a new quote arrived, nudges while it stays open, thanks them when they approve, and texts the quote details to a brand new lead.", ["Jobber", "GHL"]),
    end("The follow up is sent", "If the customer answers, Gus or Echo picks the conversation back up.", ["GHL"]),
  ],
  Flash: [
    start("A new Dunzo lead lands in New Lead, or a customer sends a photo", "Asks for photos (and the address if missing), and reminds on days 1, 2, 4, 6, 9, 12 and 17 until they come.", ["GHL"]),
    check("Is there a lead waiting on photos?", [["No lead in New Lead", "The message goes to Gus as a normal reply"]], undefined, ["GHL"]),
    s("Moves the lead to Photos Received", undefined, ["GHL"]),
    s("Thanks the customer", "And tells them the team will take a look."),
    end("Alerts the team that photos are in", "A person prices the repair. Flash never prices it himself."),
  ],
  Relay: [
    start("An agent hits something it should not decide", "Windows pricing, an upset customer, out of area, a request for a person, or Christmas lights interest."),
    s("Marks the conversation as With the team", "The agents stop replying on that conversation."),
    check("Is it Christmas lights interest?", [["Yes", "Creates the referral in the Santa's Lights account"]], undefined, ["GHL"]),
    s("Texts the team an alert", "With who it is and why. No more than one alert per customer every 15 minutes.", ["GHL"]),
    s("Shows it in the Inbox under With the team", undefined, ["You"]),
    end("A person takes over", "When it is dealt with, press Mark handled.", ["You"]),
  ],
  Maverick: [
    start("You open the Director page and ask for the report", undefined, ["You"]),
    s("Pulls the week's numbers", "Texts sent, replies, quotes created, quotes approved, opt outs, for both companies."),
    s("Reads how the conversations actually went", "Not just counts: where people dropped off and why."),
    s("Writes the report", "What is working, what is not, and the few things to change this week.", ["Claude"]),
    s("Every evening, the daily lead report", "Every open lead, where it is stuck and what to do next."),
    s("Once a month, the old leads review (Rehash)", "Old leads worth another go, with why."),
    end("You read it and decide what to change", "Maverick advises. He never changes an agent himself.", ["You"]),
  ],
  Mentor: [
    start("You press Review in an agent's studio", undefined, ["You"]),
    s("Reads the last two weeks of real conversations", "Pulled from GHL, including ones the old bots and the team handled.", ["GHL"]),
    s("Compares the ones that won with the ones that lost", undefined, ["Claude"]),
    s("Suggests specific changes", "In plain words, each with the conversations that back it up.", ["Claude"]),
    check("Do you agree with a suggestion?", [["No", "Dismissed. Nothing changes"]], undefined, ["You"]),
    s("The change is added to a draft", "The live agent is not touched."),
    s("You run the test pack on the draft", undefined, ["You"]),
    end("You publish it", "Only then does the agent behave differently with customers.", ["You"]),    start("You press Study our calls and texts", "On this page, once Quo is connected.", ["You"]),
    s("Reads thousands of real texts and phone calls", "Everything in the phone system and the CRM, in batches. Only what a person on the team wrote or said counts as the voice.", ["Quo", "GHL"]),
    s("Writes one playbook per company", "How the team talks, what customers ask, why they hesitate, the words they use, and post ideas.", ["Claude"]),
    s("Writes down how the team really talks", "Habits, never lines to copy, and no customer details.", ["Claude"]),
    check("Do you like the voice?", [["No", "Edit it, study again, or leave it off"]], undefined, ["You"]),
    end("The voice is switched on for every agent", "Gus and Dash use it straight away. The safety rules still win.", ["You"]),
  ],
  Memo: [
    start("A customer texts in, or an agent is about to text them"),
    s("Pulls the contact", "Tags, owner, notes and where they sit in the pipeline.", ["GHL"]),
    s("Pulls their history", "Past quotes and jobs, matched by phone number.", ["Jobber"]),
    s("Pulls recent phone calls", "Call summaries and voicemails from the last 60 days, when Quo is connected.", ["Quo"]),
    s("Adds what has already been said", "The whole conversation and the facts collected so far.", ["Supabase"]),
    check("Is there a note saying do not contact?", [["Yes", "The agent is told to hold off"]]),
    end("Hands the agent one short briefing", "So nobody is ever treated like a stranger."),
  ],
  Echo: [
    start("A customer texts in", "Any customer of either company: leads, open quotes, booked and past customers. Promo customers are Gus's.", ["GHL"]),
    check("Does it need an answer?", [["A bare ok or thanks, a tapback, an opt out", "No reply"], ["The team's own number", "No reply"], ["A do not contact note", "No reply. The team is told"]]),
    s("Tells the team straight away", "Who wrote and what they said.", ["GHL"]),
    s("Reads everything first", "The whole conversation, the team's notes and the website pages that fit what they asked.", ["GHL", "Claude"]),
    check("Do they want to talk to Clark?", [["Yes", "Offers Clark's open times or the booking link. See Cal"]]),
    s("Writes the answer", "As the team, about what they actually said. Prices, links and dates are checked in code.", ["Claude"]),
    check("Has someone on the team answered in the 5 minutes?", [["Yes", "Nothing is sent"]], "Set to approve: it waits on your Approvals page instead.", ["You"]),
    end("The answer goes", "Within 5 minutes of their message, or at 8am if they wrote after the evening cut off.", ["GHL"]),
  ],
  Sheriff: [
    start("Any agent is about to send a text"),
    check("Has this person opted out?", [["Yes, in either company", "Blocked. Nothing is sent"]], undefined, ["GHL"]),
    check("Is it inside sending hours?", [["Before 8am or after 8pm, or a day off", "Held until the next allowed time"]]),
    check("Is the daily limit reached?", [["Yes", "Waits until tomorrow"]]),
    check("Have they already had this message?", [["Yes", "Blocked. No double texting"]]),
    check("Is the wording safe?", [["A price, link or date that is not approved", "Blocked before it leaves"]]),
    end("The text is allowed out", "These rules live in code. No agent and no instruction can switch them off."),
  ],
  Tally: [
    start("You open Overview or Results", "The numbers refresh while the page is open.", ["You"]),
    s("Counts what was sent, held and answered", undefined, ["Supabase"]),
    s("Follows each conversation down the funnel", "Replied, home size, address, email, quote created, quote approved."),
    s("Checks quote status", undefined, ["Jobber"]),
    end("Shows the numbers and the day by day send plan"),
  ],
  Sage: [
    start("An agent needs to answer a question or share a link"),
    s("Supplies what the agents are allowed to say", "Services, prices, areas, guarantees and page links from both websites."),
    check("Is the answer in the knowledge?", [["No", "The agent says it will check with the team. It never makes one up"]]),
    end("The reply is checked against the approved prices and links before it is sent"),
  ],
  Chirp: writer("Facebook and Instagram posts", "Facebook and Instagram"),
  Vixen: writer("Facebook and Instagram posts", "Facebook and Instagram"),
  Pin: writer("Google Business posts", "your Google Business Profile"),
  North: writer("Google Business posts", "your Google Business Profile"),
  Scoop: letter("Dunzo Gutters"),
  Comet: letter("Santa's Lights"),
  Quill: yours("the Dunzo Gutters website and its SEO", "Its SEO team looks after the site, the search results and the blog posts."),
  Holly: yours("the Santa's Lights website and its SEO", "Its SEO team looks after the site, the search results and the blog posts."),
  Viper: [
    start("A phone call ends", "Checked every five minutes, in and out, both companies.", ["Quo"]),
    check("Did a person talk to the customer?", [["No", "Written down as not picked up, and watched until someone rings back"]], undefined, ["Quo"]),
    s("Reads the transcript", "A few minutes after the call, once Quo has written it.", ["Quo"]),
    check("Is it a sales call?", [["No", "Listed with a short summary, not marked"]], undefined, ["Claude"]),
    s("Picks the playbook card for the service", "One of the nine Dunzo cards. Santa's Lights calls are marked on the shared steps only, until it has a playbook.", ["Claude"]),
    s("Marks each step: expected against actual", "Name, address and phone, the card's questions, listening, options, the always offer, the Report Card line, no bad promises, finishing strong.", ["Claude"]),
    end("The grade is on the Call grades page", "With how the call ended, the one thing done well and the one thing to fix. Only Clark's dashboard shows it.", ["You"]),
  ],

  // ---------- Planned agents: how each will work once it is built ----------
  Cal: [
    start("A customer asks to talk to Clark", "Or asks for a consult, a call, a visit or a walkthrough, in a text to Gus or to anyone else.", ["GHL"]),
    s("Reads Clark's open times", "From his own calendar in that company: a 30 minute video consult for Dunzo, a 15 minute video walkthrough for Santa's Lights.", ["GHL"]),
    s("Gus or Echo offers a few times, or the booking link", "The earliest time on each of the next few days, never sooner than 3 hours away. The link lets them pick any time.", ["Claude"]),
    check("Did they pick one of those times?", [["No, or a different time", "They get the booking link to choose their own"]]),
    check("Is the time still free, and do they have nothing else booked?", [["No", "Not booked. They get the link and the team is told"]], "Checked again right before booking. Echo books only when its answer actually sends; Gus books only in sending hours, never at night.", ["GHL"]),
    s("Books it on Clark's calendar", "GoHighLevel sends its own confirmation. The team gets a text and a note goes on the customer.", ["GHL"]),
    s("Watches both calendars", "A new booking moves the lead to Appointment Set and is noted on the client in Jobber.", ["GHL", "Jobber"]),
    check("Cancelled or a no show?", [["Yes", "One text with the link to pick a new time, unless they already rebooked"]]),
    end("The customer has a time with Clark", "Booking the job itself in Jobber is still planned."),
  ],
  Summit: [
    start("A lead looks like a big job", "Full replacements, large homes, commercial."),
    s("Asks the questions that size the job", "Property type, what they want done, timing, photos."),
    check("Is it worth a site visit?", [["No", "Goes back to the normal quote path"]]),
    hand("Cal", "Cal books the time with Clark", "From Clark's open times, or the booking link."),
    end("Sends Clark a short briefing note", "Who, where, what they want, and what to look for."),
  ],
  Sunny: [
    start("Every afternoon", "Only when the six month reminder or the upgrades follow up is switched on.", ["Jobber"]),
    s("Looks for Dunzo customers due for their next clean", "About six months after the last one, with nothing booked or quoted since."),
    s("Looks for report card quotes approved 60 days ago", "Where they left some of the optional upgrades out."),
    check("Should they be left alone?", [["An open quote, a newer job, a recent conversation, or opted out", "Left alone"]]),
    s("Writes one text", "Names what the crew saw on the report card. No price and no date.", ["Claude"]),
    end("Sends it, or waits for your approval", "Never a second one. The review and referral ask are still planned.", ["GHL", "You"]),
  ],
  Stormy: [
    start("A season or a weather event arrives", "First rains, leaf drop, storm warnings, spring."),
    s("Picks the right past customers and old leads"),
    s("Writes the campaign for your approval", undefined, ["Claude"]),
    check("Do you approve it?", [["No", "Nothing is sent"]], undefined, ["You"]),
    end("Sends it through the same safe sender as the promo", "Then Gus handles the replies."),
  ],
  Beacon: [
    start("You ask for ad ideas, or the weekly review is due", undefined, ["You"]),
    s("Reads what each ad cost and what it sold", undefined, ["Meta"]),
    s("Writes new ad ideas and copy", undefined, ["Claude"]),
    end("Tells you which ads to keep, change or stop", "Judged on sold jobs, not clicks."),
  ],
  Shutter: [
    start("The crew uploads photos of a finished job", undefined, ["CompanyCam"]),
    s("Picks the best before and after pair"),
    s("Writes a caption and a short video idea", undefined, ["Claude"]),
    end("Adds it to the gallery drafts for you to approve", undefined, ["You"]),
  ],
  Rudolph: [
    start("A new Santa's Lights lead comes in", "From the website, a form or a text.", ["GHL"]),
    check("Is the address in the area?", [["No", "A polite no is drafted and waits on your Approvals"]]),
    s("Texts the quote details", "What they asked for, from the lead form, in fixed wording as the team.", ["GHL"]),
    check("Are there photos of the house already?", [["Yes", "Moves the lead to Photos Received and thanks them"]], undefined, ["GHL", "Quo"]),
    s("Asks for photos of the house", "And the address if it is missing.", ["GHL"]),
    s("Reminds them on a set schedule", "Days 1, 2, 4, 6, 9, 12 and 17, then stops."),
    end("Photos arrive and the team prices the design", "Passing leads on to Tinsel, Pixel or Dancer is still planned."),
  ],
  Tinsel: [
    start("Rudolph passes over a Christmas lighting lead"),
    s("Asks for photos of the house and what they picture"),
    s("Works out the design and the take off", "Roofline, trees, bushes, extras."),
    s("Builds the quote", undefined, ["Jobber"]),
    s("Texts the quote and answers questions", undefined, ["GHL"]),
    hand("Dasher", "If they go quiet, Dasher follows up"),
    end("The customer approves and pays the deposit", undefined, ["Jobber"]),
  ],
  Pixel: [
    start("Rudolph passes over a permanent lighting lead"),
    s("Explains how it works", "Scenes, the app, colours for every holiday."),
    s("Asks for photos and measures the roofline"),
    s("Builds the quote", undefined, ["Jobber"]),
    end("Books the install or a visit", "Bigger homes get a person on site."),
  ],
  Dasher: [
    start("A Santa's Lights quote goes out in Jobber", undefined, ["Jobber"]),
    s("Checks the quote came through", "Ten minutes later, unless the team is already talking to them.", ["Claude"]),
    check("Is the quote still waiting?", [["Approved, declined, or they opted out", "Stops"]], "Then nudges: daily for a week, every 3 days to day 14, weekly to day 30.", ["Jobber"]),
    s("Writes a fresh follow up", "A different message each time.", ["Claude"]),
    start("A takedown is closed in January", undefined, ["Jobber"]),
    s("Makes next season's repeat quote", "Same display and price, with a $100 deposit, sent by text and email.", ["Jobber", "GHL"]),
    s("From August 2, resends the January quotes still open", "With a few check ins until Thanksgiving. Stops for good when they book, decline or opt out."),
    end("Sends it, or waits for your approval", undefined, ["You"]),
  ],
  Dancer: [
    start("A takedown visit is closed in Jobber", "From the first takedown day.", ["Jobber"]),
    s("Finds the takedown photos", "Waits up to two hours for them. No photos, nothing is done.", ["CompanyCam"]),
    check("Would bistro lights suit the yard?", [["No", "Nothing is made"]], undefined, ["Claude"]),
    s("Drafts a bistro lighting quote", undefined, ["Jobber"]),
    end("Held as a draft until March", "Nothing goes to the customer before then. HOA, commercial and event enquiries are still planned."),
  ],
  Clark: [
    start("Owns both companies", "The one real person on this chart.", ["You"]),
    s("Sets the direction with Maverick and Iceman", "Sales and marketing on one side, everything after the visit on the other."),
    check("Does it spend money or reach many people?", [["Yes", "It waits for his approval"]]),
    end("Has the final say", "Every agent works for him, and every promise to a customer is his."),
  ],
  Iceman: [
    start("You open the Director page", "His report is built fresh each time from the real records. Reminding the team himself is planned.", ["You"]),
    s("Looks at every report card and where it is up to", "Read, checked, photos, priced, link approved, draft quote."),
    check("Is anything stuck?", [["A card is waiting to be checked", "Asks you to check it"], ["Sizes are missing for a price", "Asks the crew or the office for them"], ["A draft quote has not been sent", "Reminds the team in Jobber"]]),
    hand("Scout", "Sends new card photos to Scout to read"),
    end("A short operations summary for you", "What moved, what is stuck and what needs a person, beside Maverick's weekly report.", ["You"]),
  ],
  Scout: [
    start("The crew photographs the report card", "Front then back, into the job in CompanyCam.", ["CompanyCam"]),
    s("You press Read the report cards on the job", "In Job reports. Nothing runs on its own yet.", ["You"]),
    s("Finds the card photos among the newest 20", "Job site photos are ignored.", ["CompanyCam"]),
    s("Reads each side", "Grades, ticks, the date, the tech, buckets and the handwritten notes.", ["Claude"]),
    s("Pairs each front with the back taken just after it", "Done in code from the photo times. A second shot moments later is a retake."),
    check("Is anything unclear or out of line?", [["Yes", "Flagged in orange on the card for a person to check"]], "Grades that disagree with the recommendations are checked in code."),
    hand("Lens", "Next: the job photos for the customer"),
    end("The card waits for a person to mark it checked", "Nothing goes anywhere until then.", ["You"]),
  ],
  Lens: [
    start("You press Pick photos from CompanyCam on a card", undefined, ["You"]),
    s("Takes the job photos from around the visit", "Within two days of the date on the card.", ["CompanyCam"]),
    s("Labels each photo", "Which part of the home, problem, before, after or work, how clear it is, and a caption a kid could read.", ["Claude"]),
    check("Does it show something the company does not fix?", [["Yes, like missing shingles", "Becomes a note for the team and stays out of the report"]]),
    s("Picks the clearest shots of each problem", "Up to 3 each, plus before and after pairs. Done in code."),
    s("You add, remove or move any photo", undefined, ["You"]),
    hand("Penny", "Next: pricing"),
    end("The photos are ready for the report card and the quote"),
  ],
  Penny: [
    start("You fill in what the card does not say", "Stories, home size, roof size, access and plan.", ["You"]),
    s("Prices every recommendation from the price book", "Minimums, guards with cleaning, free filters, roof moss, plan discount, access and travel. Done in code, never by AI."),
    check("Can everything be priced?", [["Something is missing", "Says what is still needed"], ["Not in the price book", "Listed under Needs a manager"]]),
    s("You press Check the draft quote", "Shows the customer, property, lines and total before anything is made.", ["You"]),
    check("Is the Jobber client certain?", [["No", "Refuses and says why. Never creates a client"]], "Matched by phone and name, or name and street.", ["Jobber"]),
    end("Makes a DRAFT quote in Jobber", "Every line is chosen from the Products and Services list, none ticked. The note holds the report card link and photos. Never sent.", ["Jobber"]),
  ],
  Doc: [
    start("A card is marked checked", undefined, ["You"]),
    s("Builds the Dunzo Health Report Card", "Colours, pictures and plain words, worst first, with the customer's own photos. Fixed wording, never written by AI."),
    s("You preview exactly what the customer sees", undefined, ["You"]),
    check("Do you approve the customer link?", [["Not yet", "The link does not work"]], undefined, ["You"]),
    end("The private link works", "It goes in the Jobber quote message. Nothing is sent to the customer from here."),
  ],
  Twinkle: [
    start("You pick a Santa's Lights job and up to 6 photos of the front", "In Job reports, Lighting design preview.", ["You", "CompanyCam"]),
    s("Draws the lights along the roofline on each photo", undefined, ["Claude"]),
    s("You edit the views and notes", undefined, ["You"]),
    check("Do you approve it?", [["Not yet", "The customer link does not work"]], undefined, ["You"]),
    end("The customer can see the design preview", "Only once approved."),
  ],
  Prancer: [
    start("Every December, the takedown plan", "Clark sets the crew, the hours and the last day.", ["You"]),
    s("Plans the route", "One crew: first removal 7am, a 30 minute lunch around noon, last removal done by 4pm. HOA and early requests first."),
    s("Books every home as a Removal job", "$0, never invoiced, and the team is not notified.", ["Jobber"]),
    s("Puts the crew on every visit, and moves visits when the plan changes", undefined, ["Jobber"]),
    check("Is the job done?", [["Not yet", "Checked again the next evening"]], "Every evening from the first takedown day.", ["Jobber"]),
    s("Closes the job so it is archived", "Never invoiced. Kept out of GoHighLevel and the scoreboard."),
    hand("Dasher", "Next season's repeat quote goes out", "When the takedown is closed."),
    end("Takedowns done by the end of January", "Booking the install week is still planned."),
  ],
  Blitzen: [
    start("A customer says a light is out"),
    s("Asks which part and for a photo"),
    s("Logs the service call and tells the crew", undefined, ["Jobber"]),
    end("Confirms with the customer when it is fixed", "The aim is within one business day."),
  ],
  Cupid: [
    start("An install is finished", undefined, ["Jobber"]),
    s("Sends a thank you with a photo of their house lit up"),
    check("Was the customer happy?", [["No", "Passed to the team first"]]),
    s("Asks for a review"),
    end("Asks for a referral, with a reason to give one"),
  ],
  Frosty: [
    start("The season calendar says it is time", "Early bird, last chance, and holidays through the year."),
    s("Picks who to contact", "Past customers first, then old leads."),
    s("Writes the campaign for your approval", undefined, ["Claude"]),
    check("Do you approve it?", [["No", "Nothing is sent"]], undefined, ["You"]),
    end("Sends it through the same safe sender", "Then the sales agents handle the replies."),
  ],
  Donner: [
    start("You ask for ad ideas, or the weekly review is due", undefined, ["You"]),
    s("Reads what each ad cost and what it sold", undefined, ["Meta"]),
    s("Writes new ad ideas and copy", undefined, ["Claude"]),
    end("Tells you which ads to keep, change or stop", "Judged on sold jobs, not clicks."),
  ],
  Snap: [
    start("The crew uploads photos of a finished install", undefined, ["CompanyCam"]),
    s("Picks the best night shot"),
    s("Writes a caption and a short video idea", undefined, ["Claude"]),
    end("Adds it to the gallery drafts for you to approve", undefined, ["You"]),
  ],
};
