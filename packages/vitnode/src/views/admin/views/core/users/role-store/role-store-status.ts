import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";
import {
  ADMIN_ROLE_STORE_SCREEN,
  adminScopedQueryKey,
} from "@/views/admin/views/core/shared/admin-scope";

const fetchRoleStoreStatus = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/role-store",
    path: "/status",
  });
  if (!response.ok) {
    throw new AdminRequestError(response.status, "the role store status");
  }

  return await response.json();
};

export type AdminRoleStoreStatus = Awaited<
  ReturnType<typeof fetchRoleStoreStatus>
>;

/** Whether a payment provider is configured, so the Store tab can be shown. */
export const adminRoleStoreStatusQuery = (adminUserId: AdminIdentity) =>
  queryOptions({
    queryFn: fetchRoleStoreStatus,
    queryKey: adminScopedQueryKey(
      ADMIN_ROLE_STORE_SCREEN,
      adminUserId,
      "status",
    ),
    staleTime: RECORD_STALE_TIME,
  });
