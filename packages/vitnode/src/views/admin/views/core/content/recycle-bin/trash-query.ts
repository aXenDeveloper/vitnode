import type {
  ContentTrashEntry,
  ContentTrashImpactResponse,
} from "@vitnode/api/content";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type {
  AdminContentTrashOrderBy,
  AdminContentTrashWindow,
} from "@/views/admin/table/contracts";
import type {
  AdminTablePage,
  AdminTableParams,
} from "@/views/admin/table/params";
import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import {
  AdminRequestError,
  describeAdminParams,
} from "@/views/admin/admin-request";
import {
  ADMIN_CONTENT_TRASH_SCREEN,
  adminScopedQueryKey,
  adminScopedQueryRoot,
} from "@/views/admin/views/core/shared/admin-scope";

/** One page request of the bin: the table's own params plus its filters. */
export interface AdminContentTrashParams extends AdminTableParams<AdminContentTrashOrderBy> {
  container?: string;
  expires?: AdminContentTrashWindow;
  mine?: "1";
  trashed?: AdminContentTrashWindow;
  /** Comma-separated content type ids. */
  type?: string;
}

export type AdminContentTrashRow = ContentTrashEntry;
export type AdminContentTrashPage = AdminTablePage<AdminContentTrashRow>;

/** The bin's filter options and the admin's own actions. */
export interface AdminContentTrashTypes {
  canPurge: boolean;
  canRestore: boolean;
  types: { contentTypeId: string; pluginId: string; retentionDays: number }[];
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
  ...(params.container === undefined
    ? {}
    : { containerId: Number(params.container) }),
  ...(params.trashed === undefined ? {} : { trashedWithin: params.trashed }),
  ...(params.expires === undefined ? {} : { expiresWithin: params.expires }),
  ...(params.mine === undefined ? {} : { mine: params.mine }),
});

/** One page of the bin. */
export const fetchAdminContentTrashPage = async (
  params: AdminContentTrashParams,
): Promise<AdminContentTrashPage> => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { query: apiQuery(params) },
    method: "get",
    module: "admin/content-trash",
    path: "/",
  });

  if (!response.ok) {
    throw new AdminRequestError(
      response.status,
      "the Recycle Bin",
      describeAdminParams(params),
    );
  }

  return await response.json();
};

/** The content types this admin's bin covers. */
export const fetchAdminContentTrashTypes =
  async (): Promise<AdminContentTrashTypes> => {
    const response = await fetcher({
      plugin: manifest.id,
      method: "get",
      module: "admin/content-trash",
      path: "/types",
    });

    if (!response.ok) {
      throw new AdminRequestError(response.status, "the Recycle Bin types");
    }

    return await response.json();
  };

/** What purging one entry would take with it. */
export const fetchAdminContentTrashImpact = async (
  id: number,
): Promise<ContentTrashImpactResponse> => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { params: { id } },
    method: "get",
    module: "admin/content-trash",
    path: "/{id}/impact",
  });

  if (!response.ok) {
    throw new AdminRequestError(response.status, "the purge impact");
  }

  return await response.json();
};

/** The root every cached bin read hangs off, per admin. */
export const adminContentTrashQueryRoot = (adminUserId: AdminIdentity) =>
  adminScopedQueryRoot(ADMIN_CONTENT_TRASH_SCREEN, adminUserId);

export const adminContentTrashQueryOptions = ({
  adminUserId,
  params,
}: {
  adminUserId: AdminIdentity;
  params: AdminContentTrashParams;
}) =>
  queryOptions({
    queryFn: async () => await fetchAdminContentTrashPage(params),
    queryKey: adminScopedQueryKey(
      ADMIN_CONTENT_TRASH_SCREEN,
      adminUserId,
      "page",
      params,
    ),
    retry: false,
    /** {@link RECORD_STALE_TIME} - a restore or purge here invalidates the family. */
    staleTime: RECORD_STALE_TIME,
  });

export const adminContentTrashTypesQueryOptions = ({
  adminUserId,
}: {
  adminUserId: AdminIdentity;
}) =>
  queryOptions({
    queryFn: fetchAdminContentTrashTypes,
    queryKey: adminScopedQueryKey(
      ADMIN_CONTENT_TRASH_SCREEN,
      adminUserId,
      "types",
    ),
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

/**
 * The impact of purging one entry. Never stale-served: the confirmation must
 * show the count the purge will be checked against.
 */
export const adminContentTrashImpactQueryOptions = ({
  adminUserId,
  id,
}: {
  adminUserId: AdminIdentity;
  id: number;
}) =>
  queryOptions({
    queryFn: async () => await fetchAdminContentTrashImpact(id),
    queryKey: adminScopedQueryKey(
      ADMIN_CONTENT_TRASH_SCREEN,
      adminUserId,
      "impact",
      id,
    ),
    retry: false,
    staleTime: 0,
  });
