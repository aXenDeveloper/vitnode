import type { Context } from "hono";

import { asc, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { defineCacheEntry } from "@/builders";
import { core_moderation_word_filters } from "@/database/content-filters";

import type { WordFilterRule } from "./const";
import type { CompiledWordFilter } from "./matcher";

import { zodWordFilterRule } from "./const";
import { compileWordFilters } from "./matcher";

const filtersCache = defineCacheEntry({
  name: "moderation.word-filters",
  version: 1,
  schema: z.array(zodWordFilterRule),
  ttlSeconds: 300,
});

/** Every word filter, enabled or not, oldest first. Server-only. */
export const readWordFilters = async (c: Context) =>
  await c
    .get("db")
    .select()
    .from(core_moderation_word_filters)
    .orderBy(asc(core_moderation_word_filters.id));

const toRule = (
  row: Awaited<ReturnType<typeof readWordFilters>>[number],
): WordFilterRule => ({
  action: row.action,
  applyToProfiles: row.applyToProfiles,
  enabled: row.enabled,
  id: row.id,
  match: row.match,
  pattern: row.pattern,
  replacement: row.replacement,
});

let compiledMemo: null | { filters: CompiledWordFilter[]; key: string } = null;

/**
 * The enabled filters, compiled. The rows are one cache entry, dropped by
 * {@link forgetWordFilters}; the compiled matcher is kept per process until
 * the rows change. Server-only.
 */
export const loadCompiledWordFilters = async (
  c: Context,
): Promise<CompiledWordFilter[]> => {
  const rules = await c
    .get("cache")
    .entry(filtersCache)
    .remember(async () =>
      (await readWordFilters(c)).filter(row => row.enabled).map(toRule),
    );
  const key = JSON.stringify(rules);
  if (compiledMemo?.key !== key) {
    compiledMemo = { filters: compileWordFilters(rules), key };
  }

  return compiledMemo.filters;
};

/**
 * Adds one hit to each matched filter. Best effort: a failed count never fails
 * the save that matched. Server-only.
 */
export const countWordFilterHits = async (
  c: Context,
  filterIds: number[],
): Promise<void> => {
  await c
    .get("db")
    .update(core_moderation_word_filters)
    .set({ hits: sql`${core_moderation_word_filters.hits} + 1` })
    .where(inArray(core_moderation_word_filters.id, filterIds))
    .catch(() => undefined);
};

/** Drops the cached filters after an AdminCP change. Server-only. */
export const forgetWordFilters = async (c: Context): Promise<void> => {
  await c.get("cache").entry(filtersCache).delete();
};
