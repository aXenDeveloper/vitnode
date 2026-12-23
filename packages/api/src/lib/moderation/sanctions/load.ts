import type { Column } from "drizzle-orm";
import type { Context } from "hono";

import { and, asc, eq, gt, inArray, isNull, lte, or } from "drizzle-orm";

import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
import {
  core_moderation_role_sanctions,
  core_moderation_sanctions,
} from "@/database/warnings";
import { createRequestMemo } from "@/lib/request-scope";
import { forEachSqlBatch } from "@/lib/sql-batches";

import type {
  ActiveSanction,
  ContentAuthorStanding,
  SanctionImpact,
} from "./policy";

import { contentAuthorStandingOf, summarizeSanctions } from "./policy";

type Db = Omit<Context["var"]["db"], "$client">;

type SanctionColumns = Record<"endsAt" | "revokedAt" | "startsAt", Column>;

/** {@link isSanctionActiveAt} as SQL, for either table. */
export const activeSanctionCondition = (table: SanctionColumns, now: Date) =>
  and(
    isNull(table.revokedAt),
    lte(table.startsAt, now),
    or(isNull(table.endsAt), gt(table.endsAt, now)),
  );

/** Which of `userIds` hold a root role, as their primary or a secondary one. */
export const findRootHolders = async (
  db: Pick<Db, "selectDistinct">,
  userIds: readonly number[],
): Promise<Set<number>> => {
  const roots = new Set<number>();
  await forEachSqlBatch([...new Set(userIds)], 1, async page => {
    const rows = await db
      .selectDistinct({ id: core_users.id })
      .from(core_users)
      .leftJoin(
        core_users_secondary_roles,
        eq(core_users_secondary_roles.userId, core_users.id),
      )
      .innerJoin(
        core_roles,
        and(
          eq(core_roles.root, true),
          or(
            eq(core_roles.id, core_users.roleId),
            eq(core_roles.id, core_users_secondary_roles.roleId),
          ),
        ),
      )
      .where(inArray(core_users.id, page));
    for (const row of rows) roots.add(row.id);
  });

  return roots;
};

/**
 * The sanctions that apply to each of `userIds` at `now`: those on the account
 * and those on the roles the database says they hold now. A member with a root
 * role inherits none. Read live, in at most three queries per 500 members,
 * however many roles they have. Server-only.
 *
 * Members without any are missing from the map.
 */
export const loadActiveSanctions = async (
  db: Pick<Db, "select" | "selectDistinct">,
  userIds: readonly number[],
  now: Date = new Date(),
): Promise<Map<number, ActiveSanction[]>> => {
  const result = new Map<number, ActiveSanction[]>();
  const add = (userId: number, sanction: ActiveSanction) => {
    result.set(userId, [...(result.get(userId) ?? []), sanction]);
  };
  const account = core_moderation_sanctions;
  const role = core_moderation_role_sanctions;

  await forEachSqlBatch([...new Set(userIds)], 1, async page => {
    const [ofAccounts, ofRoles] = await Promise.all([
      db
        .select({
          endsAt: account.endsAt,
          id: account.id,
          startsAt: account.startsAt,
          type: account.type,
          userId: account.userId,
        })
        .from(account)
        .where(
          and(
            inArray(account.userId, page),
            activeSanctionCondition(account, now),
          ),
        ),
      db
        .selectDistinct({
          endsAt: role.endsAt,
          id: role.id,
          roleId: role.roleId,
          startsAt: role.startsAt,
          type: role.type,
          userId: core_users.id,
        })
        .from(core_users)
        .leftJoin(
          core_users_secondary_roles,
          eq(core_users_secondary_roles.userId, core_users.id),
        )
        .innerJoin(
          role,
          or(
            eq(role.roleId, core_users.roleId),
            eq(role.roleId, core_users_secondary_roles.roleId),
          ),
        )
        .where(
          and(inArray(core_users.id, page), activeSanctionCondition(role, now)),
        ),
    ]);
    const roots =
      ofRoles.length > 0
        ? await findRootHolders(
            db,
            ofRoles.map(row => row.userId),
          )
        : new Set<number>();

    for (const { userId, ...row } of ofAccounts) {
      add(userId, { ...row, roleId: null, scope: "account" });
    }
    for (const { userId, ...row } of ofRoles) {
      if (!roots.has(userId)) add(userId, { ...row, scope: "role" });
    }
  });

  return result;
};

const memo = createRequestMemo<readonly ActiveSanction[]>();

/**
 * What applies to one member now, strongest first - see
 * {@link summarizeSanctions}. Read from the database once per request, and
 * never kept longer, so a sanction or a role change counts on the next request
 * without waiting for a cache.
 *
 * `fresh` skips what the request remembered. Use it on a WebSocket, whose
 * context outlives the request. Before a write use
 * {@link lockContentAuthorStanding}. Server-only.
 */
export const findSanctions = async (
  c: Context,
  userId: number,
  { fresh = false, now = new Date() }: { fresh?: boolean; now?: Date } = {},
): Promise<SanctionImpact[]> => {
  const load = async () =>
    (await loadActiveSanctions(c.get("db"), [userId], now)).get(userId) ?? [];

  return summarizeSanctions(
    fresh ? await load() : await memo.get(c, String(userId), load),
    now,
  );
};

/** Drops what this request remembered, after it changed a sanction or a role. */
export const forgetSanctions = (c: Context): void => {
  memo.forget(c);
};

/**
 * What a member's sanctions leave of their own writes, for a plugin route that
 * writes a member's content without the public-write service: `refused`,
 * `approval` (it has to wait for another person) or `allowed`, which grants
 * nothing. For showing what is possible; decide the write itself with
 * {@link lockContentAuthorStanding}. Server-only.
 */
export const contentAuthorStanding = async (
  c: Context,
  userId: number,
): Promise<ContentAuthorStanding> =>
  contentAuthorStandingOf(await findSanctions(c, userId));

/**
 * {@link contentAuthorStanding} inside the write's transaction, kept from
 * changing until it ends. Call it before locking any content row.
 *
 * Lock order everywhere: the member's row, the rows of their roles by id, then
 * content rows and submissions. Here they are `KEY SHARE`, which any number of
 * writers hold at once and which plain updates do not wait for. Applying or
 * lifting a sanction, and changing someone's roles, takes `FOR UPDATE` on the
 * one member or role: it waits for writes already past this point, and the next
 * write reads its result. Server-only.
 */
export const lockContentAuthorStanding = async (
  tx: Db,
  userId: number,
): Promise<ContentAuthorStanding> => {
  const held = await tx
    .select({
      primary: core_users.roleId,
      secondary: core_users_secondary_roles.roleId,
    })
    .from(core_users)
    .leftJoin(
      core_users_secondary_roles,
      eq(core_users_secondary_roles.userId, core_users.id),
    )
    .where(eq(core_users.id, userId))
    .for("key share", { of: core_users });
  const roleIds = [
    ...new Set(held.flatMap(row => [row.primary, row.secondary])),
  ].filter(id => id !== null);
  if (roleIds.length > 0) {
    await tx
      .select({ id: core_roles.id })
      .from(core_roles)
      .where(inArray(core_roles.id, roleIds))
      .orderBy(asc(core_roles.id))
      .for("key share");
  }
  const now = new Date();

  return contentAuthorStandingOf(
    summarizeSanctions(
      (await loadActiveSanctions(tx, [userId], now)).get(userId) ?? [],
      now,
    ),
  );
};
