# Word filter and anti-spam

Status: implemented, except the spam service adapters; tests still to write in
a separate session.
Owner: core (`@vitnode/api` + `@vitnode/core`).

**Removed on 2026-12-15, before release:** the adapter interface,
`@vitnode/akismet`, `@vitnode/stopforumspam`, the AdminCP Spam screen with its
settings table, "Reject as spam" and reporting to a service. The trust
threshold is now a constant, `NEW_MEMBER_TRUST`. Everything below about them
describes the removed version; [spam-protection.md](spam-protection.md) has the
current state and what comes next.

## Implemented differently from this plan

- **The filter stage sits in the public write service.**
  `content/server/filters.ts` (`runContentFilters`) is called by
  `createContentPublicWriteService` before its transaction, for `create` and
  `update`, so every route and plugin that writes through the service is
  covered. It reads the `text`, `textarea` and `richText` fields of the write,
  and walks localized values per locale. Only an owner's write is moderated:
  a moderator editing someone else's post can still be refused, but is never
  turned into a submission.
- **Refusals keep the public-write contract.** A refused write answers
  `422 { code: "CONTENT_FILTERED", contentTypeId, issues }`, with the issue
  codes `filtered_word` (its `message` lists the words to remove),
  `new_member_link` and `spam` (no detail). Sign-up and profile edits answer
  `422 { error: "core.errors.content_filtered", field, words }`, and a spam
  verdict on a sign-up `422 { error: "core.errors.spam_sign_up" }` (sign-ups
  have no approval queue, so `onSpam` does not apply to them).
- **Forced approval through the existing queue.** Every public-write content
  type now registers `can_approve` (unscoped when its container has no
  policies) and the queue, review scope and notifications accept submissions
  without a container. A moderated create is stored as a draft with a
  submission; a moderated edit of a published record becomes a proposal; an
  edit of a draft that already waits refreshes the submission's reasons.
  Reasons are stored in `core_content_submissions.filterReasons`, the spam
  service's input in `spamCheck`. "My submissions" never shows the reasons.
- **Settings live in their own table and in the AdminCP.**
  `core_moderation_spam_settings` (one row) holds the trust threshold,
  `checkSignUps`, `checkContent`, `onSpam` and the service's last error. The
  API config only takes `spam.adapter`. The site settings are untouched.
- **Trust.** "Approved posts" counts published records the member owns across
  public-write content types. A trusted answer is cached for a day (it only
  ever stays true); an untrusted one is not cached, so the next post counts
  again.
- **Matcher details.** Look-alikes folded: `0 o`, `1 l`, `3 e`, `4 a`, `5 s`,
  `7 t`, `@ a`, `$ s`; accents are dropped too. At most two `*` per pattern.
  The compiled matcher is kept per process until the cached filter rows
  change. Each match increments the filter's `hits`.
- **Adapter interface.** `check(input, { signal })` gets an `AbortSignal` that
  fires at the 3-second limit. `report` runs in the `spam-report` queue task:
  on approve of a post the service flagged (`ham`), on **Reject as spam**, and
  on mark-as-spammer (the sign-up facts).
- **Spam screen counts** come from submissions with a `spam_suspected` reason
  in the last 30 days: caught, waiting, approved, rejected. Writes refused at
  save (`onSpam: "reject"`) are not counted.
- **Mark as spammer** answers `202 { sanctionId, hiddenCount, rejectedCount }`;
  `hiddenCount` is how many records were queued for the `spam-hide-content`
  task. It is offered in the ModCP member band (Warnings) and on every
  submission, not in the report screens. The audit entry is the existing
  `sanction.applied` with `spammer: true`.
- **Permissions and events.** The bypass is `moderator.content_filters.can_bypass`
  and administrators always bypass; the AdminCP screens use
  `admin.word_filters.*` and `admin.spam_settings.*`. Besides the three planned
  events there are `moderation.word_filter.created|updated|deleted` and
  `moderation.spam_settings.updated`; `filter.matched` also carries
  `newMemberLink`, and `spam.detected` the service name.
- **Not done yet:** revoking a spammer's suspension does not offer to unhide
  their posts (each can be unhidden one by one), the email and IP ban options
  (the bans PR), a CleanTalk adapter, and sending profile text to the spam
  service (`kind: "profile"` exists in the interface but nothing sends it).

## Today

- Captcha on sign-up and on routes with `withCaptcha: true`.
- Rate limits per category (`write`: 60/min).
- An approval queue (`content/approvals`) and reports.
- Nothing inspects **what** is written: no word list, no link rules for new
  members, no spam-check service, no one-click "this is a spammer".

## Goals

