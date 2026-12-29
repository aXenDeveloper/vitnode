import {
  ADMIN_FILES_TABLE_CONTRACT,
  type AdminFilesOrderBy,
} from "@/views/admin/table/contracts";

import type {
  AdminTableRouteSearch,
  UncheckedAdminTableSearch,
} from "../table-search";

import { createAdminTableSearch } from "../table-search";

export type AdminFilesRouteSearch = AdminTableRouteSearch<AdminFilesOrderBy>;
export type UncheckedAdminFilesSearch =
  UncheckedAdminTableSearch<AdminFilesOrderBy>;

export const {
  normalize: normalizeAdminFilesRouteSearch,
  routeParams: adminFilesRouteParams,
  searchFrom: adminFilesSearchFrom,
  searchParams: adminFilesSearchParams,
} = createAdminTableSearch<AdminFilesOrderBy>(ADMIN_FILES_TABLE_CONTRACT);
