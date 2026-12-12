import type { Context } from "hono";

import { and, desc, eq, inArray, max, ne } from "drizzle-orm";

import type { RichTextDocument } from "@/content/rich-text/document";
import type { ContentDatabase } from "@/content/server/service";
import type { ModeratorContext } from "@/lib/moderation/access";
import type { BanKind, BanScope } from "@/lib/moderation/bans";
import type { WarningMessage } from "@/lib/moderation/warnings";

import { core_moderation_bans } from "@/database/bans";
import {
  core_sessions,
  core_sessions_known_devices,
} from "@/database/sessions";
import { core_users } from "@/database/users";
import { core_moderation_sanctions } from "@/database/warnings";
import {
  moderationBanCreatedEvent,
  moderationSanctionAppliedEvent,
} from "@/events/moderation";
import { writeAuditLog } from "@/lib/audit/write";
import { forgetBanList } from "@/lib/moderation/ban-list.server";
import { BAN_LIMITS, normalizeBanValue } from "@/lib/moderation/bans";
import { WARNING_LIMITS, WARNING_PERMISSIONS } from "@/lib/moderation/warnings";
import {
  hasWarningPermission,
  warningTargetRefusal,
} from "@/lib/moderation/warnings/access";
import { recordWarningAudit } from "@/lib/moderation/warnings/audit";
import { warningMessagePreview } from "@/lib/moderation/warnings/message";
import { forgetSuspension } from "@/lib/moderation/warnings/suspension";
import { accountSuspendedNotification } from "@/lib/notifications/core-types";
import { revokeSessions } from "@/models/session-revoke";

import { loadReportPeople } from "./people";
import { reportError } from "./reports";

const HOUR_MS = 60 * 60 * 1000;

/** How many of the member's most recently seen IPs the suspend dialog offers. */
const MEMBER_IPS_LIMIT = BAN_LIMITS.maxIpsPerSanction;

/** How many other accounts of one IP the dialog names. */
const OTHER_ACCOUNTS_SHOWN = 3;

interface SanctionTarget {
  email: string;
  id: number;
  ipAddress: null | string;
  name: string;
  roleId: number;
}

/**
 * The member a moderator may sanction directly: needs `can_manage_sanctions`,
 * and never themselves, a root-role holder or - unless the moderator holds a
 * root role - other staff.
 */
const authorizeSanctionTarget = async (
  c: Context,
  moderator: ModeratorContext,
  userId: number,
): Promise<SanctionTarget> => {
  if (
    !hasWarningPermission(moderator.set, WARNING_PERMISSIONS.manageSanctions)
  ) {
    throw reportError(403, { error: "forbidden" });
  }
  const [user] = await c
    .get("db")
    .select({
      email: core_users.email,
      id: core_users.id,
      ipAddress: core_users.ipAddress,
      name: core_users.name,
      roleId: core_users.roleId,
    })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1);
  if (!user) throw reportError(404, { error: "user_not_found" });

  const refusal = await warningTargetRefusal(c, moderator, user);
  if (refusal) throw reportError(403, { error: refusal });

  return user;
};

/** The IPs the member was last seen on, newest first, with the registration IP last. */
const knownIpsOf = async (c: Context, user: SanctionTarget) => {
  const devices = core_sessions_known_devices;
  const lastSeen = max(devices.lastSeen);
  const rows = await c
    .get("db")
    .select({ ipAddress: devices.ipAddress, lastSeen })
    .from(core_sessions)
    .innerJoin(devices, eq(devices.id, core_sessions.deviceId))
    .where(eq(core_sessions.userId, user.id))
    .groupBy(devices.ipAddress)
    .orderBy(desc(lastSeen))
    .limit(MEMBER_IPS_LIMIT);

  const ips = new Map<string, { lastSeen: Date | null; registration: boolean }>(
    rows.map(row => [
      row.ipAddress,
      { lastSeen: row.lastSeen ?? null, registration: false },
    ]),
  );
  if (user.ipAddress) {
    const known = ips.get(user.ipAddress);
    if (known) known.registration = true;
    else if (ips.size < MEMBER_IPS_LIMIT) {
      ips.set(user.ipAddress, { lastSeen: null, registration: true });
    }
  }

  return ips;
};

