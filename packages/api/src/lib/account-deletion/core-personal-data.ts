import { and, asc, eq, sql } from "drizzle-orm";

import { core_users_deletions } from "@/database/account-deletions";
import { core_analytics_member_days } from "@/database/analytics";
import { core_audit_logs } from "@/database/audit";
import { core_files } from "@/database/files";
import { core_logs } from "@/database/logs";
import { core_users_mfa } from "@/database/mfa";
import { core_moderation_reports } from "@/database/moderation";
import { core_users_passkeys } from "@/database/passkeys";
import { core_payments } from "@/database/payments";
import {
  core_profile_field_values,
  core_profile_fields,
} from "@/database/profile-fields";
import {
  core_sessions,
  core_sessions_known_devices,
} from "@/database/sessions";
import { core_user_follows } from "@/database/user-follows";
import {
  core_users,
  core_users_secondary_roles,
  core_users_sso,
} from "@/database/users";
import {
  core_moderation_sanctions,
  core_moderation_warnings,
} from "@/database/warnings";
import { markMemberActiveDaysDirty } from "@/lib/analytics/active-days";
import { releaseMemberFollowCounters } from "@/lib/member-follows/follows";
import { manifest } from "@/manifest";

import { exportLegalRecords } from "../legal-personal-data.server";
import { definePersonalData } from "../personal-data";
import { exportProfileFieldAnswers } from "../profile-fields/export";

const iso = (date: Date | null) => date?.toISOString() ?? null;

/**
 * Core's own tables. Rows that cascade with `core_users` need nothing in
 * `erase` - Terms acceptances, legal email delivery rows and custom profile
 * answers included: they are removed with the account. `erase` handles the ones
 * that outlive the account and still say who it was.
 *
 * Account holds go with the account too, staff notes included. They are left
 * out of the export like other staff records: their reasons and dates are
 * never told to the member.
 */
