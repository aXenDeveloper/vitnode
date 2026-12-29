import {
  QUEUE_TABLE_CONTRACT,
  type QueueOrderBy,
} from "@/views/admin/table/contracts";

import type {
  AdminTableRouteSearch,
  UncheckedAdminTableSearch,
} from "../table-search";

import { createAdminTableSearch } from "../table-search";

export type QueueRouteSearch = AdminTableRouteSearch<QueueOrderBy>;
export type UncheckedQueueSearch = UncheckedAdminTableSearch<QueueOrderBy>;

export const {
  normalize: normalizeQueueRouteSearch,
  routeParams: queueRouteParams,
  searchFrom: queueSearchFrom,
  searchParams: queueSearchParams,
} = createAdminTableSearch<QueueOrderBy>(QUEUE_TABLE_CONTRACT);
