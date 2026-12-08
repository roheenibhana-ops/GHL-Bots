# GoHighLevel workflows: Santa's Lights

This client's own data, read from screenshots the owner sent (GoHighLevel does not give the steps through its API).
Leave it out of the base and out of any other client's copy. Nothing here is switched off by the app: the owner does that.

## 01A. Quote Requested From Website Or Internal Lead (published), read 2026-12-08

Trigger: Opportunity Created, twice, both in the "Christmas Lighting Nurture" pipeline: one for the stage New Lead, one for the stage Photos Received.

   A web lead always lands in New Lead, unless they used the AI render on the website, in which case it lands in Photos
   Received (owner, 2026-12-08). That is why there are two triggers.

1. Wait 1 minute.
2. Condition on the contact's tags. Ten branches seen, in pairs (a "website lead" one and an "Int..." one for internal leads):
   - Residential Christmas Lights: tags "residential christmas lights" + "website lead", OR "residential holiday lights" + "website lead"
   - Residential Christmas Lights (second of the pair, tags not opened)
   - Permanent Lights, twice ("permanent smart l...")
   - Commercial Lights, twice ("commercial lighti...")
   - Bistro Lights, twice ("bistro & patio li...")
   - Event Lights, twice ("event lighting, ...")
   - None (no condition met)
3. Each service branch runs the same six steps:
   1. Add owner to opportunity: Clark Partridge
   2. Assign to user: Clark Partridge
   3. Internal Notification To Clark, by SMS, to Clark Partridge, Kristina Stewart and Roheeni Bhana:
      "New Quote Request from {full name} for Residential Christmas Lights - {phone}. {full address} - {latest_quote_summary}"
      (the service name changes per branch, presumably)
   4. Internal Notification Email, subject "New lead", to the same three, same wording.
   5. SMS - Quote Details, to the customer:
      "Hi {full name}, Here are your details for the quote you requested: {latest_quote_summary} I will be in touch with you shortly. If you have any questions in the meantime feel free to reach out! Cheers Clark - Santas Lights"
   6. Email Inquiry, to the customer: the same wording as the text.
4. The None branch: Internal Notification To Clark, then Internal Notification Email, then ends. The customer gets nothing.

Owner's rule for the app's version (2026-12-08): every new lead, in Santa's Lights and in Dunzo, gets Clark as the
opportunity owner and the assigned user. The sales team is going. If Clark wants Kristina to take a web lead she changes
it by hand, and the app must not change it back.

Not confirmed: the wording in the None branch, and whether the internal lead branches differ from the website ones
(taken as the same unless the owner says otherwise).

Against the app's rules: the customer text and email sign as "Clark", an individual. The app signs as the team.

## 01B. Internal Lead Capture - Lights (published), read 2026-12-08

Trigger: Form Submitted, form is "Internal Lead Capture" (the form the team fills in for a lead they took themselves).

1. Internal Notification To Clark, by SMS, to Austen Moore, Clark Partridge, Kristina Stewart and Roheeni Bhana:
   "New internal lead captured by {opportunity.lead captured by} for {full name} - {phone} They interested in {opportunity.what kind of magic are we creating}"
   (both opportunity fields show in red in GoHighLevel, which usually means the field no longer resolves)
2. Find opportunity: the most recently created one in the Christmas Lighting pipeline, stage "Internal Lea..." (cut off).
3. Opportunity not found: Update opportunity (settings not opened), then ends.
4. Opportunity found:
   1. Update contact field latest_quote_summary to "Quote Request from {first name} (Internal) Service: ..." (rest cut off).
   2. Condition on the form answer "What kind of magic are we creating": Christmas Lights, Permanent Lights, Commercial Lights,
      Bistro Lights, Event Lights, or None.
   3. Each service branch: Add Tag: the service tag plus "internal lead" (Christmas Lights adds "residential christmas lights"
      and "internal lead"; the form answer it matches is "Residential Christmas Lighting", and Permanent matches "Permanent Lighting"), then Update opportunity: pipeline Christmas Lighting Nurture,
      stage New Lead, allowed to move back to an earlier stage. Then ends.
   4. None: Update opportunity, then ends.

Owner's rule (2026-12-08): an internal lead goes to Photos Received when the form has photos on it, otherwise to New Lead.
The branch that was opened moves it to New Lead; the step that sends a lead with photos to Photos Received was not seen.

