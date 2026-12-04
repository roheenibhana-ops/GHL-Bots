/**
 * The Dunzo Service Discovery Playbook, v1.0 (from the owner, 2026-12-04): what a good sales call covers, by service.
 * Phone calls are graded against it (see callgrade.ts). This is this client's own material: it stays out of the base.
 */
export interface PlayCard {
  id: string;
  title: string;
  goal: string;
  ask: string[];
  listen: { say: string; ask: string; then: string }[];
  recommend: string[];
  offer: string | null;
  say: string;
  never: string;
  photos: string | null;
  next: string;
}

export const BASICS = "Get name, address and best phone first.";
export const DIFFERENCE = "Every Dunzo service includes our Gutter Health Report Card. We'll document our findings with photos, show you the condition of your gutter system and let you know if anything needs attention.";
export const FINISH = [
  { key: "important", text: "Is there anything especially important that we should be aware of?" },
  { key: "when", text: "When do you want this done?" },
  { key: "nextStep", text: "Tell them the next step, who, and when." },
] as const;
const WIDE = "Can you text us wide shot pictures of each side of the house so we can see what we're working with and any specific problem areas. No need to get on a ladder!";

export const PLAYBOOK: PlayCard[] = [
  {
    id: "01", title: "Gutter Cleaning", goal: "Routine cleaning, or a real problem?",
    ask: ["Is this preventative maintenance cleaning, or are you seeing some problem areas?", "Do you have existing gutter guards and are they in good shape?", "Do your downspouts tie into underground drainage pipes?", "Do you have heavy tree coverage or none at all?", "When were your gutters professionally last cleaned?"],
    listen: [
      { say: "Overflowing or leaking", ask: "Where is the water going?", then: "Get photos. May need a repair quote." },
      { say: "Has old guards", ask: "What kind? How old?", then: "Failing guards: offer removal. Not free." },
      { say: "Underground pipes", ask: "Any water backing up?", then: "Pipe clearing is a separate job." },
      { say: "Sagging", ask: "Pulling away from the house?", then: "Add a repair quote. Get photos." },
    ],
    recommend: ["Cleaning only.", "Cleaning + downspout filters, $60 each. Stops downspout clogs.", "Cleaning + LeafBlaster Pro gutter guards. The long-term fix."],
    offer: "Maintenance plan. Lots of trees: 2x a year. A few or none: 1x a year.",
    say: "We clean your gutters, check downspouts and blow light debris off the roof.",
    never: "Clear underground pipes. Repairs and heavy roof debris are separate jobs.",
    photos: WIDE, next: "Simple: Quote. Unsure: Photos. Problem: Repair or assessment.",
  },
  {
    id: "02", title: "Gutter Replacement & Install", goal: "Why new gutters, and what does \"great\" look like to them?",
    ask: ["What's going on with your gutters now? (First-time gutters: Why do you want gutters?)", "All new gutters or specific sections?", "What kind of gutters do you think you want?", "Do you have heavy tree coverage or none at all?", "Is any roof work coming up?"],
    listen: [
      { say: "New roof coming", ask: "When is it going on?", then: "Save the roof date in Jobber." },
      { say: "Dry rot", ask: "Where?", then: "Get photos. Flag it on the quote." },
      { say: "Wants a match", ask: "Can you text us a picture?", then: "Never promise an exact match." },
      { say: "Water pooling", ask: "Where does it collect?", then: "Plan downspouts to move it away." },
      { say: "Asks about 5\" or 7\"", ask: "Are your gutters keeping up now?", then: "Size is set after we verify." },
    ],
    recommend: ["Replace only the bad sections.", "A full new seamless system.", "Then ask: \"What should we do?\" Then stop and listen."],
    offer: "LeafBlaster Pro gutter guards or downspout filters.",
    say: "We'll design a system that looks great and moves water away from your home.",
    never: "An exact color match, size or install method before we verify.",
    photos: WIDE, next: "Photos, then video call, then quote or approved on-site visit.",
  },
  {
    id: "03", title: "Gutter Repairs & Tune-Ups", goal: "Fix the cause, not just the symptom.",
    ask: ["What's going on with your gutters?", "Where is it? One spot or several?", "Where is the water going when it happens?", "When were your gutters last cleaned?"],
    listen: [
      { say: "Leaking", ask: "At a corner, a seam or behind the gutter?", then: "Get a close-up photo of the spot." },
      { say: "Sagging", ask: "Is water sitting in it?", then: "Secure or replace the section." },
      { say: "Flooded walkway", ask: "Where does that downspout drain?", then: "Offer to reroute or extend it." },
      { say: "Loose downspout", ask: "Damaged or disconnected?", then: "Reattach or replace it." },
      { say: "Yes, we did it (Dunzo's earlier work)", ask: "When was it done?", then: "Not a sale. Send to customer resolution." },
    ],
    recommend: ["Fix the problem spot.", "Fix the spot + fix the cause: cleaning, filters or guards.", "Replace the damaged section.", "Then ask: \"What should we do?\" Then stop and listen."],
    offer: null,
    say: "We find what's causing it, so we fix it right the first time.",
    never: "A spot fix. Some repairs need a full section replaced.",
    photos: WIDE, next: "Photos, then confirm scope, then quote or assessment.",
  },
  {
    id: "04", title: "Gutter Guards", goal: "Find their frustration. Make sure guards fit their gutters.",
    ask: ["What's making you want gutter guards?", "How often are you cleaning your gutters now?", "Do you have heavy tree coverage or none at all?", "Do you have gutter guards now?", "Are your gutters working, or having problems?"],
    listen: [
      { say: "Cleans them all the time", ask: "Who's getting on the ladder?", then: "Lead with less upkeep and fewer ladder days." },
      { say: "Has guards", ask: "What's not working?", then: "Old guards may need removal first. Not free." },
      { say: "Overflowing or sagging", ask: "Where?", then: "Clean or repair first. Then guards." },
      { say: "Never wants to clean again", ask: "So less upkeep is the goal?", then: "Be honest: much less, not zero." },
    ],
    recommend: ["LeafBlaster Pro Micro Mesh. Stainless steel. 40-year manufacturer warranty, terms apply.", "Not ready? Cleaning + downspout filters ($60 each) + a maintenance plan.", "Then ask: \"What should we do?\" Then stop and listen."],
    offer: null,
    say: "Our guards keep debris out, so your gutters need a lot less upkeep.",
    never: "Zero maintenance. Never say \"longest warranty in the industry.\"",
    photos: WIDE, next: "Photos, then check gutter condition and fit, then quote.",
  },
  {
    id: "05", title: "Roof Cleaning", goal: "What's on the roof, and what's the right way to clean it?",
    ask: ["What are you seeing on your roof?", "What kind of roof? Tile, asphalt, etc.", "Does the whole roof need cleaning, or just specific areas?", "Any broken tiles, damage or leaks to be aware of?", "Has homeowner insurance contacted you about the roof cleaning or is this preventative maintenance?"],
    listen: [
      { say: "Leaves and branches", ask: "How much of the roof?", then: "Debris removal. Offer gutter cleaning too." },
      { say: "Moss", ask: "Thick, or just starting?", then: "Moss removal. Get photos." },
      { say: "Black streaks or spots", ask: "Where?", then: "Get photos. No promise of full removal." },
      { say: "Broken tiles or leaks", ask: "Where?", then: "Note it. Flag for review before quoting." },
    ],
    recommend: ["Debris blow-off.", "Treatment only.", "Moss removal + treatment.", "Photos tell us which one fits."],
    offer: "Always tell them: gutter cleaning included. Roof debris lands in the gutters.",
    say: "A blow-off, moss removal and a treatment are three different jobs.",
    never: "A method, or full stain removal, before we see the roof.",
    photos: WIDE, next: "Photos, then check roof type and access, then quote or assessment.",
  },
  {
    id: "06", title: "Solar Panel Cleaning", goal: "How many panels, what shape, and can we reach them safely?",
    ask: ["Is this routine maintenance, or are you seeing any problems?", "How many solar panels do you have?", "Are the panels on the roof or on the ground?", "When were they last cleaned?", "Any birds nesting under the panels?"],
    listen: [
      { say: "Birds nesting", ask: "How many panels?", then: "Offer bird proofing (Card 09)." },
      { say: "Low power", ask: "Has the system been checked?", then: "We clean. We don't diagnose. Refer to their solar company." },
      { say: "Heavy buildup", ask: "Can you text us pictures?", then: "Quote after photos." },
      { say: "Panels on several roofs", ask: "Where are they?", then: "Confirm safe access." },
    ],
    recommend: ["One-time cleaning.", "Cleaning on a maintenance plan, better rate."],
    offer: "Bird proofing if birds are under the panels.",
    say: "We'll clean your panels and tell you if anything looks off.",
    never: "More power. Never diagnose electrical problems.",
    photos: null, next: "Confirm panel count and safe access, then quote, then offer plan.",
  },
  {
    id: "07", title: "Window Cleaning", goal: "Which windows, and how detailed?",
    ask: ["All the outside windows, or just specific areas?", "Just the glass, or screens, tracks and sills too?", "Is this routine maintenance, or are you seeing hard water stains?", "Is there an event or date we're working toward?"],
    listen: [
      { say: "Hard water stains", ask: "Which windows?", then: "Get photos. May need its own quote." },
      { say: "Construction mess", ask: "Paint, stucco or glue?", then: "Get photos. Specialty cleaning." },
      { say: "Cloudy glass", ask: "Is the fog between the panes?", then: "That's a broken seal. Cleaning won't fix it." },
      { say: "Selling the home", ask: "When does it list?", then: "Offer gutters and pressure washing too." },
    ],
    recommend: ["Exterior glass only.", "Detailed: glass + screens, tracks and sills."],
    offer: "Maintenance plan, better rate.",
    say: "Let's confirm exactly what we're cleaning, so you know what's in your quote. (Heads up: we clean outside windows only.)",
    never: "Hard water stain removal. It may need its own quote.",
    photos: "Can you text us pictures of the front and back of the house? No need to get on a ladder!", next: "Confirm scope and access, then quote, then offer plan.",
  },
  {
    id: "08", title: "Pressure Washing", goal: "What surface, how big, and what has to come off?",
    ask: ["What areas do you want cleaned?", "What kind of surface is it?", "What stains or buildup are you seeing?", "Any damage in areas before we clean we should know about?"],
    listen: [
      { say: "Oil stains", ask: "How old are they?", then: "Old stains may not come out. Say so now." },
      { say: "Pavers", ask: "Are they sealed?", then: "Note it in Jobber." },
      { say: "Wood", ask: "What shape is it in?", then: "Get photos first." },
      { say: "Event or selling", ask: "What's the date?", then: "Lock the date. Offer windows and gutters." },
    ],
    recommend: ["The main area only.", "The main area + walkways and patio."],
    offer: "Windows or gutters on the same visit.",
    say: "We'll pick the right cleaning method for your surface.",
    never: "That every stain comes out.",
    photos: "Can you text us pictures of each area and close-ups of the stains? No need to get on a ladder!", next: "Photos and rough size, then confirm the surface, then quote.",
  },
  {
    id: "09", title: "Bird Proofing", goal: "Where are the birds, and what needs protecting?",
    ask: ["Are they nesting under your solar panels?", "Are you seeing nests, droppings or damage?", "How long has this been going on?", "Has anything been put in before to stop them?"],
    listen: [
      { say: "Under solar panels", ask: "How many panels?", then: "Offer panel cleaning too." },
      { say: "Active nest", ask: "Any eggs or baby birds?", then: "Stop. Needs review before any work." },
      { say: "Old barrier", ask: "Where are they getting in?", then: "Get a photo of the gap." },
      { say: "Chewed wires or damage", ask: "Where?", then: "Don't diagnose. Needs review." },
    ],
    recommend: ["Bird proofing only.", "Bird proofing + panel cleaning."],
    offer: null,
    say: "We'll look at the problem spots and recommend the best way to protect your home.",
    never: "Work on active nests, protected birds or electrical damage until it's reviewed.",
    photos: "Can you text us pictures of the problem areas, nests and droppings? No need to get on a ladder!", next: "Photos, then review, then confirm scope, then quote.",
  },
];

/**
 * Santa's Lights has no playbook of its own yet. Its sales calls are marked only on the parts of the playbook that apply
 * to every call: the basics, giving options, and finishing strong.
 */
export const LIGHTS_GENERAL: PlayCard = {
  id: "SL", title: "Santa's Lights (general steps only)", goal: "No Santa's Lights playbook yet: marked on the steps every call shares.",
  ask: [], listen: [], recommend: ["Give options. Let them choose."], offer: null, say: "", never: "", photos: null, next: "",
};

/** Which company each Quo phone line belongs to, by the last ten digits of its number. */
export const LINES: Record<string, "dunzo" | "lights"> = { "9165716644": "dunzo", "9163654842": "lights" };

export const cardById = (id: string | null | undefined) => (id === "SL" ? LIGHTS_GENERAL : PLAYBOOK.find((c) => c.id === id) ?? null);
