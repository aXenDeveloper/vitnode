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

/** Turns filters on or off and/or sets their action. Resolves to the ids changed. */
export const bulkUpdateAdminWordFilters = async (body: {
  action?: FilterAction;
  enabled?: boolean;
  ids: number[];
}): Promise<AdminMutationResult<{ ids: number[] }>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response => (await response.json()) as { ids: number[] },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "patch",
        module: "admin/word-filters",
        options,
        path: "/bulk",
      }),
  });

/** Deletes filters. Resolves to the ids deleted. */
export const bulkDeleteAdminWordFilters = async (
  ids: number[],
): Promise<AdminMutationResult<{ ids: number[] }>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response => (await response.json()) as { ids: number[] },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { ids } },
        method: "post",
        module: "admin/word-filters",
        options,
        path: "/bulk-delete",
      }),
  });

/** Adds many filters; with `overwrite`, saved ones with the same pattern + match take the new settings. */
export const importAdminWordFilters = async (body: {
  filters: AdminWordFilterInput[];
  overwrite: boolean;
}): Promise<AdminMutationResult<{ created: number[]; updated: number[] }>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response =>
      (await response.json()) as { created: number[]; updated: number[] },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "post",
        module: "admin/word-filters",
        options,
        path: "/import",
      }),
  });
