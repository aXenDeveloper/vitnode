# Web push notifications

Status: implemented (phases 0-4; the optional soft prompt is not). Owner: core (`@vitnode/api` + `@vitnode/core`).

## Implemented differently from this plan

- **Library**: no dependency. RFC 8291 (`aes128gcm`) and RFC 8292 (VAPID)
  are written on Web Crypto in `packages/api/src/lib/push/` and checked
  against the RFC 8291 test vector on Node, Bun and workerd. Sends to real
  Chrome/Firefox/Safari push services were not tried (no network to them
  from the build environment).
- **Endpoint allowlist**: subscriptions are only stored and called for
  `https` endpoints on the push services browsers use (FCM, Mozilla,
  Apple, WNS), so a crafted subscription cannot make the server POST to an
  internal address.
- **Stored VAPID keys** are kept in `core_secrets` (`web_push_vapid`) in the
  same `{ publicKey, privateKey }` base64url format as the env variables,
  not as a JWK, so they can be copied into the environment.
- **No `label` column**: the settings list derives "Chrome on Windows" from
  the device row's user agent (`parseUserAgent`), and returns `browser`/`os`
  separately so the UI translates the sentence. An index on `deviceId` was
  added.
- **Device sign-out**: devices are kept when a session ends, so the
  `deviceId` cascade alone would not fire. Signing out (`DELETE /sign_out`)
  and revoking sessions (`revokeSessions`) delete the subscriptions of that
  member on that device explicitly. Sending also skips devices without an
  active session of the member. Subscribing again from the same device
  replaces the member's older subscription there.
- **Event names** follow the existing `notifications.*` names:
  `notifications.push_subscribed` / `notifications.push_unsubscribed`
  (`{ userId, subscriptionId }`). `push_unsubscribed` also fires when a
  subscription is dropped after `404`/`410` or 20 failures.
- **Privacy option** is a `pushPreviews` column on
  `core_notification_user_state`, saved through `PUT /preferences`
  (`pushPreviews`). `GET /preferences` returns
  `push: { enabled, devices, previews }`.
- **Payload** has no `icon`/`badge`: the service worker uses the web app
  manifest's first icon, injected when `/sw.js` is served.
- **Service worker** is served by `withSiteManifest` (which host apps
  already wrap their server entry with) at `/sw.js`, from
  `packages/vitnode/src/push/sw.ts` serialized with `toString()`, so no
  extra build step or host change is needed.
- **Retries**: the `notifications-push` task re-queues only the
  subscriptions that failed temporarily (`429`/`5xx`/network), up to 3
  sends in total; other failures only count towards the 20-failure limit.
- **Fan-out** only queues push for recipients who have a subscription, and
  creates a receipt for push-only recipients so the task can find them.
- **Admin**: the Debug Panel test sends to the administrator's own browser
  (`POST /admin/debug/send-test-push`, new `system.can_test_push`
  permission). The per-member count is shown on the member's
  Notifications tab in AdminCP → Users.
- **Per-type switches** are hidden until the member has a subscription,
  using `push.devices` from the preferences.

## Today

More exists than it looks:

- Notification preferences already store a **`push` channel** per type
  (`NotificationTypePreference.push`, `lib/notifications/preferences.ts`).
- `isNotificationPushAvailable(policy)` returns `policy?.allowPush !== false`,
  i.e. **true by default**, and Settings → Notifications renders a push
  switch (`views/notifications/settings/type-item.tsx`) whenever it is true.
- The fan-out (`models/notifications/fanout.ts`) only delivers `inApp` and
  `email`. **Nothing sends push.** Members can see and turn on a channel
  that does nothing.
- The site has a web app manifest (`tanstack/site-settings/web-app.ts`); no
  service worker.

## Phase 0 (do now, small)

Make push availability depend on push being configured, the same way email
depends on `emailConfigured`:

```ts
export const isNotificationPushAvailable = ({
  policy,
  pushConfigured,
}: {
  policy?: NotificationTypePolicy;
  pushConfigured: boolean;
}): boolean => pushConfigured && policy?.allowPush !== false;
```

Until web push ships, `pushConfigured` is `false`, the switch disappears and
the API rejects `push: true`. Stored preferences stay and apply once it ships.

