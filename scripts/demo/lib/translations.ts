/**
 * Saved translations of demo posts, the ones readers see as "Automatically
 * translated from …". Written by hand and stored where the AI worker keeps
 * its own, so they show without paying a model for them. The site only serves
 * them while automatic translation is on, which takes a connected AI model.
 */
import type { DemoSql } from "../types";

import { autoTranslateFingerprint } from "../../../packages/api/src/content/auto-translate/source-hash";

/** A post in the other language of the demo: Polish for English posts, and back. */
export interface DemoTranslation {
  /** The language it is translated into. */
  locale: "en" | "pl";
  /** The whole final text, with what the post's edits added. */
  text: string;
  /** Topics only. */
  title?: string;
}

/** One post's translation, ready to store. */
export interface DemoSavedTranslation {
  at: string;
  id: number;
  locale: DemoTranslation["locale"];
  /** The translated value of each field: a title, or an editor document. */
  values: Record<string, unknown>;
}

/**
 * Stores the translations against what each post says now: a translation
 * belongs to one exact version of its text, so this runs after every edit.
 * Replaces what the AI worker may have written for the same version.
 */
export const saveDemoTranslations = async (
  sql: DemoSql,
  { contentTypeId, table }: { contentTypeId: string; table: string },
  translations: readonly DemoSavedTranslation[],
): Promise<void> => {
  for (const { at, id, locale, values } of translations) {
    const [post] = await sql(`select * from ${table} where id = $1`, [id]);
    if (!post) continue;
    for (const [field, value] of Object.entries(values)) {
      await sql(
        `insert into core_content_ai_translations ("contentTypeId", "recordId", field, "sourceFingerprint", "targetLocale", "sourceLocale", value, "modelId", "promptVersion", "createdAt")
         values ($1, $2, $3, $4, $5, $6, $7::text::jsonb, 'demo', 1, $8::timestamp)
         on conflict ("targetKind", "contentTypeId", "recordId", field, "sourceFingerprint", "targetLocale")
         do update set value = excluded.value, "sourceLocale" = excluded."sourceLocale", "modelId" = excluded."modelId", "createdAt" = excluded."createdAt", "runId" = null`,
        [
          contentTypeId,
          String(id),
          field,
          autoTranslateFingerprint({ field, value: post[field] }),
          locale,
          locale === "pl" ? "en" : "pl",
          JSON.stringify(value),
          at,
        ],
      );
    }
  }
};
