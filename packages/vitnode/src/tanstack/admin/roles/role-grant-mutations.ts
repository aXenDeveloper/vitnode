import { useQueryClient } from "@tanstack/react-query";

import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";
import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";
import type { AdminRoleGrantInput } from "@/views/admin/views/core/users/role-grants/role-grants-api";

import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import {
  adminRoleGrantsQueryRoot,
  createAdminRoleGrant,
  endAdminRoleGrant,
  extendAdminRoleGrant,
} from "@/views/admin/views/core/users/role-grants/role-grants-api";

import { invalidateAdminUsers } from "../users/query";

/** Grant, extend and end temporary roles, refreshing every view a change shows up in. */
export const useRoleGrantMutations = (adminUserId: AdminIdentity) => {
  const queryClient = useQueryClient();
  const refreshAfter = async <TData>(
    mutation: Promise<AdminMutationResult<TData>>,
  ) => {
    const result = await mutation;
    if (!isAdminMutationError(result)) {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: adminRoleGrantsQueryRoot(adminUserId),
        }),
        invalidateAdminUsers(queryClient, adminUserId),
      ]);
    }

    return result;
  };

  return {
    onCreate: async (values: AdminRoleGrantInput) =>
      await refreshAfter(createAdminRoleGrant(values)),
    onEnd: async (id: number, keep: boolean) =>
      await refreshAfter(endAdminRoleGrant(id, keep)),
    onExtend: async (id: number, days: number) =>
      await refreshAfter(extendAdminRoleGrant(id, days)),
  };
};
