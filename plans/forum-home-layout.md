# Forum home layout - decided from /proto/forum-home

Two prototype rounds behind a picker, then the pick. The prototype is deleted;
this note is what is left of it.

## Decision: Cards

- Every topic is its own card (`bg-card rounded-xl border shadow-xs`, 12px
  apart) instead of rows in one bordered list. Shared by `/forum` and every
  forum page (`TopicFeed`).
- The forum's icon sits on the card's left edge (from `sm`), the meta line on
  top: forum (bold), author with avatar, age.
- Title `text-xl` semibold, excerpt clamped to three lines.
- A footer bar under a border: points pill and reactions on the left, a ghost
  "N comments" link to `#comments` on the right.
- Meta dots belong to the item after them and the line is clipped by one dot,
  so a wrapped line never starts with a stray "·".
- `/forum` sidebar sticks under the header (`lg:top-20`) and opens with an
  "about" card: the forum description, topic and comment totals and the New
  topic button. The forum tree follows in its own card. The page header keeps
  only the title; New topic shows there below `lg`, where the sidebar is
  hidden.
- Dropped: "Last comment … ago" on the card (the Active sort covers it).

## Rejected

Round 1 (whole-page directions):

- **Board** (Invision index first, feed shrunk to three "trending" cards):
  the feed - the reason for the redesign - fell below the fold.
- **Compact** (one row per topic, columns): no excerpt or reactions; titles cut
  on phones.
- **Editorial** (lead story, story grid, "latest" column): long forum titles ate
  the page, and the hierarchy is curated, not ranked.
- **Channels** (Discord-like list filtering in place): weaker URLs and SEO, no
  forum pages to share.

Round 2 (riffs on the then-current page, a feed in one bordered list):

- **Rail** (sticky left tree, right rail with top of the week): the right rail
  only fits from 1280px; below that its content disappears.
- **Density** (Cards/Compact switch): one more control for a choice few
  readers make.
- **Focus** (one column, composer prompt, forum strip): flattens the forum
  tree; subforums lose their place.
- **Cards** was picked here, then explored in round 3.

Round 3 (riffs on Cards):

