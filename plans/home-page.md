# Home page and marketing subpages plan

## Homepage decisions, 2026-12-15

The four prototype rounds supersede the December 6 layout below.

- **Coast** puts the AdminCP and mobile blog just below the buttons, across the waterline. Bridge pushed the product farther down. The illustrated harbor keeps Kiti's boat without the extra hero controls from Orbit.
- **Flow** connects three sample plugins to storage, the Content Engine and admin forms. The brief follows the selected example. The permissions demo was too narrow to show what VitNode builds for an agent.
- **Gallery** keeps five real screens. **Ink** groups six working demos around checkout, with more room to click. The brighter Canvas artwork obscured the connection to the app.
- **Bill** keeps the animated cost comparison. The examples use editable assumptions.
- **Posters** shows Blog and Forum in two columns with short previews. Two installable plugins fit together without a carousel. Custom projects belong in Flow and the FAQ.
- **Fold** includes supporting links and Kiti's tips. **Space** and **Classic** keep the existing setup command and footer navigation.

## Earlier plan, 2026-12-06

Status: home page built on 2026-12-06 (Phase 0 and a revised Phase 1). Of the
subpages, `/plugins/forum` and `/plugins/blog` exist in a first, lean form; the
rest are not started. Written 2026-12-06 from a scan of the repository and
seven reference sites. This plan covers the site itself: the home page,
its subpages, copy, visuals and motion. Channels, measurement and the 12-month
roadmap stay in [marketing.md](marketing.md); this file is the detailed version
of its "Site restructure" move.

## What was built, and what changed from this plan

The maintainer revised the plan while the page was being built. The home page
now has seven sections:

1. **Hero**: headline A, centred in a clearing in a leaning wall of real
   screens whose columns drift slowly. See the decision below.
2. **What you can build**: an endless strip of six real screens (forum,
   topic, blog, shop, members, admin panel). See the decision below. It
   replaces the plugin tabs.
3. **Built in**: unchanged.
4. **Plugins**: Forum and Blog, each with three real screens as a stack of
   windows, a list of views that brings one to the front, and a link to the
   plugin's own page. See the decision below.
5. **AI, built in**: six features beside one browser window with a full
   screen of the app and a spotlight on the AI part, under a live budget
   strip. See the decision below. It replaces "Built for AI agents" and its
   copyable agent prompt.
6. **FAQ**: two questions added.
7. **Final CTA**: a checklist of three lines, one button and the install
   command, beside Tabby on a spacewalk. See the decisions below.

"For companies" is off the page since 2026-12-06. The maintainer wanted it to
show how VitNode makes money, saw eight prototypes (Calculator, Statement,
Three ways, Receipt, One bill, Timeline, Editorial, Checkout) and liked none:
"maybe later we come back to this, remove it for now". The prototypes are
deleted. The old section is still in
`apps/web/src/site/home/sections/companies.tsx` with its copy under
`site.home.companies`, not mounted, as the starting point for that return.

### Hero: decided from two prototype rounds on 2026-12-06

- Direction: Wall. The copy stands in the middle of a wall of screens that
  leans 6 degrees; four columns drift up and down over 70 to 100 seconds.
- Arrangement: Two buttons. Centred headline and sub-line, then "Create your
  app" and "Docs" side by side, the install command under them, "Steal our
  code (legally)" as a link under the command, and the credit-card line last.
  The maintainer moved the GitHub link below the command and put Docs in its
  place.
- "Steal our code (legally)" links to the GitHub repository. The maintainer
  chose the line; it is the button text T3 Code uses.
- No line above the headline: the maintainer disliked "Open-source community
  framework" there. The trust row is gone with it.
- Phones: the wall behind the copy was barely visible, so it is a band of
  moving screens under the copy at full strength.
- The headline rises line by line out of a mask, once per session.
- Rejected directions: the earlier stack on hexagons (liked, but the
  maintainer asked for more options), Centre stage, Night, Editorial, Cover.
- Rejected arrangements: Command first, Left + facts, Dock, Two paths.
- Code: `apps/web/src/site/home/sections/hero.tsx`,
  `apps/web/src/site/home/illustrations/hero-wall.tsx`, `.mk-wall` in
  `apps/web/src/site/marketing/marketing.css`.

### Copy rule: VitNode will be sold as a cloud product

Decided by the maintainer on 2026-12-06. Home page copy does not tell
visitors to run VitNode on their own server or infrastructure, and makes no
promise that rules out a paid cloud. Ownership of members and data, open
source and the MIT licence stay. Removed on that day: "that you host and
own", "yours to host", "you run it on your own server", "no paid tiers", the
"Is there a hosted version or a paid plan?" question, and the "Runs where you
already run" tile. Still open: the footer's "Pricing: $0, forever" and its
"Self-host" docs link.

### "What you can build": decided from a prototype on 2026-12-06

- Base: Filmstrip. Heading on the left, arrows on the right, one screen in
  the middle, a value line and dots under the strip.
- Adopted from Stacked: neighbours tuck in behind the middle screen at 72%
  size and 35% opacity, and size follows the scroll position.
- Auto moving, decided by the maintainer: every 4 seconds the strip moves one
  screen on, the way the "next" arrow does, and it never reaches an end. It
  opens on the first screen (Forum).
- Added for the auto move: a pause button. It waits while the pointer is over
  the strip, until the strip is half in view, for 4 seconds after any touch,
  wheel, key, arrow or dot, and it does not run with reduced motion.
