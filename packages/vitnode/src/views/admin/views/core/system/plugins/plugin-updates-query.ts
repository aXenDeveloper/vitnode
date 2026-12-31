import type {
  componentUpdateSchema,
  updatesOverviewSchema,
} from "@vitnode/api/modules/admin/plugins/updates.schema";
import type { z } from "zod";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcher } from "@/tanstack/fetcher";
import { readAdminJson } from "@/views/admin/views/core/shared/admin-read";

import { installedPluginsQueryKey } from "./plugins-query";

export type AdminPluginUpdates = z.infer<typeof updatesOverviewSchema>;
export type AdminComponentUpdate = z.infer<typeof componentUpdateSchema>;

export type PluginUpdatesFetcher = () => Promise<AdminPluginUpdates>;

export const fetchPluginUpdates: PluginUpdatesFetcher = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/plugins",
    path: "/updates",
  });

  return await readAdminJson(response, "the plugin update status");
};

export const pluginUpdatesQueryKey = [
  ...installedPluginsQueryKey,
  "updates",
] as const;

export const pluginUpdatesQueryOptions = () =>
  queryOptions({
    queryFn: async () => await fetchPluginUpdates(),
    queryKey: pluginUpdatesQueryKey,
    retry: false,
    staleTime: 60_000,
  });

export type CheckPluginUpdatesResult =
  | {
      failedSources: number;
      securityUpdates: number;
      status: "completed";
      updates: number;
    }
  | {
      retryAfterSeconds: null | number;
      status: "cooldown" | "disabled" | "interrupted" | "running";
    }
  | { status: "error" };

export type CheckPluginUpdates = () => Promise<CheckPluginUpdatesResult>;

export const checkPluginUpdates: CheckPluginUpdates = async () => {
  try {
    const response = await fetcher({
      plugin: manifest.id,
      method: "post",
      module: "admin/plugins",
      path: "/updates/check",
    });

    if (
      response.status === 200 ||
      response.status === 409 ||
      response.status === 429
    ) {
      return await response.json();
    }

    return { status: "error" };
  } catch (error) {
    // The result only says that it failed; this says why.
    // oxlint-disable-next-line no-console
    console.error("[admin] the plugin update check could not be sent", error);

    return { status: "error" };
  }
};
