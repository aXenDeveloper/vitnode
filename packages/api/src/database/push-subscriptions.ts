import { camelCase, index } from "drizzle-orm/pg-core";

import { core_sessions_known_devices } from "./sessions";
import { core_users } from "./users";

/**
 * One browser's web push subscription for one member: where to send (the push
 * service `endpoint`) and the keys to encrypt for it. Bound to the device the
 * member subscribed on, so signing that device out deletes the row; push only
 * goes to devices that still hold a session of the member.
 */
export const core_push_subscriptions = camelCase.table.withRLS(
  "core_push_subscriptions",
  t => ({
    id: t.serial().primaryKey(),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    deviceId: t
      .integer()
      .notNull()
      .references(() => core_sessions_known_devices.id, {
        onDelete: "cascade",
      }),
    /** The push service URL. A capability of the browser, never shown back. */
    endpoint: t.varchar({ length: 2048 }).notNull().unique(),
    /** The browser's P-256 public key, base64url (65 bytes uncompressed). */
    p256dh: t.varchar({ length: 255 }).notNull(),
    /** The browser's 16-byte authentication secret, base64url. */
    auth: t.varchar({ length: 255 }).notNull(),
    /** Failed sends in a row; the subscription is dropped at the limit. */
    consecutiveFailures: t.integer().notNull().default(0),
    lastSuccessAt: t.timestamp(),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    index("core_push_subscriptions_user_idx").on(t.userId),
    index("core_push_subscriptions_device_idx").on(t.deviceId),
  ],
);
