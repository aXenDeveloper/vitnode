import {
  CRON_TABLE_CONTRACT,
  type CronOrderBy,
} from "@/views/admin/table/contracts";

import type {
  AdminTableRouteSearch,
  UncheckedAdminTableSearch,
} from "../table-search";

import { createAdminTableSearch } from "../table-search";

export type CronRouteSearch = AdminTableRouteSearch<CronOrderBy>;
export type UncheckedCronSearch = UncheckedAdminTableSearch<CronOrderBy>;

export const {
  normalize: normalizeCronRouteSearch,
  routeParams: cronRouteParams,
  searchFrom: cronSearchFrom,
  searchParams: cronSearchParams,
} = createAdminTableSearch<CronOrderBy>(CRON_TABLE_CONTRACT);
