import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { CONTENT_MEMBER_SCHEDULE_HOLD_REASONS } from "@/content/member-schedules";
import { tagSuggestedNotification } from "@/content/tags/server/notification";
import { core_reactions_entries } from "@/database/reactions";
import { resolveLangValue } from "@/lib/helpers/multi-lang";
import { privacyPolicyUpdatedNotification } from "@/lib/legal-notification.server";
import { newFollowerNotification } from "@/lib/member-follows/notification";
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
  icon: "warning",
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
  icon: "prohibit",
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

const zodRestrictionType = z.enum(["content_approval", "posting_restriction"]);

/**
 * Sent to a member whose account staff restricted without suspending it. Not
 * sent for a sanction on a role, which may cover any number of members.
 */
export const accountRestrictedNotification = buildNotificationType({
  id: "core.account_restricted",
  icon: "prohibit",
  version: 1,
  schema: z.object({
    endsAt: z.string().nullable(),
    sanctionId: z.number().int(),
    type: zodRestrictionType,
  }),
  category: "account",
  label: "core.notifications.types.account_restricted.label",
  description: "core.notifications.types.account_restricted.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  mandatory: true,
  present: ({ data, locale, t }) => ({
    body: data.endsAt
      ? t(
          `core.notifications.types.account_restricted.${data.type}.body_until`,
          {
            endsAt: utcDateTimeFormat(locale).format(new Date(data.endsAt)),
          },
        )
      : t(
          `core.notifications.types.account_restricted.${data.type}.body_indefinite`,
        ),
    target: ACCOUNT_STATUS_PATH,
    title: t(`core.notifications.types.account_restricted.${data.type}.title`),
  }),
});

/** Sent to a member when staff lift one of the restrictions of their account. */
export const restrictionLiftedNotification = buildNotificationType({
  id: "core.restriction_lifted",
  icon: "user-check",
  version: 1,
  schema: z.object({
    sanctionId: z.number().int(),
    type: zodRestrictionType,
  }),
  category: "account",
  label: "core.notifications.types.restriction_lifted.label",
  description: "core.notifications.types.restriction_lifted.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  mandatory: true,
  present: ({ data, t }) => ({
    body: t("core.notifications.types.restriction_lifted.body"),
    target: ACCOUNT_STATUS_PATH,
    title: t(`core.notifications.types.restriction_lifted.title_${data.type}`),
  }),
});

