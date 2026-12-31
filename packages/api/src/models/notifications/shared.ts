import type { Context } from "hono";

import { z } from "zod";

import type {
  NotificationGlobalSettings,
  NotificationTypePolicy,
} from "@/lib/notifications/preferences";
import type { NotificationRegistry } from "@/lib/notifications/registry";
import type { NotificationStateMessage } from "@/lib/notifications/types";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import { defineCacheEntry } from "@/builders";
import { core_notification_settings } from "@/database/notifications";
import { describeError } from "@/lib/error-details";
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  type NotificationWorkerSettings,
  resolveNotificationWorkerSettings,
} from "@/lib/notifications/preferences";
import { notificationsStateChannel } from "@/ws/notifications";

export type NotificationsDb = Omit<EnvVitNode["Variables"]["db"], "$client">;

export type NotificationsContext = Context<EnvVitNode>;

export const NOTIFICATIONS_PLUGIN_ID = "@vitnode/core";
export const QUEUE_NOTIFICATIONS_FANOUT = "notifications-fanout";
export const QUEUE_NOTIFICATIONS_EMAIL = "notifications-email";
export const QUEUE_NOTIFICATIONS_CLEANUP = "notifications-cleanup";
export const QUEUE_NOTIFICATIONS_PUSH = "notifications-push";

export const GLOBAL_SETTINGS_KEY = "global";
const TYPE_SETTINGS_KEY_PREFIX = "type:";
export const typeSettingsKey = (type: string): string =>
  `${TYPE_SETTINGS_KEY_PREFIX}${type}`;

export const getNotificationRegistry = (
  c: NotificationsContext,
): NotificationRegistry => {
  const registry = c.get("core").notifications;
  if (!registry) throw new Error("[Notifications] Registry not initialized.");

  return registry;
};

export interface NotificationSettingsSnapshot {
  global: NotificationGlobalSettings;
  policies: Map<string, NotificationTypePolicy>;
}

const normalizeGlobalSettings = (
  value: Record<string, unknown> | undefined,
): NotificationGlobalSettings => ({
  paused:
    typeof value?.paused === "boolean"
      ? value.paused
      : DEFAULT_NOTIFICATION_SETTINGS.paused,
});

export const loadNotificationSettings = async (
  db: NotificationsDb,
): Promise<NotificationSettingsSnapshot> => {
  const rows = await db.select().from(core_notification_settings);
  const policies = new Map<string, NotificationTypePolicy>();
  let global: Record<string, unknown> | undefined;

  for (const row of rows) {
    if (row.key === GLOBAL_SETTINGS_KEY) global = row.value;
    else if (row.key.startsWith(TYPE_SETTINGS_KEY_PREFIX)) {
      policies.set(row.key.slice(TYPE_SETTINGS_KEY_PREFIX.length), row.value);
    }
  }

  return { global: normalizeGlobalSettings(global), policies };
};

// The overview's totals scan whole tables, and an AdminCP tab left open polls
// them. A minute of staleness is fine for a dashboard; the bulk actions that
// change them by a lot expire the entry so their result shows at once.
export const NOTIFICATIONS_OVERVIEW_TOTALS_TTL_SECONDS = 60;

export const notificationOverviewTotalsCache = defineCacheEntry({
  name: "notifications.overview-totals",
  version: 1,
  schema: z.object({
    customizedMembers: z.number().int().nonnegative(),
    inboxItems: z.number().int().nonnegative(),
    unreadItems: z.number().int().nonnegative(),
  }),
  ttlSeconds: NOTIFICATIONS_OVERVIEW_TOTALS_TTL_SECONDS,
});

export const expireNotificationOverviewTotals = async (
  c: NotificationsContext,
): Promise<void> => {
  await c.get("cache").entry(notificationOverviewTotalsCache).delete();
};

export const getNotificationWorkers = (
  c: NotificationsContext,
): NotificationWorkerSettings =>
  c.get("core").notificationWorkers ?? resolveNotificationWorkerSettings();

export const isEmailConfigured = (c: NotificationsContext): boolean =>
  !!c.get("core").email?.adapter;

/**
 * Whether this installation sends web push (`notifications.push` in the API
 * config). Without it the push channel is unavailable everywhere; stored push
 * choices are kept and apply once it is turned on.
 */
export const isPushConfigured = (c: NotificationsContext): boolean =>
  !!c.get("core").notificationPush;

/** Logs a failure that must not stop the delivery or the page it is part of. */
export const logNotificationError = async (
  c: NotificationsContext,
  message: string,
  error: unknown,
): Promise<void> => {
  try {
    await c
      .get("log")
      .error(`[Notifications] ${message}: ${describeError(error)}`);
  } catch {
    // The logger writes to the same database; nothing more to do.
  }
};

export const sendNotificationStates = (
  c: NotificationsContext,
  states: Iterable<NotificationStateMessage & { userId: number }>,
): void => {
  // One pub/sub publish for the whole batch.
  c.get("realtime").sendToUsers(
    notificationsStateChannel,
    Array.from(states, ({ userId, ...data }) => ({ data, userId })),
  );
};