1. **Word filter**: admins keep a list of words/phrases; each match either
   replaces the text, sends the post to the approval queue, or rejects the save.
2. **New-member rules**: members below a trust threshold (posts, account age)
   cannot post links, or their posts with links go to approval.
3. **Spam service adapter**: an optional `spam.adapter` (Akismet,
   StopForumSpam, CleanTalk...) checks sign-ups and posts; the verdict routes
   them to approval or rejects them.
4. **Mark as spammer**: one moderator action that suspends the member, hides
   all their content, reports it to the spam service and (optionally) bans
   their email and IP (the ban list comes from the bans PR, built in parallel;
   until both are merged the ban options are not offered).
5. Moderator decisions (approve / reject as spam) are fed back to the adapter,
   so services that learn get better.

## Out of scope

- Writing our own ML classifier. The adapter is the extension point.
- Regex filters. Admin-entered regexes are a ReDoS risk on every save; the
  "whole word" and `*` wildcard modes cover the real cases.

## Where checks run: one filter stage

A new stage in the Content Engine write path, **before** the transaction
commits, for public writes (`content/server/delivery-writes.ts`, the public
write API) and comments/threads. AdminCP edits by staff skip it (permission
`moderator.content_filters.can_bypass`, granted to admins by default).

```ts
// content/server/filters.ts
export interface ContentFilterInput {
  actor: ContentActor;
  contentTypeId: string;
  /** Plain-text and rich-text fields of the write, per locale. */
  fields: ContentFieldMap;
  isNew: boolean;
}

export type ContentFilterOutcome =
  | { action: "allow"; fields: ContentFieldMap } // maybe with replacements applied
  | { action: "moderate"; fields: ContentFieldMap; reasons: FilterReason[] }
  | { action: "reject"; reasons: FilterReason[] };

export const runContentFilters = async (
  c: Context,
  input: ContentFilterInput,
): Promise<ContentFilterOutcome> => {
  // 1. word filter (sync, cached matcher)
  // 2. new-member link rules (sync)
  // 3. spam adapter (async, only if still "allow" or "moderate", with a 3 s timeout:
  //    on timeout or error the post is allowed - a down service must not stop the forum)
};
```

- `moderate` creates a submission in the existing approval queue with the
  reasons attached (`spam_suspected`, `filtered_word`, `new_member_link`), so
  moderators see **why** it is waiting. Content types without approvals
  enabled still use the queue for these (forced approval).
- `reject` answers `422 { error: "core.errors.content_filtered" }` with the
  matched words for word-filter rejects (the author can fix them) and no
  detail for spam rejects.
- Rich text: the matcher walks Tiptap JSON text nodes; `replace` edits text
  nodes in place so marks and links survive.

The same matcher also runs on **display names**, **headline** and other
profile text at sign-up and profile edit (block-only, no replace).

## Word filter

```ts
// database/content-filters.ts
export const FILTER_MATCH = ["word", "contains"] as const;
export const FILTER_ACTIONS = ["replace", "moderate", "reject"] as const;

export const core_moderation_word_filters = camelCase.table.withRLS(
  "core_moderation_word_filters",
  (t) => ({
    id: t.serial().primaryKey(),
    /** Lowercased, NFKC-normalized. `*` matches any letters: `spam*` hits "spammer". */
    pattern: t.varchar({ length: 200 }).notNull(),
    match: t
      .varchar({ enum: FILTER_MATCH, length: 16 })
      .$type<FilterMatch>()
      .notNull(),
    action: t
      .varchar({ enum: FILTER_ACTIONS, length: 16 })
      .$type<FilterAction>()
      .notNull(),
    /** For `replace`; default "****" (same length as the match). */
    replacement: t.varchar({ length: 200 }),
    /** Also applied to names and profile text. */
    applyToProfiles: t.boolean().notNull().default(true),
    enabled: t.boolean().notNull().default(true),
    hits: t.integer().notNull().default(0),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  (t) => [
    uniqueIndex("core_moderation_word_filters_pattern_idx").on(
      t.pattern,
      t.match,
    ),
  ],
);
```

Matching normalizes the text first (NFKC, lowercase, strip zero-width
characters, fold common look-alikes like `0→o`, `1→l`, `@→a`) so `fr33 m0ney`
hits `free money`. The compiled matcher is one cache entry, cleared on admin
save.

Example list and what happens:

| Pattern         | Match    | Action   | Member writes          | Result                                                 |
| --------------- | -------- | -------- | ---------------------- | ------------------------------------------------------ |
| `damn`          | word     | replace  | "damn, that was close" | Saved as "\*\*\*\*, that was close"                    |
| `casino*`       | word     | moderate | "best casinos online"  | Saved, waits in Approvals: \*Filtered word: casino\*\* |
| `buy followers` | contains | reject   | "BUY F0LLOWERS cheap"  | `422`, form shows "Remove: buy followers"              |

