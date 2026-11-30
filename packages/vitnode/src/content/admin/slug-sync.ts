import { slugify } from "@vitnode/api/content/slug";
import {
  getLangValue,
  type MultiLangValue,
  upsertLangValue,
} from "@vitnode/api/lib/helpers/multi-lang";

/** The language key a non-localized slug is tracked under in `locked`. */
export const SLUG_SYNC_SINGLE_LANGUAGE = "";

const changedLanguages = (
  before: unknown,
  after: unknown,
  localized: boolean,
): { language: string; next: string; previous: string }[] => {
  if (!localized) {
    const previous = typeof before === "string" ? before : "";
    const next = typeof after === "string" ? after : "";

    return previous === next
      ? []
      : [{ language: SLUG_SYNC_SINGLE_LANGUAGE, next, previous }];
  }

  const previous = Array.isArray(before) ? (before as MultiLangValue) : [];
  const next = Array.isArray(after) ? (after as MultiLangValue) : [];
  const codes = new Set(
    [...previous, ...next].map(entry => entry.languageCode),
  );

  return [...codes].flatMap(language => {
    const was = getLangValue(previous, language);
    const now = getLangValue(next, language);

    return was === now ? [] : [{ language, next: now, previous: was }];
  });
};

/**
 * Keeps a slug following the text it is derived from while an author types.
 *
 * Per language, the slug is rewritten only while it is still empty or still
 * exactly what the previous source text would have produced - so a slug the
 * author typed by hand is never touched - and never in a `locked` language
 * (one whose address is already saved and public).
 *
 * @returns the next slug value (same shape as `slug`), or `undefined` when no
 * language changed.
 */
export const syncSlugFromSource = ({
  after,
  before,
  locked,
  localized,
  maxLength,
  slug,
}: {
  /** The source field's value after the change. */
  after: unknown;
  /** The source field's value before the change. */
  before: unknown;
  localized: boolean;
  /** Languages whose slug must stay as it is. */
  locked: ReadonlySet<string>;
  maxLength?: number;
  /** The slug field's current value. */
  slug: unknown;
}): unknown => {
  let next = slug;
  let changed = false;

  for (const change of changedLanguages(before, after, localized)) {
    if (locked.has(change.language)) continue;

    const current = localized
      ? getLangValue(next as MultiLangValue | undefined, change.language)
      : typeof next === "string"
        ? next
        : "";
    if (current !== "" && current !== slugify(change.previous, maxLength)) {
      continue;
    }

    const derived = slugify(change.next, maxLength);
    if (derived === current) continue;

    next = localized
      ? upsertLangValue(
          next as MultiLangValue | undefined,
          change.language,
          derived,
        )
      : derived;
    changed = true;
  }

  return changed ? next : undefined;
};

/**
 * The languages whose slug already holds a value - on an edit, the addresses
 * that are saved and may be linked to, so typing a new title does not move them.
 */
export const lockedSlugLanguages = (
  slug: unknown,
  localized: boolean,
): ReadonlySet<string> => {
  if (!localized) {
    return new Set(
      typeof slug === "string" && slug.trim() !== ""
        ? [SLUG_SYNC_SINGLE_LANGUAGE]
        : [],
    );
  }

  return new Set(
    (Array.isArray(slug) ? (slug as MultiLangValue) : [])
      .filter(entry => (entry.value ?? "").trim() !== "")
      .map(entry => entry.languageCode),
  );
};
