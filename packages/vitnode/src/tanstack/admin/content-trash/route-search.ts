import type { AdminContentTrashParams } from "@/views/admin/views/core/content/recycle-bin/trash-query";

import {
  ADMIN_CONTENT_TRASH_TABLE_CONTRACT,
  type AdminContentTrashOrderBy,
  type AdminContentTrashWindow,
  normalizeAdminContentTrashContainer,
  normalizeAdminContentTrashTypes,
  normalizeAdminContentTrashWindow,
} from "@/views/admin/table/contracts";

import type { AdminTableRouteSearch } from "../table-search";

import {
  adminTableRouteParams,
  normalizeAdminTableSearch,
  tableSearchParamsOf,
} from "../table-search";

/** The bin's URL: the table's own keys plus its filters. */
export interface AdminContentTrashRouteSearch extends AdminTableRouteSearch<AdminContentTrashOrderBy> {
  container?: string;
  expires?: AdminContentTrashWindow;
  mine?: "1";
  trashed?: AdminContentTrashWindow;
  type?: string;
}

export type UncheckedAdminContentTrashSearch =
  | AdminContentTrashRouteSearch
  | Record<string, unknown>;

const asText = (value: unknown): string | string[] | undefined =>
  typeof value === "string"
    ? value
    : typeof value === "number"
      ? String(value)
      : Array.isArray(value)
        ? value.filter(item => typeof item === "string")
        : undefined;

const trashFilters = (input: UncheckedAdminContentTrashSearch) => {
  const container = normalizeAdminContentTrashContainer(
    asText(input.container),
  );
  const expires = normalizeAdminContentTrashWindow(asText(input.expires));
  const trashed = normalizeAdminContentTrashWindow(asText(input.trashed));
  const type = normalizeAdminContentTrashTypes(asText(input.type));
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
export const adminContentTrashRouteParams = (
  input: UncheckedAdminContentTrashSearch,
): AdminContentTrashParams => ({
  ...adminTableRouteParams(input, ADMIN_CONTENT_TRASH_TABLE_CONTRACT),
  ...trashFilters(input),
});

/** The route's `validateSearch`: it normalises rather than rejects. */
export const normalizeAdminContentTrashRouteSearch = (
  input: UncheckedAdminContentTrashSearch,
): AdminContentTrashRouteSearch => ({
  ...normalizeAdminTableSearch(input, ADMIN_CONTENT_TRASH_TABLE_CONTRACT),
  ...trashFilters(input),
});

/** The query string the table's controls read themselves out of. */
export const adminContentTrashSearchParams = (
  input: UncheckedAdminContentTrashSearch,
): URLSearchParams =>
  tableSearchParamsOf(normalizeAdminContentTrashRouteSearch(input));

/** A query string one of those controls produced, back as route search. */
export const adminContentTrashSearchFrom = (
  nextSearch: string,
): AdminContentTrashRouteSearch =>
  normalizeAdminContentTrashRouteSearch(
    Object.fromEntries(new URLSearchParams(nextSearch)),
  );