## Goals

1. Members get notifications as system notifications on desktop and Android,
   and on iOS/iPadOS 16.4+ when the site is added to the Home Screen.
2. Per device: turning push on in one browser does not spam the others they
   never enabled; signing a device out removes its subscription.
3. Same content as the in-app notification (title, body, link), in the
   member's language, grouped the same way.
4. Runs on Bun and on Cloudflare Workers.

## Out of scope

- Native apps (APNs/FCM directly).
- Push for guests (marketing push).

## How web push works (for reviewers)

The browser gives us a **subscription** (an endpoint URL at Google, Mozilla,
Apple or Microsoft plus two keys). We encrypt the payload for that browser
(RFC 8291, `aes128gcm`) and POST it to the endpoint with a JWT signed by our
**VAPID** key (RFC 8292). The browser wakes our service worker, which shows
the notification.

## Keys and library

- VAPID key pair (ECDSA P-256): from env (`VAPID_PUBLIC_KEY`,
  `VAPID_PRIVATE_KEY`) or, if absent, generated on first use with Web Crypto
  and stored in `core_secrets` (JWK). Changing keys invalidates every
  subscription, so the AdminCP warns and never rotates automatically.
- The common `web-push` npm package depends on Node `https`/`crypto` and does
  not run on Workers. Use an implementation built on Web Crypto + `fetch`
  (evaluate small libraries such as `@block65/webcrypto-web-push`, or write
  the ~200 lines of RFC 8291/8292 in `lib/push/`). Decide in phase 1 with a
  spike that sends to Chrome, Firefox and Safari from both runtimes.
- Config:

```ts
// vitnode.api.config.ts
notifications: {
  push: {
    enabled: true,
    /** Required by push services: a contact if your sender misbehaves. */
    subject: "mailto:admin@example.com",
  },
},
```

## Data model

```ts
// database/push-subscriptions.ts
export const core_push_subscriptions = camelCase.table.withRLS(
  "core_push_subscriptions",
  (t) => ({
    id: t.serial().primaryKey(),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    /** The device this browser signed in on: revoking the device deletes the row. */
    deviceId: t
      .integer()
      .notNull()
      .references(() => core_sessions_known_devices.id, {
        onDelete: "cascade",
      }),
    endpoint: t.varchar({ length: 2048 }).notNull().unique(),
    p256dh: t.varchar({ length: 255 }).notNull(),
    auth: t.varchar({ length: 255 }).notNull(),
    /** "Chrome on Windows" - from the user agent, for the settings list. */
    label: t.varchar({ length: 100 }),
    consecutiveFailures: t.integer().notNull().default(0),
    lastSuccessAt: t.timestamp(),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  (t) => [index("core_push_subscriptions_user_idx").on(t.userId)],
);
```

Limit: 10
subscriptions per member; the oldest is dropped.

## Delivery

In the fan-out, next to email:

```ts
// models/notifications/fanout.ts (sketch)
const pushRecipients = recipients.filter((id) => channels.get(id)?.push);
if (pushRecipients.length > 0) {
  await c.get("queue").dispatch(sendPushQueueTask, {
    notificationEventId,
    userIds: pushRecipients,
  });
}
```

`notifications-push` queue task:

1. Load subscriptions for the users (batch of 500).
2. Render each recipient's notification with the type's existing
   `present()` in their language -> `{ title, body, target }`.
3. Encrypt and POST per subscription with `TTL: 86400`, `Urgency: normal`
   (`high` for `mandatory` types), `Topic: <group key>` so a newer grouped
   notification ("Anna and 3 others reacted") replaces the older one on the
   device instead of stacking.
4. `404`/`410` -> delete the subscription. Other errors -> retry; after 20
   consecutive failures delete it.

Payload (≤ 4 KB, the limit of push services):

```json
{
  "v": 1,
  "title": "Anna replied to “Welcome to the forum”",
  "body": "Thanks! Glad to be here - quick question about…",
  "url": "/forum/topic/1287-welcome#comment-55102",
  "icon": "/api/files/app-icon-192.png",
  "badge": "/api/files/app-badge-72.png",
  "tag": "core.content_reply:1287",
  "notificationId": 991204
}
```