- **Score** (points as a tall tinted column on the card's edge): a column of
  "0" on fresh topics reads empty, and it costs width on phones.
- **People** (author-first post with a share button): the forum, the thing a
  forum is organised by, became small print.
- **Grid** (two-column cards): titles clamp to three lines and short topics
  next to long ones leave holes.
- **Soft** (borderless tinted cards): weak separation on bright screens; the
  bordered card read clearer.

# Forum feed - decided from /proto/forum-feed (December 2026)

Six more prototype rounds on the feed that the Cards decision above produced.
The prototype is deleted; this is what is left of it.

## Decision

- **Cards ("Conversation+")**: the whole card opens the topic (a click handler,
  not a stretched link, so text stays selectable; inner links, reactions and
  media keep their clicks; Cmd/Ctrl/middle click opens a new tab). The header
  is the forum's icon with the author's avatar on its corner, forum name over
  "author · age". Pictures always show, read or not.
- **Replies in the feed**: under an unread topic, its first reply as a bubble,
  "View N more replies" and a reply box (a link into `#comments`). The feed API
  sends `replies.first` and `replies.latest` (two newest) with each topic, so
  cards make no requests of their own.
- **Read state ("Dot")**: a dot before the title of every topic the member has
  not opened; read topics have no marker and no space for one, and their title
  is muted. Nothing folds or hides. Pressing the dot marks the topic read. A
  read topic keeps its excerpt, pictures and reply preview. One with new
  replies gets the dot back and shows "N new replies since you read it" with
  the newest ones. Opening a topic
  marks it read (on arrival and on leaving, so your own reply is not "new").
  Stored per member on the server: `forum_topic_reads` (comment count when
  read) and `forum_read_markers` ("mark all read" time).
- **Mark all read** sits next to the sort tabs and asks for confirmation
  first. No counters: no "N unread", "N updated" or "All caught up".
- **Header ("Title row + Split")**, heading the feed column (the sidebar
  starts level with it): page title and one split button - New topic,
  and a chevron listing the forums to start in. The sort is the core `Tabs`
  component (`default`; Top's time range as a `line` row). Nothing pins. No
  about card (description, totals); the sidebar is only the forum tree.
- **Widget zones**: `/forum` is the editable page `forum:home` with zones
  `header` (under the title), `sidebar-top` and `sidebar-bottom` (around the
  forum tree), any widget, up to ten each, moderator permission
  `widgets.can_edit`. The sidebar no longer sticks: widgets can make it
  taller than the screen.
- **Infinite scroll** replaces pagination: 25 topics a page, loaded 800px ahead,
  with a "Load more topics" button as the keyboard fallback.

## Rejected

- **Stretched link** cards: the link covering the card makes text unselectable.
- **Timeline** (X-like rows, avatar first): close, but lost the card look.
- **Peek** (topic in a side panel over the feed): a second way to read a topic.
- **Live** (pinned tabs, new-topics pill, j/k), **Group** (Facebook post
  anatomy, composer), **Spotlight** (media-first), **Catch-up** (summary card,
  folded read rows): parts of Group and Catch-up went into the decision.
- **Thread** (replies on a rail), **Pulse** (who replied, no text), **Inline**
  (thread and composer inside the card), **Digest** (sections: since you were
  away, everything else), **Tight** (compact cards with thumbnails).
- Read-state treatments: **Seen** (read on scroll - too implicit), **Unread**
  (All/Unread filter), **Progress** (reading bar and "Continue"); folding read
  topics into one line (the feed jumps; the dot keeps it still).
- "Mark as unread": dropped with the dot on read topics.
- Headers: **Composer**, **Tabs** (custom underline bar with an Unread tab),
  **Banner** (community banner), **FAB** (floating create button), then with
  core Tabs: **Pill bar**, **Line**, **Sidebar** (vertical tabs), **Stretch**.
  Sticky headers were dropped: the header scrolls away with the page.

# Forum tree - decided from /proto/forum-list (December 2026)

Three prototype rounds on the `/forum` sidebar's forum list, then the pick.
The prototype is deleted; this is what is left of it.

## Decision: Glide + Hero card

- **Glide**: one highlight glides between rows (Motion spring,
  `visualDuration: 0.28`, `bounce: 0.12`), tinted 12% with the hovered forum's
  color and a 4px bar in that color on its edge. The active row's icon scales
  to 110% and its topic count rolls up while an arrow rolls in. Keyboard focus
  and the first hover jump instead of gliding; reduced motion never glides.
- **Hover card** beside the sidebar, over the feed's edge, riding the same
  spring as the highlight. It opens after 250ms of rest, then follows from row
  to row at once (and opens at once again within 300ms of closing). Keyboard
  focus opens it at once; Escape closes it. Mouse only - touch gets the rows.
- **The card is usable**: its links, the last post, subforums and New topic all
  click. A safe triangle keeps the card on its forum while the pointer cuts
  across other rows toward it (a crossed row takes over after 150ms of rest),
  a transparent bridge covers the gap, and leaving the tree closes it 150ms
  later.
- **Hero layout**: a 96px cover - the newest topic's first picture or video
  thumbnail, faded with a mask, or the forum's color as a gradient - a 64px
  solid icon tile over it (the tinted icon sits on the card's color, so the
  cover never shows through), name, description, topic and comment pills, the
  last post, subforums and a full-width New topic button. A parent counts its
  subforums, and its last post and cover are the newest of its branch.
- **Last post** reads "title / By name / clock age", and the whole block opens
  the post (`useCardOpen`: text stays selectable, the author keeps their link,
  Cmd/Ctrl-click opens a new tab).
- **Forum pages** open with the same cover and icon tile as a header card
  (cover 128px, 176px from `md`; 80/96px tile), name, description, count pills
  and New topic. Cover, tile and branch summary are shared
  (`pages/forum-cover.tsx`).
- Data comes with the page: `/stats/forums` now sends each forum's `lastPost`
  (newest public topic or comment, with its author) and `cover`.

## Rejected

Round 1 (the list itself):

- **Spotlight** (cursor-following light, Fluent-style edge glow): the loudest,
  and does nothing on touch.
- **Sections** (categories as headings, activity bars): the tallest list;
  parent forums became headings only.
- **Peek** (compact list, preview card): its card was kept, its compact rows
  were not.
- Mixed: Glide + Peek's card and open delay became **Glide+**; compact rows and
  Sections' activity bars were left behind.

Round 2 (the card, on Glide+ live):

- **Brief** (only the last post): no New topic, no subforums.
- **Activity** (recent posters and the newest topics): no description, and one
  busy topic filled the list until each topic showed once.
- **Tabs** (Latest / Top / Subforums): clicks inside a card meant for a glance;
  Top was mostly topics at 0 points.
- **Live** (stat tiles, chips): heavier than Hero for the same content.
- Hero's first icon tile let the cover show through (the forum tint is
  translucent); it now sits on a solid tile.

## Mobile feed follow-up

Keep the existing topic cards, including their reply previews and reply boxes.
The original was preferred over List, Feed, Talk, Lens and Peek. Keep the
changes small and make room for topics by tightening the controls above them.

## Forum directory follow-up

Keep the original tree and its hover cards. The selected Line layout shows
one line of description under each name. The whole row opens the forum and shares one
hover highlight. Longer descriptions continue on the forum page. Server
addresses keep their port and a separate copy action.

On phones, Topics and Forums share the screen through a switch. The Forums
view includes the whole tree. Longer descriptions made the list harder to
scan, and separate disclosure controls took an extra tap.
