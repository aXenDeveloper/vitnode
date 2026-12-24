import type { SiteStatusUpdate } from "@vitnode/api/lib/site-status";
import type { zodSiteStatusAdmin } from "@vitnode/api/modules/admin/site/site.schema";
import type { z } from "zod";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { adminQueryRoot } from "@/views/admin/table/query";
import { runAdminAction } from "@/views/admin/views/core/shared/admin-mutation";
import { readAdminJson } from "@/views/admin/views/core/shared/admin-read";

export type AdminSiteStatus = z.infer<typeof zodSiteStatusAdmin>;

const adminSiteStatusQueryKey = adminQueryRoot("site-status");

export const adminSiteStatusQueryOptions = () =>
  queryOptions({
    queryFn: async (): Promise<AdminSiteStatus> => {
      const response = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "admin/site",
        path: "/status",
      });

      return await readAdminJson(response, "the site status");
    },
    queryKey: adminSiteStatusQueryKey,
    retry: false,
    /** {@link RECORD_STALE_TIME} - it changes when an administrator saves it. */
    staleTime: RECORD_STALE_TIME,
  });

export const updateAdminSiteStatus = async (body: SiteStatusUpdate) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "put",
        module: "admin/site",
        path: "/status",
      }),
  );
