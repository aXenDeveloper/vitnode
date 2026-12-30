import type { Context } from "hono";

import { sha256Hex } from "@vitnode/api/content/auto-translate/sha256";
import { core_ai_runs } from "@vitnode/api/database/ai";
import { and, count, eq, gt, inArray, like, not } from "drizzle-orm";

/**
 * An idempotency key for a run: the same work is not paid for twice while one
 * attempt is still open, in any process. Core never frees a used key, not even
 * of a failed run, so every finished attempt moves the number on.
 */
export const nextRunKey = async (
  c: Context,
  userId: number,
  work: readonly unknown[],
): Promise<string> => {
  const base = `chats:${sha256Hex(JSON.stringify(work)).slice(0, 40)}`;
  const isOpen = and(
    inArray(core_ai_runs.status, ["reserved", "running"]),
    gt(core_ai_runs.leaseExpiresAt, new Date()),
  );
  const [row] = await c
    .get("db")
    .select({ finished: count() })
    .from(core_ai_runs)
    .where(
      and(
        eq(core_ai_runs.actorType, "user"),
        eq(core_ai_runs.userId, userId),
        like(core_ai_runs.idempotencyKey, `${base}:%`),
        isOpen && not(isOpen),
      ),
    );

  return `${base}:${(row?.finished ?? 0) + 1}`;
};
