# GoHighLevel workflows: Santa's Lights

This client's own data, read from screenshots the owner sent (GoHighLevel does not give the steps through its API).
Leave it out of the base and out of any other client's copy. Nothing here is switched off by the app: the owner does that.

## 01A. Quote Requested From Website Or Internal Lead (published), read 2026-12-08

Trigger: Opportunity Created, twice, both in the "Christmas Lighting Nurture" pipeline: one for the stage New Lead, one for the stage Photos Received.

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