How it joins 01A: the opportunity lands in New Lead with the service tag on the contact. 01A only starts on Opportunity
Created, so whether a move into New Lead starts it is not confirmed.

Not visible: the tags on the other four branches (taken as the same pattern), the Update opportunity under Opportunity Not Found and under None, and the full
stage name in Find opportunity.

## 03A. Update Pipeline When A Booking Is Made - Lights (published), read 2026-12-08

Four triggers, any of them:
- Appointment Status: event type Normal, status confirmed, calendar "Clark's Walkthrough" (contact only).
- Appointment Status (a copy): event type Normal, contact only, calendar not opened (presumably "Austen's Walkthrough").
- Customer Booked Appointment: contact only, calendar "Austen's Walkthrough".
- Customer Booked Appointment: contact only, calendar "Clark's Walkthrough".

1. Find Opportunity: the most recently created one in the Christmas Lighting pipeline (any stage).
2. Found: Update opportunity to stage Appointment Set (Christmas Lighting Nurture, allowed to move backwards). Ends.
3. Not found: Create or update opportunity (an action GoHighLevel says it is retiring): pipeline Christmas Lighting Nurture,
   stage Appointment Set, name = contact full name, source "Web Lead", status open, no duplicates. Then Update opportunity to
   Appointment Set again. Ends.

Nothing is sent to the customer or the team. It only moves the pipeline.
Austen's calendar is still a trigger; the sales team is going (owner, 2026-12-08).

## 03B. Update Pipeline When A Booking Is Cancelled (published), read 2026-12-08

Screenshot title was cut off, so the company is not confirmed. The Lights pipeline no longer has the stage this moves to.

Two triggers: Appointment Status, event type Normal, contact mode "any of c… + 2 more" (calendars and status not opened; presumably status cancelled on each walkthrough calendar).

1. Find Opportunity.
2. Found: Update opportunity to Appointment Cancelled. Ends.
3. Not found: ends.

Nothing is sent to the customer or the team.
Owner, 2026-12-08: the Appointment Cancelled stage was removed because nobody used it and it was clutter. So today a cancelled
booking does nothing useful: the lead stays in Appointment Set. Dunzo's pipeline still has an Appointment Cancelled stage.

## 04D. Job UnScheduled and ReScheduled - Lights (published), read 2026-12-08

Trigger: Pipeline Stage Changed, in pipeline Christmas Lighting Nurture (any stage).

Condition:
- Branch "Job Is Scheduled": pipeline stage is a Christmas Lighting Nurture stage (name cut off; by the branch name, Job Scheduled)
  AND tags include "job unscheduled". Then: Update opportunity to Job Unscheduled (allowed backwards), remove tag "quote approved",
  remove tag "job unscheduled", remove from workflow.
- Branch "Job Is UnScheduled": pipeline stage is a Christmas Lighting Nurture stage (name cut off; by the branch name, Job Unscheduled).
  Then: remove tag "job scheduled", remove from workflow.
- None: ends.

Nothing is sent to anyone. It is tag and stage housekeeping behind the Zaps.
Owner, 2026-12-08: after a quote is approved a job can be scheduled then unscheduled many times, so the lead keeps moving
between the two stages until the job is closed.

In the app: the live flow "Job scheduled or unscheduled" already moves the stage and adds the tag straight from Jobber. From
2026-12-08 it also takes off the opposite tag, so only the tag for where the job is now is kept. It does not remove "quote
approved": that tag is one of the ways the promo knows someone is a customer.

## 04C. Job Closed - Lights (published), read 2026-12-08

Trigger: Contact tag added "job closed" (the tag the Jobber job completed Zap adds).

