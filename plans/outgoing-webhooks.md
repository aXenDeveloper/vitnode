# Outgoing webhooks

Status: implemented (phases 1-4). Owner: core (`@vitnode/api` + `@vitnode/core`).

## Implemented differently from this plan

- **Retries keep their own schedule.** The queue's backoff is capped at one
  hour (8 attempts would end after about 40 minutes), so the
  `webhooks-deliver` task counts attempts on the delivery row and defers
  itself with `QueueDeferError` (which does not use up a queue attempt):
  5 s, 5 min, 30 min, 2 h, 5 h, 10 h, 10 h - 8 attempts over about 27 hours.
  The task's own `maxAttempts: 3` only covers unexpected errors.
- **`body` is `text`, not `jsonb`**: `jsonb` reorders keys, and the log keeps
  the exact bytes that were sent. Each attempt signs it with a fresh
  `webhook-timestamp`.
- **Extra columns**: `previousSecret` + `previousSecretExpiresAt` (the 24 h
  rotation overlap), `failingSince` (the 3-day rule), `updatedAt`, and
  `lastAttemptAt` on deliveries, plus a partial index for the retention cron.
- **`data` is the event payload** (the schema's output, personal fields removed
  unless opted in), not a normalized `{ contentTypeId, itemId, url }`: Content
  Engine events carry their own payload (`contentId`, `publishedAt`, ...).
- **Content events offered**: `created`, `updated`, `deleted`, `published` and
  `unpublished` of every content type, automatically (`CONTENT_WEBHOOK_ACTIONS`).
  Core also marks `user.created/updated/deleted` (`email` is personal),
  `content.approval.*`, `reaction.added`, `moderation.report.created`,
  `moderation.sanction.*` and `payment.*`; the forum marks
  `forum.topic.pinned/unpinned` and the newsroom `newsroom.correction.filed`.
  The blog's `blog.*` events are compatibility names of its content events, so
  they are not offered twice.
- **Picker keys**: core's live under `admin.webhooks.events.*` (the namespace
  the AdminCP screen loads); a plugin's under `{pluginId}.webhooks.*`, which
  the screen loads with the plugin's title and content nouns.
- **Extra route** `GET /admin/webhooks/{id}` for the detail page.
  `POST /{id}/test` sends the ping inline and returns its status; a ping is
  one attempt, works on a disabled endpoint and never counts towards
  auto-disable.
- **Dispatch** inserts the delivery and queue rows in the emitting request
  (so nothing is lost) and sends after the response (`runAfterResponse` +
  `processQueueTasksByIds`), with the queue worker as the fallback. It is
  skipped when core's `webhooks-deliver` task is not registered (test
  contexts).
- **Redeliver** resets the same delivery row (same `webhook-id`, attempts back
  to 0) instead of adding a new row; it is refused while the delivery is
  still retrying or the endpoint is off.
- **SSRF guard** reuses `isPublicIpAddress` from `lib/remote-image.ts`, which
  blocks more than the listed ranges (multicast, documentation, NAT64, ...).
  It also refuses URLs with credentials and `localhost`/`.local`/`.internal`/
  single-label hosts. The resolved addresses are checked before `fetch`, not
  pinned, so a DNS answer that changes between the check and the connection
  is not caught on Bun/Node. On Workers no DNS lookup is made.
- **Auto-disable** counts failed attempts, not deliveries; turning an endpoint
  off also fails its pending deliveries and writes a `webhook.disabled`
  Activity Logs entry. `webhook.updated` carries `secretRotated`.
- **Notification** `core.webhook_disabled` (category `system`, email
  immediate) is not mandatory, and its `access` re-checks
  `admin.webhooks.can_manage` for each recipient.
- **Limits**: 50 endpoints, 200 entries in `events`.
- **Polish** strings were not added; they fall back to English like the other
  untranslated keys `vitnode i18n check` reports.


## Today

- Core and plugins emit typed events (`defineEvent`, `c.get("events").emit`).
  Each emit has an envelope with a random UUID `eventId`, `name`,
  `pluginId`, `actor`, `emittedAt`, validated `payload`.
- Every plugin registers its `eventDefinitions`, so the full list of events
  is known at startup.
- The only webhook is **incoming** (payment providers,
  `modules/payments/routes/webhook.route.ts`). Nothing tells an outside
  system (Discord bot, Zapier, n8n, a CRM) that something happened.

## Goals

1. Admins add an endpoint URL, pick events, get a signing secret.
2. Every matching event is POSTed as JSON, signed, retried with backoff,
   logged, and can be re-sent from the AdminCP.
3. Safe by default: no personal data unless the admin opts in per endpoint;
   no requests to private networks.

## Out of scope

- Incoming webhooks / "actions" that change data in VitNode.
- Per-member webhooks (only admins configure them).
- Payload transforms or templating (receivers like n8n do that).

## Which events can be sent

