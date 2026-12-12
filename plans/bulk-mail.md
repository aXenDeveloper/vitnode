# Bulk email and newsletter

Status: implemented. Owner: core (`@vitnode/api` + `@vitnode/core`).

## Implemented differently from this plan

- **Rate is an API config option**, `email.bulkMail.perMinute` (default 300,
  at most 10,000), not an AdminCP setting. Batches are up to 200 and spaced
  to stay under it; the queue's one-minute tick can make it slower.
- **The batch task carries its cursor** (`{ mailId, cursorUserId }`, dedupe
  key `bulk-mail:<mailId>:<cursor>`). A task whose cursor no longer matches
  the mail ends without sending, so a resume racing the batch in flight
  never starts a second chain. Cursor and counters move in one update after
  the batch; the first batch is queued in the transaction that switches the
  mail to `sending`.
- **Undo is a second token.** `POST /users/newsletter/unsubscribe` returns an
  `undoToken` (purpose `newsletter_resubscribe`, 7 days) and
  `POST /users/newsletter/resubscribe` takes it - nothing is stored.
- **The unsubscribe page posts from the browser**, never in the loader, so
  link scanners that fetch the page do not unsubscribe anyone. The one-click
  path is exempt from the CSRF origin check (the signed token authorizes it;
  no cookie is read).
- **The notice reason is never shown to members**; it goes to the audit log
  with every create, edit, schedule and send. A notice's footer says, in a
  fixed sentence, that it concerns the member's account.
- **Extra routes**: `GET /admin/bulk-mail/{id}`, `DELETE /admin/bulk-mail/{id}`
  (drafts only), `POST /admin/bulk-mail/preview` (renders unsaved content
  with the real template, addressed to the admin), and
  `PUT /users/me/newsletter`. The list and failures are page-based (25 and
  50 per page).
- **Extra events**: `bulk_mail.created`, `bulk_mail.updated`,
  `bulk_mail.deleted` and `bulk_mail.cancelled`, next to `started` and
  `completed` (`started` carries `totalRecipients`).
- **Consent** (`newsletterConsentAt`) is recorded on member opt-ins only:
  sign-up, Settings -> Notifications and Undo. An admin ticking the box in
  the user editor is not consent and leaves it alone. It is part of the
  personal data export.
- **Member side**: there was no newsletter switch in member settings, so a
  **Newsletter** card was added to Settings -> Notifications.
- **Test send** is delivered during the request (not queued), so a provider
  error shows at once; the subject gets `[Test] `.
- **`lastSeenBefore`** also matches members never seen. A member reads the
  mail - template strings included - in their language when the mail has a
  subject in it, else the default language, else the first one written.
- Site paths in the message (`/topic/1`, uploaded images) are made absolute
  against `VITNODE_WEB_URL`, since an inbox has no site to resolve them on.

## Today

- `core_users.newsletter` (boolean, default `false`) exists, is editable in
  the AdminCP user screen and member settings - but nothing sends to it.
- `EmailModel.send` renders React Email in the recipient's language;
  `send-email` queue task delivers through the adapter.
- `user.deleted` carries the old email "for cleaning up a newsletter
  provider", so external sync was anticipated.

## Goals

1. Admins write a message (rich text, per language), choose an audience,
   preview, send a test to themselves, then send now or schedule.
2. Two kinds:
   - **Newsletter** - only members who opted in (`newsletter = true`).
   - **Account notice** - all matching members regardless of opt-in, for
     things they must know (terms change, security incident). Needs a
     separate permission and a required reason; still has no marketing
     content by policy.
3. One-click unsubscribe that works from Gmail/Outlook's button (RFC 8058)
   and from a link, without signing in.
4. Sends in batches at a rate the provider accepts; survives restarts; can
   be paused and cancelled; shows progress and failures.

## Out of scope

- Open/click tracking (tracking pixels and rewritten links; privacy cost,
  little value for a community).
- A/B tests, drip campaigns, automations.
- Syncing to Mailchimp/Brevo - doable with [outgoing webhooks](outgoing-webhooks.md)
  on `user.updated` (`newsletter` changes) and `user.deleted`.

## Data model

