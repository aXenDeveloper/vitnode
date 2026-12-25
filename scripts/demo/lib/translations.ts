/**
 * Saved translations of demo posts, the ones readers see as "Automatically
 * translated from …". Written by hand and stored where the AI worker keeps
 * its own, so they show without paying a model for them. The site only serves
 * them while automatic translation is on, which takes a connected AI model.
 */
import type { DemoPublicReader, DemoSql } from "../types";
import type { Client } from "./client";

import { autoTranslateFingerprint } from "../../../packages/api/src/content/auto-translate/source-hash";
import { answerOf, api, CORE_PLUGIN } from "./client";

const SETTINGS = api(CORE_PLUGIN, "/admin/ai/content-translation");

/**
 * Turns automatic translation off for the run: publishing a post would send it
 * to the AI model before its own translation is saved. Returns a function that
 * turns it back on; safe to call twice.
 */
export const pauseAutoTranslation = async (
  admin: Client,
  log: (line: string) => void,
): Promise<() => Promise<void>> => {
  const { enabled, locales, monthlyBudgetUsd, retentionDays, userHourlyLimit } =
    await admin.send<{
      enabled: boolean;
      locales: string[];
      monthlyBudgetUsd: null | string;
      retentionDays: number;
      userHourlyLimit: number;
    }>(SETTINGS);
  if (!enabled) return async () => await Promise.resolve();

  const save = async (value: boolean) =>
    await admin.request(SETTINGS, {
      body: {
        enabled: value,
        locales,
        monthlyBudgetUsd,
        retentionDays,
        userHourlyLimit,
      },
      method: "PUT",
    });
  const paused = await save(false);
  if (!paused.ok) {
    throw new Error(
      `Could not pause automatic translation: ${answerOf(paused)}`,
    );
  }
  log("automatic translation: off during the run, so no post goes to AI");

  let resumed = false;

  return async () => {
    if (resumed) return;
    resumed = true;
    const result = await save(true).catch(() => null);
    log(
      result?.ok
        ? "automatic translation: back on"
        : "automatic translation is still off: turn it on in AdminCP → AI → Overview → Automatic translation",
    );
  };
};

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

interface DocumentNode {
  attrs?: Record<string, unknown>;
  content?: DocumentNode[];
}

const nodesOf = (value: unknown): DocumentNode[] => {
  if (typeof value !== "object" || value === null) return [];
  const node = value as DocumentNode;

  return [node, ...(node.content ?? []).flatMap(nodesOf)];
};

const hasFiles = (value: unknown): boolean =>
  nodesOf(value).some(node => typeof node.attrs?.fileId === "number");

/** `translated` with its photos and clips as `original` shows them; alt text stays translated. */
const withFilesOf = (translated: unknown, original: unknown): unknown => {
  const files = new Map(
    nodesOf(original).map(({ attrs }) => [attrs?.fileId, attrs]),
  );
  const copy = structuredClone(translated);
  for (const node of nodesOf(copy)) {
    const shown =
      typeof node.attrs?.fileId === "number"
        ? files.get(node.attrs.fileId)
        : undefined;
    if (!shown) continue;
    node.attrs = {
      ...node.attrs,
      ...shown,
      ...("alt" in shown ? { alt: node.attrs?.alt ?? shown.alt } : {}),
    };
  }

  return copy;
};

/**
 * Stores the translations against what each post says now: a translation
 * belongs to one exact version of its text, so this runs after every edit.
 * Replaces what the AI worker may have written for the same version.
 *
 * The API gives a post's files their own links and previews, so a post with
 * files is matched as `readPublic` returns it, not as the table stores it.
 */
export const saveDemoTranslations = async (
  sql: DemoSql,
  {
    contentTypeId,
    path,
    table,
  }: {
    contentTypeId: string;
    /** The type's public API route; a post is read at `<path>/<slug>`. */
    path: string;
    table: string;
  },
  translations: readonly DemoSavedTranslation[],
  readPublic: DemoPublicReader,
): Promise<void> => {
  for (const { at, id, locale, values } of translations) {
    const [post] = await sql(`select * from ${table} where id = $1`, [id]);
    if (!post) continue;
    const shown = Object.keys(values).some(field => hasFiles(post[field]))
      ? ((await readPublic(`${path}/${String(post.slug)}`)) ?? post)
      : post;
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
          autoTranslateFingerprint({ field, value: shown[field] }),
          locale,
          locale === "pl" ? "en" : "pl",
          JSON.stringify(withFilesOf(value, shown[field])),
          at,
        ],
      );
    }
  }
};
