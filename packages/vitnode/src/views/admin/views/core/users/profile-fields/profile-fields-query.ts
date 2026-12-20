import { queryOptions } from "@tanstack/react-query";
import { PROFILE_FIELD_LIMITS } from "@vitnode/api/lib/profile-fields/contract";
import { manifest } from "@vitnode/api/manifest";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";
import {
  ADMIN_PROFILE_FIELDS_SCREEN,
  adminScopedQueryKey,
  adminScopedQueryRoot,
} from "@/views/admin/views/core/shared/admin-scope";

/** Which definitions the AdminCP lists: current (active and disabled) or archived. */
export type AdminProfileFieldsView = "archived" | "current";

const fetchAdminProfileFields = async (view: AdminProfileFieldsView) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: {
      query: { page: 1, pageSize: PROFILE_FIELD_LIMITS.pageSizeMax, view },
    },
    method: "get",
    module: "admin/profile-fields",
    path: "/",
  });
  if (!response.ok) {
    throw new AdminRequestError(response.status, "the profile fields");
  }

  return await response.json();
};

export type AdminProfileFieldsPage = Awaited<
  ReturnType<typeof fetchAdminProfileFields>
>;
export type AdminProfileField = AdminProfileFieldsPage["edges"][number];

export const adminProfileFieldsQueryRoot = (adminUserId: AdminIdentity) =>
  adminScopedQueryRoot(ADMIN_PROFILE_FIELDS_SCREEN, adminUserId);

export const adminProfileFieldsQueryOptions = (
  adminUserId: AdminIdentity,
  view: AdminProfileFieldsView,
) =>
  queryOptions({
    queryFn: async () => await fetchAdminProfileFields(view),
    queryKey: adminScopedQueryKey(
      ADMIN_PROFILE_FIELDS_SCREEN,
      adminUserId,
      view,
    ),
    staleTime: RECORD_STALE_TIME,
  });
