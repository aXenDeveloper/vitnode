import type { SanctionType } from "@vitnode/api/lib/moderation/warnings";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { fetcherClient } from "@/lib/fetcher-client";
import { fetcher } from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";
import {
  adminErrorCodeOf,
  type AdminMutationResult,
  runAdminApiMutation,
} from "@/views/admin/views/core/shared/admin-mutation";
import {
  ADMIN_ROLES_SCREEN,
  adminScopedQueryKey,
} from "@/views/admin/views/core/shared/admin-scope";

const fetchAdminRoleSanctions = async (roleId: number) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { params: { id: roleId } },
    method: "get",
    module: "admin/roles",
    path: "/{id}/sanctions",
  });
  if (!response.ok) {
    throw new AdminRequestError(
      response.status,
      "a role's restrictions",
      `id=${roleId}`,
    );
  }

  return await response.json();
};

export type AdminRoleSanctions = Awaited<
  ReturnType<typeof fetchAdminRoleSanctions>
>;

export type AdminRoleSanction = AdminRoleSanctions["active"][number];

export const adminRoleSanctionsQueryOptions = ({
  adminUserId,
  roleId,
}: {
  adminUserId: AdminIdentity;
  roleId: number;
}) =>
  queryOptions({
    queryFn: async () => await fetchAdminRoleSanctions(roleId),
    queryKey: [
      ...adminScopedQueryKey(ADMIN_ROLES_SCREEN, adminUserId),
      "sanctions",
      roleId,
    ],
    // Somebody else may have changed them, and a timed one ends by itself.
    refetchOnMount: true,
    retry: false,
    staleTime: 0,
  });

export interface ApplyAdminRoleSanctionInput {
  endsAt: Date | null;
  idempotencyKey: string;
  reason: string;
  type: SanctionType;
}

export const applyAdminRoleSanction = async (
  roleId: number,
  body: ApplyAdminRoleSanctionInput,
): Promise<AdminMutationResult<AdminRoleSanctions>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response => (await response.json()) as AdminRoleSanctions,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body, params: { id: roleId } },
        method: "post",
        module: "admin/roles",
        options: { credentials: "include" },
        path: "/{id}/sanctions",
      }),
  });

export const revokeAdminRoleSanction = async (
  roleId: number,
  sanctionId: number,
  reason: string,
): Promise<AdminMutationResult<AdminRoleSanctions>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response => (await response.json()) as AdminRoleSanctions,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { reason }, params: { id: roleId, sanctionId } },
        method: "post",
        module: "admin/roles",
        options: { credentials: "include" },
        path: "/{id}/sanctions/{sanctionId}/revoke",
      }),
  });

const ERRORS = [
  "already_revoked",
  "guest_role",
  "invalid_end",
  "own_role",
  "root_role",
] as const;

/** The message key of a refused change, under `admin.role.sanctions.errors`. */
export const roleSanctionErrorKey = ({
  message,
  status,
}: {
  message?: string;
  status?: number;
}) => {
  const code = adminErrorCodeOf(message);

  return (
    ERRORS.find(item => item === code) ??
    (status === 403 ? "forbidden" : "generic")
  );
};
