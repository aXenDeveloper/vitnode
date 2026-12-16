import { camelCase, index, primaryKey } from "drizzle-orm/pg-core";

import { core_users } from "./users";

export const core_sessions = camelCase.table.withRLS(
  "core_sessions",
  t => ({
    id: t.serial().primaryKey(),
    token: t.varchar({ length: 255 }).notNull().unique(),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, {
        onDelete: "cascade",
      }),
    createdAt: t.timestamp().notNull().defaultNow(),
    expiresAt: t.timestamp().notNull(),
    /**
     * When the member last proved it is them in this session - with a second
     * factor at sign-in or on a "confirm it's you" prompt. `null` when never.
     */
    identityConfirmedAt: t.timestamp(),
    deviceId: t
      .integer()
      .references(() => core_sessions_known_devices.id, {
        onDelete: "cascade",
      })
      .notNull(),
  }),
  t => [
    index("core_sessions_user_id_idx").on(t.userId),
    index("core_sessions_device_id_idx").on(t.deviceId),
    index("core_sessions_expires_at_idx").on(t.expiresAt),
  ],
);

export const core_sessions_known_devices = camelCase.table.withRLS(
  "core_sessions_known_devices",
  t => ({
    id: t.serial().primaryKey(),
    publicId: t.varchar({ length: 32 }).notNull().unique(),
    ipAddress: t.varchar({ length: 40 }).notNull(),
    userAgent: t.text().notNull(),
    lastSeen: t.timestamp().notNull().defaultNow(),
  }),
  t => [index("core_sessions_known_devices_ip_address_idx").on(t.ipAddress)],
);

/**
 * Browsers a member has signed in from before, so only one the account never
 * used sends an alert. Kept after their sessions end, unlike
 * {@link core_sessions_known_devices}, so it stores no IP address or user
 * agent: only a digest of the device cookie.
 */
export const core_users_known_devices = camelCase.table.withRLS(
  "core_users_known_devices",
  t => ({
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    deviceHash: t.varchar({ length: 64 }).notNull(),
    lastSignInAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    primaryKey({ columns: [t.userId, t.deviceHash] }),
    index("core_users_known_devices_last_sign_in_at_idx").on(t.lastSignInAt),
  ],
);
