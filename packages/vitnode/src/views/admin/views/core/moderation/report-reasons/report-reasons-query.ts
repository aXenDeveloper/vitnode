import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { readAdminJson } from "@/views/admin/views/core/shared/admin-read";
import {
  ADMIN_REPORT_REASONS_SCREEN,
  adminScopedQueryKey,
  adminScopedQueryRoot,
} from "@/views/admin/views/core/shared/admin-scope";

const fetchAdminReportReasons = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/report-reasons",
    path: "/",
  });

  return (await readAdminJson(response, "the report reasons")).reasons;
};

export type AdminReportReason = Awaited<
  ReturnType<typeof fetchAdminReportReasons>
>[number];

export const adminReportReasonsQueryRoot = (adminUserId: AdminIdentity) =>
  adminScopedQueryRoot(ADMIN_REPORT_REASONS_SCREEN, adminUserId);

export const adminReportReasonsQueryOptions = (adminUserId: AdminIdentity) =>
  queryOptions({
    queryFn: fetchAdminReportReasons,
    queryKey: adminScopedQueryKey(ADMIN_REPORT_REASONS_SCREEN, adminUserId),
    staleTime: RECORD_STALE_TIME,
  });
