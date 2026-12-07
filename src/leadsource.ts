/**
 * The lead source for a new Jobber client, worked out from its tags with the scoreboard's own rules, so the Lead source field
 * in Jobber says the same as the scoreboard (owner, 2026-12-07). Jobber only takes a lead source when the client is created, and
 * without one it fills in the name of the app that made the client, which cannot be changed afterwards.
 *
 * These rules copy the scoreboard's (santas-lights-scoreboard, supabase/functions/jobber-sync/sync.ts, plus the Settings tag
 * rules as they stood on 2026-12-07). Keep them in step when either changes.
 */
type Rule = { key: string; source: string };

const PRIORITY: Rule[] = [
  { key: "ride the wave", source: "Ride The Wave (Organic Facebook Groups)" },
  { key: "meta ads", source: "Meta Ads" },
  { key: "facebook funnel", source: "Meta Ads" },
  { key: "facebook campaign", source: "Meta Ads" },
  { key: "facebook", source: "Facebook" },
  { key: "instagram", source: "Instagram" },
];
/** The scoreboard's Settings rules. "(jobber)" means the tag says nothing about the source. */
const SETTINGS: Rule[] = [
  { key: "internal lead", source: "(jobber)" },
  { key: "self referral", source: "Self referral" },
  { key: "referral", source: "Referral" },
  { key: "google", source: "Google" },
  { key: "facebook", source: "Meta Ads" },
  { key: "instagram", source: "Meta Ads" },
  { key: "yard", source: "Yard Signs" },
  { key: "door hanger", source: "Door To Door / Door Hangers" },
  { key: "truck", source: "Truck Or Trailer" },
  { key: "chatgpt", source: "Grok Ai" },
  { key: "gemini", source: "Grok Ai" },
  { key: "website", source: "Website Contact Form" },
];
const BUILT_IN: Rule[] = [
  { key: "self generated", source: "Self Generated" },
  { key: "heard other", source: "Other" },
  { key: "jobber lead", source: "(jobber)" },
];
/** Weaker tags the scoreboard uses only when Jobber's field is empty, which it always is for a client we are creating. */
const GUESS: Rule[] = [
  { key: "early bird", source: "Meta Ads" },
  { key: "free xmas lights lead", source: "Meta Ads" },
  { key: "service page", source: "Website Contact Form" },
  { key: "homepage quick quote", source: "Website Contact Form" },
  { key: "quote request", source: "Website Contact Form" },
  { key: "form submitted lead", source: "Website Contact Form" },
  { key: "ai visualizer", source: "Website Contact Form" },
  { key: "roof virtual walkthrough", source: "Website Contact Form" },
  { key: "renders only", source: "Website Contact Form" },
  { key: "chatbot", source: "Website Contact Form" },
  { key: "lights guide hub", source: "Website Contact Form" },
];

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** The lead source the scoreboard would give these tags, or null when no tag names one. Pure. */
export function leadSourceFromTags(tags: string[]): string | null {
  const labels = tags.map(squash).filter(Boolean);
  for (const r of [...PRIORITY, ...SETTINGS, ...BUILT_IN, ...GUESS]) {
    if (r.source === "(jobber)") continue;
    if (labels.some((l) => l.includes(squash(r.key)))) return r.source;
  }
  return null;
}
