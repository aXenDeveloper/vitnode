import type {
  ContentTrashEntry,
  ContentTrashImpactResponse,
} from "@vitnode/api/content";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type { ContentTrashParams } from "@/tanstack/moderation/trash-route-search";
import type { AdminTablePage } from "@/views/admin/table/params";

import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";

export type ContentTrashRow = ContentTrashEntry;
export type ContentTrashPage = AdminTablePage<ContentTrashRow>;

/** The bin's filter options and what the moderator may do with each type. */
export interface ContentTrashTypes {
  canPurge: boolean;
  canRestore: boolean;
  types: {
    canPurge: boolean;
    canRestore: boolean;
    contentTypeId: string;
    pluginId: string;
    retentionDays: number;
  }[];
}

/** Every cached read of the moderator's bin. Sessions never share a cache. */
export const CONTENT_TRASH_QUERY_ROOT = ["moderation", "trash"] as const;

/** A refused read; `status` tells a missing grant (`403`) apart. */
export class ContentTrashRequestError extends Error {
  constructor(status: number, what: string) {
    super(`The moderation API answered ${status} for ${what}.`);
    this.name = "ContentTrashRequestError";
    this.status = status;
  }

  readonly status: number;
}

const apiQuery = (params: ContentTrashParams) => ({
  ...(params.cursor === undefined ? {} : { cursor: params.cursor }),
  ...(params.first === undefined ? {} : { first: params.first }),
  ...(params.last === undefined ? {} : { last: params.last }),
  ...(params.page === undefined ? {} : { page: params.page }),
  ...(params.order === undefined ? {} : { order: params.order }),
  ...(params.orderBy === undefined ? {} : { orderBy: params.orderBy }),
  ...(params.search === undefined ? {} : { search: params.search }),
  ...(params.type === undefined ? {} : { contentTypeId: params.type }),
  ...(params.container === undefined
    ? {}
    : { containerId: Number(params.container) }),
  ...(params.trashed === undefined ? {} : { trashedWithin: params.trashed }),
  ...(params.expires === undefined ? {} : { expiresWithin: params.expires }),
  ...(params.mine === undefined ? {} : { mine: params.mine }),
});

/** One page of the bin, limited to the containers the moderator's grants cover. */
export const contentTrashQueryOptions = (params: ContentTrashParams) =>
  queryOptions({
    queryFn: async (): Promise<ContentTrashPage> => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { query: apiQuery(params) },
        method: "get",
        module: "moderation",
        path: "/trash",
      });
      if (!response.ok) {
        throw new ContentTrashRequestError(response.status, "the Recycle Bin");
      }

      return await response.json();
    },
    queryKey: [...CONTENT_TRASH_QUERY_ROOT, "page", params],
    retry: false,
    /** {@link RECORD_STALE_TIME} - a restore or purge here invalidates the family. */
    staleTime: RECORD_STALE_TIME,
  });

/** The content types the moderator's bin covers. */
export const contentTrashTypesQueryOptions = () =>
  queryOptions({
    queryFn: async (): Promise<ContentTrashTypes> => {
      const response = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "moderation",
        path: "/trash/types",
      });
      if (!response.ok) {
        throw new ContentTrashRequestError(
          response.status,
          "the Recycle Bin types",
        );
      }

      return await response.json();
    },
    queryKey: [...CONTENT_TRASH_QUERY_ROOT, "types"],
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

/**
 * The impact of purging one entry. Never stale-served: the confirmation must
 * show the count the purge will be checked against.
 */
export const contentTrashImpactQueryOptions = (id: number) =>
  queryOptions({
    queryFn: async (): Promise<ContentTrashImpactResponse> => {
      const response = await fetcher({
        plugin: manifest.id,
        args: { params: { id } },
        method: "get",
        module: "moderation",
        path: "/trash/{id}/impact",
      });
      if (!response.ok) {
        throw new ContentTrashRequestError(response.status, "the purge impact");
      }

      return await response.json();
    },
    queryKey: [...CONTENT_TRASH_QUERY_ROOT, "impact", id],
    retry: false,
    staleTime: 0,
  });
