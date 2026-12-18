import type { CronParams } from "@/views/admin/views/core/advanced/cron/cron-query";

import {
  ACCOUNT_DELETIONS_TABLE_CONTRACT,
  type AccountDeletionsOrderBy,
  DEBUG_LOGS_TABLE_CONTRACT,
  type DebugLogsOrderBy,
} from "@/views/admin/table/contracts";

import type { CronRouteSearch } from "../cron/route-search";
import type { AdminTableRouteSearch } from "../table-search";

import { cronRouteParams } from "../cron/route-search";
import { createAdminTableSearch } from "../table-search";

export const DEBUG_TABS = [
  "overview",
  "vitnode",
  "plugins",
  "cron",
  "cache",
  "search",
  "services",
  "logs",
  "queue",
  "deletions",
  "ai",
] as const;

export type DebugTab = (typeof DEBUG_TABS)[number];

export const DEBUG_PATH = "/admin/core/debug";

export const debugTabPath = (tab: DebugTab): string =>
  tab === "overview" ? DEBUG_PATH : `${DEBUG_PATH}/${tab}`;

export const debugTabFromPath = (pathname: string): DebugTab => {
  const segment = pathname.slice(DEBUG_PATH.length).split("/")[1];

  return (
    DEBUG_TABS.find(tab => tab !== "overview" && tab === segment) ?? "overview"
  );
};

export const debugCronParams = (input: CronRouteSearch): CronParams => {
  const params = cronRouteParams(input);

  return params.orderBy
    ? params
    : { ...params, order: "asc", orderBy: "nextRun" };
};

export type DebugLogsRouteSearch = AdminTableRouteSearch<DebugLogsOrderBy>;

export const {
  normalize: normalizeDebugLogsSearch,
  routeParams: debugLogsRouteParams,
  searchFrom: debugLogsSearchFrom,
  searchParams: debugLogsSearchParams,
} = createAdminTableSearch<DebugLogsOrderBy>(DEBUG_LOGS_TABLE_CONTRACT);

export type DebugDeletionsRouteSearch =
  AdminTableRouteSearch<AccountDeletionsOrderBy>;

export const {
  normalize: normalizeDebugDeletionsSearch,
  routeParams: debugDeletionsRouteParams,
  searchFrom: debugDeletionsSearchFrom,
  searchParams: debugDeletionsSearchParams,
} = createAdminTableSearch<AccountDeletionsOrderBy>(
  ACCOUNT_DELETIONS_TABLE_CONTRACT,
);
