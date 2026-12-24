import type {
  PermissionsStaffArgs,
  PermissionStaffType,
} from "@vitnode/api/lib/permission-staff";

import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import {
  type AdminMutationResult,
  runAdminAction,
  runAdminJsonAction,
} from "@/views/admin/views/core/shared/admin-mutation";

export interface CreateStaffEntryInput {
  roleId?: number;
  type: PermissionStaffType;
  userId?: number;
}

export const createStaffEntry = async ({
  roleId,
  type,
  userId,
}: CreateStaffEntryInput): Promise<AdminMutationResult<{ id: number }>> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { roleId, userId }, params: { type } },
        method: "post",
        module: "admin/staff",
        path: "/entry/{type}",
      }),
    201,
  );

export interface UpdateStaffPermissionsInput {
  id: string;
  permissions: PermissionsStaffArgs[];
  type: PermissionStaffType;
  unrestricted: boolean;
}

export const updateStaffPermissions = async ({
  id,
  permissions,
  type,
  unrestricted,
}: UpdateStaffPermissionsInput): Promise<
  AdminMutationResult<{
    permissions: PermissionsStaffArgs[];
    unrestricted: boolean;
  }>
> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: {
          body: { permissions, unrestricted },
          params: { id, type },
        },
        method: "patch",
        module: "admin/staff",
        path: "/entry/{type}/{id}",
      }),
  );

/** Removes a staff entry. The API answers `200` with no body. */
export const deleteStaffEntry = async ({
  id,
  type,
}: {
  id: number | string;
  type: PermissionStaffType;
}) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id: String(id), type } },
        method: "delete",
        module: "admin/staff",
        path: "/entry/{type}/{id}",
      }),
  );
