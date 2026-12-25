import type { ContentPublicHiddenAccess } from "@vitnode/api/content/server";
import type { EnvVitNode } from "@vitnode/api/middlewares/global.middleware";
import type { SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import {
  contentPublicListCondition,
  contentTranslationPublicationColumns,
  findContentLanguage,
  listContentLanguages,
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

/** Every translation of every article, public or not. */
export const postTranslations = translationTable;

/** The published condition of one translation of an article. */
export const publicPostTranslation = (): SQL | undefined =>
  publishedCondition(
    contentTranslationPublicationColumns(definition, translationColumns),
  );

/** Published, and translated into at least one of `languageIds`. */
const publicPostInLanguages = (
  c: Context,
  languageIds: number[],
  hidden?: ContentPublicHiddenAccess,
): SQL | undefined =>
  and(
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
            inArray(translationColumns.languageId, languageIds),
            publicPostTranslation(),
          ),
        ),
    ),
  );

/** Articles with a public page in at least one language the site serves. */
export const publicPostCondition = async (
  c: Context,
): Promise<SQL | undefined> => {
  const languages = await listContentLanguages(c);

  return publicPostInLanguages(
    c,
    languages.filter(language => language.isEnabled).map(({ id }) => id),
  );
};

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

  return publicPostInLanguages(c, languages, hidden);
};
