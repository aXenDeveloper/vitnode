import type { StaffPermissionSet } from "@vitnode/api/lib/permission-staff";
import type { AccountHoldReason } from "@vitnode/api/lib/shared/account-holds";

import { queryOptions } from "@tanstack/react-query";
import { hasStaffPermission } from "@vitnode/api/lib/staff-permission";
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
import { ADMIN_USER_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";

import { adminUserQueryKey } from "./user-query";

/** `admin.users.can_manage_holds`, plus `can_edit_admin` for a staff account. */
export const canManageAdminUserHolds = (
  permissions: StaffPermissionSet,
  { isStaff }: { isStaff: boolean },
): boolean =>
  hasStaffPermission(permissions, ADMIN_USER_PERMISSIONS.manageHolds) &&
  (!isStaff ||
    hasStaffPermission(permissions, ADMIN_USER_PERMISSIONS.editAdmin));

const fetchAdminUserHolds = async (userId: number) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { params: { id: String(userId) } },
    method: "get",
    module: "admin/users",
    path: "/{id}/holds",
  });
  if (!response.ok) {
    throw new AdminRequestError(
      response.status,
      "a user's account holds",
      `id=${userId}`,
    );
  }

  return await response.json();
};

export type AdminUserHolds = Awaited<ReturnType<typeof fetchAdminUserHolds>>;

export type AdminUserHold = AdminUserHolds["active"][number];

export const adminUserHoldsQueryOptions = ({
  adminUserId,
  userId,
}: {
  adminUserId: AdminIdentity;
  userId: number;
}) =>
  queryOptions({
    queryFn: async () => await fetchAdminUserHolds(userId),
    queryKey: [
      ...adminUserQueryKey({ adminUserId, id: String(userId) }),
      "holds",
    ],
    // Another administrator may have placed or released one, and a timed hold
    // ends by itself.
    refetchOnMount: true,
    retry: false,
    staleTime: 0,
  });

export interface PlaceAdminUserHoldInput {
  expiresAt: Date | null;
  note: string;
  reason: AccountHoldReason;
}

export const placeAdminUserHold = async (
  userId: number,
  body: PlaceAdminUserHoldInput,
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 201,
    parse: () => true as const,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body, params: { id: String(userId) } },
        method: "post",
        module: "admin/users",
        options: { credentials: "include" },
        path: "/{id}/holds",
      }),
  });

export const releaseAdminUserHold = async (
  userId: number,
  holdId: number,
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true as const,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { holdId: String(holdId), id: String(userId) } },
        method: "post",
        module: "admin/users",
        options: { credentials: "include" },
        path: "/{id}/holds/{holdId}/release",
      }),
  });

const HOLD_ERRORS = [
  "already_held",
  "invalid_expiry",
  "last_root",
  "not_active",
  "self",
] as const;

/** The message key of a refused hold request, under `security.holds.errors`. */
export const holdErrorKey = (message: string | undefined) => {
  const code = adminErrorCodeOf(message);

  return HOLD_ERRORS.find(item => item === code) ?? "generic";
};
