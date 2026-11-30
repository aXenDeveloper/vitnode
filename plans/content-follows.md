# Content follows

Status: implemented. Owner: core (`@vitnode/api` + `@vitnode/core`).

Members follow a forum topic or blog article and hear about new comments and
replies. Contract, routes and delivery rules are documented in
`content-engine/follows` and `content-engine/follows-api`.

## Follow control - Popover+, decided from /proto/follow (rounds 3-5)

Replaces the icon list below.

- Direction: **Popover+**. A split control `[Follow][count][v]`, primary
  colour while following:
  - main button: pure toggle (**Follow** <-> **Following**); unfollow keeps the
    toast with **Undo**, which restores delivery and anonymity.
  - count: short number (`2.4K`), opens the followers dialog.
  - chevron: opens a popover panel.
- Panel: header "Follow this content" / "Following this content" with
  "N followers" at the top right (opens the dialog). **In the app**: one
  checkbox, "A notification for every new comment". **By email** (only when
  the site sends email): radios No emails / every new comment / one a day /
  one a week. **Follow anonymously** checkbox. Footer: **Follow** (not
  following) or **Save** (disabled until something changes) and a
  Notification settings link. Icons on every row. Changes apply only on
  submit; no success toast.
- In-app and email are separate choices, so every combination exists. With
  both off the panel says "You won't be notified about new comments." and
  the main button shows `BellOff`. The word "Silent" is gone: people read it
  as "notifications without sound".
- Copy says "content", never "article": the control serves every type with
  `follow`.
- Followers dialog: lazy chunk mounted on first open, list queried only while
  open, skeleton rows, virtualized (`@tanstack/react-virtual`, fixed 56px
  rows), pages of 30 loaded as the list nears its end. Own row first-class
  with **You** or **Anonymous**; other anonymous followers are only counted.
- API: `anonymous` column on `core_content_follows`; `GET`/`PUT /{id}/follow`
  return `anonymous` and `followerCount`; `PUT` accepts `anonymous`;
  `GET /{id}/followers` lists followers (signed-in readers only).

Rejected:

- **Popover** (one button opens the panel, sentence presets): fixed
  combinations - no in-app with a digest, no email-only instant - and no
  separate one-click toggle.
- **Count segment** with the channel menu: fine bar, but a menu of
  checkboxes and nested frequency read worse than the panel's sentences.
- **Faces** (avatar stack + count beside the control): too wide in the
  header, and only a number on phones.
- **In menu** (count as the menu's first row): the count is invisible until
  the menu opens.
- Round 1 **Email first**, **Channels**, **Inline** (bell toggle + email menu
  in the bar): superseded once the count and anonymity joined the brief.
- "Let others see that I follow this": renamed to **Follow anonymously**
  (checked = hidden), which states the exception rather than the default.

- New and restarted follows default to anonymous when the member browses
  anonymously (their **Browse anonymously** choice after the roles'
  allow/force policy, the rule presence uses). It applies to Follow, the
  panel's starting checkbox and auto-follow on reply; an active follow keeps
  its own setting.

Not done yet: push notifications (a third channel row in the panel).

## Follow control - decided from /proto/follow (two rounds)

Superseded by Popover+ above.

- Direction: **Icon list**. A split control: the main button is a pure toggle
  (**Follow** ↔ **Following**, a click on Following unfollows), the chevron
  beside it opens the delivery menu.
- Main button icons: `BellPlus` (not following), `BellRing` (following),
  `BellOff` (following, Silent).
- Menu, one level, icon + one or two words per row, no headings or helper text:
  - `Bell` **In app** (checkbox)
  - with email only: `MailX` **No email**, `Zap` **Instant email**,
    `CalendarDays` **Daily email**, `CalendarRange` **Weekly email** (radio)
  - `BellOff` **Silent** (checkbox: in-app off and no email)
- A site without email shows no email rows at all - no disabled rows, no
  "not available" note. A saved email mode stays saved on the server.
- Picking a row while not following starts the follow with that delivery.
- Feedback: the button and the menu checks are the confirmation, so follow and
  delivery changes show no success toast. Unfollow shows a toast with **Undo**,
  which restores the previous delivery - the cost of a one-click unfollow.

Rejected:

- **Baseline** (split button, sectioned menu with a heading, helper text under
  Silent, an "unavailable" note, Unfollow in the menu): too much text.
- **Panel** (one button opening a switch + segmented email panel) and
  **One tap** (plain toggle, no per-topic delivery): the follow action and its
  options should be separate buttons; One tap also drops per-topic Silent.
- **Presets** / **Icon presets** (one radio list of complete choices): no
  "email only", and in-app plus email cannot be combined freely.
- **Submenu** (In app, Email ›, Silent): changing email takes a hover or an
  extra tap into the submenu, fiddly on touch.
- **Split panel** (split control + switch/segmented panel): heavier than a
  menu, and a single switch when the site has no email.
