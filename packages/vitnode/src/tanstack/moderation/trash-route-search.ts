import type { AdminTableContract } from "@/views/admin/table/params";

import { readFirstValue } from "@/lib/table-params";

import type { AdminTableRouteSearch } from "../admin/table-search";

import {
  adminTableRouteParams,
  normalizeAdminTableSearch,
  tableSearchParamsOf,
} from "../admin/table-search";

// URL validation runs when the router starts: keep this module free of API
// clients, query options and screens.

/** The bin's sort orders - `CONTENT_TRASH_ORDER_BY` on the list route. */
export const CONTENT_TRASH_ORDER_BY = ["trashedAt", "expiresAt"] as const;
export type ContentTrashOrderBy = (typeof CONTENT_TRASH_ORDER_BY)[number];

/** Newest first; sorting by expiry reads soonest first. */
export const CONTENT_TRASH_TABLE_CONTRACT: AdminTableContract<ContentTrashOrderBy> =
  { orderBy: CONTENT_TRASH_ORDER_BY, search: true };

/** Relative windows the bin's date and expiry filters offer. */
export const CONTENT_TRASH_WINDOWS = ["24h", "7d", "30d"] as const;
export type ContentTrashWindow = (typeof CONTENT_TRASH_WINDOWS)[number];

const CONTENT_TYPE_ID = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/;

/** `?type=forum.topic,blog.post`, kept to well-formed content type ids. */
export const normalizeContentTrashTypes = (
  value: null | string | string[] | undefined,
): string | undefined => {
  const ids = [
    ...new Set(
      (Array.isArray(value) ? value.join(",") : (value ?? ""))
        .split(",")
        .map(part => part.trim())
        .filter(part => CONTENT_TYPE_ID.test(part)),
    ),
  ].sort();

  return ids.length > 0 ? ids.join(",") : undefined;
};

/** One relative window, or nothing. */
export const normalizeContentTrashWindow = (
  value: null | string | string[] | undefined,
): ContentTrashWindow | undefined => {
  const picked = readFirstValue(value);

  return (CONTENT_TRASH_WINDOWS as readonly string[]).includes(picked)
    ? (picked as ContentTrashWindow)
    : undefined;
};

/** A positive container id, or nothing. */
export const normalizeContentTrashContainer = (
  value: null | string | string[] | undefined,
): string | undefined => {
  const picked = readFirstValue(value);

  return /^[1-9]\d{0,9}$/.test(picked) ? picked : undefined;
};

/** The ModCP bin's URL: the table's own keys plus its filters. */
export interface ContentTrashRouteSearch extends AdminTableRouteSearch<ContentTrashOrderBy> {
  container?: string;
  expires?: ContentTrashWindow;
  mine?: "1";
  trashed?: ContentTrashWindow;
  type?: string;
}

export type UncheckedContentTrashSearch =
  | ContentTrashRouteSearch
  | Record<string, unknown>;

/** One page request of the bin: the table's own params plus its filters. */
export type ContentTrashParams = ReturnType<typeof contentTrashRouteParams>;

const asText = (value: unknown): string | string[] | undefined =>
  typeof value === "string"
    ? value
    : typeof value === "number"
      ? String(value)
      : Array.isArray(value)
        ? value.filter(item => typeof item === "string")
        : undefined;

const trashFilters = (input: UncheckedContentTrashSearch) => {
  const container = normalizeContentTrashContainer(asText(input.container));
  const expires = normalizeContentTrashWindow(asText(input.expires));
  const trashed = normalizeContentTrashWindow(asText(input.trashed));
  const type = normalizeContentTrashTypes(asText(input.type));
  const mine = asText(input.mine) === "1" ? ("1" as const) : undefined;

  return {
    ...(container === undefined ? {} : { container }),
    ...(expires === undefined ? {} : { expires }),
    ...(mine === undefined ? {} : { mine }),
    ...(trashed === undefined ? {} : { trashed }),
    ...(type === undefined ? {} : { type }),
  };
};

/** The request this URL asks for, and therefore the query key. */
export const contentTrashRouteParams = (
  input: UncheckedContentTrashSearch,
) => ({
  ...adminTableRouteParams(input, CONTENT_TRASH_TABLE_CONTRACT),
  ...trashFilters(input),
});

/** The route's `validateSearch`: it normalises rather than rejects. */
export const normalizeContentTrashRouteSearch = (
  input: UncheckedContentTrashSearch,
): ContentTrashRouteSearch => ({
  ...normalizeAdminTableSearch(input, CONTENT_TRASH_TABLE_CONTRACT),
  ...trashFilters(input),
});

/** The query string the table's controls read themselves out of. */
export const contentTrashSearchParams = (
  input: UncheckedContentTrashSearch,
): URLSearchParams =>
  tableSearchParamsOf(normalizeContentTrashRouteSearch(input));

/** A query string one of those controls produced, back as route search. */
export const contentTrashSearchFrom = (
  nextSearch: string,
): ContentTrashRouteSearch =>
  normalizeContentTrashRouteSearch(
    Object.fromEntries(new URLSearchParams(nextSearch)),
  );
