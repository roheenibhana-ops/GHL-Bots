# Dunzo Gutters: GoHighLevel workflows

Read from the owner's screenshots. This is this client's own data: it stays out of the base and out of any other client's copy.
Owner, 2026-12-08: every Dunzo workflow is the same as its Santa's Lights twin (see lights.md) apart from the new web lead one below.
Dunzo's website has no photos and no renders.

## 01A. New Web Lead (published), read 2026-12-08 (partly: see below)

Trigger: Inbound Webhook (a premium trigger: GoHighLevel charges for each run). The website's Get A Fast Quote page posts to it.
The sample it was mapped from carries: first name, last name, full name, email, phone, address, services needed, tags (a list such
as Website Lead, Gutter Cleaning, Gutter Replacement, Gutter Guards, Roof Wash, Solar Clean, Window Washing), tagsText (the same
as one line), pageUrl, pagePath (/get-a-quote), pageTitle ("Get A Fast Quote | Dunzo Gutters") and estimateNote ("Pricing
simulator estimate: $...").

1. Create contact: first name, last name, full name, email, phone, street address, and one more field from Services Needed
   (the step shows a warning mark).
2. Add Tags From Claude: the tagsText from the website.
3. Add Tag - New Lead 2027.
4. Update contact field (not opened; presumably the quote request summary).
5. Internal Notification SMS (not opened).
6. Internal Notification Email (not opened).
7. Create or update opportunity (not opened; the action GoHighLevel is retiring).
8. SMS to the customer (not opened).
9. Possibly more below the screenshot.

Owner rules that apply (2026-12-08): Clark is owner and assigned user on every new lead; a web lead goes to New Lead.

## 01B. Internal Lead Capture - Dunzo (published), read 2026-12-08

Trigger: Form Submitted, form is "Dunzo External Lead Capture Test" (form id 9HAmUg1QoqxrHOIYDtfM, 19 submissions; the other
"Dunzo External Lead Capture" forms have none). The team fills it in for a lead they took themselves. On the form: name, phone,
email, address, Service/s Interested In, Lead Source, Lead Captured By, and Specify Services (for the combo package).

1. Find opportunity (settings not opened; on Lights it is the newest one in the stage the form drops the lead in).
2. Opportunity not found: Update opportunity (not opened), then ends.
3. Opportunity found:
   1. Update contact field (not opened; on Lights it writes the quote request summary).
   2. Internal Notification To Clark (not opened).
   3. Condition on the form answer "Service/s Interested In", one branch each: Gutter Cleaning, Gutter Repair, Gutter
      Replacement, Gutter Guards, Roof Washing, Solar Panel Cleaning, Window Washing, Pressure Washing, and at least one more
      off the right edge (the form also has "Combo Package (10% Off)").
   4. Every branch: Add Tag (not opened), then Update opportunity: pipeline Lead Nurture Pipeline, stage New Lead, allowed to
      move back to an earlier stage. Then ends.

The same shape as the Lights one, with the nine Dunzo services in place of the five lighting ones.

## The app's version of 01A and 01B (built 2026-12-08, both switched off)

- Flow "New lead comes in" (lead_intake): Clark as owner and assigned user; for a lead from the team's form, the service and
  lead source as tags plus "internal lead", the stage (Photos Received if the form has an upload, otherwise New Lead), and
  the quote request summary; then a text to the team numbers on Settings.
- Agent "Quote details to a new lead" (ag_details): the customer's text, and the email on auto, signed as the team.
- Not replaced: the first half of 01A. The website posts to a GoHighLevel webhook and that workflow creates the contact and
  the opportunity. Until the website posts to the app, 01A has to stay on for those steps.

## Where things stand (owner, 2026-12-08)

- GoHighLevel keeps the first text and email when a lead submits: 01A, 01B and Chat Widget Lead stay on in both companies.
  The app's "Quote details to a new lead" stays off.
- Switched off by the owner in both companies: the booking made and cancelled workflows, Job Closed, Job UnScheduled and
  ReScheduled, Objection Handling, Remove Dodgey Contacts, Remove quo tags, every Agent Studio bot, and the podcast ones.
  On Lights also the Facebook and promo lead ones (01A Facebook, 01C, 01D, 01E).
- Every agent text in the app sends by itself (no approving): "just do what you think, if it is wrong we can fix".
