import type { Context } from "hono";

import {
  and,
  asc,
  count,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  notExists,
  or,
  type SQL,
  sql,
} from "drizzle-orm";

import { core_users_deletions } from "@/database/account-deletions";
import { core_users, core_users_secondary_roles } from "@/database/users";
import { core_moderation_sanctions } from "@/database/warnings";

import type { BulkMailAudience, BulkMailKind } from "./const";

type Database = Omit<Context["var"]["db"], "$client">;

/** What a mail needs to address the right members. */
export interface BulkMailTarget {
  audience: BulkMailAudience;
  kind: BulkMailKind;
}

/** One member a mail is sent to. */
export interface BulkMailRecipient {
  email: string;
  id: number;
  language: string;
  name: string;
  nameCode: string;
}

/**
 * The `WHERE` of a mail's audience on `core_users`: the admin's filters plus
 * the rules no filter can turn off - suspended members and accounts pending
 * deletion are left out, unverified addresses unless `emailVerifiedOnly` is
 * `false`, and members without the opt-in for a newsletter. Evaluated again
 * by every batch, so a member who unsubscribes mid-send is skipped.
 */
export const bulkMailAudienceWhere = (
  db: Database,
  { audience, kind }: BulkMailTarget,
  now: Date = new Date(),
): SQL => {
  const sanctions = core_moderation_sanctions;
  const conditions: (SQL | undefined)[] = [
    kind === "newsletter" ? eq(core_users.newsletter, true) : undefined,
    audience.emailVerifiedOnly === false
      ? undefined
      : eq(core_users.emailVerified, true),
    audience.languages && audience.languages.length > 0
      ? inArray(core_users.language, audience.languages)
      : undefined,
    audience.joinedAfter
      ? gte(core_users.createdAt, new Date(audience.joinedAfter))
      : undefined,
    audience.joinedBefore
      ? lt(core_users.createdAt, new Date(audience.joinedBefore))
      : undefined,
    audience.lastSeenAfter
      ? gte(core_users.lastSeenAt, new Date(audience.lastSeenAfter))
      : undefined,
    audience.lastSeenBefore
      ? or(
          isNull(core_users.lastSeenAt),
          lt(core_users.lastSeenAt, new Date(audience.lastSeenBefore)),
        )
      : undefined,
    notExists(
      db
        .select({ one: sql`1` })
        .from(sanctions)
        .where(
          and(
            eq(sanctions.userId, core_users.id),
            eq(sanctions.type, "suspension"),
            isNull(sanctions.revokedAt),
            lte(sanctions.startsAt, now),
            or(isNull(sanctions.endsAt), gt(sanctions.endsAt, now)),
          ),
        ),
    ),
    notExists(
      db
        .select({ one: sql`1` })
        .from(core_users_deletions)
        .where(
          and(
            eq(core_users_deletions.userId, core_users.id),
            eq(core_users_deletions.status, "pending"),
          ),
        ),
    ),
  ];

  if (audience.roleIds && audience.roleIds.length > 0) {
    conditions.push(
      or(
        inArray(core_users.roleId, audience.roleIds),
        exists(
          db
            .select({ one: sql`1` })
            .from(core_users_secondary_roles)
            .where(
              and(
                eq(core_users_secondary_roles.userId, core_users.id),
                inArray(core_users_secondary_roles.roleId, audience.roleIds),
              ),
            ),
        ),
      ),
    );
  }

  return and(...conditions) ?? sql`true`;
};

/** How many members a mail would reach right now. */
export const countBulkMailAudience = async (
  c: Context,
  target: BulkMailTarget,
): Promise<number> => {
  const db = c.get("db");
  const [row] = await db
    .select({ total: count() })
    .from(core_users)
    .where(bulkMailAudienceWhere(db, target));

  return row?.total ?? 0;
};

/** The next `limit` recipients after `afterUserId`, in id order. */
export const selectBulkMailRecipients = async (
  c: Context,
  target: BulkMailTarget,
  { afterUserId, limit }: { afterUserId: number; limit: number },
): Promise<BulkMailRecipient[]> => {
  const db = c.get("db");

  return await db
    .select({
      email: core_users.email,
      id: core_users.id,
      language: core_users.language,
      name: core_users.name,
      nameCode: core_users.nameCode,
    })
    .from(core_users)
    .where(
      and(gt(core_users.id, afterUserId), bulkMailAudienceWhere(db, target)),
    )
    .orderBy(asc(core_users.id))
    .limit(limit);
};
