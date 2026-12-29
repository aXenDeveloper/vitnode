# Manual bans, IP bans and email bans

Status: implemented. Owner: core (`@vitnode/api` + `@vitnode/core`).

## Implemented differently from this plan

- **Events**: a manual suspension emits the existing
  `moderation.sanction.applied` (with `source: "manual"`, `thresholdId` and
  `warningId` `null`) instead of a new `moderation.sanction.created`; lifting
  one already emits `moderation.sanction.revoked`. `moderation.ban.created`
  also carries `sanctionId`.
- **Notification**: the existing `core.account_suspended` type (same
  `/settings/standing` target) gained an optional `message`, instead of a new
  `core.suspended` type, so threshold and manual suspensions notify alike.
- **Error body** of a ban hit is `403 { error: "banned" }`, like the other
  error codes (`site_offline`, `email_not_verified`); the UI translates it.
- **Paths** use `{id}` like the neighbouring member routes:
  `POST /moderation/members/{id}/suspensions`, `GET /moderation/members/{id}/ips`.
  The standing route answers `permissions.suspend`.
- **Sign-in check** sits in `SessionModel.createSessionByUserId`, the one place
  every member session starts (password, passkey, SSO, linking, deletion
  cancel). The future `completeSignIn` helper inherits it without edits.
  Email-domain bans with `scope: "all"` block sign-in too, not only email and IP.
- **Writes**: `buildRoute` adds `banWriteGuard` to every route without
  `adminStaffPermission`; routes opt out with `allowWhenBanned` (sign-out does).
  A ban list that fails to load lets requests through, like the offline guard.
- **Staff exemption** from IP bans covers an AdminCP session or admin
  permissions (checked only after an IP rule matched). Email bans still apply.
- **IPv6 prefix** is a constant (`IPV6_DEFAULT_BAN_PREFIX = 64`) applied when a
  bare IPv6 address is banned, not a configuration option. IPv4-mapped IPv6
  visitors are matched as IPv4.
- **Moderators ban only the member's known IPs** (from sessions and the
  registration IP); any other range is an admin action on the ban list.
- **Email change**: members have no email-change route (`update-me` does not
  touch the email), so there is no `email_change` stage. The admin "create
  user" warning is not implemented; the user screen banner covers matches.
- **Admin list**: search by value, sort by date, hits or expiry, bulk delete by
  calling `DELETE /admin/bans/{id}` per selected row.

## Today

- Suspensions exist only as a **side effect of warning points**:
  `core_moderation_sanctions` rows with `source: "threshold"`.
- `SANCTION_SOURCES` already includes `"manual"` and there is a
  `POST /moderation/sanctions/{id}/revoke` route, but **no route creates a
  manual sanction**.
- A suspended session gets `c.get("user") === null` and
  `c.get("suspension")` set, so every route treats the member as a guest and
  the account status page explains why. This is the right enforcement and it
  stays.
- There is no way to stop an IP range or an email address/domain from signing
  up, signing in or posting.

## Goals

1. A moderator suspends a member directly (temporary or indefinite), with a
   message the member reads and a staff-only note. No warning required.
2. An admin bans **IP addresses / CIDR ranges**, **email addresses** and
   **email domains**, each with an optional expiry and a reason.
3. One action in ModCP: **Suspend and ban** - suspends the member and, in the
   same transaction, adds their email and chosen IPs to the ban list.

## Out of scope

- Country / ASN blocking (belongs at the CDN or WAF).
- "Shadow bans". Visible, explainable sanctions only.
- Retroactive scans ("suspend everyone who ever used this IP"): the dialog
  lists matching accounts, a moderator decides.

## Data model

Manual suspensions reuse `core_moderation_sanctions` unchanged except for two
columns:

```ts
// database/warnings.ts - core_moderation_sanctions, new columns
/** What the member reads on the account status page, one value per language. */
message: t.jsonb().$type<WarningMessage>(),
/** Staff-only, never sent to the member. */
staffNote: t.jsonb().$type<RichTextDocument>(),
```

New table for the ban list:

```ts
// database/bans.ts
export const BAN_KINDS = ["ip", "email", "email_domain"] as const;
export const BAN_SCOPES = ["registration", "all"] as const;

export const core_moderation_bans = camelCase.table.withRLS(
  "core_moderation_bans",
  (t) => ({
    id: t.serial().primaryKey(),
    kind: t.varchar({ enum: BAN_KINDS, length: 16 }).$type<BanKind>().notNull(),
    /**
     * `ip`: CIDR text (`203.0.113.7/32`, `2001:db8::/64`), normalized.
     * `email`: `canonicalizeEmail()` output. `email_domain`: lowercase, no `@`.
     */
    value: t.varchar({ length: 320 }).notNull(),
    /** `registration` blocks sign-up only; `all` also blocks sign-in and writes. */
    scope: t
      .varchar({ enum: BAN_SCOPES, length: 16 })
      .$type<BanScope>()
      .notNull(),
    reason: t.text(),
    /** The sanction this ban was created with ("Suspend and ban"), if any. */
    sanctionId: t.integer().references(() => core_moderation_sanctions.id, {
      onDelete: "set null",
    }),
    hits: t.integer().notNull().default(0),
    lastHitAt: t.timestamp(),
    expiresAt: t.timestamp(),
    createdById: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  (t) => [
    uniqueIndex("core_moderation_bans_kind_value_idx").on(t.kind, t.value),
  ],
);
```

