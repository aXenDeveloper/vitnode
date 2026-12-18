import {
  ADMIN_ROLES_TABLE_CONTRACT,
  type AdminRolesOrderBy,
} from "@/views/admin/table/contracts";

import type {
  AdminTableRouteSearch,
  UncheckedAdminTableSearch,
} from "../table-search";

import { createAdminTableSearch } from "../table-search";

export type RolesRouteSearch = AdminTableRouteSearch<AdminRolesOrderBy>;
export type UncheckedRolesSearch = UncheckedAdminTableSearch<AdminRolesOrderBy>;

export const {
  normalize: normalizeRolesRouteSearch,
  routeParams: rolesRouteParams,
  searchFrom: rolesSearchFrom,
  searchParams: rolesSearchParams,
} = createAdminTableSearch<AdminRolesOrderBy>(ADMIN_ROLES_TABLE_CONTRACT);
