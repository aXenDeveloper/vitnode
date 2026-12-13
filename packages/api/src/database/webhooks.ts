import { sql } from "drizzle-orm";
import { camelCase, index } from "drizzle-orm/pg-core";

import type {
  WebhookDeliveryStatus,
  WebhookDisabledReason,
  WebhookError,
} from "../lib/webhooks/const";

import { WEBHOOK_LIMITS } from "../lib/webhooks/const";
import { core_users } from "./users";

/**
 * Outgoing webhook endpoints admins add in the AdminCP. Every matching event
 * is POSTed to `url`, signed with the endpoint's secret (Standard Webhooks).
 */
export const core_webhooks = camelCase.table.withRLS("core_webhooks", t => ({
  id: t.serial().primaryKey(),
  name: t.varchar({ length: WEBHOOK_LIMITS.nameMaxLength }).notNull(),
  url: t.varchar({ length: WEBHOOK_LIMITS.urlMaxLength }).notNull(),
  /** `sealSecret(c, "webhook:<id>", "whsec_...")` - shown once at creation and rotation. */
  secret: t.text().notNull(),
  /** The secret before the last rotation, sealed the same way; signs too until `previousSecretExpiresAt`. */
  previousSecret: t.text(),
  previousSecretExpiresAt: t.timestamp(),
  /** Event names, or `"<pluginId>:*"` for all of a plugin's webhook events. */
  events: t.jsonb().$type<string[]>().notNull(),
  includePersonalData: t.boolean().notNull().default(false),
  enabled: t.boolean().notNull().default(true),
  /** Why the endpoint was turned off automatically; `null` when an admin did it or it is on. */
  disabledReason: t.varchar({ length: 32 }).$type<WebhookDisabledReason>(),
  consecutiveFailures: t.integer().notNull().default(0),
  /** The first failed attempt since the last success; `null` while healthy. */
  failingSince: t.timestamp(),
  lastSuccessAt: t.timestamp(),
  createdById: t
    .integer()
    .references(() => core_users.id, { onDelete: "set null" }),
  createdAt: t.timestamp().notNull().defaultNow(),
  updatedAt: t
    .timestamp()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
}));

/**
 * One event sent (or being sent) to one endpoint. `id` is also the
 * `webhook-id` header, the same on every retry and redelivery, so receivers
 * can de-duplicate. Removed after 30 days.
 */
export const core_webhook_deliveries = camelCase.table.withRLS(
  "core_webhook_deliveries",
  t => ({
    id: t.uuid().primaryKey(),
    webhookId: t
      .integer()
      .notNull()
      .references(() => core_webhooks.id, { onDelete: "cascade" }),
    /** The emitted envelope's id; a random one for test pings. */
    eventId: t.uuid().notNull(),
    eventName: t.varchar({ length: 200 }).notNull(),
    /** The exact JSON text that is signed and sent, kept for retries and redelivery. */
    body: t.text().notNull(),
    status: t.varchar({ length: 16 }).$type<WebhookDeliveryStatus>().notNull(),
    attempts: t.integer().notNull().default(0),
    responseStatus: t.integer(),
    /** The first 1 KB of the last response. */
    responseBody: t.varchar({ length: WEBHOOK_LIMITS.responseBodyMaxLength }),
    durationMs: t.integer(),
    /** Why the last attempt failed. */
    error: t.varchar({ length: 255 }).$type<WebhookError>(),
    createdAt: t.timestamp().notNull().defaultNow(),
    lastAttemptAt: t.timestamp(),
    completedAt: t.timestamp(),
  }),
  t => [
    index("core_webhook_deliveries_webhook_idx").on(t.webhookId, t.createdAt),
    index("core_webhook_deliveries_created_idx")
      .on(t.createdAt)
      .where(sql`"status" <> 'pending'`),
  ],
);