/** Sent to a member when staff lift one of their suspensions. */
export const suspensionRevokedNotification = buildNotificationType({
  id: "core.suspension_revoked",
  icon: "user-check",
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
  icon: "smiley",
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

const SECURITY_SETTINGS_PATH = "/settings/security";

/** Sent to a member when two-factor sign-in is turned on for their account. */
export const mfaEnabledNotification = buildNotificationType({
  id: "core.mfa_enabled",
  icon: "shield-check",
  version: 1,
  schema: z.object({}),
  category: "account",
  label: "core.notifications.types.mfa_enabled.label",
  description: "core.notifications.types.mfa_enabled.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  mandatory: true,
  present: ({ t }) => ({
    body: t("core.notifications.types.mfa_enabled.body"),
    target: SECURITY_SETTINGS_PATH,
    title: t("core.notifications.types.mfa_enabled.title"),
  }),
});

/**
 * Sent to a member when two-factor sign-in is turned off, by them or reset by
 * staff.
 */
export const mfaDisabledNotification = buildNotificationType({
  id: "core.mfa_disabled",
  icon: "shield-slash",
  version: 1,
  schema: z.object({ source: z.enum(["user", "admin"]) }),
  category: "account",
  label: "core.notifications.types.mfa_disabled.label",
  description: "core.notifications.types.mfa_disabled.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  mandatory: true,
  present: ({ data, t }) => ({
    body:
      data.source === "admin"
        ? t("core.notifications.types.mfa_disabled.body_admin")
        : t("core.notifications.types.mfa_disabled.body"),
    target: SECURITY_SETTINGS_PATH,
    title: t("core.notifications.types.mfa_disabled.title"),
  }),
});

/** Sent to a member each time one of their recovery codes is used. */
export const mfaRecoveryCodeUsedNotification = buildNotificationType({
  id: "core.mfa_recovery_code_used",
  icon: "key",
  version: 1,
  schema: z.object({ remaining: z.number().int().min(0) }),
  category: "account",
  label: "core.notifications.types.mfa_recovery_code_used.label",
  description: "core.notifications.types.mfa_recovery_code_used.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  mandatory: true,
  present: ({ data, t }) => ({
    body: t("core.notifications.types.mfa_recovery_code_used.body", {
      count: data.remaining,
    }),
    target: SECURITY_SETTINGS_PATH,
    title: t("core.notifications.types.mfa_recovery_code_used.title"),
  }),
});

/** Sent to a member when another authenticator app replaces the one on their account. */
export const mfaAppChangedNotification = buildNotificationType({
  id: "core.mfa_app_changed",
  icon: "device-mobile",
  version: 1,
  schema: z.object({}),
  category: "account",
  label: "core.notifications.types.mfa_app_changed.label",
  description: "core.notifications.types.mfa_app_changed.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  mandatory: true,
  present: ({ t }) => ({
    body: t("core.notifications.types.mfa_app_changed.body"),
    target: SECURITY_SETTINGS_PATH,
    title: t("core.notifications.types.mfa_app_changed.title"),
  }),
});

/** Sent to a member when too many wrong authenticator codes were entered for their account. */
export const mfaLockedNotification = buildNotificationType({
  id: "core.mfa_locked",
  icon: "lock",
  version: 1,
  schema: z.object({}),
  category: "account",
  label: "core.notifications.types.mfa_locked.label",
  description: "core.notifications.types.mfa_locked.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  mandatory: true,
  present: ({ t }) => ({
    body: t("core.notifications.types.mfa_locked.body"),
    target: SECURITY_SETTINGS_PATH,
    title: t("core.notifications.types.mfa_locked.title"),
  }),
});

/** Sent to a member when a passkey is added to their account. */
export const passkeyAddedNotification = buildNotificationType({
  id: "core.passkey_added",
  icon: "fingerprint",
  version: 1,
  schema: z.object({ name: z.string() }),
  category: "account",
  label: "core.notifications.types.passkey_added.label",
  description: "core.notifications.types.passkey_added.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  mandatory: true,
  present: ({ data, t }) => ({
    body: t("core.notifications.types.passkey_added.body", { name: data.name }),
    target: SECURITY_SETTINGS_PATH,
    title: t("core.notifications.types.passkey_added.title"),
  }),
});

/** Sent to a member when a passkey is removed from their account, by them or by staff. */
export const passkeyRemovedNotification = buildNotificationType({
  id: "core.passkey_removed",
  icon: "fingerprint",
  version: 1,
  schema: z.object({}),
  category: "account",
  label: "core.notifications.types.passkey_removed.label",
  description: "core.notifications.types.passkey_removed.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  mandatory: true,
  present: ({ t }) => ({
    body: t("core.notifications.types.passkey_removed.body"),
    target: SECURITY_SETTINGS_PATH,
    title: t("core.notifications.types.passkey_removed.title"),
  }),
});

/** Sent to a member when a provider account is connected as a way to sign in. */
export const ssoConnectedNotification = buildNotificationType({
  id: "core.sso_connected",
  icon: "link",
  version: 1,
  schema: z.object({ provider: z.string() }),
  category: "account",
  label: "core.notifications.types.sso_connected.label",
  description: "core.notifications.types.sso_connected.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  mandatory: true,
  present: ({ data, t }) => ({
    body: t("core.notifications.types.sso_connected.body", {
      provider: data.provider,
    }),
    target: "/settings/sso",
    title: t("core.notifications.types.sso_connected.title"),
  }),
});

/** Sent to a member when a connected provider account is removed, by them or by staff. */
export const ssoDisconnectedNotification = buildNotificationType({
  id: "core.sso_disconnected",
  icon: "link-break",
  version: 1,
  schema: z.object({ provider: z.string() }),
  category: "account",
  label: "core.notifications.types.sso_disconnected.label",
  description: "core.notifications.types.sso_disconnected.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  mandatory: true,
  present: ({ data, t }) => ({
    body: t("core.notifications.types.sso_disconnected.body", {
      provider: data.provider,
    }),
    target: "/settings/sso",
    title: t("core.notifications.types.sso_disconnected.title"),
  }),
});

/** Sent to a member when their password changes, through a reset link or by staff. */
export const passwordChangedNotification = buildNotificationType({
  id: "core.password_changed",
  icon: "key",
  version: 1,
  schema: z.object({}),
  category: "account",
  label: "core.notifications.types.password_changed.label",
  description: "core.notifications.types.password_changed.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  mandatory: true,
  present: ({ t }) => ({
    body: t("core.notifications.types.password_changed.body"),
    target: SECURITY_SETTINGS_PATH,
    title: t("core.notifications.types.password_changed.title"),
  }),
});

/** Sent to a member when their account is signed in to on a device it never used before. */
export const newDeviceSignInNotification = buildNotificationType({
  id: "core.new_device_sign_in",
  icon: "devices",
  version: 1,
  schema: z.object({ device: z.string(), ipAddress: z.string() }),
  category: "account",
  label: "core.notifications.types.new_device_sign_in.label",
  description: "core.notifications.types.new_device_sign_in.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  mandatory: true,
  present: ({ data, t }) => ({
    body: t("core.notifications.types.new_device_sign_in.body", {
      device: data.device,
      ipAddress: data.ipAddress,
    }),
    target: "/settings/devices",
    title: t("core.notifications.types.new_device_sign_in.title"),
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
  icon: "seal-check",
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
  icon: "clock-countdown",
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

/**
 * Sent to an author when their scheduled record did not go live at its time -
 * approved too late, a role or access lost, or the record changed. Private to
 * the author; `reason` is an author-safe code from
 * `CONTENT_MEMBER_SCHEDULE_HOLD_REASONS`.
 */
export const contentScheduleHeldNotification = buildNotificationType({
  id: "core.content_schedule_held",
  icon: "clock-countdown",
  version: 1,
  schema: z.object({
    contentTypeId: z.string().max(100),
    itemId: z.string().max(64),
    /** The author's private list of scheduled records, when the type has one. */
    path: z.string().max(255).nullable(),
    reason: z.enum(CONTENT_MEMBER_SCHEDULE_HOLD_REASONS),
    title: z.string().max(200).nullable(),
  }),
  category: "content",
  label: "core.notifications.types.content_schedule_held.label",
  description: "core.notifications.types.content_schedule_held.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  mandatory: true,
  present: ({ data, t }) => ({
    body: t(
      `core.notifications.types.content_schedule_held.reasons.${data.reason}`,
    ),
    ...(data.path ? { target: data.path } : {}),
    title: data.title
      ? t("core.notifications.types.content_schedule_held.title", {
          title: data.title,
        })
      : t("core.notifications.types.content_schedule_held.title_untitled"),
  }),
});

export const coreNotificationTypes = [
  adminMessageNotification,
  warningIssuedNotification,
  warningRevokedNotification,
  accountSuspendedNotification,
  suspensionRevokedNotification,
  accountRestrictedNotification,
  restrictionLiftedNotification,
  reactionReceivedNotification,
  mentionNotification,
  newFollowerNotification,
  mfaEnabledNotification,
  mfaDisabledNotification,
  mfaRecoveryCodeUsedNotification,
  mfaAppChangedNotification,
  mfaLockedNotification,
  passkeyAddedNotification,
  passkeyRemovedNotification,
  ssoConnectedNotification,
  ssoDisconnectedNotification,
  passwordChangedNotification,
  newDeviceSignInNotification,
  roleGrantedNotification,
  roleExpiringNotification,
  roleExpiredNotification,
  privacyPolicyUpdatedNotification,
  contentScheduleHeldNotification,
  tagSuggestedNotification,
];