/** Which other members used each of `ips`: in a session, or at registration. */
const otherAccountsOf = async (
  c: Context,
  userId: number,
  ips: string[],
): Promise<Map<string, number[]>> => {
  const accounts = new Map<string, Set<number>>(
    ips.map(ip => [ip, new Set<number>()]),
  );
  if (ips.length === 0) return new Map();

  const db = c.get("db");
  const devices = core_sessions_known_devices;
  const [sessionRows, registrationRows] = await Promise.all([
    db
      .selectDistinct({
        ipAddress: devices.ipAddress,
        userId: core_sessions.userId,
      })
      .from(core_sessions)
      .innerJoin(devices, eq(devices.id, core_sessions.deviceId))
      .where(
        and(inArray(devices.ipAddress, ips), ne(core_sessions.userId, userId)),
      ),
    db
      .select({ ipAddress: core_users.ipAddress, userId: core_users.id })
      .from(core_users)
      .where(
        and(inArray(core_users.ipAddress, ips), ne(core_users.id, userId)),
      ),
  ]);
  for (const row of [...sessionRows, ...registrationRows]) {
    if (row.ipAddress) accounts.get(row.ipAddress)?.add(row.userId);
  }

  return new Map(
    [...accounts].map(([ip, users]) => [ip, [...users].sort((a, b) => a - b)]),
  );
};

/**
 * What the suspend dialog offers to ban with a suspension: the member's email
 * and the IPs they were last seen on, each with how many other accounts used
 * it. Needs `can_manage_sanctions`, like the suspension itself.
 */
export const loadMemberBanCandidates = async (
  c: Context,
  moderator: ModeratorContext,
  userId: number,
) => {
  const user = await authorizeSanctionTarget(c, moderator, userId);
  const ips = await knownIpsOf(c, user);
  const others = await otherAccountsOf(c, user.id, [...ips.keys()]);
  const people = await loadReportPeople(
    c,
    [...others.values()].flatMap(ids => ids.slice(0, OTHER_ACCOUNTS_SHOWN)),
  );

  return {
    email: user.email,
    ips: [...ips].map(([ipAddress, seen]) => {
      const ids = others.get(ipAddress) ?? [];

      return {
        ipAddress,
        lastSeen: seen.lastSeen,
        registration: seen.registration,
        otherAccounts: ids.length,
        others: ids.slice(0, OTHER_ACCOUNTS_SHOWN).flatMap(id => {
          const person = people.get(id);

          return person ? [person] : [];
        }),
      };
    }),
  };
};

export interface SuspendMemberInput {
  ban: null | { email: boolean; ips: string[]; scope: BanScope };
  /** `null` for an indefinite suspension. */
  endsAt: Date | null;
  message: WarningMessage;
  revokeSessions: boolean;
  staffNote: null | RichTextDocument;
  userId: number;
}

const banValuesOf = async (
  c: Context,
  user: SanctionTarget,
  ban: NonNullable<SuspendMemberInput["ban"]>,
): Promise<{ kind: BanKind; value: string }[]> => {
  const values: { kind: BanKind; value: string }[] = [];
  if (ban.email) {
    const value = normalizeBanValue("email", user.email);
    if (value) values.push({ kind: "email", value });
  }
  if (ban.ips.length > 0) {
    // A moderator bans the member's own IPs only; any other range is an
    // admin's call on the ban list.
    const known = await knownIpsOf(c, user);
    const seen = new Set<string>();
    for (const ip of ban.ips) {
      if (!known.has(ip)) throw reportError(400, { error: "unknown_ip" });
      const value = normalizeBanValue("ip", ip);
      if (!value) throw reportError(400, { error: "unknown_ip" });
      if (seen.has(value)) continue;
      seen.add(value);
      values.push({ kind: "ip", value });
    }
  }

  return values;
};

