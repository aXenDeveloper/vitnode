import type { SiteNavigationUpdate } from "@vitnode/api/lib/site-navigation";
import type {
  SiteNavigationAdmin,
  SiteNavigationErrorBody,
} from "@vitnode/api/modules/admin/site/navigation.schema";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";
import { adminQueryRoot } from "@/views/admin/table/query";
import {
  type AdminMutationResult,
  runAdminApiMutation,
} from "@/views/admin/views/core/shared/admin-mutation";

export type { SiteNavigationAdmin, SiteNavigationErrorBody };

export const adminSiteNavigationQueryRoot = adminQueryRoot("site-navigation");

/** The Navigation screen's data: the published document and its revision. */
export const adminSiteNavigationQueryOptions = () =>
  queryOptions({
    queryFn: async (): Promise<SiteNavigationAdmin> => {
      const response = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "admin/site",
        path: "/navigation",
      });
      if (!response.ok) {
        throw new AdminRequestError(response.status, "the navigation");
      }

      return await response.json();
    },
    queryKey: adminSiteNavigationQueryRoot,
    retry: false,
    /** {@link RECORD_STALE_TIME} - it changes when an administrator saves it. */
    staleTime: RECORD_STALE_TIME,
  });

/** Publishes both menus - or the configured ones again - in one save. */
export const saveAdminSiteNavigation = async (
  body: SiteNavigationUpdate,
): Promise<AdminMutationResult<{ changed: boolean; revision: number }>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response =>
      (await response.json()) as { changed: boolean; revision: number },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "put",
        module: "admin/site",
        options: { credentials: "include" },
        path: "/navigation",
      }),
  });
