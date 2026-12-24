import type { MultiLangValue } from "@vitnode/api/lib/helpers/multi-lang";
import type { WarningThresholdAction } from "@vitnode/api/lib/moderation/warnings";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import {
  type AdminMutationResult,
  runAdminAction,
  runAdminJsonAction,
} from "@/views/admin/views/core/shared/admin-mutation";
import { readAdminJson } from "@/views/admin/views/core/shared/admin-read";
import {
  ADMIN_WARNING_REASONS_SCREEN,
  ADMIN_WARNING_THRESHOLDS_SCREEN,
  adminScopedQueryKey,
  adminScopedQueryRoot,
} from "@/views/admin/views/core/shared/admin-scope";

const fetchWarningReasons = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/warnings",
    path: "/reasons",
  });

  return (await readAdminJson(response, "the warning reasons")).reasons;
};

export type AdminWarningReason = Awaited<
  ReturnType<typeof fetchWarningReasons>
>[number];

export const adminWarningReasonsQueryRoot = (adminUserId: AdminIdentity) =>
  adminScopedQueryRoot(ADMIN_WARNING_REASONS_SCREEN, adminUserId);

export const adminWarningReasonsQueryOptions = (adminUserId: AdminIdentity) =>
  queryOptions({
    queryFn: fetchWarningReasons,
    queryKey: adminScopedQueryKey(ADMIN_WARNING_REASONS_SCREEN, adminUserId),
    staleTime: RECORD_STALE_TIME,
  });

const fetchWarningThresholds = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/warnings",
    path: "/thresholds",
  });

  return (await readAdminJson(response, "the warning thresholds")).thresholds;
};

export type AdminWarningThreshold = Awaited<
  ReturnType<typeof fetchWarningThresholds>
>[number];

export const adminWarningThresholdsQueryRoot = (adminUserId: AdminIdentity) =>
  adminScopedQueryRoot(ADMIN_WARNING_THRESHOLDS_SCREEN, adminUserId);

export const adminWarningThresholdsQueryOptions = (
  adminUserId: AdminIdentity,
) =>
  queryOptions({
    queryFn: fetchWarningThresholds,
    queryKey: adminScopedQueryKey(ADMIN_WARNING_THRESHOLDS_SCREEN, adminUserId),
    staleTime: RECORD_STALE_TIME,
  });

export interface AdminWarningReasonInput {
  description: MultiLangValue;
  enabled: boolean;
  expiresAfterHours: null | number;
  message: MultiLangValue;
  points: number;
  title: MultiLangValue;
}

export const saveAdminWarningReason = async ({
  id,
  values,
}: {
  id?: number;
  values: AdminWarningReasonInput;
}): Promise<AdminMutationResult<{ id: number }>> =>
  await runAdminJsonAction(
    async () =>
      id === undefined
        ? await fetcherClient({
            plugin: manifest.id,
            args: { body: values },
            method: "post",
            module: "admin/warnings",
            path: "/reasons",
          })
        : await fetcherClient({
            plugin: manifest.id,
            args: { body: values, params: { id } },
            method: "patch",
            module: "admin/warnings",
            path: "/reasons/{id}",
          }),
    id === undefined ? 201 : 200,
  );

export const reorderAdminWarningReasons = async (ids: number[]) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { ids } },
        method: "put",
        module: "admin/warnings",
        path: "/reasons/reorder",
      }),
  );

export interface AdminWarningThresholdInput {
  action: WarningThresholdAction;
  durationMinutes: null | number;
  enabled: boolean;
  points: number;
}

export const saveAdminWarningThreshold = async ({
  id,
  values,
}: {
  id?: number;
  values: AdminWarningThresholdInput;
}): Promise<AdminMutationResult<{ id: number }>> =>
  await runAdminJsonAction(
    async () =>
      id === undefined
        ? await fetcherClient({
            plugin: manifest.id,
            args: { body: values },
            method: "post",
            module: "admin/warnings",
            path: "/thresholds",
          })
        : await fetcherClient({
            plugin: manifest.id,
            args: { body: values, params: { id } },
            method: "put",
            module: "admin/warnings",
            path: "/thresholds/{id}",
          }),
    id === undefined ? 201 : 200,
  );

export const deleteAdminWarningThreshold = async (id: number) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "delete",
        module: "admin/warnings",
        path: "/thresholds/{id}",
      }),
  );
