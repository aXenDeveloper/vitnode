import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { and, asc, eq } from "drizzle-orm";

import { core_moderation_warning_reasons } from "@/database/warnings";

import { readReasonWords, reasonTranslations } from "../reason-words";

export const WARNING_REASON_WORDS = {
  pluginCode: "core",
  tableName: "core_moderation_warning_reasons",
} as const;

export type WarningReasonWordVariable = "description" | "message" | "title";

export const warningReasonSchema = z.object({
  id: z.number(),
  points: z.number(),
  expiresAfterHours: z.number().nullable(),
  enabled: z.boolean(),
  position: z.number(),
  title: reasonTranslations,
  description: reasonTranslations,
  message: reasonTranslations,
});

export type WarningReason = z.infer<typeof warningReasonSchema>;

/** Every warning reason in display order, with its words; `enabledOnly` for new warnings. */
export const listWarningReasons = async (
  c: Context,
  { enabledOnly = false, id }: { enabledOnly?: boolean; id?: number } = {},
): Promise<WarningReason[]> => {
  const table = core_moderation_warning_reasons;
  const rows = await c
    .get("db")
    .select({
      enabled: table.enabled,
      expiresAfterHours: table.expiresAfterHours,
      id: table.id,
      points: table.points,
      position: table.position,
    })
    .from(table)
    .where(
      and(
        enabledOnly ? eq(table.enabled, true) : undefined,
        id === undefined ? undefined : eq(table.id, id),
      ),
    )
    .orderBy(asc(table.position), asc(table.id));
  const pick = await readReasonWords(c, WARNING_REASON_WORDS, rows);

  return rows.map(row => ({
    ...row,
    description: pick(row.id, "description"),
    message: pick(row.id, "message"),
    title: pick(row.id, "title"),
  }));
};
