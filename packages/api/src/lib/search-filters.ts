import type { SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import {
  and,
  arrayContains,
  arrayOverlaps,
  eq,
  gte,
  inArray,
  lte,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { SearchQueryParams } from "@/models/search";

import { core_search_index, resolveSearchTextConfig } from "@/database/search";

const requestedTranslation = alias(
  core_search_index,
  "search_requested_translation",
);

const visibleCondition = (
  table: Record<"authorIds" | "isHidden" | "isPublic" | "itemType", PgColumn>,
  params: SearchQueryParams,
): SQL | undefined => {
  if (params.includePrivate) return undefined;

  const access = params.hiddenAccess;
  const viewer = or(
    access?.authorId === undefined
      ? undefined
      : arrayContains(table.authorIds, [access.authorId]),
    access?.itemTypes.length
      ? inArray(table.itemType, [...access.itemTypes])
      : undefined,
  );

  return viewer
    ? or(eq(table.isPublic, true), and(eq(table.isHidden, true), viewer))
    : eq(table.isPublic, true);
};

const fallbackLanguageConditions = (
  c: Context,
  params: SearchQueryParams,
  languageCode: string,
): SQL[] =>
  (params.languageFallbacks ?? []).flatMap(fallback => {
    const condition = and(
      eq(core_search_index.itemType, fallback.itemType),
      eq(core_search_index.languageCode, fallback.languageCode),
      notExists(
        c
          .get("db")
          .select({ id: requestedTranslation.id })
          .from(requestedTranslation)
          .where(
            and(
              eq(requestedTranslation.itemType, core_search_index.itemType),
              eq(requestedTranslation.itemId, core_search_index.itemId),
              eq(requestedTranslation.languageCode, languageCode),
              visibleCondition(requestedTranslation, params),
            ),
          )
          .offset(0),
      ),
    );

    return condition ? [condition] : [];
  });

/**
 * The languages a query can reach, by the text config their vectors are built
 * with. A row has the config of its own language, not the reader's: one without
 * a language is not stemmed, and a fallback is stemmed in the fallback's.
 */
const languagesByTextConfig = (
  params: SearchQueryParams,
): [config: string, languageCodes: string[]][] => {
  const languages = new Set([
    params.languageCode ?? "",
    "",
    ...(params.languageFallbacks ?? []).map(({ languageCode }) => languageCode),
  ]);
  const groups = new Map<string, string[]>();
  for (const language of languages) {
    const config = resolveSearchTextConfig(language);
    groups.set(config, [...(groups.get(config) ?? []), language]);
  }

  return [...groups];
};

const textQuery = (config: string, term: string): SQL =>
  sql`websearch_to_tsquery(${config}::regconfig, ${term})`;

/** One indexable `@@` per config, so Postgres can still use the GIN index. */
const matchesTerm = (
  params: SearchQueryParams,
  term: string,
): SQL | undefined => {
  const groups = languagesByTextConfig(params);
  const matches = (config: string) =>
    sql`"core_search_index"."search_vector" @@ ${textQuery(config, term)}`;
  if (groups.length === 1) return matches(groups[0][0]);

  return or(
    ...groups.map(([config, languages]) =>
      and(inArray(core_search_index.languageCode, languages), matches(config)),
    ),
  );
};

/** How well a row matches the term, in the config of the row's language. */
export const searchTermRank = (
  params: SearchQueryParams,
  term: string,
): SQL<number> => {
  const rank = (config: string) =>
    sql<number>`ts_rank("core_search_index"."search_vector", ${textQuery(config, term)})`;
  const [[config], ...others] = languagesByTextConfig(params);
  if (others.length === 0) return rank(config);

  return sql<number>`CASE ${sql.join(
    others.map(
      ([other, languages]) =>
        sql`WHEN ${inArray(core_search_index.languageCode, languages)} THEN ${rank(other)}`,
    ),
    sql` `,
  )} ELSE ${rank(config)} END`;
};

export const searchIndexFilters = (
  c: Context,
  params: SearchQueryParams,
): SQL | undefined => {
  const conditions: SQL[] = [];

  const term = params.term?.trim();
  if (term) {
    const matches = matchesTerm(params, term);
    if (matches) conditions.push(matches);
  }
  if (params.languageCode) {
    // Language-agnostic rows (empty `languageCode`) match every locale.
    const languageCondition = or(
      eq(core_search_index.languageCode, params.languageCode),
      eq(core_search_index.languageCode, ""),
      ...fallbackLanguageConditions(c, params, params.languageCode),
    );
    if (languageCondition) {
      conditions.push(languageCondition);
    }
  }
  if (params.itemTypes?.length) {
    conditions.push(inArray(core_search_index.itemType, params.itemTypes));
  }
  if (params.authorId !== undefined) {
    conditions.push(
      arrayContains(core_search_index.authorIds, [params.authorId]),
    );
  }
  if (params.authorIds?.length) {
    conditions.push(
      arrayOverlaps(core_search_index.authorIds, [...params.authorIds]),
    );
  }
  // Every selected tag is required: `tagIds @> ARRAY[...]`, answered by the
  // GIN index on `tagIds`.
  if (params.tagIds?.length) {
    conditions.push(
      sql`${core_search_index.tagIds} @> ${sql.param([...new Set(params.tagIds)])}::integer[]`,
    );
  }
  if (params.containerId !== undefined) {
    conditions.push(eq(core_search_index.containerId, params.containerId));
  }
  if (params.dateFrom) {
    conditions.push(gte(core_search_index.createdAt, params.dateFrom));
  }
  if (params.dateTo) {
    conditions.push(lte(core_search_index.createdAt, params.dateTo));
  }
  const visible = visibleCondition(core_search_index, params);
  if (visible) conditions.push(visible);
  // Every scope the item is filed in has to be one the viewer may read. An
  // empty list (nothing readable) still keeps items filed in no scope.
  if (params.accessScopes) {
    conditions.push(
      sql`${core_search_index.accessScopes} <@ ${sql.param([...params.accessScopes])}::text[]`,
    );
  }

  return conditions.length ? and(...conditions) : undefined;
};