1. Remove from workflow "Scheduled" (takes the contact out of 04D).
2. Add Tag (not opened; by the next step's name, "lights won").
3. "Remove Tags Aside From Lights Won and Service Tags" (the list was not opened).
4. Remove Opportunity (deletes the lead from the pipeline).
5. Remove from workflow.

Nothing is sent to anyone.

In the app (from 2026-12-08, inside the live flow "Job completed"): tags job closed and the won tag, takes off the old status
tags, and marks the lead won instead of deleting it. If the client still has another job to be done in Jobber, the lead and
its tags stay until the last job closes.

## 05A. Objection Handling - Lights (published), read 2026-12-08 (partly: see below)

Trigger: Opportunity changed ("Opportunity Changed to Lost : Objection Reason"), pipeline Christmas Lighting Nurture, pipeline
stage "Lost - Reason for Objection".

1. Remove tag "quote sent".
2. Add tag "lights lost".
3. Internal Notification (not opened: who it goes to and what it says are not known yet).
4. Wait 10 minutes.
5. Remove Opportunity ("Objection Reason"): deletes the lead from the pipeline.
6. More steps below the screenshot, not seen.

Checked 2026-12-08: the Lost stage holds no leads in Lights and one in Dunzo, and no lead carries a lost reason, so the reason
for the objection is not kept on the lead once this has run.

## 7A. Remove Nameless Contacts Coming From Quo - Lights (published), read 2026-12-08

Triggers: Contact tag added "quote-nurture-paused"; Contact Created (no filters).

Condition: full name is empty, plus 2 other segments (not opened). True: Delete contact (181 so far). Otherwise ends.

Owner, 2026-12-08: nameless contacts come from Quo (suppliers and the like) and are removed from GoHighLevel automatically.

In the app (from 2026-12-08): the Quo flows no longer create a contact for an unknown number. The contact is looked up by
phone; if there is none, the number is checked in Jobber and only added, with its name, when Jobber knows it. Otherwise the
run is skipped. So the app no longer makes the nameless contacts this workflow deletes. Nameless contacts made by anything
else (GoHighLevel's own phone or chat features) are not covered by this.

## GHL Bot (published), read 2026-12-08

Triggers: Pipeline Stage Changed, pipeline Christmas Lighting Nurture, stage Quote Sent; Customer Replied, has tag
"heard: chatgpt / gemini (ai)".

1. Webhook: POST to a Make.com hook (hook.us1.make.com; address not copied here), standard contact data, no custom data or headers.

Nothing else happens in GoHighLevel. Whatever the bot did, it did in a Make.com scenario, which has not been seen.
Owner, 2026-12-08: could not remember what this one does.
In the app: quote follow up after Quote Sent is the agent "Quote follow up" (approve mode).

## Remove Dodgey Contacts (published), read 2026-12-08

Trigger: Contact Created, no filters.

Condition, branches in this order:
- Branch 1: full name does not contain "English". Then: Add Tag, which is DISABLED. Ends.
- Branch 2: email is empty AND phone is (cut off; presumably empty). Then: Delete contact. Ends.
- None: ends.

As built, branch 1 is true for nearly every contact (hardly any name contains the word "English"), and GoHighLevel takes the
first branch that matches. So almost every new contact ends at the disabled tag step and branch 2 (the delete) is only
reached by a contact whose name contains "English". In practice this workflow does nothing. Not confirmed against its
execution logs.

## Remove quo tags (published), read 2026-12-08

Triggers: Contact tag added "quo-message-positive"; Contact tag added "quo-message-negative".

1. Remove Tag (not opened; by the workflow's name, those same two tags).

So the tags the Quo Zap added were taken straight off again.
Owner, 2026-12-08: the positive or negative step that used to be in the Zap is not needed in our flow.
In the app (from 2026-12-08): the flow "Text received in Quo" no longer asks an AI to label the text and no longer adds either
tag. Every text from a customer is saved as a note on their contact.

## Owner's answers, 2026-12-08

- GHL Bot: the Make.com scenario was from before the app and has been got rid of. The workflow is dead.
- Remove Dodgey Contacts: no replacement wanted.
- 7A Nameless contacts: the rule is no name, no email and no phone: those are not wanted.
- 05A Objection Handling: the step after the wait removes the lead from the Christmas Lighting Nurture pipeline. Nothing more.
- A lead lost in GoHighLevel should be archived in Jobber: built as the flow "Lead marked lost" (open quotes archived, client kept).
- Dunzo's workflows are the same as the Lights ones, apart from the first (new web lead): Dunzo's website has no photos or renders.

## Chat Widget Lead (published), read 2026-12-08

For leads that come in through the website chat bot. No trigger shows on the canvas ("Add new trigger"), so it is started
from somewhere else (presumably the chat bot's own action).

1. Add Tags: "website lead", "chatbot", "residential christmas lights". Every chat lead gets the Christmas tag whatever they asked for.
2. Create opportunity: Christmas Lighting Nurture, stage New Lead (duplicates off, so a contact with an open lead is skipped).

Owner, 2026-12-08: the tags need to be better, for every service and in both companies. The app's new lead flow now reads
what the customer typed in the chat and adds the service they asked about; on Lights the Christmas tag comes off when the
chat was clearly about another service. This workflow stays on: it is what creates the lead.
