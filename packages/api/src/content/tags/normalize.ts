/**
 * Topic tag vocabulary rules shared by the API and the browser: how a label is
 * cleaned up, the key that makes two spellings one tag, and the URL slug.
 *
 * Browser-safe: no database or server imports.
 */

/** Limits of the tag vocabulary and of one record's tags. */
export const CONTENT_TAG_LIMITS = {
  /** Shortest label, after trimming. */
  labelMinLength: 1,
  /** Longest label, after trimming and collapsing whitespace. */
  labelMaxLength: 40,
  /** `tags.max` when a content type does not set one. */
  defaultMaxPerItem: 5,
  /** The highest `tags.max` a content type may declare. */
  maxPerItemCap: 20,
  /** Tags one search may require at once. */
  maxSearchTags: 5,
  /** Longest generated slug, before a collision suffix. */
  slugMaxLength: 60,
  /** Suggestions one member may have waiting for staff at once. */
  maxPendingSuggestionsPerMember: 10,
  /** Tags the picker lists at most: the whole list on most sites. */
  pickerLimit: 100,
} as const;

/** Whether `max` is a number of tags a record may be limited to: a whole number from 1 to `maxPerItemCap`. */
export const isContentTagLimit = (max: unknown): max is number =>
  Number.isInteger(max) &&
  (max as number) >= 1 &&
  (max as number) <= CONTENT_TAG_LIMITS.maxPerItemCap;

/**
 * Whether a record that carries `current` may be saved with `ids`: at most
 * `max` tags, or more as long as none of them is new. So a record from before
 * the limit was lowered keeps its tags, and loses or reorders them only when
 * somebody does that, but takes a new one only once it is within the limit.
 */
export const contentTagsWithinLimit = ({
  current,
  ids,
  max,
}: {
  current: readonly number[];
  ids: readonly number[];
  max: number;
}): boolean => {
  if (ids.length <= max) return true;
  const kept = new Set(current);

  return ids.every(id => kept.has(id));
};

/**
 * Lifecycle of a vocabulary entry. `pending` is a member's suggestion: it
 * sits on the records that suggested it but stays hidden from readers until
 * staff approve it in AdminCP.
 */
export const CONTENT_TAG_STATUSES = [
  "active",
  "archived",
  "merged",
  "pending",
] as const;
export type ContentTagStatus = (typeof CONTENT_TAG_STATUSES)[number];

/**
 * The label as it is stored and shown: Unicode NFKC, whitespace trimmed and
 * collapsed to single spaces. Case and punctuation are kept, so `C++`, `C#`
 * and `.NET` stay what their community writes.
 */
export const normalizeContentTagLabel = (label: string): string =>
  label.normalize("NFKC").replace(/\s+/gu, " ").trim();

/**
 * The identity of a label: its normalized form, lowercased. `PostgreSQL`,
 * ` postgresql ` and `ＰｏｓｔｇｒｅＳＱＬ` share one key, so they are one tag.
 * Punctuation stays meaningful: `C`, `C++` and `C#` are three keys.
 */
export const contentTagKey = (label: string): string =>
  normalizeContentTagLabel(label).toLowerCase();

/** Why a label is refused, or `null` when it is a valid label. */
export const contentTagLabelIssue = (
  label: string,
): "too_long" | "too_short" | null => {
  const normalized = normalizeContentTagLabel(label);
  if ([...normalized].length < CONTENT_TAG_LIMITS.labelMinLength) {
    return "too_short";
  }
  if ([...normalized].length > CONTENT_TAG_LIMITS.labelMaxLength) {
    return "too_long";
  }

  return null;
};

// Would otherwise vanish, collapsing `C`, `C++` and `C#` onto one slug.
const SLUG_SYMBOLS: [RegExp, string][] = [
  [/\+/gu, " plus "],
  [/#/gu, " sharp "],
  [/&/gu, " and "],
  [/@/gu, " at "],
  [/(^|\s)\.(?=[\p{L}\p{N}])/gu, "$1dot "],
];

/**
 * The canonical URL slug of a label: lowercase letters and digits of any
 * script, separated by single hyphens. Meaningful symbols are spelled out -
 * `C++` is `c-plus-plus`, `C#` is `c-sharp`, `.NET` is `dot-net`. Returns
 * `"tag"` for a label with nothing left to spell.
 *
 * Two labels can still share a slug (`C/C++` and `C C++`); the server resolves
 * that deterministically with {@link contentTagSlugCandidate}.
 */
export const contentTagSlug = (label: string): string => {
  let value = normalizeContentTagLabel(label).toLowerCase();
  for (const [pattern, replacement] of SLUG_SYMBOLS) {
    value = value.replace(pattern, replacement);
  }
  const slug = value
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, CONTENT_TAG_LIMITS.slugMaxLength)
    .replace(/-+$/u, "");

  return slug === "" ? "tag" : slug;
};

/**
 * The `attempt`-th slug to try for `base`: the base itself first, then
 * `base-2`, `base-3`, ... - so two installs that create the same tags in the
 * same order end up with the same URLs.
 */
export const contentTagSlugCandidate = (base: string, attempt: number) =>
  attempt <= 1 ? base : `${base}-${attempt}`;

/** Shape of a slug in a URL: what {@link contentTagSlug} can produce. */
export const CONTENT_TAG_SLUG_PATTERN = /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u;

/**
 * Splits a `?tags=a,b` value into distinct, well-formed slugs, in the order
 * given, at most {@link CONTENT_TAG_LIMITS.maxSearchTags}. A malformed entry is
 * kept out rather than ignored silently: `invalid` lists it, so the caller can
 * refuse to broaden the search.
 */
export const parseContentTagSlugs = (
  value: null | string | undefined,
): { invalid: string[]; slugs: string[] } => {
  if (!value) return { invalid: [], slugs: [] };

  const unique = new Set<string>();
  const invalid: string[] = [];
  for (const raw of value.split(",")) {
    const slug = raw.trim().toLowerCase();
    if (slug === "") continue;
    if (!CONTENT_TAG_SLUG_PATTERN.test(slug) || slug.length > 80) {
      invalid.push(slug.slice(0, 80));
      continue;
    }
    unique.add(slug);
  }
  const slugs = [...unique];
  if (slugs.length > CONTENT_TAG_LIMITS.maxSearchTags) {
    invalid.push(...slugs.splice(CONTENT_TAG_LIMITS.maxSearchTags));
  }

  return { invalid, slugs };
};