/**
 * Suspends a member directly - no warning, no points - and, for "Suspend and
 * ban", adds their email and chosen IPs to the ban list. The sanction, the
 * bans, the audit entries and the notification commit together. Bans whose
 * value is already listed are left as they are. After the commit the
 * member's suspension and the ban list are dropped from the cache, their
 * sessions are revoked when asked, and the events are emitted.
 */
export const suspendMember = async (
  c: Context,
  moderator: ModeratorContext,
  input: SuspendMemberInput,
): Promise<{ banIds: number[]; endsAt: Date | null; sanctionId: number }> => {
  const user = await authorizeSanctionTarget(c, moderator, input.userId);

  const requestTime = Date.now();
  if (input.endsAt) {
    const at = input.endsAt.getTime();
    if (
      at <= requestTime ||
      at > requestTime + WARNING_LIMITS.maxDurationHours * HOUR_MS
    ) {
      throw reportError(400, { error: "invalid_duration" });
    }
  }
  const banValues = input.ban ? await banValuesOf(c, user, input.ban) : [];
  const scope = input.ban?.scope ?? "all";

  const result = await c.get("db").transaction(async (tx: ContentDatabase) => {
    const now = new Date();
    const [sanction] = await tx
      .insert(core_moderation_sanctions)
      .values({
        createdById: moderator.user.id,
        endsAt: input.endsAt,
        message: input.message,
        source: "manual",
        staffNote: input.staffNote,
        startsAt: now,
        type: "suspension",
        userId: user.id,
      })
      .returning({ id: core_moderation_sanctions.id });

    const bans =
      banValues.length > 0
        ? await tx
            .insert(core_moderation_bans)
            .values(
              banValues.map(({ kind, value }) => ({
                createdById: moderator.user.id,
                kind,
                sanctionId: sanction.id,
                scope,
                value,
              })),
            )
            .onConflictDoNothing({
              target: [core_moderation_bans.kind, core_moderation_bans.value],
            })
            .returning({
              id: core_moderation_bans.id,
              kind: core_moderation_bans.kind,
            })
        : [];

    await recordWarningAudit(c, tx, {
      action: "sanction.applied",
      metadata: {
        banIds: bans.map(ban => ban.id),
        endsAt: input.endsAt?.toISOString() ?? null,
        sanctionId: sanction.id,
        sessionsRevoked: input.revokeSessions,
        source: "manual",
      },
      user,
    });
    for (const ban of bans) {
      await writeAuditLog(
        c,
        {
          action: "ban.created",
          area: "moderator",
          metadata: { kind: ban.kind, sanctionId: sanction.id, scope },
          target: { id: ban.id, label: ban.kind, type: "ban" },
        },
        tx,
      );
    }

    await c.get("notifications").publish({
      actorId: null,
      data: {
        endsAt: input.endsAt?.toISOString() ?? null,
        message: warningMessagePreview(input.message),
        sanctionId: sanction.id,
      },
      idempotencyKey: `sanction:${sanction.id}`,
      recipients: [user.id],
      tx,
      type: accountSuspendedNotification,
    });

    return { bans, sanctionId: sanction.id };
  });

  await forgetSuspension(c, user.id, { disconnect: true });
  if (result.bans.length > 0) await forgetBanList(c);
  if (input.revokeSessions) await revokeSessions(c, { userId: user.id });

  const events = c.get("events");
  await events.emit(moderationSanctionAppliedEvent, {
    endsAt: input.endsAt?.toISOString() ?? null,
    sanctionId: result.sanctionId,
    source: "manual",
    thresholdId: null,
    type: "suspension",
    userId: user.id,
    warningId: null,
  });
  await Promise.all(
    result.bans.map(
      async ban =>
        await events.emit(moderationBanCreatedEvent, {
          banId: ban.id,
          kind: ban.kind,
          sanctionId: result.sanctionId,
          scope,
        }),
    ),
  );

  return {
    banIds: result.bans.map(ban => ban.id),
    endsAt: input.endsAt,
    sanctionId: result.sanctionId,
  };
};
