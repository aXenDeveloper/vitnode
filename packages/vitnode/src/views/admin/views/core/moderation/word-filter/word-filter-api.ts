import type {
  FilterAction,
  FilterMatch,
} from "@vitnode/api/lib/moderation/spam/const";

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
  ADMIN_WORD_FILTER_SCREEN,
  adminScopedQueryKey,
  adminScopedQueryRoot,
} from "@/views/admin/views/core/shared/admin-scope";

const fetchAdminWordFilters = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/word-filters",
    path: "/",
  });
  if (!response.ok) {
    throw new AdminRequestError(response.status, "the word filters");
  }

  return (await response.json()).filters;
};

export type AdminWordFilter = Awaited<
  ReturnType<typeof fetchAdminWordFilters>
>[number];

export const adminWordFiltersQueryRoot = (adminUserId: AdminIdentity) =>
  adminScopedQueryRoot(ADMIN_WORD_FILTER_SCREEN, adminUserId);

export const adminWordFiltersQueryOptions = (adminUserId: AdminIdentity) =>
  queryOptions({
    queryFn: fetchAdminWordFilters,
    queryKey: adminScopedQueryKey(ADMIN_WORD_FILTER_SCREEN, adminUserId),
    staleTime: RECORD_STALE_TIME,
  });

export interface AdminWordFilterInput {
  action: FilterAction;
  applyToProfiles: boolean;
  enabled: boolean;
  match: FilterMatch;
  pattern: string;
  replacement: null | string;
}

const options = { credentials: "include" } as const;

export const saveAdminWordFilter = async ({
  id,
  values,
}: {
  id?: number;
  values: AdminWordFilterInput;
}): Promise<AdminMutationResult<{ id: number }>> =>
  id === undefined
    ? await runAdminApiMutation({
        expected: 201,
        parse: async response => (await response.json()) as { id: number },
        request: async () =>
          await fetcherClient({
            plugin: manifest.id,
            args: { body: values },
            method: "post",
            module: "admin/word-filters",
            options,
            path: "/create",
          }),
      })
    : await runAdminApiMutation({
        expected: 200,
        parse: async response => (await response.json()) as { id: number },
        request: async () =>
          await fetcherClient({
            plugin: manifest.id,
            args: { body: values, params: { id } },
            method: "patch",
            module: "admin/word-filters",
            options,
            path: "/{id}",
          }),
      });

export const deleteAdminWordFilter = async (
  id: number,
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true as const,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "delete",
        module: "admin/word-filters",
        options,
        path: "/{id}",
      }),
  });
