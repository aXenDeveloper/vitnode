# Ignoring and blocking members

Status: implemented (phases 1, 2 and 4); phase 3 (follow integration) waits
for member follows. Route tests are in `blocks.test.ts`; the
`filterRecipientsForActor` tests below are still to write.
Owner: core (`@vitnode/api` + `@vitnode/core`).
Member follows are built in a parallel PR; whichever of the two merges
second wires the follow rules below.

## Implemented differently from this plan

- **Filtering happens at fan-out, not in `publish`.** `filterRecipients` in
  `models/notifications/fanout.ts` drops members who ignore or block the
  event's actor for every batch. Every recipient, explicit or from content
  follows, passes through it, and a block saved after publishing still
  applies to batches not yet delivered. Staff actors and `mandatory` types
  pass.
- **Routes are a nested `blocks` module**, like `users/passkeys` and
  `users/files`: `fetcher({ module: "users/blocks", path: "/{userId}" })`.
  The URLs are the planned `/users/blocks/...`.
- **Error bodies carry short codes** (`cannot_block_self`,
  `cannot_block_staff`, `not_found`, `limit_reached`) like the reactions
  routes; the browser maps them to `core.profile.blocks.errors.*`.
- **No `viewer.ignored` in the profile response.** The profile query is keyed
  by name only and cached for everyone, so a viewer field would leak between
  members. `GET /users/blocks/ids` returns `{ ignored, blocked }` (`blocked` a
  subset) and the menu reads its label from that browser-only query.
- **The cache holds only the member's own list** (`users.blocks`:
  `ignored`/`blocked`). "Blocked by" is not cached: the `@` popup excludes
  those members with a `NOT EXISTS` subquery, and notification filtering
  runs one `IN` query per batch. A change clears only the acting member's
  entry.
- **Mentions stay in the stored text.** Rewriting the author's document per
  reader isn't possible, and rendering a blocked mention as plain text for
  the blocked author would need their "blocked by" list in the browser,
  which tells them who blocked them. A member who ignores or blocks the
  author gets no notification and doesn't count towards the role's cap
  (`notified: false` in `mention.created`); a member who blocks the person
  typing is left out of the `@` suggestions.
- **No menu on the user preview card.** The hover card closes when the
  pointer leaves it, which would unmount the dropdown and its dialog. The
  menu sits on the profile page, one click away through **View profile**.
- **`IgnoredContent` is wired into the shared comments section**
  (`ContentComments`, both the card and the composed layout), which covers
  forum, blog and newsroom comments without plugin changes. Each collapsed
  comment opens with **Show**; there is no hide again.
- **Events live in `events/user-blocks.ts`** (`userBlockEventDefinitions`).
  There are no outgoing webhooks in core yet, so "not exposed by default" has
  nothing to configure.

## Goals

Two levels, one table, chosen per member:

| Level      | What the member who acts gets                                                                                                                              |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ignore** | Their posts and comments are collapsed for me; I get no notifications they cause (mentions, replies, reactions, follows). They notice nothing.             |
| **Block**  | Everything in Ignore, and they **cannot** mention me (no notification, no link pop-up), follow me, or (later) message me. Existing follows between us end. |

Rules:

- **Staff cannot be ignored or blocked** (moderators must be able to reach a
  member; IPS and Discourse do the same). Mandatory notifications (warnings,
  suspensions, 2FA changes) are always delivered.
- Blocking is private. The blocked member is never told; a blocked mention
  renders as plain text for them, and a follow attempt answers the same as an
  account that does not accept followers.
- Content stays public. Ignore is a reading preference, not moderation: if
  someone breaks the rules, the member reports them.

## Out of scope

- Hiding my own content from a member I block (the site is public; a guest
  view shows it anyway).
- Blocking guests or IPs (that is [bans.md](bans.md)).

## Data model

```ts
// database/user-blocks.ts
export const USER_BLOCK_LEVELS = ["ignore", "block"] as const;

export const core_user_blocks = camelCase.table.withRLS(
  "core_user_blocks",
  (t) => ({
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    blockedUserId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    level: t
      .varchar({ enum: USER_BLOCK_LEVELS, length: 8 })
      .$type<UserBlockLevel>()
      .notNull(),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  (t) => [
    primaryKey({ columns: [t.userId, t.blockedUserId] }),
    index("core_user_blocks_blocked_idx").on(t.blockedUserId, t.level),
  ],
);
```

