import type { Context } from "hono";

import { and, eq } from "drizzle-orm";

import type { LegalDocumentKind, LegalVersionDetail } from "@/lib/legal";
import type { LegalSnapshot, LegalVersionMeta } from "@/lib/legal.server";

import { core_legal_versions } from "@/database/legal";
import { legalVersionStatus, pickLegalTranslation } from "@/lib/legal";

type Database = Omit<Context["var"]["db"], "$client">;

export type LegalVersionRow = typeof core_legal_versions.$inferSelect;

/** One announced version with its frozen translations, or `undefined`. */
export const readLegalVersion = async (
  db: Database,
  kind: LegalDocumentKind,
  version: number,
): Promise<LegalVersionRow | undefined> => {
  const [row] = await db
    .select()
    .from(core_legal_versions)
    .where(
      and(
        eq(core_legal_versions.kind, kind),
        eq(core_legal_versions.version, version),
      ),
    )
    .limit(1);

  return row;
};

/**
 * A version's public form in `languageCode`, else its frozen default
 * language (flagged `isFallback`). Status is derived at the snapshot's clock.
 */
export const legalVersionDetailOf = (
  row: LegalVersionRow,
  snapshot: Pick<LegalSnapshot, "now" | "privacy" | "terms">,
  languageCode: null | string | undefined,
): LegalVersionDetail => {
  const state = snapshot[row.kind];
  const picked = pickLegalTranslation(
    row.translations,
    languageCode,
    row.defaultLanguageCode,
  );
  const translation = picked?.translation;

  return {
    acceptanceLabel: translation?.acceptanceLabel ?? "",
    action: row.action,
    announcedAt: row.announcedAt.toISOString(),
    body: translation?.body ?? { type: "doc", content: [] },
    defaultLanguageCode: row.defaultLanguageCode,
    effectiveAt: row.effectiveAt.toISOString(),
    id: row.id,
    isFallback: picked?.isFallback ?? false,
    kind: row.kind,
    languageCode: translation?.languageCode ?? row.defaultLanguageCode,
    languages: row.translations.map(t => t.languageCode),
    status: legalVersionStatus(
      row,
      state.effective?.version ?? null,
      snapshot.now,
    ),
    summary: translation?.summary ?? "",
    title: translation?.title ?? "",
    version: row.version,
  };
};

/**
 * The language both sides of a comparison are shown in: the reader's when
 * both versions have it, else the newer version's default when the older
 * one has it too, else each side's own fallback (`mismatch`).
 */
export const comparisonLanguage = (
  before: LegalVersionRow | undefined,
  after: LegalVersionRow,
  requested: null | string | undefined,
): { languageCode: string; mismatch: boolean } => {
  const has = (row: LegalVersionRow | undefined, code: string) =>
    row?.translations.some(t => t.languageCode === code) ?? false;
  if (!before) {
    return {
      languageCode:
        requested && has(after, requested)
          ? requested
          : after.defaultLanguageCode,
      mismatch: false,
    };
  }
  if (requested && has(after, requested) && has(before, requested)) {
    return { languageCode: requested, mismatch: false };
  }
  if (has(before, after.defaultLanguageCode)) {
    return { languageCode: after.defaultLanguageCode, mismatch: false };
  }

  return { languageCode: after.defaultLanguageCode, mismatch: true };
};

/**
 * `Cache-Control` for public legal reads: short-lived and shared, never past
 * the moment the upcoming version becomes effective, and without
 * stale-while-revalidate, so no cache serves the old text after activation.
 */
export const legalPublicCacheControl = (
  upcoming: LegalVersionMeta | null,
  now: Date,
): string => {
  const ceiling = 60;
  const untilActivation = upcoming
    ? Math.floor((upcoming.effectiveAt.getTime() - now.getTime()) / 1000)
    : ceiling;
  const maxAge = Math.max(0, Math.min(ceiling, untilActivation));

  return maxAge === 0
    ? "no-store"
    : `public, max-age=${String(maxAge)}, s-maxage=${String(maxAge)}`;
};
