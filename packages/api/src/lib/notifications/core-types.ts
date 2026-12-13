import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { core_reactions_entries } from "@/database/reactions";
import { resolveLangValue } from "@/lib/helpers/multi-lang";
import { mentionNotification } from "@/lib/mentions/notification";

import { buildNotificationType } from "./registry";

export const adminMessageNotification = buildNotificationType({
  id: "core.admin_message",
  icon: "megaphone",
  version: 1,
  schema: z.object({
    description: z.string().max(1000).optional(),
    title: z.string().min(1).max(200),
  }),
  category: "system",
  label: "core.notifications.types.admin_message.label",
  description: "core.notifications.types.admin_message.description",
  defaults: { email: "none", inApp: true },
  present: ({ data }) => ({ body: data.description, title: data.title }),
});

const reasonTextSchema = z
  .array(z.object({ languageCode: z.string(), value: z.string() }))
  .nullable();

const ACCOUNT_STATUS_PATH = "/settings/standing";

const utcDateTimeFormats = new Map<string, Intl.DateTimeFormat>();

const utcDateTimeFormat = (locale: string): Intl.DateTimeFormat => {
  let format = utcDateTimeFormats.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    });
    utcDateTimeFormats.set(locale, format);
  }

  return format;
};

/** Sent to a member when a moderator warns them. Never carries staff notes. */
export const warningIssuedNotification = buildNotificationType({
  id: "core.warning_issued",
  icon: "triangle-alert",
  version: 2,
  schema: z.object({
    message: z
      .array(
        z.object({ languageCode: z.string(), value: z.string().max(2000) }),
      )
      .min(1),
    points: z.number().int().min(0),
    reason: reasonTextSchema,
    warningId: z.number().int(),
  }),
  category: "account",
  label: "core.notifications.types.warning_issued.label",
  description: "core.notifications.types.warning_issued.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  mandatory: true,
  present: ({ data, locale, t }) => {
    const reason = data.reason ? resolveLangValue(data.reason, { locale }) : "";

    return {
      body: resolveLangValue(data.message, { locale }),
      target: ACCOUNT_STATUS_PATH,
      title: reason
        ? t("core.notifications.types.warning_issued.title_reason", {
            points: data.points,
            reason,
          })
        : t("core.notifications.types.warning_issued.title", {
            points: data.points,
          }),
    };
  },
});

/** Sent to a member when a warning of theirs is revoked. */
export const warningRevokedNotification = buildNotificationType({
  id: "core.warning_revoked",
  icon: "shield-check",
  version: 1,
  schema: z.object({
    points: z.number().int().min(0),
    reason: reasonTextSchema,
    warningId: z.number().int(),
  }),
  category: "account",
  label: "core.notifications.types.warning_revoked.label",
  description: "core.notifications.types.warning_revoked.description",
  defaults: { email: "none", inApp: true },
  email: true,
  mandatory: true,
  present: ({ data, t }) => ({
    body: t("core.notifications.types.warning_revoked.body", {
      points: data.points,
    }),
    target: ACCOUNT_STATUS_PATH,
    title: t("core.notifications.types.warning_revoked.title"),
  }),
});

/**
 * Sent to a member whose account was suspended, by a warning threshold or
 * directly by a moderator. A manual suspension carries the moderator's
 * message; staff notes never leave the server.
 */
export const accountSuspendedNotification = buildNotificationType({
  id: "core.account_suspended",
  icon: "ban",
  version: 1,
  schema: z.object({
    endsAt: z.string().nullable(),
    message: z
      .array(
        z.object({ languageCode: z.string(), value: z.string().max(2000) }),
      )
      .optional(),
    sanctionId: z.number().int(),
  }),
  category: "account",
  label: "core.notifications.types.account_suspended.label",
  description: "core.notifications.types.account_suspended.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  mandatory: true,
  present: ({ data, locale, t }) => {
    const until = data.endsAt
      ? t("core.notifications.types.account_suspended.body_until", {
          endsAt: utcDateTimeFormat(locale).format(new Date(data.endsAt)),
        })
      : t("core.notifications.types.account_suspended.body_indefinite");
    const message = data.message?.length
      ? resolveLangValue(data.message, { locale })
      : "";

    return {
      body: message ? `${message}\n\n${until}` : until,
      target: ACCOUNT_STATUS_PATH,
      title: t("core.notifications.types.account_suspended.title"),
    };
  },
});

/** Sent to a member when staff lift one of their suspensions. */
export const suspensionRevokedNotification = buildNotificationType({
  id: "core.suspension_revoked",
  icon: "user-round-check",
  version: 1,
  schema: z.object({ sanctionId: z.number().int() }),
  category: "account",
  label: "core.notifications.types.suspension_revoked.label",
  description: "core.notifications.types.suspension_revoked.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  mandatory: true,
  present: ({ t }) => ({
    body: t("core.notifications.types.suspension_revoked.body"),
    target: ACCOUNT_STATUS_PATH,
    title: t("core.notifications.types.suspension_revoked.title"),
  }),
});

/**
 * Sent to the author of something members reacted to. Repeat reactions to
 * the same target within a day are grouped into one inbox item. It goes away
 * once the target has no reactions left (the content was deleted, or every
 * reaction was taken back) or none of the people who reacted has an account.
 */
export const reactionReceivedNotification = buildNotificationType({
  id: "core.reaction_received",
  icon: "smile-plus",
  version: 1,
  schema: z.object({
    pluginId: z.string(),
    reaction: z.string(),
    targetId: z.string(),
    targetType: z.string(),
    title: z.string(),
    url: z.string().nullable(),
  }),
  category: "social",
  label: "core.notifications.types.reaction_received.label",
  description: "core.notifications.types.reaction_received.description",
  defaults: { email: "none", inApp: true },
  email: true,
  grouping: {
    key: ({ data }) => `${data.pluginId}:${data.targetType}:${data.targetId}`,
    windowMinutes: 60 * 24,
  },
  requiresActor: true,
  // Deleting the target deletes its reactions (`deleteReactions`, or the
  // nightly cleanup after a cascade), so a reaction left on it means it exists.
  access: async ({ c, data, userIds }) => {
    if (userIds.length === 0) return [];
    const [reaction] = await c
      .get("db")
      .select({ one: sql`1` })
      .from(core_reactions_entries)
      .where(
        and(
          eq(core_reactions_entries.pluginId, data.pluginId),
          eq(core_reactions_entries.targetType, data.targetType),
          eq(core_reactions_entries.targetId, data.targetId),
        ),
      )
      .limit(1);

    return reaction ? userIds : [];
  },
  present: ({ actorCount, actors, data, t }) => ({
    body: data.title
      ? t("core.notifications.types.reaction_received.body", {
          title: data.title,
        })
      : undefined,
    target: data.url,
    title: t("core.notifications.types.reaction_received.title", {
      count: Math.max(actorCount, 1),
      name: actors[0]?.name ?? t("core.notifications.someone"),
    }),
  }),
});

export const coreNotificationTypes = [
  adminMessageNotification,
  warningIssuedNotification,
  warningRevokedNotification,
  accountSuspendedNotification,
  suspensionRevokedNotification,
  reactionReceivedNotification,
  mentionNotification,
];