```ts
// lib/bulk-mail/const.ts
export const BULK_MAIL_KINDS = ["newsletter", "notice"] as const;
export const BULK_MAIL_STATUSES = [
  "draft",
  "scheduled",
  "sending",
  "paused",
  "sent",
  "cancelled",
] as const;

// database/bulk-mail.ts
export const core_bulk_mails = camelCase.table.withRLS(
  "core_bulk_mails",
  (t) => ({
    id: t.serial().primaryKey(),
    kind: t
      .varchar({ enum: BULK_MAIL_KINDS, length: 16 })
      .$type<BulkMailKind>()
      .notNull(),
    /** Per language; a member's language falls back to the default language. */
    subject: t
      .jsonb()
      .$type<{ languageCode: string; value: string }[]>()
      .notNull(),
    body: t
      .jsonb()
      .$type<{ languageCode: string; value: RichTextDocument }[]>()
      .notNull(),
    audience: t.jsonb().$type<BulkMailAudience>().notNull(),
    /** Required for `notice`; shown in the audit log. */
    noticeReason: t.text(),
    status: t
      .varchar({ enum: BULK_MAIL_STATUSES, length: 16 })
      .$type<BulkMailStatus>()
      .notNull(),
    scheduledAt: t.timestamp(),
    /** Keyset cursor: last user id handed to the queue. Resume = continue after it. */
    cursorUserId: t.integer().notNull().default(0),
    /** Recipient count frozen when sending starts. */
    totalRecipients: t.integer(),
    sentCount: t.integer().notNull().default(0),
    failedCount: t.integer().notNull().default(0),
    createdById: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    startedAt: t.timestamp(),
    completedAt: t.timestamp(),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
);

/** Only failures are stored - a million-member send does not write a million rows. */
export const core_bulk_mail_failures = camelCase.table.withRLS(
  "core_bulk_mail_failures",
  (t) => ({
    mailId: t
      .integer()
      .notNull()
      .references(() => core_bulk_mails.id, { onDelete: "cascade" }),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    error: t.varchar({ length: 255 }).notNull(),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  (t) => [primaryKey({ columns: [t.mailId, t.userId] })],
);
```

Audience filter (all optional, combined with AND):

```ts
export interface BulkMailAudience {
  roleIds?: number[]; // primary or secondary role
  languages?: string[];
  joinedAfter?: string; // ISO date
  joinedBefore?: string;
  lastSeenAfter?: string; // "active in the last 90 days"
  lastSeenBefore?: string; // win-back mail
  emailVerifiedOnly?: boolean; // default true
}
```

Always excluded: unverified emails (unless turned off), suspended members,
accounts pending deletion, and for `newsletter` members with
`newsletter = false`. `core_users` gets `newsletterConsentAt` (timestamp of
the last opt-in, for GDPR records).

## Sending

- **Start** (now or by the cron at `scheduledAt`): freeze
  `totalRecipients` with a `COUNT(*)`, set `sending`, dispatch the first
  `bulk-mail-batch` task.
- **Batch task**: select the next 200 recipients `WHERE id > cursorUserId
ORDER BY id`, render and send each through `EmailModel` (so language and
  template are the same as every other core email), update `cursorUserId`
  and counters, then dispatch the next batch with
  `availableAt = now + batchInterval`. Rate setting
  (`bulkMail.perMinute`, default 300) sets the interval.
- Each email's idempotency key is `bulk:<mailId>:<userId>`, passed to the
  adapter; a crashed batch re-runs safely.
- **Pause** stops after the current batch; **Resume** continues at the cursor;
  **Cancel** is final.

Personalization: only fixed placeholders, replaced as plain text after
rendering - never a template language:

| Placeholder        | Value                                                                       |
| ------------------ | --------------------------------------------------------------------------- |
| `{name}`           | display name                                                                |
| `{nameCode}`       | `@handle`                                                                   |
| `{siteName}`       | site name in their language                                                 |
| `{unsubscribeUrl}` | one-click link (also added automatically in the footer of every newsletter) |

## Unsubscribe

```ts
const token = await signToken(c, { purpose: "newsletter_unsubscribe", sub: user.id });
const url = `${siteUrl}/newsletter/unsubscribe?token=${token}`;

headers: {
  "List-Unsubscribe": `<${apiUrl}/api/@vitnode/core/users/newsletter/unsubscribe?token=${token}>`,
  "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
}
```

