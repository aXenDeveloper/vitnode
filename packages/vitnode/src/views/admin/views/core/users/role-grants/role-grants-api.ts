import type { RoleGrantSlot } from "@vitnode/api/lib/shared/role-automation";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type {
  AdminTableContract,
  AdminTablePage,
  AdminTableParams,
} from "@/views/admin/table/params";
import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import {
  AdminRequestError,
  describeAdminParams,
} from "@/views/admin/admin-request";
import {
  type AdminMutationResult,
  runAdminApiMutation,
} from "@/views/admin/views/core/shared/admin-mutation";
import {
  ADMIN_ROLE_GRANTS_SCREEN,
  adminScopedQueryKey,
  adminScopedQueryRoot,
} from "@/views/admin/views/core/shared/admin-scope";

/** The columns the temporary roles list sorts by. */
export const ADMIN_ROLE_GRANTS_ORDER_BY = ["expiresAt", "createdAt"] as const;
export type AdminRoleGrantsOrderBy =
  (typeof ADMIN_ROLE_GRANTS_ORDER_BY)[number];

export const ADMIN_ROLE_GRANTS_TABLE_CONTRACT: AdminTableContract<AdminRoleGrantsOrderBy> =
  {
    orderBy: ADMIN_ROLE_GRANTS_ORDER_BY,
    search: true,
    status: ["active", "expiring", "ended"],
  };

export type AdminRoleGrantsParams = AdminTableParams<AdminRoleGrantsOrderBy>;

const fetchRoleGrantsPage = async (params: AdminRoleGrantsParams) => {
  const { status, ...rest } = params;
  const response = await fetcher({
    plugin: manifest.id,
    args: {
      query: {
        ...rest,
        status:
          status === "active" || status === "expiring" || status === "ended"
            ? status
            : undefined,
      },
    },
    method: "get",
    module: "admin/role-grants",
    path: "/list",
  });
  if (!response.ok) {
    throw new AdminRequestError(
      response.status,
      "the temporary roles list",
      describeAdminParams(params),
    );
  }

  return await response.json();
};

export type AdminRoleGrantsPage = Awaited<
  ReturnType<typeof fetchRoleGrantsPage>
>;
export type AdminRoleGrant = AdminRoleGrantsPage["edges"][number];

/** Every temporary roles query of this admin - the list pages and the user cards. */
export const adminRoleGrantsQueryRoot = (adminUserId: AdminIdentity) =>
  adminScopedQueryRoot(ADMIN_ROLE_GRANTS_SCREEN, adminUserId);

export const adminRoleGrantsQuery = ({
  adminUserId,
  params,
}: {
  adminUserId: AdminIdentity;
  params: AdminRoleGrantsParams;
}) =>
  queryOptions({
    queryFn: async () => await fetchRoleGrantsPage(params),
    queryKey: adminScopedQueryKey(
      ADMIN_ROLE_GRANTS_SCREEN,
      adminUserId,
      "list",
      params,
    ),
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

const fetchUserRoleGrants = async (userId: number) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { params: { userId } },
    method: "get",
    module: "admin/role-grants",
    path: "/user/{userId}",
  });
  if (!response.ok) {
    throw new AdminRequestError(
      response.status,
      "the member's temporary roles",
    );
  }

  return await response.json();
};

export type AdminUserRoleGrants = Awaited<
  ReturnType<typeof fetchUserRoleGrants>
>;

export const adminUserRoleGrantsQuery = ({
  adminUserId,
  userId,
}: {
  adminUserId: AdminIdentity;
  userId: number;
}) =>
  queryOptions({
    queryFn: async () => await fetchUserRoleGrants(userId),
    queryKey: adminScopedQueryKey(
      ADMIN_ROLE_GRANTS_SCREEN,
      adminUserId,
      "user",
      userId,
    ),
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

const options = { credentials: "include" } as const;

export interface AdminRoleGrantInput {
  days: number;
  note: null | string;
  replacePrimary: boolean;
  roleId: number;
  slot: RoleGrantSlot;
  userId: number;
}

/** Give a member a role for a while, or add days to the one they have. */
export const createAdminRoleGrant = async (
  body: AdminRoleGrantInput,
): Promise<
  AdminMutationResult<{ expiresAt: Date | null | string; extended: boolean }>
> =>
  await runAdminApiMutation({
    expected: 201,
    parse: async response =>
      (await response.json()) as {
        expiresAt: Date | null | string;
        extended: boolean;
      },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "post",
        module: "admin/role-grants",
        options,
        path: "/",
      }),
  });

export const extendAdminRoleGrant = async (
  id: number,
  days: number,
): Promise<AdminMutationResult<{ expiresAt: Date | string }>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response =>
      (await response.json()) as { expiresAt: Date | string },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { days }, params: { id } },
        method: "post",
        module: "admin/role-grants",
        options,
        path: "/{id}/extend",
      }),
  });

/** `keep`: the member keeps the role for good; otherwise the previous role comes back. */
export const endAdminRoleGrant = async (
  id: number,
  keep: boolean,
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true as const,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { keep }, params: { id } },
        method: "post",
        module: "admin/role-grants",
        options,
        path: "/{id}/end",
      }),
  });

/** The `{ error }` code of a refused request, if it has one. */
export const adminErrorCodeOf = (
  message: string | undefined,
): null | string => {
  if (!message) return null;
  try {
    const body = JSON.parse(message) as unknown;

    return typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
      ? body.error
      : null;
  } catch {
    return null;
  }
};

export type { AdminTablePage };