Privacy option per member: **Show content in push** (default on). Off sends
`"title": "New notification on Example Forum"`, no body - for shared screens
and lock screens.

## Service worker

Served at `/sw.js` from the web app (scope `/`), built from
`packages/vitnode/src/push/sw.ts`. Push only - no offline caching, so it
cannot serve stale pages:

```ts
// packages/vitnode/src/push/sw.ts
declare const self: ServiceWorkerGlobalScope;

self.addEventListener("push", (event) => {
  const data = event.data?.json() as PushPayload;
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: data.icon,
      badge: data.badge,
      tag: data.tag,
      data: { url: data.url, notificationId: data.notificationId },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data.url, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const open = windows.find(
        (w) => new URL(w.url).origin === self.location.origin,
      );
      if (open) {
        await open.focus();
        await open.navigate(url);
      } else {
        await self.clients.openWindow(url);
      }
    })(),
  );
});
```

Clicking marks the notification read when the page loads with
`?notification=<id>` (existing mark-read route), not from the worker (no
cookies guarantee there).

## API

`notifications` module, signed-in member:

| Method | Path                       | Notes                                                                                   |
| ------ | -------------------------- | --------------------------------------------------------------------------------------- |
| GET    | `/push/config`             | `{ enabled, publicKey }`                                                                |
| POST   | `/push/subscriptions`      | `{ endpoint, keys: { p256dh, auth } }`; upsert by endpoint; bound to the current device |
| DELETE | `/push/subscriptions/{id}` |                                                                                         |
| GET    | `/push/subscriptions`      | my devices with push                                                                    |
| POST   | `/push/test`               | sends "Push works on this device" to the current device                                 |

Admin: **Debug Panel → Services → Push** test (same place as the email test,
per plans/admin-notifications-screen.md), and subscription counts on
AdminCP → Users → Notifications.

## Browser flow

```ts
// packages/vitnode/src/push/subscribe.ts
export const enablePushOnThisDevice = async (): Promise<
  "granted" | "denied" | "unsupported"
> => {
  if (!("serviceWorker" in navigator) || !("PushManager" in window))
    return "unsupported";
  const permission = await Notification.requestPermission(); // only ever from a click
  if (permission !== "granted") return "denied";

  const registration = await navigator.serviceWorker.register("/sw.js");
  const { publicKey } = await queryClient.query(pushConfigQueryOptions);
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey),
  });

  await fetcher({
    plugin: "@vitnode/core",
    method: "post",
    module: "notifications",
    path: "/push/subscriptions",
    args: { body: subscription.toJSON() },
  });

  return "granted";
};
```

## UI

- **Never** ask for permission on page load. The prompt only follows a click.
- **Settings → Notifications** gets a **This device** card: "Push
  notifications on this browser: Off" with **Turn on** (`BellRingIcon`).
  States: unsupported (explain), blocked in browser settings (how to unblock),
  iOS not installed ("Add to Home Screen first"), on (with **Send test** and
  **Turn off**). Below it, the list of other devices with push and **Remove**.
- The per-type push switches (already there) stay hidden until at least one
  device is subscribed; then they appear with their stored values.
- Optional soft prompt: after a member follows their first topic, a one-time
  inline banner "Get notified on this device?" with **Turn on** / **Not now**.

## Events

`notification.push.subscribed` / `notification.push.unsubscribed`
(`{ userId, subscriptionId }`).

## Phases

0. Hide the push switch while push is not configured (above).
1. Spike: library choice, send from Bun and Workers to Chrome/Firefox/Safari.
2. Table, routes, VAPID keys, service worker, This device card, test push.
3. Fan-out delivery task, grouping via `Topic`, cleanup on 404/410, device
   revoke cascade, privacy option.
4. Admin test and counts; docs `dev/notifications/web-push.mdx` (including
   iOS requirements).

## Tests (separate session)

- Preferences: `push` unavailable without config; API rejects `push: true`.
- Payload encryption against RFC 8291 test vectors.
- 410 deletes the subscription; revoking a device deletes its subscriptions.
- Mandatory types use `Urgency: high`; privacy option strips the body.
