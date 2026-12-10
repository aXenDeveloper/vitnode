import type {
  AdminRoleGrantsOrderBy,
  AdminRoleGrantsParams,
} from "@/views/admin/views/core/users/role-grants/role-grants-api";

import { ADMIN_ROLE_GRANTS_TABLE_CONTRACT } from "@/views/admin/views/core/users/role-grants/role-grants-api";

import type {
  AdminTableRouteSearch,
  UncheckedAdminTableSearch,
} from "../table-search";

import {
  adminTableRouteParams,
  adminTableSearchFrom,
  adminTableSearchParams,
  normalizeAdminTableSearch,
} from "../table-search";

export type RoleGrantsRouteSearch =
  AdminTableRouteSearch<AdminRoleGrantsOrderBy>;
export type UncheckedRoleGrantsSearch =
  UncheckedAdminTableSearch<AdminRoleGrantsOrderBy>;

export const roleGrantsRouteParams = (
  input: UncheckedRoleGrantsSearch,
): AdminRoleGrantsParams =>
  adminTableRouteParams(input, ADMIN_ROLE_GRANTS_TABLE_CONTRACT);

export const normalizeRoleGrantsRouteSearch = (
  input: UncheckedRoleGrantsSearch,
): RoleGrantsRouteSearch =>
  normalizeAdminTableSearch(input, ADMIN_ROLE_GRANTS_TABLE_CONTRACT);

export const roleGrantsSearchParams = (
  input: UncheckedRoleGrantsSearch,
): URLSearchParams =>
  adminTableSearchParams(input, ADMIN_ROLE_GRANTS_TABLE_CONTRACT);

export const roleGrantsSearchFrom = (
  nextSearch: string,
): RoleGrantsRouteSearch =>
  adminTableSearchFrom(nextSearch, ADMIN_ROLE_GRANTS_TABLE_CONTRACT);
