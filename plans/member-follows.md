# Following members

Status: implemented (phases 1-4); tests still to write in a separate session.
Owner: core (`@vitnode/api` + `@vitnode/core`).
Ignoring/blocking members is built in a parallel PR; once both are merged,
follows respect blocks (see "Blocks" below).

## Implemented differently from this plan

- **A notification preset, not a content type flag.** There is no
  `authorFollowers: { onPublish: true }` on `defineContentType` and no single
  `core.member_published` type. A plugin adds an `authorPublication` rule to
  `buildContentNotifications`, like `containerPublication`, and gets its own
  type (`forum.member_topic`, `blog.member_article`) in the `follows`
  category. The existing content-notification worker does the fan-out: the
  first-publication intent stores a `firstPublicationFollowers` page intent
  per rule, each page reads 1000 followers by id and publishes one event, so
  there is no separate `users-follow-fanout` task. "Once per record" comes
  from the first-publication trigger; the per-page idempotency key is
  `first-publication:<type>:<id>:author-followed:<authorId>:<cursor>`.
- **Per-follow delivery through the follow context.** The rule's type has a
  `follow` hook naming `MEMBER_FOLLOW_CONTEXT_TYPE` (`core.member`) and the
  author id; `loadActiveFollows` reads `core_user_follows` for it, so fan-out,
  digests and every email apply the follow's own `inApp`/`email`.
- **Several authors.** `authorField` may be to-many (the blog's `authorId`,
  read from its junction table). Each author's followers are walked in turn;
  a follower of an earlier author is skipped, so everyone hears once.
- **Author + container dedupe** is by exclusion, not a shared idempotency key
  (keys are per event, not per recipient): a member whose follow of the
  record's container notifies (in-app or email) is left out of the author
  pages when the content type also has a `containerPublication` rule.
- **API shapes follow the record follow.** `PUT /users/{userId}/follow`
  takes `{ delivery?, anonymous? }` and every follow route answers the
  `ContentFollowState` / `ContentFollowers` shapes, so `ContentFollowButton`
  and its followers dialog are reused (`MemberFollowButton` passes the
  member routes and `messages: "core.follow.member"`). Refusals are error
  codes the UI maps to its texts: `follow_unavailable` (self, or the member
  turned followers off), `follow_limit`, `follows_hidden`, `not_found`.
- **"My follows" is `GET /users/me/follows`**, and the privacy switches are
  `GET`/`PUT /users/me/follow-settings`, not a `/follows/members` module.
- **The profile is not per viewer.** `GET /users/profile/{nameCode}` stays
  public and cacheable: it gains `followersCount`, `followingCount`,
  `allowFollowers` and `showFollows`, while the viewer's state comes from
  `GET /users/{userId}/follow`.
- **Lists are dialogs, not profile tabs.** The profile has no tabs; the
  follower and following counts on its meta line open the same virtualized
  dialog record follows use. Rows have no Follow button of their own.
- **Anonymous follows stay anonymous to the member followed too:** they are
  not listed to them and send no "new follower" notification.
- **Turning off "Allow others to follow me"** blocks new follows and keeps
  existing ones; the follower can still change or end theirs.
- **Preview card** shows the icon-only bell next to **View profile**, not the
  full split control (the card has room for one row of actions).
- **Blog links** go to a new `/blog/articles/:id` redirect, because an
  article's friendly URL is localized and the worker reads the base row; the
  text has no `{title}` for the same reason.

## Today

Members follow **content** (a topic, an article, a container) through
`core_content_follows`, with per-follow delivery (`inApp`, `email` mode) and
"unfollow keeps the row" semantics. Nothing lets a member follow a **person**.

## Goals

1. Follow a member from their profile or preview card; hear when they publish
   something new (a forum topic, a blog article), in the app and optionally by
   email (immediate, daily or weekly digest - the existing modes).
2. The followed member gets a "new follower" notification (default in-app
   only) and can see followers on their profile.
3. Members control it: "Allow others to follow me" and "Show who follows me /
   whom I follow", in Settings → Privacy.
4. Plugins choose which content types count as "published something":
   comments and replies do not, by default (too noisy).

## Out of scope

- A personal activity feed ("everything from people I follow"). Possible
  later on top of the same table; the profile timeline route already exists.
- Mutual "friends" and follow requests for private profiles.

## Data model

Copies `core_content_follows`, so preferences behave the same:

```ts
// database/user-follows.ts
export const core_user_follows = camelCase.table.withRLS(
  "core_user_follows",
  (t) => ({
    followerId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    followingId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    inApp: t.boolean().notNull(),
    email: t
      .varchar({ enum: NOTIFICATION_EMAIL_MODES, length: 20 })
      .$type<NotificationEmailMode>()
      .notNull(),
    /** Hidden from public follower lists; still counted. */
    anonymous: t.boolean().notNull().default(false),
    followedAt: t.timestamp().notNull().defaultNow(),
    unfollowedAt: t.timestamp(),
    updatedAt: t.timestamp().notNull().defaultNow(),
  }),
  (t) => [
    primaryKey({ columns: [t.followerId, t.followingId] }),
    index("core_user_follows_following_active_idx")
      .on(t.followingId, t.followerId)
      .where(sql`"unfollowedAt" IS NULL`),
  ],
);
```

`core_users` gets `allowFollowers` (default `true`) and `showFollows`
(default `true`), plus denormalized `followersCount` / `followingCount`
updated in the same transaction as the follow (profile pages read them on
every view).

