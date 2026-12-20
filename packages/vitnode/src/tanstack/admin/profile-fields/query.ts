import { useQueryClient } from "@tanstack/react-query";
import React from "react";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";
import type { ProfileFieldsContentProps } from "@/views/admin/views/core/users/profile-fields/profile-fields-content";
import type { AdminProfileFieldsView } from "@/views/admin/views/core/users/profile-fields/profile-fields-query";

import {
  type AdminMutationResult,
  isAdminMutationError,
} from "@/views/admin/views/core/shared/admin-mutation";
import {
  archiveAdminProfileField,
  createAdminProfileField,
  deleteAdminProfileCategory,
  deleteAdminProfileField,
  moveAdminProfileName,
  reorderAdminProfileCategories,
  reorderAdminProfileFields,
  restoreAdminProfileField,
  saveAdminProfileCategory,
  updateAdminProfileField,
} from "@/views/admin/views/core/users/profile-fields/profile-fields-mutations";
import {
  adminProfileFieldsQueryOptions,
  adminProfileFieldsQueryRoot,
} from "@/views/admin/views/core/users/profile-fields/profile-fields-query";
import {
  myProfileFieldsQueryKey,
  PROFILE_FIELDS_QUERY_ROOT,
} from "@/views/profile-fields/profile-fields-query";

import { useAdminIdentity } from "../identity";

export const adminProfileFieldsQuery = (
  adminUserId: AdminIdentity,
  view: AdminProfileFieldsView,
) => adminProfileFieldsQueryOptions(adminUserId, view);

/**
 * Saves, reorders, archives, restores and deletes definitions, then refreshes
 * both lists and every profile's cached answers.
 */
export const useAdminProfileFieldMutations = (): Pick<
  ProfileFieldsContentProps,
  | "onArchive"
  | "onDelete"
  | "onDeleteCategory"
  | "onMoveName"
  | "onReorder"
  | "onRestore"
  | "onSave"
  | "onSaveCategory"
> => {
  const queryClient = useQueryClient();
  const adminUserId = useAdminIdentity();

  return React.useMemo(() => {
    const refresh = async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: adminProfileFieldsQueryRoot(adminUserId),
        }),
        queryClient.invalidateQueries({ queryKey: PROFILE_FIELDS_QUERY_ROOT }),
        queryClient.invalidateQueries({ queryKey: myProfileFieldsQueryKey() }),
      ]);
    };
    const after = async <T>(result: AdminMutationResult<T>) => {
      if (!isAdminMutationError(result)) await refresh();

      return result;
    };

    return {
      onArchive: async id => await after(await archiveAdminProfileField(id)),
      onDelete: async (id, confirmKey) =>
        await after(await deleteAdminProfileField(id, confirmKey)),
      onSaveCategory: async (body, id) =>
        await after(await saveAdminProfileCategory(body, id)),
      onDeleteCategory: async id =>
        await after(await deleteAdminProfileCategory(id)),
      onMoveName: async (key, categoryId) =>
        await after(await moveAdminProfileName(key, categoryId)),
      onReorder: async (ids, categoryId) => {
        const result =
          categoryId === undefined
            ? await reorderAdminProfileCategories(ids)
            : await reorderAdminProfileFields(ids, categoryId);
        if (isAdminMutationError(result)) {
          throw new Error(`Saving the order answered ${result.error.status}.`);
        }
        await refresh();
      },
      onRestore: async id => await after(await restoreAdminProfileField(id)),
      onSave: async args =>
        await after(
          args.id === undefined
            ? await createAdminProfileField(args.body)
            : await updateAdminProfileField(args.id, args.body),
        ),
    };
  }, [adminUserId, queryClient]);
};
