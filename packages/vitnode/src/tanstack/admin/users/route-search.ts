import type { AdminUsersParams } from "@/views/admin/views/core/users/list/users-query";

import {
  ADMIN_USERS_TABLE_CONTRACT,
  type AdminUsersOrderBy,
  normalizeAdminDeletionFilter,
  normalizeAdminRoleFilter,
} from "@/views/admin/table/contracts";

import type { AdminTableRouteSearch } from "../table-search";

import {
  adminTableRouteParams,
  normalizeAdminTableSearch,
  tableSearchParamsOf,
} from "../table-search";

export interface UsersRouteSearch extends AdminTableRouteSearch<AdminUsersOrderBy> {
  deletion?: string;
  roleId?: string;
}

export type UncheckedUsersSearch = Record<string, unknown> | UsersRouteSearch;

/** The `roleId` in whatever shape the router parsed it into. */
const readRoleFilter = (input: UncheckedUsersSearch): string | undefined => {
  const value = input.roleId;
  if (typeof value === "string") return normalizeAdminRoleFilter(value);
  if (typeof value === "number") {
    return normalizeAdminRoleFilter(String(value));
  }
  if (Array.isArray(value)) {
    // `?roleId=2&roleId=5` is the same selection as `?roleId=2,5`, and the
    // filter dropdown writes the second spelling.
    return normalizeAdminRoleFilter(
      value.filter(item => typeof item === "string").join(","),
    );
  }

  return undefined;
};

/** The `deletion` filter in whatever shape the router parsed it into. */
const readDeletionFilter = (
  input: UncheckedUsersSearch,
): string | undefined => {
  const value = input.deletion;
  if (typeof value === "string") return normalizeAdminDeletionFilter(value);
  if (Array.isArray(value)) {
    return normalizeAdminDeletionFilter(
      value.filter(item => typeof item === "string"),
    );
  }

  return undefined;
};

const userFilters = (input: UncheckedUsersSearch) => {
  const roleId = readRoleFilter(input);
  const deletion = readDeletionFilter(input);
  return {
    ...(roleId === undefined ? {} : { roleId }),
    ...(deletion === undefined ? {} : { deletion }),
  };
};

/** The request this URL is asking for, and therefore the query key. */
export const usersRouteParams = (
  input: UncheckedUsersSearch,
): AdminUsersParams => ({
  ...adminTableRouteParams(input, ADMIN_USERS_TABLE_CONTRACT),
  ...userFilters(input),
});

/** The route's `validateSearch`: it normalises rather than rejects. */
export const normalizeUsersRouteSearch = (
  input: UncheckedUsersSearch,
): UsersRouteSearch => ({
  ...normalizeAdminTableSearch(input, ADMIN_USERS_TABLE_CONTRACT),
  ...userFilters(input),
});

/** The query string the table's controls read themselves out of. */
export const usersSearchParams = (
  input: UncheckedUsersSearch,
): URLSearchParams => tableSearchParamsOf(normalizeUsersRouteSearch(input));

/** A query string one of those controls produced, back as route search. */
export const usersSearchFrom = (nextSearch: string): UsersRouteSearch =>
  normalizeUsersRouteSearch(
    Object.fromEntries(new URLSearchParams(nextSearch)),
  );