Limit: 1,000 rows per member (enough for any real use; bounds the cached set).

## Server enforcement

One cached lookup, both directions, cleared on every change by either side:

```ts
// lib/user-blocks.ts
export const userBlocksCache = defineCacheEntry({
  name: "users.blocks",
  version: 1,
  key: (userId: number) => [userId],
  schema: z.object({
    ignored: z.array(z.number().int()), // I ignore or block them
    blockedBy: z.array(z.number().int()), // they block me (level "block" only)
  }),
  ttlSeconds: 300,
});

/** Recipients minus those who ignore or block `actorId`. Staff actors pass through. */
export const filterRecipientsForActor = async (
  c: Context,
  { actorId, recipients }: { actorId: number; recipients: readonly number[] },
): Promise<number[]> => {
  /* one IN query on core_user_blocks.blockedUserId = actorId */
};
```

Where it plugs in:

| Place                                         | Change                                                                                                                                                                               |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `models/notifications/publish.ts`             | When `actorId` is set and the type is not `mandatory`, drop recipients that ignore/block the actor. One place covers mentions, replies, reactions, follows and every plugin's types. |
| Mentions (`lib/mentions`, editor suggestions) | A member who blocks me is not suggested and gets no notification; the mention is stored as plain text.                                                                               |
| Member follows (parallel PR)                  | `POST /users/{id}/follow` answers `403 core.errors.follow_unavailable` when blocked; blocking deletes follows in both directions.                                                    |
| Content follows                               | Unchanged: following a topic still works, notifications caused by the blocked member are dropped by `publish`.                                                                       |
| User preview card / profile                   | `viewer.ignored: "ignore" \| "block" \| null` in the profile response, for the menu label.                                                                                           |

Content lists stay unfiltered on the server (filtering every query of every
plugin is costly and breaks pagination counts). The client collapses instead.

## API

`users` module, signed-in member:

| Method | Path               | Body                                                                                                                        |
| ------ | ------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/blocks`          | `?cursor` - my list with name, avatar, level, date                                                                          |
| GET    | `/blocks/ids`      | `{ ignored: number[] }` - for the client collapse, cached by TanStack Query `staleTime: "static"` and invalidated on change |
| PUT    | `/blocks/{userId}` | `{ level: "ignore" \| "block" }`                                                                                            |
| DELETE | `/blocks/{userId}` | -                                                                                                                           |

```ts
await fetcher({
  plugin: "@vitnode/core",
  method: "put",
  module: "users",
  path: "/blocks/{userId}",
  args: { params: { userId: "87" }, body: { level: "block" } },
});
// 200 { level: "block" }
// 403 { error: "core.errors.cannot_block_staff" }
// 400 { error: "core.errors.cannot_block_self" }
```

## Events

`user.blocked` / `user.unblocked` (`{ userId, blockedUserId, level }`).
Not exposed to outgoing webhooks by default (personal relationship data).

## UI

- **User menu** on profile and the preview card: **Ignore** (`EyeOffIcon`) and
  **Block** (`BanIcon`) items, or **Stop ignoring** / **Unblock**. A small
  Dialog explains the difference, radio for the level, confirm.
- **Collapsed content**: a `<IgnoredContent authorId>` wrapper from
  `@vitnode/core` that plugins put around a post/comment body. It renders one
  line - "Content from a member you ignore. **Show**" - at the same height
  as a one-line post would, so nothing jumps when the ids load (render the
  collapse only after `/blocks/ids` resolved; before that, render normally,
  since the list is usually empty). Forum and blog comments adopt it.
- **Settings → Privacy → Ignored and blocked members**: list with the level
  select and **Remove**.

Example plugin usage:

```tsx
import { IgnoredContent } from "@vitnode/core/components/ignored-content";

<IgnoredContent authorId={comment.author.id}>
  <RichText value={comment.content} />
</IgnoredContent>;
```

## Phases

1. Table, routes, cache, `publish` filtering, settings list.
2. Mentions, preview card/profile menu, `IgnoredContent` in forum and blog.
3. Follow integration (lands with member follows).
4. Docs: `dev/working-with-users/blocks.mdx`.

## Tests (separate session)

- `filterRecipientsForActor`: ignore and block drop, staff actor passes,
  mandatory type delivered.
- Routes: cannot block staff/self, 1,000 cap, blocking removes follows both ways.
