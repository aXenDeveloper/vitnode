import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";
import {
  type AdminMutationResult,
  runAdminApiMutation,
} from "@/views/admin/views/core/shared/admin-mutation";
import {
  ADMIN_SPAM_SCREEN,
  adminScopedQueryKey,
  adminScopedQueryRoot,
} from "@/views/admin/views/core/shared/admin-scope";

const fetchAdminSpamStatus = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/spam",
    path: "/",
  });
  if (!response.ok) {
    throw new AdminRequestError(response.status, "the spam protection status");
  }

  return await response.json();
};

export type AdminSpamStatus = Awaited<ReturnType<typeof fetchAdminSpamStatus>>;

export const adminSpamQueryRoot = (adminUserId: AdminIdentity) =>
  adminScopedQueryRoot(ADMIN_SPAM_SCREEN, adminUserId);

export const adminSpamQueryOptions = (adminUserId: AdminIdentity) =>
  queryOptions({
    queryFn: fetchAdminSpamStatus,
    queryKey: adminScopedQueryKey(ADMIN_SPAM_SCREEN, adminUserId),
    staleTime: RECORD_STALE_TIME,
  });

export type AdminSpamSettingsInput = AdminSpamStatus["settings"];

export const saveAdminSpamSettings = async (
  body: AdminSpamSettingsInput,
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true as const,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "put",
        module: "admin/spam",
        options: { credentials: "include" },
        path: "/",
      }),
  });
