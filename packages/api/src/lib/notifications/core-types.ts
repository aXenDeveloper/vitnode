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

/** Sent to a member whose account a threshold suspended. */
export const accountSuspendedNotification = buildNotificationType({
  id: "core.account_suspended",
  icon: "ban",
  version: 1,
  schema: z.object({
    endsAt: z.string().nullable(),
    sanctionId: z.number().int(),
  }),
  category: "account",
  label: "core.notifications.types.account_suspended.label",
  description: "core.notifications.types.account_suspended.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  mandatory: true,
  present: ({ data, locale, t }) => ({
    body: data.endsAt
      ? t("core.notifications.types.account_suspended.body_until", {
          endsAt: utcDateTimeFormat(locale).format(new Date(data.endsAt)),
        })
      : t("core.notifications.types.account_suspended.body_indefinite"),
    target: ACCOUNT_STATUS_PATH,
    title: t("core.notifications.types.account_suspended.title"),
  }),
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

const MEMBERSHIPS_PATH = "/settings/memberships";

const roleGrantSchema = z.object({
  expiresAt: z.string().nullable(),
  grantId: z.number().int(),
  roleName: z.array(z.object({ languageCode: z.string(), value: z.string() })),
});

const roleNameIn = (
  roleName: { languageCode: string; value: string }[],
  locale: string,
): string => resolveLangValue(roleName, { locale });

/** Sent to a member who received a temporary role. */
export const roleGrantedNotification = buildNotificationType({
  id: "core.role_granted",
  icon: "badge-check",
  version: 1,
  schema: roleGrantSchema,
  category: "account",
  label: "core.notifications.types.role_granted.label",
  description: "core.notifications.types.role_granted.description",
  defaults: { email: "none", inApp: true },
  email: true,
  present: ({ data, locale, t }) => ({
    body: data.expiresAt
      ? t("core.notifications.types.role_granted.body_until", {
          expiresAt: utcDateTimeFormat(locale).format(new Date(data.expiresAt)),
        })
      : undefined,
    target: MEMBERSHIPS_PATH,
    title: t("core.notifications.types.role_granted.title", {
      role: roleNameIn(data.roleName, locale),
    }),
  }),
});

/** Sent a few days before a member's temporary role ends. */
export const roleExpiringNotification = buildNotificationType({
  id: "core.role_expiring",
  icon: "hourglass",
  version: 1,
  schema: roleGrantSchema,
  category: "account",
  label: "core.notifications.types.role_expiring.label",
  description: "core.notifications.types.role_expiring.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  present: ({ data, locale, t }) => ({
    body: data.expiresAt
      ? t("core.notifications.types.role_expiring.body", {
          expiresAt: utcDateTimeFormat(locale).format(new Date(data.expiresAt)),
        })
      : undefined,
    target: MEMBERSHIPS_PATH,
    title: t("core.notifications.types.role_expiring.title", {
      role: roleNameIn(data.roleName, locale),
    }),
  }),
});

/** Sent when a member's temporary role ended on its own. */
export const roleExpiredNotification = buildNotificationType({
  id: "core.role_expired",
  icon: "clock-alert",
  version: 1,
  schema: roleGrantSchema,
  category: "account",
  label: "core.notifications.types.role_expired.label",
  description: "core.notifications.types.role_expired.description",
  defaults: { email: "none", inApp: true },
  email: true,
  present: ({ data, locale, t }) => ({
    body: t("core.notifications.types.role_expired.body"),
    target: MEMBERSHIPS_PATH,
    title: t("core.notifications.types.role_expired.title", {
      role: roleNameIn(data.roleName, locale),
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
  roleGrantedNotification,
  roleExpiringNotification,
  roleExpiredNotification,
];
