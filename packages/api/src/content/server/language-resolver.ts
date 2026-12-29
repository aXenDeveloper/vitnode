import type { Context } from "hono";

import { z } from "zod";

import type { DomainCache } from "../../lib/cache";
import type { RegisteredContentType } from "../registry";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentDatabase } from "./service";

import { defineCacheEntry } from "../../builders";
import { core_languages } from "../../database/languages";
import { createSettledMemo, type SettledMemo } from "../../lib/settled-memo";
import { ContentEngineError, ContentLanguageError } from "../errors";

export interface ContentLanguage {
  /** `core_languages.id`. The foreign key a translation row actually holds. */
  id: number;
  /** Whether `core_languages.default` is set on this row. */
  isDefault: boolean;
  /** Whether the app config serves this locale. Disabled ones are read-only. */
  isEnabled: boolean;
  locale: string;
}

const perRequest = new WeakMap<Context, Promise<ContentLanguage[]>>();

const disabledLocales = (c: Context): ReadonlySet<string> => {
  const locales = c.get("core")?.i18n?.locales ?? [];

  return new Set(
    locales
      .filter(locale => locale.enabled === false)
      .map(locale => locale.code.toLowerCase()),
  );
};

/**
 * The languages table, shared across requests. Short-lived, because
 * `db:prepare`, its only writer, cannot expire a cache entry.
 */
const languagesCache = defineCacheEntry({
  name: "content.languages",
  version: 1,
  schema: z.array(
    z.object({
      code: z.string(),
      id: z.number().int(),
      isDefault: z.boolean(),
    }),
  ),
  ttlSeconds: 30,
});

type LanguageRow = z.output<typeof languagesCache.schema>[number];

const readRows = async (
  c: Context,
  tx?: ContentDatabase,
): Promise<LanguageRow[]> =>
  await contentDatabase(c, tx)
    .select({
      code: core_languages.code,
      id: core_languages.id,
      isDefault: core_languages.default,
    })
    .from(core_languages);

/**
 * The raw rows, shared across requests through the cache. A read inside a
 * transaction skips it: that caller asked for the transaction's view.
 */
const readCachedRows = async (
  c: Context,
  tx?: ContentDatabase,
): Promise<LanguageRow[]> => {
  const cache: DomainCache | undefined = tx ? undefined : c.get("cache");
  if (!cache) return await readRows(c, tx);

  return await cache
    .entry(languagesCache)
    .remember(async () => await readRows(c));
};

const load = async (
  c: Context,
  tx?: ContentDatabase,
): Promise<ContentLanguage[]> => {
  const disabled = disabledLocales(c);

  // Cached as rows, never as `ContentLanguage`: `isEnabled` comes from this
  // app's config, which the cache entry must not freeze.
  const rows = await readCachedRows(c, tx);

  return rows.map(row => ({
    id: row.id,
    isDefault: row.isDefault,
    // A language the app config does not mention stays usable - dropping a
    // locale from `i18n.locales` must not make existing content unwritable -
    // but one listed with `enabled: false` is deliberately off.
    isEnabled: !disabled.has(row.code.toLowerCase()),
    locale: row.code,
  }));
};

export const listContentLanguages = async (
  c: Context,
  tx?: ContentDatabase,
): Promise<ContentLanguage[]> => {
  const cached = perRequest.get(c);
  if (cached) return await cached;

  const pending = load(c, tx);
  perRequest.set(c, pending);

  try {
    return await pending;
  } catch (error) {
    // Not cached, or a blip would fail every later call in the request.
    perRequest.delete(c);
    throw error;
  }
};

export const findContentLanguage = async (
  c: Context,
  locale: string,
  tx?: ContentDatabase,
): Promise<ContentLanguage | null> => {
  const wanted = locale.trim().toLowerCase();
  if (wanted === "") return null;

  const languages = await listContentLanguages(c, tx);

  return (
    languages.find(language => language.locale.toLowerCase() === wanted) ?? null
  );
};

