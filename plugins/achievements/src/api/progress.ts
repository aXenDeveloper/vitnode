import type { EnvVitNode } from "@vitnode/api/middlewares/global.middleware";
import type { Context } from "hono";

import { and, eq } from "drizzle-orm";

import type { Badge } from "@/contract";

import {
  achievement_progress as progress,
  achievement_settings as settings,
} from "@/database/achievements";

import { earnedEvent } from "./builders";

/** Empty evidence on completion. No later event can emit a second award. */
export const advance = (
  row: { evidence: string[]; earnedAt: Date | null },
  key: string,
  goal: number,
) => {
  if (row.earnedAt || row.evidence.includes(key)) return null;
  const evidence = [...row.evidence, key];
  return evidence.length >= goal
    ? { earnedAt: new Date(), evidence: [] }
    : { earnedAt: null, evidence };
};

export const recordAction = async (
  c: Context<EnvVitNode>,
  rule: Badge,
  { userId, key }: { userId: number; key: string },
) => {
  if (
    !Number.isSafeInteger(userId) ||
    userId < 1 ||
    typeof key !== "string" ||
    !key ||
    key.length > 256
  )
    throw new Error(
      "Achievement credit needs a member and a stable action key.",
    );
  const ruleId = rule.id;
  const earned = await c.get("db").transaction(async tx => {
    const [config] = await tx
      .select({ enabled: settings.enabled })
      .from(settings)
      .where(eq(settings.ruleId, ruleId))
      .for("share");
    if (config && !config.enabled) return false;
    const match = and(eq(progress.userId, userId), eq(progress.ruleId, ruleId));
    await tx.insert(progress).values({ userId, ruleId }).onConflictDoNothing();
    const [row] = await tx.select().from(progress).where(match).for("update");
    if (!row) throw new Error("Missing member achievement.");
    const update = advance(row, key, rule.goal);
    if (!update) return false;
    await tx.update(progress).set(update).where(match);
    return update.earnedAt !== null;
  });
  if (earned) await c.get("events").emit(earnedEvent, { id: ruleId, userId });
};
