import type { Context } from "hono";

import { and, eq, inArray } from "drizzle-orm";

import { core_languages_words as words } from "@/database/languages";
import { multiLangValueSchema } from "@/lib/helpers/multi-lang";

export const reasonTranslations = multiLangValueSchema();

export const readReasonWords = async (
  c: Context,
  { pluginCode, tableName }: { pluginCode: string; tableName: string },
  rows: { id: number }[],
) => {
  const translations = rows.length
    ? await c
        .get("db")
        .select({
          itemId: words.itemId,
          languageCode: words.languageCode,
          value: words.value,
          variable: words.variable,
        })
        .from(words)
        .where(
          and(
            eq(words.pluginCode, pluginCode),
            eq(words.tableName, tableName),
            inArray(
              words.itemId,
              rows.map(row => row.id),
            ),
          ),
        )
    : [];
  const byReason = Map.groupBy(translations, word => word.itemId);
  return (id: number, variable: "description" | "message" | "title") =>
    (byReason.get(id) ?? [])
      .filter(word => word.variable === variable)
      .map(({ languageCode, value }) => ({ languageCode, value }));
};