An event is offered for webhooks only if its definition says so - otherwise
every internal event (cache invalidations, presence) would be listed and some
carry data that must not leave (e.g. `user.created` has `email`):

```ts
// events/users.ts
export const userCreatedEvent = defineEvent({
  pluginId,
  name: "user.created",
  payload: z.object({
    email: z.string(),
    emailVerified: z.boolean(),
    name: z.string(),
    userId: z.number().int(),
  }),
  webhook: {
    description: "core.webhooks.events.user_created", // i18n key for the picker
    /** Removed unless the endpoint has "Include personal data" on. */
    personalFields: ["email"],
  },
});
```

Core marks a first set: `user.created`, `user.updated`, `user.deleted`,
`content.*` published/updated/deleted, `content.approval.*`,
`reaction.added`, `moderation.report.created`, `moderation.sanction.*`,
`payment.*`. Plugins mark their own (`forum.topic.pinned`, ...).

## Secret box - `lib/crypto/secret-box.ts`

Secrets the server must read back (TOTP secrets, webhook signing secrets) are
never stored in clear text. One Web Crypto helper (runs on Bun and Cloudflare
Workers) seals them with AES-256-GCM under a key kept in `core_secrets`
(`ensureServerSecret(db, "secret_box_v1")`):

```ts
import { openSecret, sealSecret } from "@/lib/crypto/secret-box";

const sealed = await sealSecret(c, `webhook:${webhookId}`, signingSecret); // "v1.<iv>.<ciphertext>"
const plain = await openSecret(c, `webhook:${webhookId}`, sealed); // throws SecretBoxError if tampered
```

`purpose` is bound as additional authenticated data, so a sealed value copied
into another row (or used for another purpose) does not decrypt.

The same file ships, byte for byte, in the two-factor PR, which is built in
parallel; whichever merges second adds nothing.

## Data model

```ts
// database/webhooks.ts
export const core_webhooks = camelCase.table.withRLS("core_webhooks", (t) => ({
  id: t.serial().primaryKey(),
  name: t.varchar({ length: 100 }).notNull(),
  url: t.varchar({ length: 2048 }).notNull(),
  /** `sealSecret(c, "webhook:<id>", "whsec_...")` - shown once at creation and rotation. */
  secret: t.text().notNull(),
  /** Event names, or `"<pluginId>:*"` for all of a plugin's webhook events. */
  events: t.jsonb().$type<string[]>().notNull(),
  includePersonalData: t.boolean().notNull().default(false),
  enabled: t.boolean().notNull().default(true),
  /** Set when auto-disabled after repeated failures. */
  disabledReason: t.varchar({ length: 32 }),
  consecutiveFailures: t.integer().notNull().default(0),
  lastSuccessAt: t.timestamp(),
  createdById: t
    .integer()
    .references(() => core_users.id, { onDelete: "set null" }),
  createdAt: t.timestamp().notNull().defaultNow(),
}));

export const core_webhook_deliveries = camelCase.table.withRLS(
  "core_webhook_deliveries",
  (t) => ({
    id: t.uuid().primaryKey(), // also the `webhook-id` header
    webhookId: t
      .integer()
      .notNull()
      .references(() => core_webhooks.id, { onDelete: "cascade" }),
    eventId: t.uuid().notNull(), // the envelope's id
    eventName: t.varchar({ length: 200 }).notNull(),
    body: t.jsonb().notNull(), // exactly what was signed, for redelivery
    status: t
      .varchar({ length: 16 })
      .$type<"pending" | "success" | "failed">()
      .notNull(),
    attempts: t.integer().notNull().default(0),
    responseStatus: t.integer(),
    responseBody: t.varchar({ length: 1024 }), // first 1 KB
    durationMs: t.integer(),
    error: t.varchar({ length: 255 }), // "timeout", "dns_private_address", ...
    createdAt: t.timestamp().notNull().defaultNow(),
    completedAt: t.timestamp(),
  }),
  (t) => [
    index("core_webhook_deliveries_webhook_idx").on(t.webhookId, t.createdAt),
  ],
);
```

A cron removes deliveries older than 30 days.

## Dispatch

A core listener on every emit (inside `EventsModel` after validation, not a
per-event `buildEventListener`):

1. Read the cached subscription map (`eventName → webhookIds`, cleared on
   admin change). No match - return; the cost for an install without
   webhooks is one cache read.
2. Build the body once per (event, personal-data flag); insert one delivery
   row per webhook; dispatch `webhooks-deliver` queue tasks after the
   request (`after-response`), never inside it.
3. The task POSTs with a 10 s timeout, `redirect: "manual"` (a redirect is a
   failure), response read capped at 1 KB. Non-2xx or error throws, so the
   queue retries with its exponential backoff; `maxAttempts: 8` spreads
   retries over about a day. `410 Gone` disables the endpoint at once.
4. 50 consecutive failed deliveries (or none succeeded for 3 days) disable
   the endpoint, set `disabledReason: "failing"`, and notify staff with
   `admin.webhooks.can_manage` (`core.webhook_disabled`, email immediate).