export const resolveContentLanguage = async (
  c: Context,
  {
    contentTypeId,
    locale,
    requireEnabled = false,
    tx,
  }: {
    contentTypeId?: string;
    locale: string;
    requireEnabled?: boolean;
    /** Read inside this transaction. See {@link listContentLanguages}. */
    tx?: ContentDatabase;
  },
): Promise<ContentLanguage> => {
  const language = await findContentLanguage(c, locale, tx);

  if (!language) {
    throw new ContentLanguageError({
      contentTypeId,
      locale,
      reason: "missing",
    });
  }

  if (requireEnabled && !language.isEnabled) {
    throw new ContentLanguageError({
      contentTypeId,
      locale: language.locale,
      reason: "disabled",
    });
  }

  return language;
};

export const resolveDefaultContentLanguage = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  tx?: ContentDatabase,
): Promise<ContentLanguage> => {
  if (!definition.localization.enabled) {
    throw new ContentEngineError(
      "This content type has no `localization` block, so it has no default locale.",
      { contentTypeId: definition.id },
    );
  }

  return await resolveContentLanguage(c, {
    contentTypeId: definition.id,
    locale: definition.localization.defaultLocale,
    requireEnabled: true,
    tx,
  });
};

/** One localized content type whose configured default locale does not work. */
export interface ContentLocalizationProblem {
  contentTypeId: string;
  defaultLocale: string;
  reason: "disabled" | "missing";
}

export const findContentLocalizationProblems = async (
  c: Context,
  contentTypes: readonly RegisteredContentType[],
): Promise<ContentLocalizationProblem[]> => {
  const localized = contentTypes.filter(
    entry => entry.definition.localization.enabled,
  );
  if (localized.length === 0) return [];

  const languages = await listContentLanguages(c);
  const byLocale = new Map(
    languages.map(language => [language.locale.toLowerCase(), language]),
  );
  const problems: ContentLocalizationProblem[] = [];

  for (const { definition } of localized) {
    const { defaultLocale } = definition.localization;
    const language = byLocale.get(defaultLocale.trim().toLowerCase());

    if (!language) {
      problems.push({
        contentTypeId: definition.id,
        defaultLocale,
        reason: "missing",
      });
      continue;
    }

    if (!language.isEnabled) {
      problems.push({
        contentTypeId: definition.id,
        defaultLocale,
        reason: "disabled",
      });
    }
  }

  return problems;
};

const describeProblem = (problem: ContentLocalizationProblem): string =>
  `${problem.contentTypeId} -> localization.defaultLocale "${problem.defaultLocale}" ${
    problem.reason === "missing"
      ? "does not exist in core_languages"
      : "is disabled in this app's i18n.locales"
  }`;

/**
 * The boot guard: refuses to serve an install whose localized content types
 * name a default locale it cannot honour, because no record could be created at
 * all.
 */
export const assertContentLocalizationLanguages = async (
  c: Context,
  contentTypes: readonly RegisteredContentType[],
): Promise<void> => {
  const problems = await findContentLocalizationProblems(c, contentTypes);
  if (problems.length === 0) return;

  throw new ContentEngineError(
    `Localized content types have an unusable default locale:\n  ${problems
      .map(describeProblem)
      .join("\n  ")}`,
  );
};

/**
 * The same check, run at most once per process and installation (the list its
 * plugins registered): a definition's `defaultLocale` cannot change while it
 * runs, and the foreign key catches a language deleted afterwards. A failure is
 * not memoised, so a database that was not up yet gets checked again on the
 * next request.
 */
let bootChecks = new WeakMap<object, SettledMemo<true>>();

export const ensureContentLocalizationLanguages = async (
  c: Context,
  contentTypes: readonly RegisteredContentType[],
): Promise<void> => {
  let bootCheck = bootChecks.get(contentTypes);
  if (!bootCheck) {
    bootCheck = createSettledMemo<true>();
    bootChecks.set(contentTypes, bootCheck);
  }
  await bootCheck.get(async () => {
    await assertContentLocalizationLanguages(c, contentTypes);

    return true;
  });
};

/** Test seam: forgets the memoised boot check. */
export const resetContentLocalizationCheck = (): void => {
  bootChecks = new WeakMap();
};

/**
 * The database handle a translation read or write should use: `tx` when the
 * caller owns a transaction, the request's client otherwise.
 */
export const contentDatabase = (
  c: Context,
  tx?: ContentDatabase,
): ContentDatabase => tx ?? c.get("db");
