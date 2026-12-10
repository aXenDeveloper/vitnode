import type { RoleGrantSlot } from "@vitnode/api/lib/shared/role-automation";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type {
  AdminTableContract,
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
  ADMIN_ROLE_STORE_SCREEN,
  adminScopedQueryKey,
  adminScopedQueryRoot,
} from "@/views/admin/views/core/shared/admin-scope";

/** Every role store query of this admin: status, packages and purchases. */
export const adminRoleStoreQueryRoot = (adminUserId: AdminIdentity) =>
  adminScopedQueryRoot(ADMIN_ROLE_STORE_SCREEN, adminUserId);

const fetchRolePackages = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/role-store",
    path: "/packages",
  });
  if (!response.ok) {
    throw new AdminRequestError(response.status, "the role store packages");
  }

  return (await response.json()).packages;
};

export type AdminRolePackage = Awaited<
  ReturnType<typeof fetchRolePackages>
>[number];

export const adminRolePackagesQuery = (adminUserId: AdminIdentity) =>
  queryOptions({
    queryFn: fetchRolePackages,
    queryKey: adminScopedQueryKey(
      ADMIN_ROLE_STORE_SCREEN,
      adminUserId,
      "packages",
    ),
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

/** The purchases list has no sortable columns; it is always newest first. */
export const ADMIN_ROLE_PURCHASES_ORDER_BY = ["createdAt"] as const;
export type AdminRolePurchasesOrderBy =
  (typeof ADMIN_ROLE_PURCHASES_ORDER_BY)[number];

export const ADMIN_ROLE_PURCHASE_STATUSES = [
  "pending",
  "paid",
  "failed",
  "expired",
] as const;
export type AdminRolePurchaseStatus =
  (typeof ADMIN_ROLE_PURCHASE_STATUSES)[number];

export const ADMIN_ROLE_PURCHASES_TABLE_CONTRACT: AdminTableContract<AdminRolePurchasesOrderBy> =
  {
    orderBy: ADMIN_ROLE_PURCHASES_ORDER_BY,
    status: ADMIN_ROLE_PURCHASE_STATUSES,
  };

export type AdminRolePurchasesParams =
  AdminTableParams<AdminRolePurchasesOrderBy>;

const isPurchaseStatus = (
  value: string | undefined,
): value is AdminRolePurchaseStatus =>
  ADMIN_ROLE_PURCHASE_STATUSES.some(status => status === value);

const fetchRolePurchasesPage = async (params: AdminRolePurchasesParams) => {
  const { cursor, first, last, page, status } = params;
  const response = await fetcher({
    plugin: manifest.id,
    args: {
      query: {
        cursor,
        first,
        last,
        page,
        status: isPurchaseStatus(status) ? status : undefined,
      },
    },
    method: "get",
    module: "admin/role-store",
    path: "/purchases",
  });
  if (!response.ok) {
    throw new AdminRequestError(
      response.status,
      "the role store purchases",
      describeAdminParams(params),
    );
  }

  return await response.json();
};

export type AdminRolePurchasesPage = Awaited<
  ReturnType<typeof fetchRolePurchasesPage>
>;
export type AdminRolePurchase = AdminRolePurchasesPage["edges"][number];

export const adminRolePurchasesQuery = ({
  adminUserId,
  params,
}: {
  adminUserId: AdminIdentity;
  params: AdminRolePurchasesParams;
}) =>
  queryOptions({
    queryFn: async () => await fetchRolePurchasesPage(params),
    queryKey: adminScopedQueryKey(
      ADMIN_ROLE_STORE_SCREEN,
      adminUserId,
      "purchases",
      params,
    ),
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

/** What the package form sends. `amount` is in minor units (cents). */
export interface AdminRolePackageInput {
  allowExtend: boolean;
  amount: number;
  buyerRoleIds: number[];
  currency: string;
  description: null | string;
  durationDays: number;
  enabled: boolean;
  providerId: null | string;
  roleId: number;
  slot: RoleGrantSlot;
}

const options = { credentials: "include" } as const;

export const saveAdminRolePackage = async ({
  id,
  values,
}: {
  id?: number;
  values: AdminRolePackageInput;
}): Promise<AdminMutationResult<{ id: number }>> =>
  await runAdminApiMutation({
    expected: id === undefined ? 201 : 200,
    parse: async response => (await response.json()) as { id: number },
    request: async () =>
      id === undefined
        ? await fetcherClient({
            plugin: manifest.id,
            args: { body: values },
            method: "post",
            module: "admin/role-store",
            options,
            path: "/packages",
          })
        : await fetcherClient({
            plugin: manifest.id,
            args: { body: values, params: { id } },
            method: "put",
            module: "admin/role-store",
            options,
            path: "/packages/{id}",
          }),
  });

export const deleteAdminRolePackage = async (
  id: number,
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true as const,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "delete",
        module: "admin/role-store",
        options,
        path: "/packages/{id}",
      }),
  });

/** The error codes the package routes answer with, each with its own message. */
export const ROLE_PACKAGE_ERRORS = [
  "payments_not_configured",
  "invalid_provider",
  "invalid_role",
  "staff_role",
] as const;
export type RolePackageErrorKey =
  | "generic"
  | (typeof ROLE_PACKAGE_ERRORS)[number];

/** The message key for a refused package save. */
export const rolePackageErrorKey = (
  message: string | undefined,
): RolePackageErrorKey => {
  if (!message) return "generic";
  try {
    const body = JSON.parse(message) as unknown;
    const code =
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
        ? body.error
        : null;

    return ROLE_PACKAGE_ERRORS.find(item => item === code) ?? "generic";
  } catch {
    return "generic";
  }
};
