import {
  ADMIN_STAFF_TABLE_CONTRACT,
  type AdminStaffOrderBy,
} from "@/views/admin/table/contracts";

import type {
  AdminTableRouteSearch,
  UncheckedAdminTableSearch,
} from "../table-search";

import { createAdminTableSearch } from "../table-search";

export type StaffRouteSearch = AdminTableRouteSearch<AdminStaffOrderBy>;
export type UncheckedStaffSearch = UncheckedAdminTableSearch<AdminStaffOrderBy>;

export const {
  normalize: normalizeStaffRouteSearch,
  routeParams: staffRouteParams,
  searchFrom: staffSearchFrom,
  searchParams: staffSearchParams,
} = createAdminTableSearch<AdminStaffOrderBy>(ADMIN_STAFF_TABLE_CONTRACT);