- Rejected: Grid (eight screens at once was "too much"). Jobs, Deck and
  Tuesday (the maintainer preferred the slider). Story cards, Spines, Contact
  sheet and One window (less liked than Filmstrip with Stacked's look).
  Reel's second row and static value lines (they break "one screen in the
  middle"). Reel's continuous glide, tried in the real page and removed: the
  maintainer wanted screen-by-screen moves. Opening on the second screen,
  tried and changed back to the first.
- Code: `apps/web/src/site/home/sections/gallery.tsx`,
  `apps/web/src/site/home/use-screen-strip.ts`, `.mk-strip` in
  `apps/web/src/site/marketing/marketing.css`.

Dropped from the home page: the plugin system section (the "Built in" grid
already covers it) and the integrations honeycomb. The sections below still
describe them as first planned; treat this list as the current state.

### Plugins: decided from /proto/plugins on 2026-12-06

The brief: "show 2-3 screenshots for each plugin with redirect to subpages to
show more info", then "refactor plugins section… it should look expensive and
clean".

- Two plugins, Forum and Blog: the two that are real products and run on
  vitnode.com. The payments demo has one screen, so it cannot fill a block,
  and Newsroom is a plugin to read and copy. Both stay out until that changes.
- Direction: a mix the maintainer asked for. The screens are Deck's: three
  whole browser windows per plugin, fanned in a stack. The text beside them is
  Annotated's list: one soft row per view with a round badge, a title and a
  line, the picked row on a muted ground. The maintainer said Annotated's
  1, 2, 3 "doesn't fit", so the badge holds the view's icon.
- Stack: the window in second place stands 6.5% to the side and up at 0.94 of
  its size, the third 13% and 12.5% at 0.88; a veil of the page colour dims
  them (45% and 70%) so nothing shows through. Picking a row, or the visible
  edge of a window at the back, moves that window to the front and the others
  one place back: `translate` and `scale`, 460ms,
  `cubic-bezier(0.32, 0.72, 0, 1)`. A back window lifts a little on hover. The
  second plugin mirrors the fan. Reduced motion swaps without movement.
- One block per plugin, sides alternating: name, one promise, the three rows
  (public list, public page, admin panel), a link to `/plugins/<slug>`. A
  closing line links to `/plugins` for "how plugins work".
- Phones: the text and rows first, then the stack at full width.
- Rejected: the first version (a tab list beside one window that cross-fades),
  Browser (one big centred browser whose own tabs are the views), Cards (two
  plugin cards side by side with thumbnail windows), Index (plugin names in
  very large type beside one window), Annotated as a whole (pins on one screen
  per plugin), Accordion (two panels, the closed one a narrow rail) and Bento
  (every screen visible at once, nothing to click).
- Screens added for it: the AdminCP forum tree, one forum (Espresso) and a
  blog article. The forum tree was retaken with two test forums ("elo",
  "second") removed from the page and the item count corrected to 13.
- `/plugins/forum` and `/plugins/blog`: one template
  (`apps/web/src/site/plugins/plugin-page.tsx`) fed by
  `apps/web/src/site/plugins/catalog.ts`. A text hero with "Create your app"
  and "See it on this site", four screens each with a heading and two
  sentences, six tiles of what every plugin gets from VitNode, the other
  plugin's link and the home page's final CTA. English and Polish under
  `site.plugins`, in the prerender list and the sitemap. Still missing from the
  template planned below: install steps, the status checklist and the link to
  the plugin's source. The `/plugins` hub does not link to these pages yet.
- Code: `apps/web/src/site/home/sections/plugins.tsx`, `.mk-deck*` and
  `.mk-plugin-note*` in `apps/web/src/site/marketing/marketing.css`.

### Plugin pages: decided from /proto/plugins-hub, /proto/plugin-forum and /proto/plugin-blog on 2026-12-10

Four rounds. The maintainer asked for "clean and modern", the home page's
look, the npm command with a link to the docs, Tabby, motion, and later for
features shown as single components instead of whole screens (inspired by the
Invision Community site).

`/plugins` (hub): Gallery.
- Centred hero ("Features that arrive already assembled."), then Blog and
  Forum as large cards, each with a whole screen in a window and a switch
  between its public pages and its admin panel, plus a "With AI" line.
- "AI, included": a dark split, the blog's review sheet and the list of AI
  switches as fragments, three points (a switch per feature, one budget, docs
  an agent can read).
- "What a plugin is" (from round 1's Islands), "Anatomy of a plugin" (the
  only technical section: the blog's folder, a real file, what it turns
  into), "After the command" (copy from round 1's Shelf) built from the
  design system: a sidebar of Card, Badge and Button that gains the Blog
  section when the command is copied or "Add the blog" is pressed,
  "Build your own" with Tabby in a delivery box (from Islands).
- Removed on request: the idea slots under the plugins, any mention of the
  canary build, the Newsroom plugin.
- Rejected: round 1 Islands, Shelf, Tour ("i dont like tours"); round 2
  Collage, Spotlight, Bento; round 3 Showroom.

`/plugins/forum` and `/plugins/blog`: Duo, one template.
- Order: Stage header; two split blocks (collage beside the words and three
  features, sides swapped); a pair of cards side by side whose rows line up
  (CSS subgrid) and whose collages share one height; "Without extra work";
  every screen of the plugin in a strip like the home page's; "Add it" with
  the command and the guide; the final CTA. The strip stands right before
  "Add it", moved there on request.
- Motion: the headline rises out of a mask line by line, the stage arrives
  whole, its pieces lean with the pointer and come forward without growing
  ("do not zoom"); a collage piece rises 6px on a longer shadow (200ms).
- Tabby: knocking buttons off the desk on the blog, the Reactor on the forum.
- The strip can be dragged with a mouse; `useScreenStrip` gained it, so the
  home page's strip did too.
- No two sections in a row are built the same way: the first version had two
  pairs of cards in a row and the maintainer asked for one of them to take
  Collage's form instead.
- My call, not the maintainer's: the split block keeps its three features
  beside the collage under the words (the blog's version), not in a row
  under both (the forum's), so one template serves both pages.
- Rejected, forum: round 1 Tour, Two sides, Questions; round 2 Collage,
  Spotlight, Stage; round 3 Tiles. Blog: round 1 Tour, Install first, Story;
  round 2 Collage, Desk, Clippings; round 3 Spotlight.

### "AI, built in": decided from /proto/ai on 2026-12-06, after four rounds

- Direction: Window. The six features are a list on the left; only the picked
  one opens its line. On the right one browser window holds a full, uncut
  1600x866 screen of the running app in the dark theme
  (`ai-window-*.webp` in `apps/web/src/site/home/assets`).
- Spotlight: the screen is dimmed by a veil and the part the feature is about
  stays bright, with a hairline and a glow. The bright region is a
  `clip-path: inset()` over a second copy of the screen and glides to its next
  place in 420ms with `cubic-bezier(0.65, 0, 0.35, 1)`. A chip with the
  feature's name rides on its corner, moved with container query units. The
  screens themselves cross-fade: 280ms in, 180ms out, scale from 0.985.
- The spots are percentages of the frame, stored with each feature in
  `apps/web/src/site/home/ai-features.ts`. A new screenshot needs a new spot.
- Budget: the maintainer asked for it to be "more dynamic", and picked Tank
  from /proto/budget. The budget is a liquid in a tank under the heading. The
  tank is the slider: its track is hidden and its thumb is the white handle.
  The liquid moves with `translate`, 700ms,
  `cubic-bezier(0.34, 1.4, 0.64, 1)`, so it sloshes past the handle and
  settles. Its front edge is a wave that runs for ever (2.2s) and six bubbles
  rise through it (3.2s, 0.55s apart). A line names the feature "using it
  now". At $0 the tank is empty, the wave and bubbles stop, the logos dim, the
  window dims further and a notice slides in. Rejected: Meter (twenty steps
  with a feed line and an activity line; it shipped for a few hours), Flow
  (dots from the providers through a gate to the features), Dial (a gauge with
  a needle) and Month (a month played day by day against the limit).
- The features change by themselves, asked for by the maintainer: every 5
  seconds the next one takes over, without an end, and a line fills along the
  bottom of the picked feature to show its time. It waits while the pointer or
  keyboard focus is in the section, until half of the window is on screen,
  while the tab is hidden, at $0, for 4 seconds after a pick, when paused with
  the button in the window's bar, and it does not run with reduced motion.
  `apps/web/src/site/home/use-auto-advance.ts`.
- The line "Product names and logos belong to their owners." was removed on
  the maintainer's request.
- How the screens were taken: the local app has no AI model configured, so the
  screens that need an AI answer (Quick Ask, article review, ALT text) were
  captured with the answer stubbed at the network layer or typed into the
  field. The interface is the real one; the sample answers are written by
  hand.
- Phones: a two-column grid of feature buttons, the window, the picked
  feature's line, then the budget with the tank at full width. The
  window is about 310px wide there, so the text inside the screen is small.
- Reduced motion: the spotlight jumps, the liquid moves without a slosh, the
  wave and bubbles rest, the features stop changing by themselves, and
  everything else keeps a 150ms fade.
- Rejected in this round: Callout (diagram kept, full screen behind and one
  whole component lifted in front), Floating (whole components on a lit grid),
  Phone (real mobile screens in a drawn phone) and Words (no interface, a
  member's text transformed in large type).
- Rejected before: six 4:3 crops of whole screens ("too much on
  screenshots"), close-ups of one piece each ("looks like screenshots cut
  off"), replicas built in code ("do not look like the app"), and the diagram
  directions Hub, Stage, Cards, Pipeline, Orbit, Trace, Switchboard and Log,
  and the first round's Bento, Chat, Compare and Editor. The wired diagram of
  providers, hub and features left the page with this round.
- Code: `apps/web/src/site/home/sections/ai.tsx`,
  `apps/web/src/site/home/illustrations/ai-budget.tsx`, `.mk-ai-*` in
  `apps/web/src/site/marketing/marketing.css`.

### Tabby on the home page: added on 2026-12-06

The maintainer was "considering" the pet from `/docs/brand/pet` on the home
page and asked for different pets, animation and interaction with the visitor.
This is a first version put straight on the page, not picked from a prototype.

- Five places (the fifth is the final CTA, below). The first four, each a
  different pose that says what the section is about:
  the hero (`hello`, beside the install command, hidden on phones), the closing
  line of Plugins (`building`), the AI budget strip (follows the budget) and
  above the FAQ heading (`searching`).
- Reactions: copying the install command plays `celebrate`. Pointing at or
  focusing "How plugins work" changes `building` to `coding`. The budget
  drives the AI pet: `sleeping` at $0, `thinking` below $10, `coding` from $10,
  `celebrate` at $20. Opening a question plays `celebrate`.
- Petting: every pet is a button ("Pet Tabby, the VitNode cat"); a click or
  Enter plays `love` with hearts. A reaction lasts 2.4 seconds, then the pet
  goes back to its pose.
- Motion: a pose change arrives with a 280ms pop from 0.9, the pet lifts 3px
  on hover and presses to 0.95. Reduced motion stops all of it, and the pet's
  own animations too.
- Final CTA, asked for by the maintainer ("add pet in space", then "add
  starship and make kitty holding vitnode app"): Tabby on a spacewalk in the
  empty right half of "Start building your community today.". It holds the
  VitNode app, a small window with the VitNode mark, in both paws; that pose
  is drawn on the home page from the pet's own parts, because the pet
  component has no such state. A glass helmet is drawn over it, a soft light
  stands behind it (Tabby is blue and so is the field), its paper starship
  hovers behind on a dotted tether, and there is a small ringed planet and six
  stars. Tabby drifts and turns a few degrees over 7 seconds, the ship bobs
  over 5, its flame flickers, the stars twinkle. Pointing at or focusing
  "Create your app" makes the flame burn longer (260ms); Tabby keeps holding
  the app. Copying the command, or petting Tabby, shows `love` for 2.4
  seconds, then it holds the app again. On phones the scene stands under the
  buttons. The CTA is shared, so the plugin pages show it too.
  `apps/web/src/site/home/illustrations/space-pet.tsx`.
- Code: `apps/web/src/site/home/home-pet.tsx`, `.mk-pet*` in
  `apps/web/src/site/marketing/marketing.css`, copy under `site.home.pet`.
  `InstallCommand` gained `onCopy`.

### Cat moments: decided from /proto/cats on 2026-12-06

The maintainer found the small Tabby beside things too little ("not only
smaller kitty") and asked for cats "lying down on block, or search some text",
with the example of a cat that falls off a block when clicked and comes back.
From five prototypes the maintainer liked Ledge and asked for "other
animations in other sections".

- Plugins, closing block: Ledge. Tabby lies along the block's top edge, tail
  hanging and swaying. A nudge: it tilts (220ms, ease-in), falls past the
  block turning 104 degrees (620ms on a curve that keeps accelerating, fading
  in the last 140ms), is gone for about 0.6s, then its head and paws rise
  behind the edge (460ms) and it lies down again with a small settle. About 3
  seconds in all. It replaces the small `building` Tabby inside the block.
- AI budget strip: Peek. Only the head and paws show over the strip's top
  edge, on wide screens. A click and it ducks (200ms) and comes up at the next
  of three spots (420ms with a little overshoot). Its eyes follow the budget:
  sleepy at $0, happy at $20. It replaces the small Tabby inside the strip.
- FAQ headline: Reader. Tabby walks along a line under the headline with its
  magnifier (520ms per word, ease-in-out, with a small step) and the word above
  it lights up. Pointing at a word sends Tabby there; pressing Tabby reads the
  whole line. Opening a question still plays `celebrate`.
- Hero, asked for after the others ("change kitty on hero page also"): Typist.
  Tabby stands beside the buttons and the install command, larger than before
  (7rem tall), and types the command on its laptop: the command clears and
  comes back one character every 55ms behind a blinking caret, while Tabby
  shows `coding`. It types once on a first visit, 1.1 seconds after the hero's
  entrance, and again when Tabby is pressed. Copying the command still plays
  `celebrate`. The card keeps its size while it types, and the whole command
  is what gets copied and read out. On phones Tabby stands under the command.
  `InstallCommand` gained `typed`.
- Unchanged: the spacewalk in the final CTA.
- The lying pose and the peeking head are drawn on the home page from the
  pet's own parts (`apps/web/src/site/home/illustrations/tabby-poses.tsx`);
  they are not states of the pet component.
- Reduced motion: nothing falls, ducks or walks; things change with a short
  fade.
- Not used, kept as ideas: Knock (Tabby swats a ball of yarn off the block)
  and Nap (asleep until the pointer comes near).
- Code: `apps/web/src/site/home/illustrations/cat-moments.tsx`, `.mk-cat*` in
  `apps/web/src/site/marketing/marketing.css`, labels under `site.home.pet`.

### Final CTA text and buttons: decided from /proto/cta on 2026-12-06

- Direction: Checklist. A heading, three ticked lines, then one button and
  the install command. The blue field and Tabby's space scene are unchanged.
- Heading: "Everything a community needs, from the first minute."
- Lines: "Members, roles, moderation and an admin panel", "Docs your AI agent
  can read, so it builds with you", "Open source under the MIT licence". The
  maintainer replaced the prototype's second line ("A forum and a blog, each
  one plugin away") with one about AI agents. It rests on a fact: the docs
  ship as `llms.txt` and `llms-full.txt`.
- Buttons: "Create your app" and the install command in one row. The
  maintainer removed "Star on GitHub" from this section.
- "Free" left this section with the old description, in line with the cloud
  rule above.
- Rejected: the old text ("Start building your community today." with a
  one-line description and three controls), Launch (space-themed copy with a
  docs button), Command (a large command bar as the main action), Two doors
  ("I will build it" and "Show me first") and Statement (one large sentence
  and one button).

### Humour pass on the home page copy

Decided by the maintainer on 2026-12-06 ("change text to more funny way").
Seventeen lines changed in English and Polish; headlines that carry the value,
buttons, the "Built in" bento and the FAQ answers stayed as they were.

- Rule kept from the voice note: every joke is true and sits after the plain
  statement, never in place of it. The dose went up from one joke per section
  to about one per block of text.
- Hero description: "that idea you had in the shower" replaces "your own
  idea".
- Gallery: "you never have to referee", "a founding member from someone who
  joined on Tuesday".
- Plugins: "nobody has to reset a password", "You get to stop being the help
  desk", "for people who need to know how it ends", "The writing is still up
  to you", "for readers with opinions", "the drafts you forgot about", and
  "The cat is not a plugin" under the lying cat.
- AI: "the invoice is never the surprise", "soften the reply you wrote while
  annoyed", "so you pay for it once too", "nobody types 'photo of a cat' by
  hand", "like an editor who never sighs", "Off is also a setting".
- FAQ heading: "Good question. The cat asked that too." / "Dobre pytanie.
  Kot też o to pytał." It sits right above Tabby reading the heading with a
  lens. Rejected by the maintainer: "Asked before installing, answered
  without a sales call" ("Pytania sprzed instalacji, odpowiedzi bez
  handlowca" did not sound good in Polish); a longer first version also ran
  to three lines on desktop.
- Not used: jokes about other products, jokes about self-hosting or price
  (cloud rule above), and anything inside the hero headline or a button.

### Polish copy: no "członek" or "członkowie"

Decided by the maintainer on 2026-12-06: "Od pierwszego członka" sounds odd
in Polish, and the word is replaced across the marketing copy in
`apps/web/src/locales/site/pl.json`.

- Bento heading: "Od pierwszego powitania do pierwszej sprzedaży."
- In running text: "użytkownicy", "ludzie" or "każdy", whichever reads
  naturally. Paid access: "subskrybenci" and "subskrypcje", not
  "członkostwo".
- English keeps "members".

### Plugins section heading

Changed by the maintainer's request on 2026-12-06.

- Now: "Forum today, blog tomorrow, the rest when you like." /
  "Forum dziś, blog jutro, reszta kiedy zechcesz."
- Rejected: "Start with one. Add the next when someone asks for it." In
  Polish ("Zacznij od jednej…") the heading never says one of what.

### Primary colour on the main words of headings

Asked for by the maintainer on 2026-12-06, after the hero, which already
painted its second line in the primary colour.

- A heading message wraps its main words in `<mark>`; `headingMark` from
  `apps/web/src/site/marketing/shared.tsx` renders the tag as
  `.mk-title-mark`. `SectionHeading` takes a node as its title.
- One phrase per heading: "first sale", "Forum" and "blog", "One budget",
  "Good question.", "from the first minute" (and the same words in Polish).
- The final section sits on blue, where the primary colour disappears, so its
  heading carries `mk-title-on-color` and the words turn pale blue.
- FAQ: the reading cat still underlines the word it is on; the marked words
  keep their colour all the time.

## Summary

The home page today sells a feeling ("Give your people a place to belong") and
shows an isometric islands scene. It never shows the real product above the
fold, never says "forum", "blog" or "shop" in the hero, and has no section for
the plugin system or for AI agents, although both are the strongest reasons to
pick VitNode.

The new home page makes one argument in nine sections:

1. **Hero**: build the app your community lives in. Real screens, stacked on
   hexagon shapes.
2. **Plugins by VitNode**: forum, blog, shop, courses, or your own.
3. **Built in** (kept as is): "From your first member to your first sale."
4. **Plugin system**: every feature is one package.
5. **Built for agents**: open your repo, describe a plugin, your agent builds it.
6. **For companies**: you own the members, the data and the bill.
7. **Integrations** (kept): "Made of parts you already know."
8. **FAQ** (kept, two questions added).
9. **Final CTA** (kept as is): "Start building your community today."

Subpages carry the detail: one page per plugin, a page for agents, a page for
companies, and the existing solutions pages.

Four things in the request are ahead of the code and decide how honest the
page can be. They are listed in [Prerequisites](#prerequisites-and-truth) and
should be settled before any copy is final.

## What stays untouched

| Piece | Where | Note |
| --- | --- | --- |
| Bento eyebrow and title: "Built in" / "From your first member to your first sale." | `site.home.bento` in `apps/web/src/locales/site/en.json` | Section and its seven scenes stay |
| Final CTA title: "Start building your community today." | `site.home.cta.title` | Section stays, including the blue field and dust |
| Integrations honeycomb | `apps/web/src/site/home/sections/integrations.tsx` | Its hexagons become the shape language of the whole page |
| FAQ | `apps/web/src/site/home/sections/faq.tsx` | Two questions added |
| Marketing design system | `apps/web/src/site/marketing/` | `MarketingSection`, `SectionHeading`, `ScreenFrame`, `InstallCommand`, `SURFACE`, `mk-*` motion classes |

## Positioning for this page

**Headline.** Plugin-First App Framework for AI Coding Agents

**One sentence.** VitNode is an open-source app framework built on TanStack
Start, Hono.js and PostgreSQL. Install Blog or Forum, or build your own
plugin with an AI coding agent.

**Two readers, one page.**

| Reader | Arrives asking | Section that answers |
| --- | --- | --- |
| Builder: developer, agency, plugin author, often working with a coding agent | "How much do I get for free, and can I shape it?" | 1, 2, 4, 5 |
| Company or community owner | "Is it only a forum? What does it cost me? Do I keep my data?" | 1, 2, 3, 6 |

**The one action.** Create an app: `pnpm create vitnode-app@canary`, or the
setup guide. Every section ends by pointing there or at a subpage.

**Voice.** Plain words, short sentences, dry humour in small doses. One joke
per section at most, never inside a headline that carries the value, and every
joke must be true. See the [humour bank](#humour-bank).

## What the reference sites do

Fetched on 2026-12-06. Useful patterns, and where this plan uses them:

| Pattern | Seen on | Used in |
| --- | --- | --- |
| Short declarative headline, one dominant action, often an install command | Taste Skill, Linear, Zero To Shipped | Hero |
| Real product screens in the hero instead of an illustration | Linear, Tremor Blocks, Zero To Shipped | Hero, plugin showcase |
| "For teams and agents" positioning with a copyable agent prompt | Linear, Mintlify, Medusa, Zero To Shipped | Built for agents |
| One repeatable feature block: eyebrow, short title, two sentences, "Learn more" link to a subpage | Linear, Medusa | Every section |
| Module tiles that name the parts of the platform | Medusa | Plugin system |
| Motion that shows a process (steps ticking, status chips, a diff) | Taste Skill, Linear | Agents section, bento |
| A single self-aware joke in a badge, FAQ or footer | Zero To Shipped, Taste Skill | Humour bank |
| Disarming honesty in the FAQ | Mintlify, Taste Skill | FAQ |

None of them has what VitNode cannot have yet: customer logos and user counts.
The plan replaces that proof with "this site runs on it" links and real
screens. No invented numbers, logos or quotes.

## Site map

```
/                         Home
/plugins                  Plugin hub (exists, reworked)
/plugins/forum            Plugin page          new
/plugins/blog             Plugin page          new
/plugins/shop             Plugin page          new, labelled by status
/plugins/courses          Plugin page          new, labelled by status
/agents                   Built for agents     new
/companies                VitNode for companies new
/solutions                Solutions hub (exists)
/solutions/<slug>         Five solution pages (exist)
/migrate                  Move your community  new
/early-access             Hear when it is ready new
/compare                  Comparison hub       new
/compare/<platform>       One per alternative  new
/changelog                Releases             new
/showcase                 Built with VitNode   new
/docs, /blog, /forum, /discover   unchanged
```

Later, from [marketing.md](marketing.md): `/features/*`.

### Page names and descriptions

Proposed on 2026-12-10, not built. The name is the page's title in the browser
tab and in search results; the description is its meta description. English
goes in `site.meta` in `apps/web/src/locales/site/en.json`, Polish in
`pl.json`, and each page is wired in
`apps/web/src/site/marketing/metadata.ts`.

The list exists because the home page explains what VitNode is and gives no
reason to switch: nothing speaks to a visitor who already runs a community,
and "Create your app" is the only action although the FAQ says the canary is
not for production. `/migrate` and `/early-access` are the answers to those
two gaps. Nothing below promises self-hosting, a free tier or an importer,
in line with the cloud rule above.

**Pages that exist**

| URL | Name | Description | Change |
| --- | --- | --- | --- |
| `/` | Plugin-First App Framework for AI Coding Agents - VitNode | VitNode is open source and comes with accounts and payments. Ask your AI agent to build a plugin that lets students book guitar lessons. | The homepage and social image share the same headline. |
| `/plugins` | Plugins - Forum, Blog and Features of Your Own | Every VitNode feature is a plugin with its own pages, admin screens and data. See the forum and the blog, and how to build one of your own. | New. Today's still mentions "the Example" plugin |
| `/plugins/forum` | Forum Plugin - Topics, Replies, Reactions and Points | The VitNode forum plugin: a topic feed, replies with reactions and points, and a tree of forums you arrange in the admin panel. See its real screens. | Keep |
| `/plugins/blog` | Blog Plugin - Drafts, Scheduling and Translations | The VitNode blog plugin: articles with categories, several authors, drafts, scheduled publishing and a translation for every field. See its real screens. | Keep |
| `/solutions` | Solutions - Five Sites Built with VitNode | Five sites built with VitNode: a help center, a membership site, an open-source hub, a gaming guild hub and a multilingual magazine, with roles and screens. | Keep |

**New pages for "use it" and "migrate"**

| URL | Name | Description |
| --- | --- | --- |
| `/migrate` | Move Your Community to VitNode | Running a forum or a community somewhere else? See what comes with you, what is ready today, and tell us which platform you are on. |
| `/early-access` | Early Access - Hear When VitNode Is Ready | VitNode 2.0 is a canary build. Leave your email and we will write when the stable release is out. |
| `/compare` | Compare VitNode with Other Community Platforms | How VitNode differs from forum software, hosted community services and chat servers, and when another tool is the better choice. |
| `/compare/<platform>` | VitNode vs [Platform] - Features, Plugins and Fit | VitNode and [Platform] side by side: features, plugins, languages and AI, with the cases where [Platform] is the better choice. |
| `/changelog` | Changelog - What Shipped in VitNode | Every VitNode release: what changed, what breaks and what to run. Follow it by RSS. |
| `/showcase` | Showcase - Sites and Plugins Built with VitNode | Sites and plugins built with VitNode, starting with this one. Add yours. |
| `/agents` | VitNode for AI Coding Agents | Open your VitNode repo in Claude Code, Cursor or Codex and describe a plugin. The docs ship as plain text and the CLI writes the wiring. |

**Later**

| URL | Name | Description |
| --- | --- | --- |
| `/features/<feature>` | [Feature] - VitNode | One page each for members and roles, moderation, search, notifications, AI, translations and payments, with real screens and a link into the docs. |
| `/companies` | VitNode for Companies | Parked with the home page section until the maintainer decides how it should show the business model. |

Open before these are built:

- **Which platforms get a `/compare/<platform>` page.** Candidates from
  [marketing.md](marketing.md): Discourse, Invision Community, Circle,
  Discord. None is checked against the other product's own docs yet.
- **`/migrate` admits the importer is not built.** The repository has no
  importer today. The page says what will come across and asks which platform
  the visitor is on, so the answers pick the first importer. If that is not
  wanted in public, the page waits for the first importer.
- **`/early-access` needs a place to keep the emails.** An account on
  vitnode.com can be the list, so no new tool is needed.

**Header.** Today it is Docs, Plugins, Blog, Community. Proposed:

```
[logo]  Product ▾   Solutions   Docs   Blog   Community ▾      [GitHub ★]  [Create your app]
        ├ Plugins
        ├ Built for agents
        └ For companies
```

The header is the app's real navigation, set in
`apps/web/src/vitnode.config.ts` (`navigation`), which already supports
children. Submenu content must stay in the DOM when closed.

## Home page, section by section

### 1. Hero

**Job.** Say what VitNode is and show that it is a real, good-looking product
within the first screen.

**Copy, three options.**

| | Headline | Subheadline |
| --- | --- | --- |
| A (recommended) | Build the app your community lives in. | Start with members and an admin panel. Add a forum, a blog, a shop or your own idea as plugins, all on one account that you host and own. |
| B | One community. Every app it needs. | Forum, blog, shop, courses or something only you would think of. Each one is a plugin on the same members and the same login. |
| C (keep today's line) | Give your people a place to belong. | Same subheadline as A, so "forum, blog, shop" finally appear above the fold. |

A is recommended because it names the action (build), the audience (your
community) and the scope (an app, wider than a forum) in seven words.

- Primary button: **Create your app** → `/docs/dev/setup`. More specific than
  today's "Get started".
- Next to it: the existing `InstallCommand`.
- Text link: **See the plugins** → `#plugins`.
- Trust row (exists): Open source · MIT licence · Made for AI coding agents.
- Microcopy under the buttons: "No credit card required. There is nowhere to
  put one."

**Visual: a stack of real screens on hexagons.** This replaces the islands
scene in the hero.

```
┌──────────────────────────────────────────────────────────────────┐
│  Build the app your          ⬡        ┌───────────────┐          │
│  community lives in.              ┌───┤ AdminCP       │  ⬡       │
│                               ┌───┤   └──┬────────────┘          │
│  Start with members and...    │ Forum    │ Blog  ┌────────┐      │
│                               │ topic    │ post  │ ✓ Paid │      │
│  [Create your app] [pnpm ⧉]   │ feed     ├───────┴────────┘      │
│  See the plugins →            └──────────┘      ⬡                │
│  (Forum)(Blog)(Shop)(Courses)(Yours)                             │
└──────────────────────────────────────────────────────────────────┘
```

- **Screens.** Four real captures in the existing `ScreenFrame`: forum topic
  feed in front, a blog post, the shop or checkout page, the AdminCP dashboard
  at the back. Slight rotation and overlap, so it reads as a fan of windows.
- **Shapes.** Three to five hexagons behind and between the screens, in
  `primary` tints, some outlined and some filled. The hexagon is already the
  logo, Tabby the pet and the integrations honeycomb, so the shapes are brand
  and not decoration. A faint `mk-grid` sits behind everything.
- **Pinned fragments.** Two or three small pieces of live UI overlap the edges
  of the screens: a notification ("Kuba commented on Meetup recap"), a
  "Payment succeeded" row, a reaction count. They reuse the bento scene
  components, so they are code and stay sharp.
- **Plugin chips.** Forum, Blog, Shop, Courses, Yours. Clicking or focusing a
  chip brings that screen to the front. This is the only way the stack
  reorders; it does not rotate on a timer.
- **Mobile.** One screen in front, the rest in a horizontal snap row below it.
  No rotation, no tilt.

**Motion.** Screens deal in once per session (the hero already gates its intro
with `sessionStorage`; reuse it). On desktop the stack tilts a few degrees
with the pointer. Chips reorder the stack with a short spring. With
`prefers-reduced-motion` the stack is static and chips swap screens instantly.

**Performance.** The front screen is the LCP image: preload its 800px WebP,
keep the fixed 1600×866 ratio from `SCREEN_SIZE`, load the back screens lazily.

**The islands scene.** It explains "one account, a bridge to every feature",
which is the plugin story. Default: move it to the top of `/plugins`. See open
decisions.

### 2. Plugins by VitNode

**Job.** Answer "is it only a forum?" with pictures. This is the section the
header's Plugins link and the hero's text link land on (`id="plugins"`).

- Eyebrow: **Plugins by VitNode**
- Title: **Start with one. Add the next when someone asks for it.**
- Body: Each plugin brings its pages, its admin screens and its data. Members
  keep the account they already have.

**Layout.** A vertical tab list on the left, one large screen on the right
that changes with the selected tab. On mobile the tabs become stacked cards.
Each tab holds a one-line promise, three bullets, a status chip, and two
links: "See the forum plugin" → `/plugins/forum`, and where it is true,
"Live on this site" → `/forum`.

| Tab | Promise | Status chip |
| --- | --- | --- |
| Forum | Members answer each other, and every answer becomes a page people find. | In the repo. On npm soon. |
| Blog | Publish with drafts, scheduling and a translation for every field. | Install today |
| Shop | Sell to members who are already signed in. | Checkout works. Shelves are being built. |
| Courses | Teach what your community came to learn. | Planned. We are still doing the homework. |
| Your own | The feature only your community needs. | Ships when you do. |

The chips are where the truth lives. They follow the table in
[Prerequisites](#prerequisites-and-truth) and change as plugins land.

**Motion.** Tab change cross-fades the screen and slides the bullet list a few
pixels. Tabs change on click only.

### 3. Built in (unchanged)

"Built in" / "From your first member to your first sale." Seven tiles: one
account, notifications, live writing, translation, moderation, search,
payments. No changes to copy or scenes.

One small fix to consider: the account tile already shows Blog, Forum and
Shop. If Courses becomes a first-party plugin, add it there too.

### 4. The plugin system

**Job.** Show why adding a feature does not mean rewriting the app.
`PluginsSection` (`apps/web/src/site/home/sections/plugins.tsx`) is already
written and not mounted. Mount it and sharpen it.

- Eyebrow: **The plugin system**
- Title (exists): **Big ideas. Small, swappable pieces.**
- Body: A plugin is one package with everything a feature needs. Install it and
  its pages, API, tables and admin screens show up. Remove it and your members
  are still there.

**Visual.** Two panes.

- Left: the file tree of a real plugin, taken from `plugins/blog/src`:
  `config.tsx`, `config.api.ts`, `content/`, `admin/`, `database/`, `locales/`.
- Right: a small app frame with a switch labelled with the plugin name. Turn
  it on and four things appear in order: a nav item, an AdminCP section, a
  database table, a search result. Turn it off and they leave. The
  `mk-anim-plug` and `mk-anim-plug-nav` keyframes already exist for this.

Below: the eight parts from the `/plugins` page (pages and routes, typed API,
data model, translations, AdminCP screens, permissions, events, background
work) as a compact row of tiles, then the existing marquee of plugin ideas.

- Link: **Meet your first plugin** → `/docs/guides/first-plugin`
- Link: **How plugins work** → `/plugins`

### 5. Built for agents

**Job.** Show the workflow in the request: connect your own repo, ask your
agent, get a plugin.

- Eyebrow: **Built for agents**
- Title: **Describe the plugin. Your agent builds it.**
- Body: Open your VitNode repo in Claude Code, Cursor or Codex and ask for a
  feature. The docs ship as plain text, the CLI writes the wiring, and the
  type checker rejects a wrong API call before you ever run it.

**Three steps.**

1. **Create your app.** `pnpm create vitnode-app@canary`, and choose Turborepo
   so plugins live in your own repository.
2. **Open the repo with your agent.** It reads the docs from
   `vitnode.com/llms-full.txt`, or any single page as Markdown.
3. **Ask for a plugin.** "Add a job board with listings and applications."

**Proof tiles.** Each one is true in the code today.

| Tile | Fact behind it |
| --- | --- |
| Docs your agent can read | `/llms.txt`, `/llms-full.txt`, and every docs page at `/docs/<path>.md`; 413 pages |
| A CLI that writes the wiring | `vitnode g module`, `g route`, `g resource --kind content`, each with `--dry-run` |
| Mistakes caught before runtime | `fetcher` infers plugin, module, path and body; an invalid call is a compile error |
| A second opinion | `vitnode doctor` and `vitnode plugin validate` check the result |
| A map of the app | `vitnode inspect` lists the routes, jobs and events plugins register |

**Visual.** A faux agent session next to a faux AdminCP (the `stageshow` skill
fits this). The prompt is typed, then steps tick one by one: read the docs,
`vitnode g resource job --kind content`, `vitnode db generate`,
`vitnode doctor ✓`. On the last tick a "Jobs" item appears in the AdminCP
sidebar. It plays when the reader presses **Run it**, and can be replayed.

**Action.** A copyable prompt, the pattern Mintlify and Zero To Shipped use:

```
Set up VitNode for me. Follow https://vitnode.com/docs/dev/setup.md
```

- Link: **How VitNode works with agents** → `/agents`
- Small print under the tiles: "Your agent reads all 413 pages of the docs.
  Somebody had to."

### 6. For companies

**Job.** Give the person who signs off a reason, in their terms: cost,
ownership, risk.

- Eyebrow: **For companies**
- Title: **Your members, your data, your domain.**
- Body: VitNode runs on your infrastructure under the MIT licence. Growth
  changes your hosting bill and nothing else.

**Value tiles.** Six, each with a fact and a docs link.

| Tile | Fact |
| --- | --- |
| No per-member pricing | MIT licence, self-hosted. You pay your host and, if you switch AI on, your AI provider |
| One account across everything | Forum, blog and shop share one login; 15 sign-in providers and passkeys |
| Control over who does what | Roles, staff permissions, a moderator panel and audit logs |
| Runs where you already run | Node, Bun, Docker, Cloudflare Workers or Vercel, on PostgreSQL |
| Every language you sell in | Per-field translations with a fallback language, AI translation inside a monthly budget |
| Your roadmap, your code | Internal features are plugins your team or your agent writes and owns |

**Interactive piece (and the page's pricing joke).** A slider labelled
"Members", from 100 to 1,000,000. A "Licence cost" figure next to it stays at
$0 however far the slider goes. Caption: "We tried to make this number go up.
It refused." One line under it states the real costs: hosting and optional AI.

**Honesty line.** VitNode 2.0 is a canary. The copy here says "evaluate and
prototype now, plan production for the stable release", matching the FAQ.

Below the tiles: the five existing solution cards (help center, membership
site, open-source hub, gaming guild hub, multilingual magazine).

- Link: **VitNode for companies** → `/companies`
- Link: **All solutions** → `/solutions`

### 7. Integrations (unchanged)

"Made of parts you already know." The honeycomb stays.

### 8. FAQ

Existing eight questions stay. Add two:

- **Is there a catch?** Yes. You host it yourself, and 2.0 is still a canary.
  That is the whole list.
- **Is there a hosted version or a paid plan?** No. VitNode is the framework.
  You bring the server.

### 9. Final CTA (unchanged)

"Start building your community today." Title, description and visuals stay.
Change only the button label to match the hero ("Create your app").

### Footer

Add Product links for the new pages. Keep "All the ambition. None of the
licence fees." Add a "Contact sales" link that goes to `/forum`, with the
tooltip "Sales is a forum. The replies are free too."

## Subpages

### `/plugins` hub (rework)

Today it presents Blog and Newsroom. New order: islands scene as the opener
(one account, a bridge to every plugin), the four official plugins plus "your
own" as cards linking to their pages, the anatomy of a plugin, Newsroom as the
plugin to read and copy, then the CTA. Also fix the stale meta title, which
still says "the Example".

### `/plugins/<slug>`: one template, four pages

Built the way solutions are: a typed data file and one page component
(`apps/web/src/site/solutions/data.ts` is the model, including its
`available | plugin | roadmap` status type).

| Section | Content |
| --- | --- |
| Hero | Plugin name, one-line promise, status chip, primary screen, "Live on this site" link where true |
| What members see | Gallery of public screens: for the forum, the forum list, a topic feed, a topic with comments, the new-topic form |
| What you manage | AdminCP screens for the same plugin |
| What it inherits | Search, reports, reactions, follows, notifications, translations: Content Engine features the plugin gets without code |
| Install | The real steps: two lines in `vitnode.config.ts` and `vitnode.api.config.ts`, then a migration |
| Status and roadmap | A checklist with honest status per item |
| Make it yours | Link to the plugin's source and to "Create a plugin" |
| CTA | Create your app |

Order of work: Forum and Blog first (both exist and run on vitnode.com). Shop
and Courses follow the decision in Prerequisites.

### `/agents`

The long version of section 5: the three steps with real terminal output, the
full CLI surface, how the docs are exposed to agents, a worked example of one
plugin built from a prompt (the first-plugin guide is the script), and a list
of copyable prompts. If generated apps start shipping an `AGENTS.md`, this page
shows it.

### `/companies`

The long version of section 6: cost model with the slider, data ownership and
hosting options, access control and audit, sign-in and SSO, localisation,
what "canary" means for a rollout plan, and the solutions as examples. Ends
with two actions: create an app, or ask in the forum.

### `/solutions`

Exists. Later additions that speak to companies: customer community (a forum
plus a help center), academy (blog plus courses), storefront for members.
Each needs its plugin to exist first.

## Humour bank

Rules: one per section at most; never in a headline that carries the value;
every line is true; cut any line that needs explaining.

| Where | Line |
| --- | --- |
| Hero, under the buttons | No credit card required. There is nowhere to put one. |
| Plugin chip, Shop | Checkout works. Shelves are being built. |
| Plugin chip, Courses | Planned. We are still doing the homework. |
| Plugin chip, Your own | Ships when you do. |
| Agents, small print | Your agent reads all 413 pages of the docs. Somebody had to. |
| Companies, slider caption | We tried to make this number go up. It refused. |
| FAQ, "Is there a catch?" | Yes. You host it yourself, and 2.0 is still a canary. That is the whole list. |
| Footer, "Contact sales" | Sales is a forum. The replies are free too. |
| Social proof slot, until real quotes exist | "Works on my machine." The maintainer, about every release. |
| 404 page, with Tabby in the `dizzy` state | This page left the community. |
| Canary pill tooltip | A canary build. It sings, and sometimes it breaks things. |

The existing footer line "Pricing: $0, forever" stays; the slider is the only
other price joke, so the page does not lean on one gag.

## Motion

The reference sites feel animated because their product UI moves, not because
sections fade in. The same rule here: one moment per section, and it shows
something happening in the product.

| Section | Moment | Trigger |
| --- | --- | --- |
| Hero | Screens deal in; stack tilts with the pointer; chip brings a screen forward | Page load once per session; pointer; click |
| Plugins | Screen cross-fade on tab change | Click |
| Built in | Existing looped scenes | In view, paused off screen |
| Plugin system | Switch plugs a feature in and out | Click |
| Agents | Steps tick, sidebar item appears | "Run it" button |
| Companies | Slider moves, the price does not | Drag |
| Integrations | Existing honeycomb hover | Hover |
| Final CTA | Existing drift and dust | Ambient |

Constraints: transform and opacity only; no scroll hijacking; no auto-advancing
tabs or carousels; loops run only while visible; every animation has a
`prefers-reduced-motion` fallback; no new animation library before checking
what `marketing.css` and the bento's `use-loop-step` already cover.

## Prerequisites and truth

The request names things the repository does not have yet. Copy follows this
table, and the page gets better each time a row moves.

| Item | In the repo today | What the page says until it changes |
| --- | --- | --- |
| Blog | `@vitnode/blog`, public on npm | Install today |
| Forum | `@vitnode/forum`, `"private": true`, not on npm; runs on vitnode.com | In the repo. On npm soon. |
| Shop | `payments-demo` (one fixed-price item) and `@vitnode/stripe` one-time checkout. No catalog, cart or orders | Checkout works. Shelves are being built. |
| Courses | Nothing | Planned, or left out |
| Agent support in a new app | Docs as text and the CLI. `create-vitnode-app` writes no `AGENTS.md` and no skill | Docs and CLI claims only |
| Screens | Five captures: four AdminCP screens and the sign-in page. No forum, blog or shop page | Hero and plugin sections cannot be built until these exist |
| Production readiness | Canary; the FAQ says not for production | "Evaluate and prototype" in company copy |
| Customer proof | None | "This site runs on it" and real screens |

**Screens to capture** (light and dark, 1600×866 plus an 800px version, added
to `apps/web/src/site/marketing/screens.ts`): forum list, topic feed, topic
with comments, blog index, blog post, shop page, paid state, AdminCP forum
screen, AdminCP blog editor. Use the seeded demo data so names and content are
believable.

## Build order

**Phase 0: truth and assets.** Settle the open decisions below. Capture the
screens. Fix the stale `/plugins` meta. Nothing here is visible yet, and
everything after depends on it.

**Phase 1: home page.** Hero with the screen stack. Plugins section. Mount and
sharpen the plugin system section. Agents section. Companies section. Two FAQ
entries. Header and footer links. Copy in `site/en.json` and `site/pl.json`
(the plugin and integrations sections hardcode English today; new sections use
translation keys).

**Phase 2: subpages.** `/plugins` rework, `/plugins/forum`, `/plugins/blog`,
`/agents`, `/companies`. Add each path to
`apps/web/src/site/prerender.ts` and its metadata to
`apps/web/src/site/marketing/metadata.ts`.

**Phase 3: as the product lands.** `/plugins/shop` and `/plugins/courses` as
real pages, company-focused solutions, then the feature and comparison pages
from [marketing.md](marketing.md).

Each phase ends with: `pnpm lint`, a production build with prerendering, a
check at phone width, a check with reduced motion on, and a look at LCP and
layout shift on the home page.

## Open decisions

| Decision | Why it matters | Default if not decided |
| --- | --- | --- |
| Hero headline: A, B or C | Everything else on the page echoes it | A |
| Are Shop and Courses plugins you will build? | Showing a plugin that never ships costs trust | Show both with honest chips; drop Courses to the "Your own" ideas list if it is not on the roadmap |
| Publish `@vitnode/forum` to npm | The forum is the first tab and cannot be installed outside the monorepo | Chip says "On npm soon" and the plugin page shows monorepo steps |
| Ship an `AGENTS.md` (and a skill) with `create-vitnode-app` | Turns "built for agents" from docs-are-readable into something visible in every new repo | Agents section claims only what exists |
| Islands scene | It is finished work and tells the plugin story | Move to the top of `/plugins` |
| `/companies` or `/enterprise` | Sets tone; "enterprise" promises support that does not exist | `/companies` |
| How much humour | The request asks for funny; the page still has to convert | One line per section, from the bank above |
| Polish copy in the same change | The site ships English and Polish | Yes, both locales together |

## Skills for the work

| Work | Skill |
| --- | --- |
| Final copy and a pass for AI tells | `copywriting`, `emil-unslop-writing` |
| Page build and layout | `design-taste-frontend`, `marketing-pages` |
| Agent session and app mock-ups | `stageshow` |
| Hero stack, tabs, switch, slider motion | `emil-animations` |
| Review before shipping | `emil-ui-review` |

## Related

- [marketing.md](marketing.md): audience, channels, measurement, roadmap.
- `apps/web/src/site/home/home-content.tsx`: the order of home page sections.
- `apps/web/src/site/home/sections/`: hero, gallery, bento, AI, companies, FAQ, final CTA.
- `apps/web/src/site/marketing/`: shared components, screens, CSS, metadata.
- `apps/web/src/site/solutions/`: the data-driven template the plugin pages copy.
- `apps/web/src/vitnode.config.ts`: header navigation.
- `apps/web/src/locales/site/`: English and Polish site copy.
