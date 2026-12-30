import { MAX_SEARCH_SUGGESTIONS } from "@/lib/search-suggestions";

/**
 * A query parameter as a positive integer, or nothing.
 *
 * Postgres rejects `NaN`, a number past `integer` and an Invalid Date, which
 * would be a `500` and a `core_logs` row per request on a public,
 * unauthenticated endpoint. A filter nobody can parse is not an error; it is a
 * filter that was not asked for.
 */
export const positiveIntOrUndefined = (
  value: string | undefined,
): number | undefined => {
  if (value === undefined || value === "") return undefined;

  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed > 0 && parsed <= 2_147_483_647
    ? parsed
    : undefined;
};

export const MAX_SEARCH_AUTHOR_IDS = 20;

export const positiveIntListOrUndefined = (
  value: string | undefined,
): number[] | undefined => {
  if (!value) return undefined;

  const ids = [
    ...new Set(
      value
        .split(",")
        .map(entry => positiveIntOrUndefined(entry.trim()))
        .filter(id => id !== undefined),
    ),
  ].slice(0, MAX_SEARCH_AUTHOR_IDS);

  return ids.length > 0 ? ids : undefined;
};

/** A query parameter as a real date, or nothing. See above. */
export const dateOrUndefined = (
  value: string | undefined,
): Date | undefined => {
  if (value === undefined || value === "") return undefined;

  const parsed = new Date(value);

  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

const DEFAULT_SEARCH_SUGGESTIONS = 6;

export const searchSuggestionsLimit = (first: string | undefined): number =>
  Math.min(
    positiveIntOrUndefined(first) ?? DEFAULT_SEARCH_SUGGESTIONS,
    MAX_SEARCH_SUGGESTIONS,
  );
