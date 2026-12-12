import type { Context } from "hono";

import { asc, eq } from "drizzle-orm";
import { z } from "zod";

import { defineCacheEntry } from "@/builders";
import {
  core_moderation_spam_settings,
  core_moderation_word_filters,
} from "@/database/content-filters";

import type { SpamAction, WordFilterRule } from "./const";
import type { CompiledWordFilter } from "./matcher";

import { SPAM_ACTIONS, zodWordFilterRule } from "./const";
import { compileWordFilters } from "./matcher";

/** AdminCP → Moderation → Spam, with defaults for anything never saved. */
export interface SpamSettings {
  checkContent: boolean;
  checkSignUps: boolean;
  lastError: null | string;
  lastErrorAt: Date | null;
  minAccountAgeHours: number;
  minApprovedPosts: number;
  onSpam: SpamAction;
}

export const DEFAULT_SPAM_SETTINGS: SpamSettings = {
  checkContent: true,
  checkSignUps: true,
  lastError: null,
  lastErrorAt: null,
  minAccountAgeHours: 24,
  minApprovedPosts: 3,
  onSpam: "moderate",
};

const settingsCache = defineCacheEntry({
  name: "moderation.spam.settings",
  version: 1,
  schema: z.object({
    checkContent: z.boolean(),
    checkSignUps: z.boolean(),
    minAccountAgeHours: z.number().int(),
    minApprovedPosts: z.number().int(),
    onSpam: z.enum(SPAM_ACTIONS),
  }),
  ttlSeconds: 300,
});

const filtersCache = defineCacheEntry({
  name: "moderation.word-filters",
  version: 1,
  schema: z.array(zodWordFilterRule),
  ttlSeconds: 300,
});

/** The saved settings straight from the database, last error included. Server-only. */
export const readSpamSettings = async (c: Context): Promise<SpamSettings> => {
  const [row] = await c
    .get("db")
    .select()
    .from(core_moderation_spam_settings)
    .where(eq(core_moderation_spam_settings.id, 1))
    .limit(1);
  if (!row) return DEFAULT_SPAM_SETTINGS;

  return {
    checkContent: row.checkContent,
    checkSignUps: row.checkSignUps,
    lastError: row.lastError,
    lastErrorAt: row.lastErrorAt,
    minAccountAgeHours: row.minAccountAgeHours,
    minApprovedPosts: row.minApprovedPosts,
    onSpam: row.onSpam,
  };
};

/**
 * The settings a write needs, shared through the domain cache for five
 * minutes and dropped on save. Server-only.
 */
export const loadSpamSettings = async (
  c: Context,
): Promise<Omit<SpamSettings, "lastError" | "lastErrorAt">> =>
  await c
    .get("cache")
    .entry(settingsCache)
    .remember(async () => {
      const {
        lastError: _error,
        lastErrorAt: _at,
        ...rest
      } = await readSpamSettings(c);

      return rest;
    });

/** Saves the AdminCP settings and drops the cached copy. Server-only. */
export const saveSpamSettings = async (
  c: Context,
  values: Omit<SpamSettings, "lastError" | "lastErrorAt">,
): Promise<void> => {
  await c
    .get("db")
    .insert(core_moderation_spam_settings)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({
      set: values,
      target: core_moderation_spam_settings.id,
    });
  await c.get("cache").entry(settingsCache).delete();
};

/**
 * Remembers why the spam service failed, for the AdminCP status. Never
 * throws: a failing service must not fail the write that called it.
 */
export const recordSpamServiceError = async (
  c: Context,
  message: string,
): Promise<void> => {
  const values = { lastError: message.slice(0, 500), lastErrorAt: new Date() };
  await c
    .get("db")
    .insert(core_moderation_spam_settings)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({
      set: values,
      target: core_moderation_spam_settings.id,
    })
    .catch(() => undefined);
};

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

/** Drops the cached filters after an AdminCP change. Server-only. */
export const forgetWordFilters = async (c: Context): Promise<void> => {
  await c.get("cache").entry(filtersCache).delete();
};
