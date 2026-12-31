import type { Context } from "hono";

import { and, asc, eq, gt, inArray, isNotNull, ne, or, sql } from "drizzle-orm";

import { core_reactions, core_reactions_entries } from "@/database/reactions";
import { core_users } from "@/database/users";
import { reputationChangedEvent } from "@/events/reactions";

const BATCH = 500;

/** Authors who received reaction `reactionId`, for a recount after it changes. */
export const authorsOfReaction = async (
  c: Context,
  reactionId: number,
  db: Pick<Context["var"]["db"], "selectDistinct"> = c.get("db"),
): Promise<number[]> => {
  const rows = await db
    .selectDistinct({ userId: core_reactions_entries.targetAuthorId })
    .from(core_reactions_entries)
    .where(
      and(
        eq(core_reactions_entries.reactionId, reactionId),
        isNotNull(core_reactions_entries.targetAuthorId),
      ),
    );

  return rows.flatMap(row => (row.userId === null ? [] : [row.userId]));
};

/**
 * Sets the reputation of `userIds` (everyone, without it) to the sum of the
 * current points of the reactions they received, in batches of 500, and emits
 * `reputation.changed` for every total that moved, unless `quiet`. However
 * often it runs, it never adds points twice. Server-only.
 */
export const recountReputation = async (
  c: Context,
  userIds?: readonly number[],
  { quiet = false }: { quiet?: boolean } = {},
): Promise<number> => {
  const db = c.get("db");
  const ids = userIds ? [...new Set(userIds)] : undefined;
  let changed = 0;
  let after: number | undefined;
  for (let offset = 0; !ids || offset < ids.length; offset += BATCH) {
    const where = ids
      ? inArray(core_users.id, ids.slice(offset, offset + BATCH))
      : and(
          after === undefined ? undefined : gt(core_users.id, after),
          or(
            ne(core_users.reputation, 0),
            inArray(
              core_users.id,
              db
                .select({ id: core_reactions_entries.targetAuthorId })
                .from(core_reactions_entries)
                .where(isNotNull(core_reactions_entries.targetAuthorId)),
            ),
          ),
        );
    const { users, updates } = await db.transaction(async tx => {
      // Lock in ID order before reading reactions. Concurrent deltas either
      // commit before the sum or are applied on top of it after this commit.
      const users = await tx
        .select({ id: core_users.id, reputation: core_users.reputation })
        .from(core_users)
        .where(where)
        .orderBy(asc(core_users.id))
        .limit(BATCH)
        .for("no key update");
      if (!users.length) return { users, updates: [] };
      const author = core_reactions_entries.targetAuthorId;
      const sums = await tx
        .select({
          total: sql<number>`coalesce(sum(${core_reactions.points}), 0)::int`,
          userId: author,
        })
        .from(core_reactions_entries)
        .innerJoin(
          core_reactions,
          eq(core_reactions.id, core_reactions_entries.reactionId),
        )
        .where(
          inArray(
            author,
            users.map(user => user.id),
          ),
        )
        .groupBy(author);
      const totals = new Map(sums.map(row => [row.userId, row.total]));
      const updates = users.flatMap(({ id, reputation }) => {
        const total = totals.get(id) ?? 0;
        return total === reputation
          ? []
          : [{ userId: id, total, delta: total - reputation }];
      });
      if (updates.length) {
        const values = updates.map(
          ({ userId, total }) => sql`(${userId}::int,${total}::int)`,
        );
        await tx.execute(sql`UPDATE ${core_users} AS u SET reputation = v.total
          FROM (VALUES ${sql.join(values, sql`, `)}) AS v(id,total) WHERE u.id = v.id`);
      }
      return { users, updates };
    });
    for (const entry of quiet ? [] : updates) {
      // Events go out one at a time, in order.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await c
        .get("events")
        .emit(reputationChangedEvent, { ...entry, reason: "recount" });
    }
    changed += updates.length;
    if (!ids && users.length < BATCH) break;
    after = users.at(-1)?.id;
  }
  return changed;
};
