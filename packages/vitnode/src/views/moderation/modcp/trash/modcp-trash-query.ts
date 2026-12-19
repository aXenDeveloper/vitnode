import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type { ContentTrashTransport } from "@/views/admin/views/core/content/recycle-bin/trash-actions";
import type { ContentTrashMutation } from "@/views/admin/views/core/content/recycle-bin/trash-mutations";
import type {
  AdminContentTrashPage,
  AdminContentTrashParams,
} from "@/views/admin/views/core/content/recycle-bin/trash-query";

import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";

/** Every cached read of the moderator's scoped bin. */
export const MODCP_TRASH_QUERY_ROOT = ["moderation", "trash"] as const;

/** Thrown for a refused page; `status` tells a missing grant (`403`) apart. */
export class ModcpTrashRequestError extends Error {
  constructor(status: number) {
    super(`The moderation API answered ${status} for the Recycle Bin.`);
    this.name = "ModcpTrashRequestError";
    this.status = status;
  }

  readonly status: number;
}

const apiQuery = (params: AdminContentTrashParams) => ({
  ...(params.cursor === undefined ? {} : { cursor: params.cursor }),
  ...(params.first === undefined ? {} : { first: params.first }),
  ...(params.last === undefined ? {} : { last: params.last }),
  ...(params.page === undefined ? {} : { page: params.page }),
  ...(params.order === undefined ? {} : { order: params.order }),
  ...(params.orderBy === undefined ? {} : { orderBy: params.orderBy }),
  ...(params.search === undefined ? {} : { search: params.search }),
  ...(params.type === undefined ? {} : { contentTypeId: params.type }),
  ...(params.mine === undefined ? {} : { mine: params.mine }),
});

/** One page of the bin, limited to the containers the moderator may restore in. */
export const modcpTrashQueryOptions = (params: AdminContentTrashParams) =>
  queryOptions({
    queryFn: async (): Promise<AdminContentTrashPage> => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { query: apiQuery(params) },
        method: "get",
        module: "moderation",
        path: "/trash",
      });
      if (!response.ok) throw new ModcpTrashRequestError(response.status);

      return await response.json();
    },
    queryKey: [...MODCP_TRASH_QUERY_ROOT, params],
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

const restoreInBrowser = async (
  ids: number[],
): Promise<ContentTrashMutation> => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { body: { ids } },
      method: "post",
      module: "moderation",
      options: { credentials: "include" },
      path: "/trash/restore",
    });
    if (!response.ok) return { error: { status: response.status } };

    return { results: (await response.json()).results };
  } catch {
    return { error: { status: 500 } };
  }
};

/** Moderators restore; only administrators purge, so there is no `purge`. */
export const MODCP_TRASH_TRANSPORT: ContentTrashTransport = {
  queryRoot: MODCP_TRASH_QUERY_ROOT,
  restore: restoreInBrowser,
};
