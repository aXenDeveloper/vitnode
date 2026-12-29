import type { ProfileFieldsWrite } from "@vitnode/api/lib/profile-fields/contract";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { fetcherClient } from "@/lib/fetcher-client";
import { fetcher } from "@/tanstack/fetcher";
import {
  type AdminMutationResult,
  runAdminJsonAction,
} from "@/views/admin/views/core/shared/admin-mutation";
import { readAdminJson } from "@/views/admin/views/core/shared/admin-read";
import {
  ADMIN_USER_PROFILE_FIELDS_SCREEN,
  adminScopedQueryKey,
} from "@/views/admin/views/core/shared/admin-scope";

const fetchUserProfileFields = async (userId: number) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { params: { id: userId } },
    method: "get",
    module: "admin/users",
    path: "/{id}/profile-fields",
  });

  return await readAdminJson(response, "the member's profile fields");
};

export type AdminUserProfileFields = Awaited<
  ReturnType<typeof fetchUserProfileFields>
>;

/** A member's custom answers for authorized staff. Never shared or cached publicly. */
export const adminUserProfileFieldsQueryOptions = ({
  adminUserId,
  userId,
}: {
  adminUserId: AdminIdentity;
  userId: number;
}) =>
  queryOptions({
    queryFn: async () => await fetchUserProfileFields(userId),
    queryKey: adminScopedQueryKey(
      ADMIN_USER_PROFILE_FIELDS_SCREEN,
      adminUserId,
      userId,
    ),
    retry: false,
    staleTime: 0,
  });

/** Writes a member's custom answers as staff. */
export const updateAdminUserProfileFields = async (
  userId: number,
  body: ProfileFieldsWrite,
): Promise<AdminMutationResult<AdminUserProfileFields>> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body, params: { id: userId } },
        method: "patch",
        module: "admin/users",
        path: "/{id}/profile-fields",
      }),
  );