## New-member rules

On `core_roles` (next to `allowMentions` / `maxMentionsPerItem`):

```ts
/** Posts with links from members below the trust threshold: allow | moderate | reject. */
newMemberLinks: t.varchar({ length: 16 }).notNull().default("moderate"),
```

and site settings:

```ts
spam: {
  trust: { minApprovedPosts: 3, minAccountAgeHours: 24 },
  // a member is "trusted" when both are met; staff always are
}
```

"Approved posts" is counted from published records authored by the member
(cached per user, cleared on their next publish).

## Spam service adapter

Configured like email and search adapters:

```ts
// vitnode.api.config.ts
import { akismet } from "@vitnode/akismet";

export const vitNodeApiConfig = buildApiConfig({
  // ...
  spam: {
    adapter: akismet({
      apiKey: process.env.AKISMET_API_KEY!,
      site: "https://example.com",
    }),
    onSpam: "moderate", // or "reject"
    checkSignUps: true,
  },
});
```

```ts
// models/spam.ts
export interface SpamCheckInput {
  kind: "sign_up" | "content" | "profile";
  ip: string;
  userAgent?: string;
  email?: string;
  name?: string;
  /** Plain text (rich text flattened with content/rich-text/plain-text.ts). */
  text?: string;
  url?: string;
  locale?: string;
}

export interface SpamApiPlugin {
  name: string;
  check(
    input: SpamCheckInput,
  ): Promise<{ verdict: "ham" | "spam" | "unknown"; score?: number }>;
  /** Optional: feed a moderator's decision back. */
  report?(input: SpamCheckInput & { verdict: "ham" | "spam" }): Promise<void>;
}
```

First-party packages: `@vitnode/akismet` (content + sign-up, learns via
`report`) and `@vitnode/stopforumspam` (sign-up only: IP/email reputation,
free). The input is stored with the submission (`spamCheck` jsonb, IP
included) for 30 days so `report` can send the same data later; a cron
deletes it after.

Privacy: sending posts and IPs to a third party must be in the site's
privacy policy - the AdminCP screen says so when an adapter is set, and the
docs page shows example wording.

## Mark as spammer

ModCP action on a member (and in the report/approval screens), permission
`moderator.warnings.can_manage_sanctions`:

```ts
await fetcher({
  plugin: "@vitnode/core",
  method: "post",
  module: "moderation",
  path: "/members/{userId}/spammer",
  args: {
    params: { userId: "512" },
    body: {
      hideContent: true,
      banEmail: true,
      banIps: true,
      reportToService: true,
    },
  },
});
// 202 { sanctionId: 140, hiddenCount: 37 }  - hiding runs as a queue task
```

It creates an indefinite manual suspension (a `core_moderation_sanctions`
row with `source: "manual"`; the table already supports it), queues a task that
hides every record the member authored (existing content visibility, so it
is reversible), rejects their pending submissions as spam, and reports them.
Revoking the sanction offers to unhide.

## AdminCP and ModCP

- **AdminCP → Moderation → Word filter**: table (pattern, match, action,
  replacement, hits), Sheet editor, **Test text** box that shows what a sample
  would become.
- **AdminCP → Moderation → Spam**: adapter status (configured / last error),
  trust thresholds, sign-up checks on/off, counts of the last 30 days
  (caught, approved after, rejected).
- **Approvals queue**: reason chips, **Approve (not spam)** / **Reject as spam**
  (calls `report`), **Mark author as spammer**.

## Events

`moderation.filter.matched` (`{ action, contentTypeId, userId, filterIds }`),
`moderation.spam.detected` (`{ kind, userId?, verdict }`),
`moderation.spammer.marked` (`{ userId, sanctionId }`).

## Phases

1. Filter stage in the write path + word filter table, matcher, AdminCP screen.
2. New-member link rules (role column, trust threshold).
3. Spam adapter interface, `@vitnode/stopforumspam` for sign-ups, `@vitnode/akismet`.
4. Mark as spammer, feedback to adapter, retention cron.
5. Docs: `dev/moderation/word-filter.mdx`, `dev/moderation/spam.mdx`,
   adapter authoring page.

## Tests (separate session)

- Matcher: whole word vs contains, `*`, look-alike folding, zero-width
  characters, replacement keeps rich-text marks.
- Write path: staff bypass, `moderate` creates a submission with reasons,
  adapter timeout allows the post.
- `403` on mark-as-spammer without permission.
