## Content: `site.yaml`

`{{VITNODE}} setup` writes `site.yaml` to the site. Run it again after you add to it: it only adds.

```yaml
admin: { name: Nora, email: nora@example.com, password: 8+ characters, not a common one }
password: Rainy-Harbor-7 # of everyone else named below; they get <name>@example.com
members: [Maya, Leo] # only for a feature's `by`, or without any content
<!-- web -->
home: # home page, logo and browser icon
  icon: bicycle # any Phosphor icon name
  heading: Rolling again by five
  text: Repairs by noon.
  sections: # offer, team, story: a list or text
    What we fix:
      - { name: Flat tire, price: €15, text: New tube included, icon: wrench }
    Our story: Two friends, grease.
  visit: { address: 3 Canal Street, phone: 555 0142, email: hi@example.com, hours: { Mon–Fri: 9:00–18:00, Sun: closed } }
<!-- /web -->
<!-- forum -->
forum:
  - name: Announcements
    icon: megaphone
    post: staff # view, post, reply: everyone | members | staff | [Role]
  - name: General
    description: Anything goes
    icon: chats
    topics:
      - title: Introduce yourself
        by: Leo # left out: the administrator. Also pinned: true, locked: true
        body: Say **hello**. # Markdown, or a | block
        comments: [Maya: Welcome!]
        reactions: [Maya, Nora: love]
<!-- /forum -->
<!-- blog -->
blog:
  - title: We are open
    category: News
    body: Come by **today**.
    comments: [Leo: Nice!]
    reactions: [Maya]
names: { blog: News } # calls it so
<!-- /blog -->
moderators: # only when asked for one. Role name, then its members
<!-- forum -->
  Forum moderator: { members: [Maya], can: [forum], color: teal }
<!-- /forum -->
<!-- blog -->
  Comment moderator: { members: [Leo], can: [blog.comment] } # or some: [hide, delete, close]
<!-- /blog -->
```

Few, short samples. Never make or download pictures. Ready without code: sign-up (no confirmation email), profiles, posts and comments with photos, reactions, search of it all, notifications, reports. Moderators close, hide, pin, move and delete. `/admin` manages all of it and every table of your features. If this covers a request, write no code.

<!-- web -->
The home page shows `home:`, the latest content, a button to each custom feature and, with `rowPages`, its first cards. Change `src/routes/_main/index.tsx` only for what `home:` can't express. Other pages: `src/routes/_main/<name>.tsx` with `createFileRoute("/_main/<name>")`, linked in `navigation.header` of `src/vitnode.config.ts`.

<!-- /web -->
<!-- single -->
## Custom features: one file

For anything else, write `src/features/<name>/server.ts`. It serves `/<name>` with forms, search, filters and staff permission:

```ts
import { date, defineFeature, flag, number, ref, steps, text } from "@vitnode/api/feature";

export default defineFeature({
  title: "Repairs",
  description: "Drop it off by noon.",
  icon: "calendar", // users calendar list store gift heart star trophy book-open image music tag map-pin
  tables: {
    services: {
      columns: { name: text({ max: 80 }), price: number({ currency: "EUR" }), offered: flag({ default: true }) },
      read: "everyone", // create, update and remove left out: staff only
      seed: [{ name: "Full service", price: 60 }], // written once
    },
    bookings: {
      columns: {
        service: ref("services", { where: { offered: true }, onDelete: "restrict" }),
        day: date({ from: 1, maxDays: 30, closed: ["Sun"] }),
        status: steps(["booked", "in repair", "ready", "collected"], { cancel: "cancelled" }),
      },
      read: "owner", // people see their own, staff all
      create: "member",
      update: "owner",
      order: "day",
      labels: { create: "Book a repair" },
      seed: [{ by: "Maya", service: 1, day: 3 }], // in 3 days
    },
  },
});
```

