import {
  ADMIN_ROLE_GRANTS_TABLE_CONTRACT,
  type AdminRoleGrantsOrderBy,
} from "@/views/admin/table/contracts";

import type {
  AdminTableRouteSearch,
  UncheckedAdminTableSearch,
} from "../table-search";

import { createAdminTableSearch } from "../table-search";

export type RoleGrantsRouteSearch =
  AdminTableRouteSearch<AdminRoleGrantsOrderBy>;
export type UncheckedRoleGrantsSearch =
  UncheckedAdminTableSearch<AdminRoleGrantsOrderBy>;

export const {
  normalize: normalizeRoleGrantsRouteSearch,
  routeParams: roleGrantsRouteParams,
  searchFrom: roleGrantsSearchFrom,
  searchParams: roleGrantsSearchParams,
} = createAdminTableSearch<AdminRoleGrantsOrderBy>(
  ADMIN_ROLE_GRANTS_TABLE_CONTRACT,
);