- `POST /users/newsletter/unsubscribe` with `token` - no session, no captcha
  (mail providers call it), sets `newsletter = false`, emits `user.updated`.
- `/newsletter/unsubscribe` page: "You won't get newsletters from {site}
  anymore" with an **Undo** button (re-subscribe with the same token within
  7 days).
- Notices carry no unsubscribe link (they are not marketing) but say why the
  member is receiving them.

This needs the two building blocks below.

## Building blocks

### Signed tokens - `lib/crypto/signed-token.ts`

Stateless HMAC-SHA256 tokens for links that work without signing in, keyed by
a server secret from `core_secrets`:

```ts
const token = await signToken(c, {
  purpose: "newsletter_unsubscribe",
  sub: user.id,
});
const result = await verifyToken(c, token, {
  purpose: "newsletter_unsubscribe",
});
// => { sub: 42 } | null   (timing-safe compare, optional expiry)
```

### Email headers

`sendEmailPayloadSchema` (`modules/queue/tasks/send-email.task.ts`),
`EmailModel` and `EmailApiPlugin.sendEmail` get an optional
`headers: Record<string, string>`, so bulk mail can send `List-Unsubscribe`.
`@vitnode/nodemailer` and `@vitnode/resend` pass it through; an adapter that
ignores it still works.

## API

Admin module:

| Method | Path                                                  | Permission                                                                    |
| ------ | ----------------------------------------------------- | ----------------------------------------------------------------------------- |
| GET    | `/admin/bulk-mail`                                    | `admin.bulk_mail.can_view`                                                    |
| POST   | `/admin/bulk-mail`                                    | `can_create` (draft)                                                          |
| PATCH  | `/admin/bulk-mail/{id}`                               | `can_create` (draft/scheduled only)                                           |
| POST   | `/admin/bulk-mail/audience-count`                     | `can_view` - live count for the audience form                                 |
| POST   | `/admin/bulk-mail/{id}/test`                          | `can_create` - sends to the admin's own address                               |
| POST   | `/admin/bulk-mail/{id}/send`                          | `can_send` (newsletter) / `can_send_notice` (notice); body `{ scheduledAt? }` |
| POST   | `/admin/bulk-mail/{id}/pause` · `/resume` · `/cancel` | `can_send`                                                                    |
| GET    | `/admin/bulk-mail/{id}/failures`                      | `can_view`                                                                    |

```ts
await fetcher({
  plugin: "@vitnode/core",
  method: "post",
  module: "admin/bulk-mail",
  path: "/{id}/send",
  args: {
    params: { id: 12 },
    body: { scheduledAt: "2026-12-15T09:00:00.000Z" },
  },
});
// 200 { status: "scheduled", totalRecipients: null }
```

Events: `bulk_mail.started`, `bulk_mail.completed` (`{ mailId, kind, sentCount, failedCount }`).
All sends and the notice reason go to the audit log.

## UI

**AdminCP → Users → Bulk mail**:

- List: subject, kind badge, status with progress bar (`sentCount /
totalRecipients`), scheduled/sent date.
- Editor **page** (full editor): kind, subject and body per language (the
  existing language tabs + Tiptap), audience panel with a live "1,284
  members will receive this" count, placeholders help, preview pane
  rendering the real email template in a chosen language.
- Actions: **Send test to me** (`MailIcon`), **Schedule** (`CalendarClockIcon`),
  **Send now** (`SendIcon`, ConfirmAction showing the count again).
- Sending view: progress, **Pause** / **Cancel**, failures table.

Member side: the newsletter switch in Settings → Notifications explains what
it means, and sign-up keeps its opt-in checkbox (unchecked by default).

## Phases

1. Email headers, signed tokens, unsubscribe route and page, consent timestamp.
2. Table, editor, audience count, test send.
3. Batch sending, rate setting, pause/resume/cancel, scheduling cron.
4. Notices with permission and reason; failures view; docs `dev/email/bulk-mail.mdx`.

## Tests (separate session)

- Audience query: opt-in, verified, suspended and pending-deletion exclusions.
- Batch resume after a crash sends nobody twice (idempotency key + cursor).
- Unsubscribe token: wrong purpose rejected, works without a session.
- `403` for notice without `can_send_notice`.
