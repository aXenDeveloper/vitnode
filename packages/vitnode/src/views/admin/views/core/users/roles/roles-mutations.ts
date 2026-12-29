import type { zodCreateRoleAdminSchema } from "@vitnode/api/modules/admin/roles/routes/create.route";
import type { z } from "zod";

import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import {
  adminErrorCodeOf,
  type AdminMutationError,
  type AdminMutationResult,
  runAdminAction,
  runAdminJsonAction,
} from "@/views/admin/views/core/shared/admin-mutation";

export type AdminRoleInput = z.infer<typeof zodCreateRoleAdminSchema>;

export const createAdminRole = async (
  body: AdminRoleInput,
): Promise<AdminMutationResult<{ id: number }>> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "post",
        module: "admin/roles",
        path: "/create",
      }),
    201,
  );

export const updateAdminRole = async (id: number, body: AdminRoleInput) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body, params: { id: String(id) } },
        method: "patch",
        module: "admin/roles",
        path: "/{id}",
      }),
  );

export const deleteAdminRoleArgs = ({
  id,
  moveToRoleId,
}: {
  id: number;
  moveToRoleId?: number;
}) => ({
  params: { id: String(id) },
  query:
    moveToRoleId === undefined ? {} : { moveToRoleId: String(moveToRoleId) },
});

export const deleteAdminRole = async (args: {
  id: number;
  moveToRoleId?: number;
}) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: deleteAdminRoleArgs(args),
        method: "delete",
        module: "admin/roles",
        path: "/{id}",
      }),
  );

/** The message key of a refused delete, under `admin.role.delete.errors`. */
export const roleDeletionErrorKey = ({
  message,
  status,
}: AdminMutationError) => {
  if (adminErrorCodeOf(message) === "members_changed") return "members_changed";

  return status === 403 ? "forbidden" : "generic";
};