export const corePersonalData = definePersonalData({
  export: async ({ c, userId }) => {
    const db = c.get("db");

    const [
      [profile],
      secondaryRoles,
      devices,
      passkeys,
      sso,
      files,
      payments,
      warnings,
      sanctions,
      reports,
      deletions,
      memberFollows,
      legal,
      mfa,
      profileFieldRows,
      activeDays,
    ] = await Promise.all([
      db
        .select({
          id: core_users.id,
          name: core_users.name,
          nameCode: core_users.nameCode,
          email: core_users.email,
          emailVerified: core_users.emailVerified,
          firstName: core_users.firstName,
          lastName: core_users.lastName,
          phone: core_users.phone,
          headline: core_users.headline,
          birthday: core_users.birthday,
          showRealName: core_users.showRealName,
          language: core_users.language,
          timeZone: core_users.timeZone,
          newsletter: core_users.newsletter,
          hideOnlineStatus: core_users.hideOnlineStatus,
          ipAddress: core_users.ipAddress,
          createdAt: core_users.createdAt,
          lastSeenAt: core_users.lastSeenAt,
          roleId: core_users.roleId,
        })
        .from(core_users)
        .where(eq(core_users.id, userId))
        .limit(1),
      db
        .select({
          roleId: core_users_secondary_roles.roleId,
          since: core_users_secondary_roles.createdAt,
        })
        .from(core_users_secondary_roles)
        .where(eq(core_users_secondary_roles.userId, userId)),
      db
        .selectDistinct({
          ipAddress: core_sessions_known_devices.ipAddress,
          userAgent: core_sessions_known_devices.userAgent,
          lastSeen: core_sessions_known_devices.lastSeen,
        })
        .from(core_sessions)
        .innerJoin(
          core_sessions_known_devices,
          eq(core_sessions_known_devices.id, core_sessions.deviceId),
        )
        .where(eq(core_sessions.userId, userId)),
      db
        .select({
          name: core_users_passkeys.name,
          deviceType: core_users_passkeys.deviceType,
          createdAt: core_users_passkeys.createdAt,
          lastUsedAt: core_users_passkeys.lastUsedAt,
        })
        .from(core_users_passkeys)
        .where(eq(core_users_passkeys.userId, userId)),
      db
        .select({
          providerId: core_users_sso.providerId,
          providerEmail: core_users_sso.providerEmail,
          providerUsername: core_users_sso.providerUsername,
          createdAt: core_users_sso.createdAt,
        })
        .from(core_users_sso)
        .where(eq(core_users_sso.userId, userId)),
      db
        .select({
          id: core_files.id,
          name: core_files.name,
          mimeType: core_files.mimeType,
          size: core_files.size,
          visibility: core_files.visibility,
          createdAt: core_files.createdAt,
        })
        .from(core_files)
        .where(eq(core_files.userId, userId)),
      db
        .select({
          id: core_payments.id,
          pluginId: core_payments.pluginId,
          description: core_payments.description,
          amount: core_payments.amount,
          currency: core_payments.currency,
          status: core_payments.status,
          createdAt: core_payments.createdAt,
          completedAt: core_payments.completedAt,
        })
        .from(core_payments)
        .where(eq(core_payments.userId, userId)),
      db
        .select({
          points: core_moderation_warnings.points,
          message: core_moderation_warnings.message,
          issuedAt: core_moderation_warnings.issuedAt,
          expiresAt: core_moderation_warnings.expiresAt,
          revokedAt: core_moderation_warnings.revokedAt,
        })
        .from(core_moderation_warnings)
        .where(eq(core_moderation_warnings.userId, userId)),
      db
        .select({
          type: core_moderation_sanctions.type,
          startsAt: core_moderation_sanctions.startsAt,
          endsAt: core_moderation_sanctions.endsAt,
          revokedAt: core_moderation_sanctions.revokedAt,
        })
        .from(core_moderation_sanctions)
        .where(eq(core_moderation_sanctions.userId, userId)),
      db
        .select({
          reason: core_moderation_reports.reason,
          description: core_moderation_reports.description,
          targetTitle: core_moderation_reports.targetTitle,
          status: core_moderation_reports.status,
          createdAt: core_moderation_reports.createdAt,
        })
        .from(core_moderation_reports)
        .where(eq(core_moderation_reports.reporterId, userId)),
      db
        .select({
          status: core_users_deletions.status,
          scheduledAt: core_users_deletions.scheduledAt,
          createdAt: core_users_deletions.createdAt,
          cancelledAt: core_users_deletions.cancelledAt,
        })
        .from(core_users_deletions)
        .where(eq(core_users_deletions.userId, userId)),
      db
        .select({
          followingId: core_user_follows.followingId,
          inApp: core_user_follows.inApp,
          email: core_user_follows.email,
          anonymous: core_user_follows.anonymous,
          followedAt: core_user_follows.followedAt,
          unfollowedAt: core_user_follows.unfollowedAt,
        })
        .from(core_user_follows)
        .where(eq(core_user_follows.followerId, userId)),
      exportLegalRecords(db, userId),
      db
        .select({ enabledAt: core_users_mfa.enabledAt })
        .from(core_users_mfa)
        .where(eq(core_users_mfa.userId, userId)),
      db
        .select({
          audience: core_profile_field_values.audience,
          fieldAudience: core_profile_fields.audience,
          key: core_profile_fields.key,
          label: core_profile_fields.label,
          settings: core_profile_fields.settings,
          status: core_profile_fields.status,
          type: core_profile_fields.type,
          updatedAt: core_profile_field_values.updatedAt,
          value: core_profile_field_values.value,
        })
        .from(core_profile_field_values)
        .innerJoin(
          core_profile_fields,
          eq(core_profile_fields.id, core_profile_field_values.fieldId),
        )
        .where(eq(core_profile_field_values.userId, userId))
        .orderBy(asc(core_profile_fields.position)),
      db
        .select({ day: core_analytics_member_days.day })
        .from(core_analytics_member_days)
        .where(eq(core_analytics_member_days.userId, userId))
        .orderBy(asc(core_analytics_member_days.day)),
    ]);

    return {
      profile: profile
        ? {
            ...profile,
            birthday: iso(profile.birthday),
            createdAt: iso(profile.createdAt),
            lastSeenAt: iso(profile.lastSeenAt),
          }
        : null,
      secondaryRoles: secondaryRoles.map(row => ({
        ...row,
        since: iso(row.since),
      })),
      devices: devices.map(row => ({ ...row, lastSeen: iso(row.lastSeen) })),
      passkeys: passkeys.map(row => ({
        ...row,
        createdAt: iso(row.createdAt),
        lastUsedAt: iso(row.lastUsedAt),
      })),
      ssoConnections: sso.map(row => ({
        ...row,
        createdAt: iso(row.createdAt),
      })),
      files: files.map(row => ({ ...row, createdAt: iso(row.createdAt) })),
      payments: payments.map(row => ({
        ...row,
        createdAt: iso(row.createdAt),
        completedAt: iso(row.completedAt),
      })),
      warnings: warnings.map(row => ({
        points: row.points,
        message: row.message,
        issuedAt: iso(row.issuedAt),
        expiresAt: iso(row.expiresAt),
        revokedAt: iso(row.revokedAt),
      })),
      sanctions: sanctions.map(row => ({
        ...row,
        startsAt: iso(row.startsAt),
        endsAt: iso(row.endsAt),
        revokedAt: iso(row.revokedAt),
      })),
      reportsFiled: reports.map(row => ({
        ...row,
        createdAt: iso(row.createdAt),
      })),
      accountDeletionRequests: deletions.map(row => ({
        ...row,
        scheduledAt: iso(row.scheduledAt),
        createdAt: iso(row.createdAt),
        cancelledAt: iso(row.cancelledAt),
      })),
      memberFollows: memberFollows.map(row => ({
        ...row,
        followedAt: iso(row.followedAt),
        unfollowedAt: iso(row.unfollowedAt),
      })),
      // The UTC days Advanced Analytics counted the member as active on.
      activeDays: activeDays.map(({ day }) => day),
      ...legal,
      // When two-factor sign-in was turned on; the secret and recovery codes
      // are credentials, never exported.
      twoFactor: { enabledAt: iso(mfa[0]?.enabledAt ?? null) },
      // Answers the member gave or can see, keyed by the field's stable key.
      // Staff-only fields are staff records, left out like moderator notes.
      profileFields: exportProfileFieldAnswers(
        profileFieldRows,
        profile?.language,
      ),
    };
  },

  erase: async ({ tx, userId }) => {
    // The follow rows cascade with the account; the counters they fed do not.
    await releaseMemberFollowCounters(tx, userId);
    // So do the totals built from the member's active days.
    await markMemberActiveDaysDirty(tx, userId);

    await tx.delete(core_logs).where(eq(core_logs.userId, userId));

    await tx
      .update(core_audit_logs)
      .set({ actorName: null, ipAddress: null })
      .where(eq(core_audit_logs.actorId, userId));
    await tx
      .update(core_audit_logs)
      .set({ targetLabel: null })
      .where(
        and(
          eq(core_audit_logs.pluginId, manifest.id),
          eq(core_audit_logs.targetType, "user"),
          eq(core_audit_logs.targetId, String(userId)),
        ),
      );
    // The name also stays behind in recorded renames and as the label of the
    // member's own staff permission entries.
    await tx
      .update(core_audit_logs)
      .set({
        changes: sql`${core_audit_logs.changes}
          || CASE WHEN ${core_audit_logs.changes} ? 'name' THEN '{"name":{"redacted":true}}'::jsonb ELSE '{}'::jsonb END
          || CASE WHEN ${core_audit_logs.changes} ? 'nameCode' THEN '{"nameCode":{"redacted":true}}'::jsonb ELSE '{}'::jsonb END`,
      })
      .where(
        and(
          eq(core_audit_logs.pluginId, manifest.id),
          eq(core_audit_logs.targetType, "user"),
          eq(core_audit_logs.targetId, String(userId)),
          sql`${core_audit_logs.changes} ?| ARRAY['name', 'nameCode']`,
        ),
      );
    await tx
      .update(core_audit_logs)
      .set({ targetLabel: null })
      .where(
        and(
          eq(core_audit_logs.pluginId, manifest.id),
          eq(core_audit_logs.targetType, "staff_entry"),
          sql`${core_audit_logs.metadata} ->> 'userId' = ${String(userId)}`,
        ),
      );

    await tx
      .update(core_payments)
      .set({ checkoutUrl: null })
      .where(eq(core_payments.userId, userId));
  },
});
