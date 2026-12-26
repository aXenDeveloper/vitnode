import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { Db } from "./common";

import { grants } from "../database/downloads";
import { type Durations, periods } from "./policy";

interface Issue extends Durations {
  source: string;
  userId: number;
  editionId: number;
  renewalKey?: string;
  activationLimit: number;
}

const series = (input: Pick<Issue, "userId" | "editionId">, key: string) =>
  and(
    eq(grants.userId, input.userId),
    eq(grants.editionId, input.editionId),
    eq(grants.renewalKey, key),
    isNull(grants.revokedAt),
  );

/** Call inside the caller's transaction. A retried source can never undo a revocation. */
export const issueGrant = async (tx: Db, input: Issue) => {
  const { source, userId, editionId, renewalKey, activationLimit } = input;
  // Serialize even the first two purchases, when there is no previous row to lock.
  const key = JSON.stringify([
    "downloads",
    userId,
    editionId,
    renewalKey ?? source,
  ]);
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${key},0))`,
  );
  const [existing] = await tx
    .select()
    .from(grants)
    .where(eq(grants.source, source));
  if (existing) {
    if (existing.userId !== userId || existing.editionId !== editionId)
      throw new HTTPException(409);
    return { id: existing.id, modified: false };
  }
  const chain = renewalKey
    ? await tx
        .select()
        .from(grants)
        .where(series(input, renewalKey))
        .orderBy(asc(grants.id))
        .for("update")
    : [];
  if (chain.some(grant => grant.refundPending)) throw new HTTPException(409);
  const [row] = await tx
    .insert(grants)
    .values({
      source,
      userId,
      editionId,
      renewalKey,
      activationLimit,
      ...periods(new Date(), input, chain.at(-1)),
    })
    .returning({ id: grants.id });
  return { id: row.id, modified: true };
};

/** Reverse this purchase only. Earlier tranches with later renewals require review. */
export const revokeGrant = async (tx: Db, source: string) => {
  const [row] = await tx
    .select()
    .from(grants)
    .where(eq(grants.source, source))
    .for("update");
  if (!row) return null;
  if (row.revokedAt) return { id: row.id, modified: false };
  if (row.renewalKey) {
    const [later] = await tx
      .select({ id: grants.id })
      .from(grants)
      .where(and(series(row, row.renewalKey), gt(grants.id, row.id)))
      .limit(1);
    if (later) return null;
  }
  await tx
    .update(grants)
    .set({ revokedAt: new Date(), refundPending: false })
    .where(eq(grants.id, row.id));
  return { id: row.id, modified: true };
};
