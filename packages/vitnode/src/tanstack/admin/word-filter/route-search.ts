import type { AdminWordFilter } from "@/views/admin/views/core/moderation/word-filter/word-filter-api";

import {
  readTableFilter,
  readTableOrder,
  readTableSearch,
} from "@/components/table/url-state";

/**
 * The word filter table's URL: search, sort and the Action / Match / Status
 * facets. Every filter is loaded at once (at most 500), so the table narrows
 * them in the browser and nothing here reaches the API.
 */
const KEYS = [
  "search",
  "orderBy",
  "order",
  "action",
  "match",
  "status",
] as const;

export type WordFilterRouteSearch = Partial<
  Record<(typeof KEYS)[number], string>
>;

/** The route's search validator: keeps the known keys, as strings. */
export const normalizeWordFilterRouteSearch = (
  input: Record<string, unknown>,
): WordFilterRouteSearch => {
  const out: WordFilterRouteSearch = {};
  for (const key of KEYS) {
    const value = input[key];
    if (typeof value === "string" && value !== "") out[key] = value;
    else if (typeof value === "number") out[key] = String(value);
  }

  return out;
};

export const wordFilterSearchParams = (
  search: Record<string, unknown>,
): URLSearchParams => {
  const params = new URLSearchParams();
  for (const key of KEYS) {
    const value = search[key];
    if (typeof value === "string" || typeof value === "number") {
      params.set(key, String(value));
    }
  }

  return params;
};

export const wordFilterSearchFrom = (
  nextSearch: string,
): WordFilterRouteSearch => {
  const params = new URLSearchParams(nextSearch);
  const out: WordFilterRouteSearch = {};
  for (const key of KEYS) {
    const value = params.get(key);
    if (value) out[key] = value;
  }

  return out;
};

const SORTABLE = new Set(["hits", "pattern"]);

/** The rows the URL asks for, in its order. Pure. */
export const visibleWordFilters = (
  filters: readonly AdminWordFilter[],
  params: URLSearchParams,
): AdminWordFilter[] => {
  const needle = readTableSearch(params).trim().toLowerCase();
  const actions = new Set<string>(readTableFilter(params, "action"));
  const matches = new Set<string>(readTableFilter(params, "match"));
  const status = new Set<string>(readTableFilter(params, "status"));
  const rows = filters.filter(
    filter =>
      (needle === "" || filter.pattern.includes(needle)) &&
      (actions.size === 0 || actions.has(filter.action)) &&
      (matches.size === 0 || matches.has(filter.match)) &&
      (status.size === 0 || status.has(filter.enabled ? "on" : "off")),
  );
  const { column, order } = readTableOrder(params, {
    column: "id",
    order: "asc",
  });
  if (!SORTABLE.has(column)) return rows;
  const sign = order === "desc" ? -1 : 1;

  return rows.sort((a, b) =>
    column === "hits"
      ? (a.hits - b.hits) * sign
      : a.pattern.localeCompare(b.pattern) * sign,
  );
};
