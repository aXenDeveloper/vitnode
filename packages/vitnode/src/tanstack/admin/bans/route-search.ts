import type {
  AdminBansOrderBy,
  AdminBansParams,
} from "@/views/admin/views/core/users/bans/bans-api";

import { ADMIN_BANS_TABLE_CONTRACT } from "@/views/admin/views/core/users/bans/bans-api";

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

export type AdminBansRouteSearch = AdminTableRouteSearch<AdminBansOrderBy>;
export type UncheckedAdminBansSearch =
  UncheckedAdminTableSearch<AdminBansOrderBy>;

/** The request this URL is asking for, and therefore the query key. */
export const adminBansRouteParams = (
  input: UncheckedAdminBansSearch,
): AdminBansParams => adminTableRouteParams(input, ADMIN_BANS_TABLE_CONTRACT);

/** The route's `validateSearch`: it normalises rather than rejects. */
export const normalizeAdminBansRouteSearch = (
  input: UncheckedAdminBansSearch,
): AdminBansRouteSearch =>
  normalizeAdminTableSearch(input, ADMIN_BANS_TABLE_CONTRACT);

/** The query string the table's controls read themselves out of. */
export const adminBansSearchParams = (
  input: UncheckedAdminBansSearch,
): URLSearchParams => adminTableSearchParams(input, ADMIN_BANS_TABLE_CONTRACT);

/** A query string one of those controls produced, back as route search. */
export const adminBansSearchFrom = (nextSearch: string): AdminBansRouteSearch =>
  adminTableSearchFrom(nextSearch, ADMIN_BANS_TABLE_CONTRACT);