- Columns: `text({ max, min, multiline, unique })`, `choice([..])`, `flag()`, `int({ min, max })`, `number({ currency })`, `date({ from: "today" | 2 (days ahead), maxDays, closed })`, `datetime({ from: "now" })` (seed `"+2 18:00"`), `image()` (seed an emoji, drawn until staff upload a photo), `rating()`, `ref("table", { max, oncePerUser, own, onDelete, where })`. All take `optional`, `label`, `hint`, `default` (choice, flag, date: then not asked, unless `ask: true`). Later ones need `default` or `optional`.
- `steps`: staff get a button to the next step and Cancel; the author can edit, delete or cancel during the first. Staff hear of new rows, authors of each step, `decision()`, comment and review.
- Whole tables: `comments: commentsOn("recipes", { photos: true, seed: [{ by: "Leo", on: 1, text: "Lovely!" }] })`, `ratings: ratingsOn("recipes")` (1–5 stars), `votes: votesOn("entries", { per: "contest" })`: one per `contest`, a `ref` of `entries`. Never for their own.
- Shops: `items: cart("products", { price: "price", stock: "stock" })` in `orders` adds a cart and a checkout without payment. `compute: { total: ({ row }) => sum(row.items) * (1 - (row.code?.percent ?? 0) / 100) }` there fills its column `total`. `code: ref("codes", { by: "code", until: "ends", optional: true })` is typed in, any case, through that day. Orders keep prices and total. `reviews: reviewsOn("products", { needs: "orders" })`: buyers only, or once sent: `needs: { in: "orders", where: { status: "sent" } }`.
- Stays: `noOverlap: { per: "room", from: "arrival", to: "departure" }` refuses a taken time. `ref("tours", { max: "places", count: "people" })` adds up `people`. Cancelling frees both, and stock.
- Limits: `ref("rides", { max: 8 })` rows, or `max: "places"`, its column. `until: "kickoff"`: before it starts. `own: true`: only rows they added. `unique: ["day", "user"]` on a table.
- Who: `everyone` (read), `member`, `owner`, `parentOwner`, `staff`. Staff always may: administrators, and moderators with the feature in `can:`. `create: "everyone"` with `read: "staff"`: a form for guests.
- To join: `members: membersOf("groups", { max: 8, ask: { private: true } })`, the founder approves for private ones. `authorJoins: "members"` on `groups` puts its author in. In tables that refer to it, `"members"` is then a rule: `create: "members", read: ["members", { by: "everyone", where: { group: { private: false } } }]`. Comments, search and notifications keep to it.
- `coach: member()` in `teams` (seed a name) makes `"coach"` a rule there and in tables that refer to `teams`, for their own team.
- Appointments: `at: slot({ open: { "Tue-Fri": "09:00-18:00" }, lasts: "service.minutes", closed: "timeOff", cancelBefore: "2 days" })` beside `service: ref("services")`: a day, then a free time. Staff filter by day, and block times in `timeOff`, a table with two `datetime()`.
- Conditions: `create: { by: "member", if: ({ row, user, staff, today }) => row.service.price < 200 || "Call us." }`, also on `update`, `remove` and actions, with the row as it is. `check` on a table: as it would be saved. `read: { by: "everyone", where: { offered: true } }` hides the rest. `update` takes `fields: ["day"]`.
- `decision()`: `"waiting"`, then buttons for `"approved"`, `"rejected"` and undo. `bike: ref("bikes", { where: { state: "free" } }), status: decision({ also: { bike: { state: "sold" } } })`: approving one sells the bike and rejects the others. `by: "parentOwner"`: its author decides.
- Buttons: `actions: { close: { by: "staff", if, set: { open: false }, label, also } }`, with `also` as above or `{ offers: { where, set } }`.
- `order`: a column, or a table that refers to this one: `"-votes"`, `"-ratings"`. A list: people choose. `winner: { of: "entries", when: { open: false } }` on `contests` marks the first by `order` once `open` is off: voting ends.
- `rowPages: true` on a table gives each row a page with texts and comments.
- Beside `tables`, `pages: { retired: { title: "Retired", table: "services", where: { offered: false }, nav: true } }` moves those rows to `/repairs/retired`, without `where` all. Dates take `"upcoming"` or `"past"`. `home: { table: "matches", title: "Next match", where: { kickoff: "upcoming" }, limit: 1 }`: big there.
- Own layout: `page.tsx` beside it, default-export `() => { const { services } = useFeature("repairs"); return <FeaturePage><Rows of={services}>{row => <RowCard of={services} row={row} />}</Rows></FeaturePage>; }`, all from `@vitnode/core/feature`.
- Plugins for other sites: the same files in `plugins/<name>/`. `check` makes it a package and adds it here.

<!-- /single -->
<!-- web -->
## Check

```sh
{{VITNODE}} check # the whole site. After a change: check /repairs
```

It migrates, builds, runs `./start.sh`, opens pages and forms as guest, member and administrator on phone and desktop. Test members try sign-up, photos, search, roles, and each rule and button of your tables as the right and wrong person. "No problems" is the proof: look at `.vitnode/check/pages.png`, fix what you see and stop. No tests, scripts, browsers or restarts of your own.

Answer briefly: what is there, `./start.sh`, the address, the administrator's sign-in, and what you made up.
<!-- /web -->
