import type { RestrictionsParams } from "./admin-api";

const KEYS = ["active", "cursor", "first", "last", "page"] as const;

export type RestrictionsSearch = Partial<Record<(typeof KEYS)[number], string>>;

const valueOf = (key: (typeof KEYS)[number], value: unknown) => {
  const text =
    typeof value === "string" || typeof value === "number" ? `${value}` : "";
  if (key === "active") return /^(?:true|false)$/.test(text) ? text : "";
  if (key === "cursor") return /^[\w-]{1,512}$/.test(text) ? text : "";

  return /^[1-9]\d{0,5}$/.test(text) ? text : "";
};

/** Keeps the table's own keys of a URL, dropping anything malformed. */
export const restrictionsSearch = (
  input: Record<string, unknown>,
): RestrictionsSearch => {
  const search: RestrictionsSearch = {};
  for (const key of KEYS) {
    const value = valueOf(key, input[key]);
    if (value) search[key] = value;
  }

  return search;
};

export const restrictionsSearchParams = (
  search: RestrictionsSearch,
): URLSearchParams => new URLSearchParams(search);

export const restrictionsSearchFrom = (next: string): RestrictionsSearch =>
  restrictionsSearch(Object.fromEntries(new URLSearchParams(next)));

/** Only one paging direction at a time; the API refuses more. */
export const restrictionsParams = (
  search: RestrictionsSearch,
): RestrictionsParams => {
  const { active, cursor, page, ...rest } = search;

  return {
    ...rest,
    ...((active === "true" || active === "false") && { active }),
    ...(page ? { page } : cursor ? { cursor } : {}),
  };
};
