import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";
import {
  type AdminMutationResult,
  runAdminApiMutation,
} from "@/views/admin/views/core/shared/admin-mutation";

import { adminRolesQueryRoot } from "./roles-query";

const fetchRolePluginSettings = async (roleId: number) => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/roles",
    path: "/{id}/settings",
    args: { params: { id: roleId } },
  });
  if (!response.ok) {
    throw new AdminRequestError(response.status, "the role's plugin settings");
  }

  return (await response.json()).plugins;
};

/** The settings plugins add to a role, grouped by plugin and section. */
export type AdminRolePluginSettings = Awaited<
  ReturnType<typeof fetchRolePluginSettings>
>;

export type AdminRolePluginSetting =
  AdminRolePluginSettings[number]["groups"][number]["settings"][number];

/** One value to save, as `PUT /admin/roles/{id}/settings` takes it. */
export interface AdminRolePluginSettingInput {
  key: string;
  pluginId: string;
  value: boolean | null | number | string;
}

/** Role id `null` reads the defaults a new role starts with. */
export const adminRolePluginSettingsQueryOptions = (
  adminUserId: AdminIdentity,
  roleId: null | number,
) =>
  queryOptions({
    queryFn: async () => await fetchRolePluginSettings(roleId ?? 0),
    queryKey: [...adminRolesQueryRoot(adminUserId), "settings", roleId ?? 0],
    staleTime: RECORD_STALE_TIME,
  });

export const updateAdminRolePluginSettings = async (
  roleId: number,
  values: AdminRolePluginSettingInput[],
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true as const,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { values }, params: { id: roleId } },
        method: "put",
        module: "admin/roles",
        options: { credentials: "include" },
        path: "/{id}/settings",
      }),
  });
