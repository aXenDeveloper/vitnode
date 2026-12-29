import type {
  AdminTagsQuery,
  AdminTagStatusFilter,
} from "@/views/admin/views/core/content/tags/tags-api";

const KEYS = ["search", "status", "page"] as const;

/** The tags table's URL: label search, status filter and page. */
export type TagsRouteSearch = Partial<Record<(typeof KEYS)[number], string>>;

const STATUSES = new Set<string>(["active", "archived", "merged", "pending"]);

/** The route's search validator: keeps the known keys, as strings. */
export const normalizeTagsRouteSearch = (
  input: Record<string, unknown>,
): TagsRouteSearch => {
  const out: TagsRouteSearch = {};
  for (const key of KEYS) {
    const value = input[key];
    if (typeof value === "string" && value !== "") out[key] = value;
    else if (typeof value === "number") out[key] = String(value);
  }

  return out;
};

export const tagsSearchParams = (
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

export const tagsSearchFrom = (nextSearch: string): TagsRouteSearch =>
  normalizeTagsRouteSearch(
    Object.fromEntries(new URLSearchParams(nextSearch).entries()),
  );

/**
 * The API query the URL asks for. No `status` is the default "active"; the
 * table's single-select filter clears to every status.
 */
export const tagsQueryOf = (search: TagsRouteSearch): AdminTagsQuery => {
  const page = Number(search.page);
  const term = search.search?.trim();
  const status: AdminTagStatusFilter =
    search.status === undefined
      ? "active"
      : STATUSES.has(search.status)
        ? (search.status as AdminTagStatusFilter)
        : "all";

  return {
    page: Number.isInteger(page) && page > 0 ? page : 1,
    search: term === "" ? undefined : term,
    status,
  };
};
