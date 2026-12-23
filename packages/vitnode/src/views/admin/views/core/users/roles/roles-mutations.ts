import type { zodCreateRoleAdminSchema } from "@vitnode/api/modules/admin/roles/routes/create.route";
import type { z } from "zod";

import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import {
  adminErrorCodeOf,
  type AdminMutationError,
  type AdminMutationResult,
  runAdminApiMutation,
} from "@/views/admin/views/core/shared/admin-mutation";

export type AdminRoleInput = z.infer<typeof zodCreateRoleAdminSchema>;

export const createAdminRole = async (
  body: AdminRoleInput,
): Promise<AdminMutationResult<{ id: number }>> =>
  await runAdminApiMutation({
    expected: 201,
    parse: async response => (await response.json()) as { id: number },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "post",
        module: "admin/roles",
        options: { credentials: "include" },
        path: "/create",
      }),
  });

export const updateAdminRole = async (
  id: number,
  body: AdminRoleInput,
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true as const,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body, params: { id: String(id) } },
        method: "patch",
        module: "admin/roles",
        options: { credentials: "include" },
        path: "/{id}",
      }),
  });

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
}): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true as const,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: deleteAdminRoleArgs(args),
        method: "delete",
        module: "admin/roles",
        options: { credentials: "include" },
        path: "/{id}",
      }),
  });

/** The message key of a refused delete, under `admin.role.delete.errors`. */
export const roleDeletionErrorKey = ({
  message,
  status,
}: AdminMutationError) => {
  if (adminErrorCodeOf(message) === "members_changed") return "members_changed";

  return status === 403 ? "forbidden" : "generic";
};
