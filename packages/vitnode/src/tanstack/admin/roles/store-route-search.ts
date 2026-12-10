import type {
  AdminRolePurchasesOrderBy,
  AdminRolePurchasesParams,
} from "@/views/admin/views/core/users/role-store/role-store-api";

import { ADMIN_ROLE_PURCHASES_TABLE_CONTRACT } from "@/views/admin/views/core/users/role-store/role-store-api";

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

export type RoleStoreRouteSearch =
  AdminTableRouteSearch<AdminRolePurchasesOrderBy>;
export type UncheckedRoleStoreSearch =
  UncheckedAdminTableSearch<AdminRolePurchasesOrderBy>;

/** The purchases page this URL asks for, and therefore its query key. */
export const roleStoreRouteParams = (
  input: UncheckedRoleStoreSearch,
): AdminRolePurchasesParams =>
  adminTableRouteParams(input, ADMIN_ROLE_PURCHASES_TABLE_CONTRACT);

export const normalizeRoleStoreRouteSearch = (
  input: UncheckedRoleStoreSearch,
): RoleStoreRouteSearch =>
  normalizeAdminTableSearch(input, ADMIN_ROLE_PURCHASES_TABLE_CONTRACT);

export const roleStoreSearchParams = (
  input: UncheckedRoleStoreSearch,
): URLSearchParams =>
  adminTableSearchParams(input, ADMIN_ROLE_PURCHASES_TABLE_CONTRACT);

export const roleStoreSearchFrom = (nextSearch: string): RoleStoreRouteSearch =>
  adminTableSearchFrom(nextSearch, ADMIN_ROLE_PURCHASES_TABLE_CONTRACT);