`value` stays text rather than Postgres `cidr`: the active list is small
(hundreds, rarely thousands) and is matched in memory, so the database never
needs range operators, and the same code runs against every supported driver.

## Enforcement

One cached matcher, rebuilt when the list changes:

```ts
// lib/moderation/bans.ts
const bansCache = defineCacheEntry({
  name: "moderation.bans",
  version: 1,
  key: () => [],
  schema: z.array(zodBanRow),
  ttlSeconds: 300, // also cleared on every admin write
});

export const matchBan = async (
  c: Context,
  input: {
    email?: string;
    ip?: string;
    stage: "sign_up" | "sign_in" | "write";
  },
): Promise<BanRow | null> => {
  /* expired rows skipped */
};
```

| Stage        | Where                                                                                                    | Checks                           |
| ------------ | -------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `sign_up`    | `sign-up.route.ts`, SSO account creation (`callback`, `pending-confirm`), admin "create user" warns only | IP (any scope), email, domain    |
| `sign_in`    | the shared sign-in completion (see two-factor plan), so password, passkey and SSO all pass through it    | IP and email with `scope: "all"` |
| `write`      | `buildRoute` for non-GET routes that have a user                                                         | IP with `scope: "all"`           |
| email change | `update-me` email change                                                                                 | email, domain                    |

- IP comes from `resolveClientIp(c)`; IPv6 is compared on the configured
  prefix (default `/64`), because one subscriber owns a whole /64.
- Domains match subdomains: banning `mailinator.com` also bans
  `x.mailinator.com`.
- A hit increments `hits`/`lastHitAt` in an `after-response` task, never in the
  request path.
- The response is a generic `403 { error: "core.errors.banned" }` with no hint
  of which rule matched (do not teach evaders what to change).
- Staff with an AdminCP session are never blocked by an IP ban (an admin who
  bans their own office IP can still undo it).

## API

Moderation module (moderator session, `requireModerator`):

| Method | Path                                     | Permission                                |
| ------ | ---------------------------------------- | ----------------------------------------- |
| POST   | `/moderation/members/{userId}/suspensions` | `moderator.warnings.can_manage_sanctions` |
| GET    | `/moderation/members/{userId}/ips`       | `moderator.warnings.can_manage_sanctions` |

Admin module (AdminCP session):

| Method | Path                | Permission                                                |
| ------ | ------------------- | --------------------------------------------------------- |
| GET    | `/admin/bans`       | `admin.bans.can_view`                                     |
| POST   | `/admin/bans`       | `admin.bans.can_manage`                                   |
| DELETE | `/admin/bans/{id}`  | `admin.bans.can_manage`                                   |
| POST   | `/admin/bans/check` | `admin.bans.can_view` (test an email/IP against the list) |

Example - suspend and ban from ModCP:

```ts
await fetcher({
  plugin: "@vitnode/core",
  method: "post",
  module: "moderation",
  path: "/members/{userId}/suspensions",
  args: {
    params: { userId: "42" },
    body: {
      type: "suspension",
      endsAt: null, // indefinite
      message: [
        { languageCode: "en", value: "Repeated spam after two warnings." },
      ],
      staffNote: null,
      revokeSessions: true,
      ban: { email: true, ips: ["203.0.113.7"], scope: "all" },
    },
  },
});
// 201 { sanctionId: 118, banIds: [31, 32] }
```

The handler, in one transaction: insert the sanction (`source: "manual"`,
`createdById`), insert the bans, write the audit log, clear the member's
suspension cache entry and the ban list cache, then (after commit) revoke the
member's sessions if asked, emit events, publish the notification.

## Events and notifications

- `moderation.sanction.created` / `moderation.sanction.revoked`
  (`{ sanctionId, userId, source, endsAt }`).
- `moderation.ban.created` / `moderation.ban.deleted` (`{ banId, kind, scope }`;
  the value is not in the payload - it is personal data).
- Notification `core.suspended` (category `account`, `mandatory: true`,
  email `immediate`), target `/settings/standing`. It is the same page a
  threshold suspension shows, so the member sees one consistent history.

## UI

- **ModCP → member standing**: a **Suspend** button (`BanIcon`) opening a
  Dialog: duration (1 day, 3 days, 7 days, 30 days, custom, indefinite),
  message (per language), staff note, "Sign out everywhere", and a collapsed
  **Also ban** section listing the member's email and last known IPs (from
  `GET /members/{id}/ips`, which reads `core_sessions_known_devices.ipAddress` and
  `core_users.ipAddress`) with checkboxes. Each IP shows how many other
  accounts used it, linking to them.
- **AdminCP → Users → Bans**: table (kind, value, scope, reason, hits,
  expires, created by), a Sheet to add one, bulk delete, and a "Test" field
  that runs `/admin/bans/check`.
- **AdminCP → user detail**: a banner when the member's email or registration
  IP matches an active ban.

## Phases

1. Manual suspensions: columns, route, ModCP dialog, notification, events.
2. Ban list: table, cache, sign-up/email-change checks, AdminCP screen.
3. `scope: "all"`: sign-in and write checks, "Also ban" in the suspend dialog.
4. Docs: `dev/moderation/bans.mdx`, events page.

## Tests (separate session)

- `matchBan`: IPv4 CIDR, IPv6 /64 grouping, domain/subdomain, canonical email
  (`a.b+x@gmail.com` matches `ab@gmail.com`), expired rows ignored.
- Routes: `403` without `can_manage_sanctions`; staff exempt from IP bans;
  generic `403` body on a ban hit (no rule details leak).
