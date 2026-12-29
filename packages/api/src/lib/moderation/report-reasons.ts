import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { asc } from "drizzle-orm";

import { core_moderation_report_reasons } from "@/database/moderation";

import { readReasonWords, reasonTranslations } from "./reason-words";

export const REPORT_REASON_WORDS = {
  pluginCode: "core",
  tableName: "core_moderation_report_reasons",
} as const;

export type ReportReasonWordVariable = "description" | "title";

export const reportReasonSchema = z.object({
  id: z.number(),
  code: z.string(),
  requiresDetails: z.boolean(),
  position: z.number(),
  title: reasonTranslations,
  description: reasonTranslations,
});

export type ReportReason = z.infer<typeof reportReasonSchema>;

export const listReportReasons = async (
  c: Context,
): Promise<ReportReason[]> => {
  const rows = await c
    .get("db")
    .select({
      code: core_moderation_report_reasons.code,
      id: core_moderation_report_reasons.id,
      position: core_moderation_report_reasons.position,
      requiresDetails: core_moderation_report_reasons.requiresDetails,
    })
    .from(core_moderation_report_reasons)
    .orderBy(
      asc(core_moderation_report_reasons.position),
      asc(core_moderation_report_reasons.id),
    );
  const pick = await readReasonWords(c, REPORT_REASON_WORDS, rows);

  return rows.map(row => ({
    ...row,
    description: pick(row.id, "description"),
    title: pick(row.id, "title"),
  }));
};
