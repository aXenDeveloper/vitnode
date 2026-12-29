import type { QueueCleanScope } from "@vitnode/api/modules/queue/lib/process-queue-tasks";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type { QueueOrderBy, QueueStatus } from "@/views/admin/table/contracts";
import type {
  AdminTablePage,
  AdminTableParams,
} from "@/views/admin/table/params";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { fetcherClient } from "@/lib/fetcher-client";
import { OPERATIONAL_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { describeAdminParams } from "@/views/admin/admin-request";
import { adminQueryRoot } from "@/views/admin/table/query";
import { runAdminJsonAction } from "@/views/admin/views/core/shared/admin-mutation";
import { readAdminJson } from "@/views/admin/views/core/shared/admin-read";

export {
  QUEUE_DEFAULT_STATUSES,
  QUEUE_ORDER_BY,
  QUEUE_STATUSES,
  QUEUE_TABLE_CONTRACT,
  type QueueOrderBy,
  type QueueStatus,
} from "@/views/admin/table/contracts";

export type QueueParams = AdminTableParams<QueueOrderBy>;

/** One row of the table, as JSON delivers it. */
export interface QueueTaskRow {
  attempts: number;
  availableAt: Date | string;
  completedAt: Date | null | string;
  completedAt?: Date | null | string;
  createdAt: Date | string;
  id: number;
  lastError: null | string;
  maxAttempts: number;
  name: string;
  pluginId: string;
  priority: number;
  progress?: null | number;
  queue: string;
  revision?: string;
  reservedAt: Date | null | string;
  status: QueueStatus;
}

export type QueuePage = AdminTablePage<QueueTaskRow>;

/** One page of the list, as arguments to whichever fetcher is carrying it. */
/** How a page is actually fetched. See {@link queueQueryOptions}. */
export type QueuePageFetcher = (params: QueueParams) => Promise<QueuePage>;

/** One page, over whichever transport the host hands in. */
export const fetchQueuePage: QueuePageFetcher = async params => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { query: params },
    method: "get",
    module: "admin/advanced/queue",
    path: "/",
  });

  return await readAdminJson(
    response,
    "the queue list",
    describeAdminParams(params),
  );
};

/** The root every cached page of the queue list hangs off. */
export const queueQueryRoot = adminQueryRoot("queue");

export const queueQueryKey = (params: QueueParams) =>
  [...queueQueryRoot, params] as const;

export const queueQueryOptions = ({
  fetchPage = fetchQueuePage,
  params,
}: {
  fetchPage?: QueuePageFetcher;
  params: QueueParams;
}) =>
  queryOptions({
    queryFn: async () => await fetchPage(params),
    queryKey: queueQueryKey(params),
    retry: false,
    /** {@link OPERATIONAL_STALE_TIME} - Jobs drain while the screen is open; a revisit should not show a queue that has already emptied. */
    staleTime: OPERATIONAL_STALE_TIME,
  });

/** Deletes finished tasks now. Pending and processing tasks are never touched. */
export const cleanQueueTasks = async (
  scope: QueueCleanScope,
): Promise<AdminMutationResult<{ deleted: number }>> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { scope } },
        method: "post",
        module: "admin/advanced/queue",
        path: "/clean",
      }),
  );

export const manageQueueTask = async (body: {
  action: "cancel" | "retry";
  id: number;
  revision: string;
}): Promise<AdminMutationResult<{ id: number }>> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "post",
        module: "admin/advanced/queue",
        path: "/manage",
      }),
  );
