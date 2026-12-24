import type { SQL } from "drizzle-orm";

import { and, asc, desc, eq, gte, ne, sql } from "drizzle-orm";

import type { ContentDatabase } from "@/content/server/service";

import { core_moderation_reports } from "@/database/moderation";

import { reportNotFound } from "./reports";

const table = core_moderation_reports;

/**
 * A report's place on the board, highest first: the rank a moderator gave it,
 * or its creation time in seconds. Keep it in step with the table's indexes.
 */
export const reportRank = sql<string>`coalesce(${table.boardRank}, extract(epoch from ${table.createdAt}))`;

export const byReportRank = [desc(reportRank), desc(table.id)];

const RANK_LOCK = "core_moderation_reports:board_rank";

// `numeric` halves exactly, so a gap never runs out of room.
const between = (left: SQL, right: SQL): SQL => sql`(${left} + ${right}) * 0.5`;

const setRank = async (
  tx: ContentDatabase,
  rank: SQL,
  where: SQL | undefined,
): Promise<void> => {
  await tx
    .update(table)
    // Its place says nothing about the report, so `updatedAt` and `version` stay.
    .set({ boardRank: rank, updatedAt: sql`${table.updatedAt}` })
    .where(where);
};

/**
 * Puts a report directly above or below another one. Ranks are shared by every
 * column, so the two stay in this order wherever they are shown together.
 *
 * @throws a `404` when `anchorId` is gone.
 */
export const placeReport = async (
  tx: ContentDatabase,
  {
    anchorId,
    reportId,
    side,
  }: { anchorId: number; reportId: number; side: "above" | "below" },
): Promise<void> => {
  // Two moves into one gap would otherwise get the same rank.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${RANK_LOCK}))`);

  const [anchor] = await tx
    .select({ id: table.id, rank: reportRank })
    .from(table)
    .where(eq(table.id, anchorId))
    .limit(1);
  if (!anchor) throw reportNotFound();

  const anchorRank = sql`${anchor.rank}::numeric`;
  const place = sql`(${reportRank}, ${table.id})`;
  const anchorPlace = sql`(${anchorRank}, ${anchor.id}::integer)`;
  const others = ne(table.id, reportId);
  const [neighbour] = await tx
    .select({
      id: table.id,
      isTied: sql<boolean>`${reportRank} = ${anchorRank}`,
      rank: reportRank,
    })
    .from(table)
    .where(
      and(
        others,
        side === "above"
          ? sql`${place} > ${anchorPlace}`
          : sql`${place} < ${anchorPlace}`,
      ),
    )
    .orderBy(
      ...(side === "above" ? [asc(reportRank), asc(table.id)] : byReportRank),
    )
    .limit(1);

  const target = eq(table.id, reportId);
  if (!neighbour) {
    await setRank(
      tx,
      side === "above" ? sql`${anchorRank} + 1` : sql`${anchorRank} - 1`,
      target,
    );

    return;
  }

  if (!neighbour.isTied) {
    await setRank(
      tx,
      between(anchorRank, sql`${neighbour.rank}::numeric`),
      target,
    );

    return;
  }

  // Both were created at the same instant, so there is no gap between them.
  // Lift the upper one, and what ties with it above, to open one.
  const upperId = side === "above" ? neighbour.id : anchor.id;
  const [higher] = await tx
    .select({ rank: reportRank })
    .from(table)
    .where(and(others, sql`${reportRank} > ${anchorRank}`))
    .orderBy(asc(reportRank))
    .limit(1);
  const lifted = higher
    ? between(anchorRank, sql`${higher.rank}::numeric`)
    : sql`${anchorRank} + 1`;
  await setRank(
    tx,
    lifted,
    and(others, sql`${reportRank} = ${anchorRank}`, gte(table.id, upperId)),
  );
  await setRank(tx, between(anchorRank, lifted), target);
};
