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
import { adminQueryRoot } from "@/views/admin/table/query";
import {
  type AdminMutationResult,
  runAdminJsonAction,
} from "@/views/admin/views/core/shared/admin-mutation";
import { readAdminJson } from "@/views/admin/views/core/shared/admin-read";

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

      return await readAdminJson(response, "the navigation");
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
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "put",
        module: "admin/site",
        path: "/navigation",
      }),
  );

/** Uploading changes the draft only. Publishing still requires the menu save. */
export const uploadAdminNavigationImage = async (
  file: File,
  { signal }: { signal: AbortSignal },
) => {
  const formData = new FormData();
  formData.append("file", file);
  const response = await fetcherClient({
    plugin: manifest.id,
    formData,
    method: "post",
    module: "admin/site",
    path: "/navigation/images",
    options: { signal },
  });

  return await readAdminJson(response, "the uploaded navigation image");
};
