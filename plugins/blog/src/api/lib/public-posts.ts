import type { ContentPublicHiddenAccess } from "@vitnode/api/content/server";
import type { EnvVitNode } from "@vitnode/api/middlewares/global.middleware";
import type { SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import {
  contentPublicListCondition,
  contentTranslationPublicationColumns,
  findContentLanguage,
  publishedCondition,
} from "@vitnode/api/content/server";
import { and, eq, exists, inArray, sql } from "drizzle-orm";

import { postContent } from "@/database/posts";

const { definition } = postContent;
const columns = postContent.columns as Record<string, PgColumn>;
const translationColumns = postContent.translationColumns as Record<
  string,
  PgColumn
>;
const translationTable = postContent.translationTable;
if (!translationTable) {
  throw new Error(
    "Blog articles are localized, so they have a translation table.",
  );
}

export const publicPostConditionIn = async (
  c: Context<EnvVitNode>,
  locale: string | undefined,
  hidden?: ContentPublicHiddenAccess,
): Promise<null | SQL | undefined> => {
  const { defaultLocale, fallback } = definition.localization;
  const requested = await findContentLanguage(c, locale ?? defaultLocale);
  if (!requested?.isEnabled) return null;

  const fallbackTo =
    fallback === "default" && requested.locale !== defaultLocale
      ? await findContentLanguage(c, defaultLocale)
      : null;
  const languages = [requested.id];
  if (fallbackTo && fallbackTo.id !== requested.id)
    languages.push(fallbackTo.id);

  return and(
    contentPublicListCondition(
      { advanced: postContent.advanced, columns, definition },
      hidden,
    ),
    exists(
      c
        .get("db")
        .select({ one: sql`1` })
        .from(translationTable)
        .where(
          and(
            eq(translationColumns.itemId, columns.id),
            inArray(translationColumns.languageId, languages),
            publishedCondition(
              contentTranslationPublicationColumns(
                definition,
                translationColumns,
              ),
            ),
          ),
        ),
    ),
  );
};
