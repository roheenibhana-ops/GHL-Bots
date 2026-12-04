# Santa's Lights: design preview to quote

Proposed 2026-12-04. Waiting on Clark's approval. Shared copy: https://claude.ai/artifact/NvB3yVfZHTtqKKLeDqrZKn

This is this client's own plan. Leave it out of the base and out of any other client's copy.

## The idea

A Santa's Lights customer sends photos of their home, the app draws where the lights would run, saves that design into CompanyCam, and drafts the quote in Jobber. A person checks the design and the quote before anything reaches the customer.

The design drawing already works in the app today (`src/report.ts`, the lighting design preview). The steps around it are new.

## How it would work

1. **Photos arrive.** The customer texts photos into GoHighLevel, or the crew or salesperson takes them in CompanyCam. Texted photos are copied into a CompanyCam project for that customer, so every photo lives in one place.
2. **The app draws the design.** It traces the roofline on the best front and side photos and draws the light lines over them.
3. **The design goes back into CompanyCam.** The drawn version is saved as a new photo in the same project, next to the original, tagged "Lighting design".
4. **A person checks it.** If the lines are off, they reject it or ask for another go. Nothing reaches the customer before this.
5. **Draft quote in Jobber.** Once the design is approved, the app drafts the Santa's Lights quote from Clark's pricing rules, with the design image on it. A person sends it from Jobber, the same as Dunzo quotes.
6. **The customer gets the preview.** A link to the design page goes out with the quote, or just before it, the way the Dunzo Health Report Card does.

## What exists today and what is new

| Step | Today |
| --- | --- |
| Draw the lights on photos that are already in CompanyCam | Built. A person approves before the customer can see it |
| Use photos the customer texts into GoHighLevel | New. The app notices a photo came in (`inboundText` in `src/convo.ts`) but does not use the image yet |
| Save the drawn design back into CompanyCam | New. `src/companycam.ts` is read only today |
| Draft a Santa's Lights quote in Jobber from the design | New. The app is connected to the Lights Jobber account, but has no Lights pricing and no quote step |
| Send the customer the design link with the quote | New for Lights. The same step runs for Dunzo today |

The design is a guide: light lines drawn over the real photo. It is not a photo of the house lit up at night.

## What we need from Clark

- **How a Lights job is priced.** A photo cannot give reliable footage, so the quote needs rules: per foot, per roofline section, or by home size and stories. If footage is the only way, a person enters it before the quote is made.
- **Permission for the app to add photos in CompanyCam.** Today it only reads. The CompanyCam key may need write access switched on.
- **A possible small monthly cost.** Saving a finished design image may need the paid Cloudflare plan, about $5 a month. This is confirmed only after the first test.

## What is not certain yet

- **Writing into CompanyCam is untested.** Their system appears to allow adding a photo to a project. It probably cannot add to CompanyCam's own drawing layer, so the design would be a separate finished image and not editable lines on the original.
- **Making the image.** Today the lines are drawn as an SVG over the photo on the report page. Saving one real image file is a new piece of work, and the Cloudflare free plan is tight for it.
- **Line accuracy varies.** On angled shots or busy rooflines the lines can sit off the real edge. There is no way yet to drag a line to fix it. A person can reject the design or run it again.
- **No Lights design was run on a real job the week this was written,** so the current drawing quality on real homes has not been reviewed.

## Build order

1. Prove the app can save a design image into one test CompanyCam project. Everything else depends on this.
2. Use photos texted into GoHighLevel, and copy them into CompanyCam.
3. Add Clark's Lights pricing and the draft quote in Jobber.
4. Send the customer the design link with the quote.

Each step is tested on a test customer first. No customer is texted or emailed during the build.

## Approval asked for

- [ ] Clark approves building this flow for Santa's Lights
- [ ] Clark approves the app adding photos to CompanyCam
- [ ] Clark sends how a Lights job is priced