Caps: a member follows at most 5,000 members (role setting
`maxFollowing`, `null` = unlimited) - this bounds the fan-out cost of one
popular author.

## Content Engine opt-in

A content type declares that its new records notify the author's followers:

```ts
// plugins/forum/src/content/topic.ts
export const topic = defineContentType({
  // ...existing definition
  follow: true, // unchanged: members follow the topic itself
  /** New: notify the author's followers when a record is first published. */
  authorFollowers: { onPublish: true },
});
```

The notification is a **commit effect** (runs after the publishing
transaction, like search indexing): "first published" means the first time
the record becomes public - a scheduled article notifies at its publish
time, an approved submission when it is approved, a hidden record never.

## Delivery

```ts
// lib/notifications/core-types.ts
export const memberPublishedNotification = buildNotificationType({
  id: "core.member_published",
  icon: "user-pen",
  version: 1,
  schema: z.object({
    authorId: z.number().int(),
    contentTypeId: z.string(),
    itemId: z.string(),
    title: z.string().max(300),
    url: z.string(),
  }),
  category: "follows",
  label: "core.notifications.types.member_published.label",
  description: "core.notifications.types.member_published.description",
  defaults: { email: "none", inApp: true },
  email: true,
  present: ({ data, t, actor }) => ({
    title: t("core.notifications.types.member_published.title", {
      name: actor?.name ?? "",
      title: data.title,
    }),
    target: data.url,
  }),
});
```

- Fan-out in a queue task (`users-follow-fanout`) that pages followers by id,
  1,000 per run, and calls `publish({ recipients, actorId: authorId, ... })`.
  `publish` applies each follow's own delivery through the per-recipient
  channel map.
- Idempotency key `member_published:<contentTypeId>:<itemId>`: publishing,
  unpublishing and republishing never notifies twice.
- The type's `access` re-checks that the recipient can still read the record
  (a record moved to a restricted category stops notifying).
- A member following both the author and the container gets **one**
  notification: the content-follow and member-follow fan-outs share the
  idempotency key per recipient.

New follower:

```ts
export const newFollowerNotification = buildNotificationType({
  id: "core.new_follower",
  icon: "user-plus",
  version: 1,
  schema: z.object({ followerId: z.number().int() }),
  category: "follows",
  defaults: { email: "none", inApp: true },
  grouping: {
    /* "Anna and 4 others followed you" within 24 h */
  },
  // ...
});
```

## API

`users` module:

| Method | Path                        | Notes                                                                                                               |
| ------ | --------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| PUT    | `/users/{userId}/follow`    | body `{ inApp?, email?, anonymous? }`; creates or updates; `write` rate limit                                       |
| DELETE | `/users/{userId}/follow`    | sets `unfollowedAt`                                                                                                 |
| GET    | `/users/{userId}/followers` | cursor list; hidden when `showFollows` is off (owner and staff still see it); anonymous follows counted, not listed |
| GET    | `/users/{userId}/following` | same rules                                                                                                          |
| GET    | `/follows/members`          | my follows with delivery settings (Settings → Notifications → Following)                                            |

```ts
await fetcher({
  plugin: "@vitnode/core",
  method: "put",
  module: "users",
  path: "/users/{userId}/follow",
  args: { params: { userId: "87" }, body: { email: "daily" } },
});
// 200 { following: true, followersCount: 1204, delivery: { inApp: true, email: "daily" } }
// 403 { error: "core.errors.follow_unavailable" }  - blocked, allowFollowers off, or self
```

Profile response gains `followersCount`, `followingCount` and
`viewer: { following: boolean, delivery }`.

## Blocks

Ignoring/blocking members lands in a parallel PR. Once both are merged:
`PUT /users/{userId}/follow` answers `403 core.errors.follow_unavailable`
when either member blocks the other, blocking ends follows in both
directions, and `publish` drops recipients who ignore the author. The
second PR to merge wires this.

## Events

`user.followed` / `user.unfollowed` (`{ followerId, followingId }`).

## UI

- **Profile header and preview card**: the same split control the content
  follow uses (plans/content-follows.md "Popover+"): `[Follow][1,204][v]`,
  the chevron opening delivery options (in app, email: off / immediately /
  daily / weekly, follow anonymously). Primary colour while following.
  The button reserves the width of its longest label ("Following") so the
  header does not shift on toggle.
- **Profile tabs**: "Followers" and "Following" lists (avatar, name,
  headline, their own Follow button).
- **Settings → Privacy**: "Allow others to follow me", "Show my followers and
  the members I follow".
- **Settings → Notifications → Following → Members**: list with per-member
  delivery and **Unfollow**.

## Phases

1. Table, routes, counters, follow button, new-follower notification.
2. Content opt-in + fan-out task + `core.member_published`; forum topics and
   blog articles opt in.
3. Lists, privacy settings, settings screen.
4. Docs: `content-engine/member-follows.mdx`, events page.

## Not done yet

- Block checks (the parallel ignore/block PR): `403 follow_unavailable` when
  either member blocks the other, blocking ends follows both ways, and
  `publish` drops recipients who ignore the author.
- Regression tests (below).

## Tests (separate session)

- Publish once: scheduled, approved, republished records notify exactly once.
- Blocked/ignored recipients dropped; `allowFollowers: false` rejects follow.
- Counters stay correct on follow, unfollow, refollow, account deletion.
