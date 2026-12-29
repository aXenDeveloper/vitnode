import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcher } from "@/tanstack/fetcher";
import { adminQueryRoot } from "@/views/admin/table/query";
import { readAdminJson } from "@/views/admin/views/core/shared/admin-read";

export interface AdminPluginRegistration {
  checks?: {
    id: string;
    installed: null | string;
    range: null | string;
    status: "compatible" | "incompatible" | "missing" | "unknown";
  }[];
  version: null | string;
}

export interface AdminPluginAuthor {
  name: string;
  url: null | string;
}

export interface AdminInstalledPlugin {
  author: AdminPluginAuthor | null;
  description: null | string;
  icon: null | string;
  id: string;
  license: null | string;
  registrations: {
    api: AdminPluginRegistration | null;
    frontend: AdminPluginRegistration | null;
  };
  title: string;
  version: null | string;
  versionMismatch: boolean;
}

export interface AdminInstalledPlugins {
  core: {
    author: AdminPluginAuthor | null;
    license: null | string;
    version: string;
  };
  frontendInventory: boolean;
  plugins: AdminInstalledPlugin[];
}

export type InstalledPluginsFetcher = () => Promise<AdminInstalledPlugins>;

export const fetchInstalledPlugins: InstalledPluginsFetcher = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/plugins",
    path: "/",
  });

  return await readAdminJson(response, "the plugin catalog");
};

export const installedPluginsQueryKey = adminQueryRoot("plugins");

export const installedPluginsQueryOptions = () =>
  queryOptions({
    queryFn: async () => await fetchInstalledPlugins(),
    queryKey: installedPluginsQueryKey,
    retry: false,
    staleTime: Infinity,
  });
