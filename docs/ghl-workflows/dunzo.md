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