SSRF guard (Bun/Node runtime): only `https:` (and `http:` when
`NODE_ENV !== "production"`), resolve the host and refuse loopback, private,
link-local, CGNAT and metadata addresses (`127.0.0.0/8`, `10/8`,
`172.16/12`, `192.168/16`, `169.254/16`, `100.64/10`, `::1`, `fc00::/7`,
`fe80::/10`) at save time **and** at send time (DNS can change). On
Cloudflare Workers `fetch` cannot reach private ranges, the check still runs.

## Request format

Follows the [Standard Webhooks](https://www.standardwebhooks.com/) spec, so
receivers can use its libraries in any language:

```http
POST https://hooks.example.com/vitnode
content-type: application/json
user-agent: VitNode-Webhooks/2.0
webhook-id: 7d3f8c1e-6a1b-4f0e-9b9a-2c1d5e4f6a7b
webhook-timestamp: 1765531200
webhook-signature: v1,K5oZfzN95Z9UVu1EsfQmfVNQhnkZ2pj9o9NDN/H/pI4=

{
  "type": "content.published",
  "eventId": "0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b",
  "plugin": "@vitnode/forum",
  "timestamp": "2026-12-12T10:00:00.000Z",
  "actor": { "type": "user", "id": 42 },
  "data": {
    "contentTypeId": "@vitnode/forum:topics",
    "itemId": "1287",
    "url": "https://example.com/forum/topic/1287-welcome"
  }
}
```

Signature: base64 HMAC-SHA256 of `${webhookId}.${timestamp}.${body}` with the
secret (minus the `whsec_` prefix, base64-decoded).

Receiver example (Node, no library):

```ts
import { createHmac, timingSafeEqual } from "node:crypto";

export const verify = (
  secret: string,
  headers: Headers,
  body: string,
): boolean => {
  const id = headers.get("webhook-id") ?? "";
  const ts = headers.get("webhook-timestamp") ?? "";
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false; // replay window
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key)
    .update(`${id}.${ts}.${body}`)
    .digest("base64");

  return (headers.get("webhook-signature") ?? "")
    .split(" ")
    .some((sig) => {
      const value = sig.split(",")[1] ?? "";
      return (
        value.length === expected.length &&
        timingSafeEqual(Buffer.from(value), Buffer.from(expected))
      );
    });
};
```

Receivers must de-duplicate on `webhook-id` (a retry after a timeout can
arrive twice).

## API

Admin module, AdminCP session:

| Method | Path                                        | Permission                                                                                              |
| ------ | ------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| GET    | `/admin/webhooks`                           | `admin.webhooks.can_view`                                                                               |
| GET    | `/admin/webhooks/events`                    | `can_view` - webhook-enabled events grouped by plugin                                                   |
| POST   | `/admin/webhooks`                           | `admin.webhooks.can_manage` - returns `secret` once                                                     |
| PATCH  | `/admin/webhooks/{id}`                      | `can_manage`                                                                                            |
| DELETE | `/admin/webhooks/{id}`                      | `can_manage`                                                                                            |
| POST   | `/admin/webhooks/{id}/rotate-secret`        | `can_manage` - returns new `secret` once; old one keeps signing for 24 h (two signatures in the header) |
| POST   | `/admin/webhooks/{id}/test`                 | `can_manage` - sends `webhook.ping`                                                                     |
| GET    | `/admin/webhooks/{id}/deliveries`           | `can_view`                                                                                              |
| POST   | `/admin/webhooks/deliveries/{id}/redeliver` | `can_manage` - same body, new attempt                                                                   |

All writes audited. Events `webhook.created`, `webhook.updated`,
`webhook.deleted`, `webhook.disabled` (never sent to webhooks themselves).

## UI

**AdminCP → System → Webhooks**:

- List: name, URL host, events count, status badge (Active / Disabled /
  Failing), last success.
- Create/edit **Dialog** (it has sections): name, URL, events picker grouped
  by plugin with "All events of this plugin", "Include personal data" switch
  with a warning, enabled.
- After create/rotate: the secret in a copy field with "You won't see it
  again".
- Detail page: deliveries table (status, event, HTTP code, duration, time),
  a row Sheet with request body and response snippet, **Redeliver**,
  **Send test event**, **Re-enable** for a disabled endpoint.

## Phases

1. Tables, secret box, admin CRUD, `webhook.ping`, delivery task, signing.
2. `webhook` flag on definitions; core events marked; dispatch on emit.
3. Deliveries log UI, redeliver, auto-disable + notification, retention cron.
4. Plugins mark their events; docs `dev/events/webhooks.mdx` with receiver
   examples (Node, Python, PHP).

## Tests (separate session)

- Signature matches the Standard Webhooks test vectors.
- Personal fields removed unless opted in.
- SSRF: private addresses refused at save and send; redirects not followed.
- Auto-disable after the failure threshold; `410` disables at once.
