import type { QueryClient } from "@tanstack/react-query";

import { useQueryClient } from "@tanstack/react-query";
import React from "react";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";
import type { AdminRoleFormProps } from "@/views/admin/views/core/users/roles/role-form-content";
import type { AdminRolesParams } from "@/views/admin/views/core/users/roles/roles-query";
import type { RolesAdminTableProps } from "@/views/admin/views/core/users/roles/roles-table-content";

import { updateAdminAiRoleAccess } from "@/views/admin/views/core/ai/ai-mutations";
import { updateAdminRoleReactions } from "@/views/admin/views/core/reactions/reactions-mutations";
import { adminReactionsQueryRoot } from "@/views/admin/views/core/reactions/reactions-query";
import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import { updateAdminRolePluginSettings } from "@/views/admin/views/core/users/roles/role-plugin-settings-query";
import {
  createAdminRole,
  deleteAdminRole,
  updateAdminRole,
} from "@/views/admin/views/core/users/roles/roles-mutations";
import {
  adminRolesQueryOptions,
  adminRolesQueryRoot,
  fetchAdminRolesPage,
} from "@/views/admin/views/core/users/roles/roles-query";

import { invalidateAdminAi } from "../ai/query";
import { useAdminIdentity } from "../identity";
import { invalidateAdminSession } from "../session-query";
import { invalidateAdminUsers } from "../users/query";

/**
 * The AdminCP roles screen for a TanStack Start host: one query definition and
 * three mutations.
 */

export const adminRolesQuery = ({
  adminUserId,
  params,
}: {
  adminUserId: AdminIdentity;
  params: AdminRolesParams;
}) =>
  adminRolesQueryOptions({
    adminUserId,
    fetchPage: fetchAdminRolesPage,
    params,
  });

export const invalidateAfterAdminRoleChange = async (
  queryClient: QueryClient,
  adminUserId: AdminIdentity,
): Promise<void> => {
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: adminRolesQueryRoot(adminUserId),
    }),
    invalidateAdminUsers(queryClient, adminUserId),
    invalidateAdminSession(queryClient),
  ]);
};

export const useAdminRoleMutations = (): {
  onDelete: RolesAdminTableProps["onDelete"];
  onSave: AdminRoleFormProps["onSave"];
  onSaved: () => void;
} => {
  const queryClient = useQueryClient();
  const adminUserId = useAdminIdentity();

  return React.useMemo(
    () => ({
      onDelete: async args => {
        const result = await deleteAdminRole(args);
        if ("data" in result) {
          await invalidateAfterAdminRoleChange(queryClient, adminUserId);
        }

        return result;
      },
      onSave: async ({ id, onCreated, values }) => {
        const body = {
          allowDeleteOwnContent: values.allowDeleteOwnContent,
          allowEditOwnContent: values.allowEditOwnContent,
          allowHideOwnContent: values.allowHideOwnContent,
          allowCloseOwnContent: values.allowCloseOwnContent,
          allowMentions: values.allowMentions,
          maxMentionsPerItem: values.maxMentionsPerItem,
          maxFollowing: values.maxFollowing,
          allowSuggestTags: values.allowSuggestTags,
          newMemberLinks: values.newMemberLinks,
          bypassWordFilter: values.bypassWordFilter,
          requireMfa: values.requireMfa,
          allowEditPersonalInfo: values.allowEditPersonalInfo,
          allowDeleteAccount: values.allowDeleteAccount,
          allowBrowseAnonymously: values.allowBrowseAnonymously,
          forceBrowseAnonymously: values.forceBrowseAnonymously,
          allowUploadAvatar: values.allowUploadAvatar,
          allowUploadCover: values.allowUploadCover,
          allowUploadFiles: values.allowUploadFiles,
          color: values.color,
          editOwnContentMinutes: values.editOwnContentMinutes,
          editorUploadKinds: values.editorUploadKinds,
          maxAvatarSize: values.maxAvatarSize,
          maxCoverSize: values.maxCoverSize,
          maxStorageForSubmit: values.maxStorageForSubmit,
          name: values.name,
          prefix: values.prefix,
          totalMaxStorage: values.totalMaxStorage,
        };
        const result =
          id === undefined
            ? await createAdminRole(body)
            : await updateAdminRole(id, body).then(updated =>
                isAdminMutationError(updated) ? updated : { data: { id } },
              );
        if (isAdminMutationError(result)) return result;
        if (id === undefined) onCreated(result.data.id);
        await invalidateAfterAdminRoleChange(queryClient, adminUserId);

        if (values.reactions) {
          const reactionsResult = await updateAdminRoleReactions(
            result.data.id,
            values.reactions,
          );
          await queryClient.invalidateQueries({
            queryKey: adminReactionsQueryRoot(adminUserId),
          });
          if (isAdminMutationError(reactionsResult)) return reactionsResult;
        }

        if (values.pluginSettings?.length) {
          const settingsResult = await updateAdminRolePluginSettings(
            result.data.id,
            values.pluginSettings,
          );
          await queryClient.invalidateQueries({
            queryKey: adminRolesQueryRoot(adminUserId),
          });
          if (isAdminMutationError(settingsResult)) return settingsResult;
        }

        if (values.ai) {
          const aiResult = await updateAdminAiRoleAccess({
            ...values.ai,
            roleId: result.data.id,
          });
          await invalidateAdminAi(queryClient, adminUserId);
          if (isAdminMutationError(aiResult)) return aiResult;
        }

        return result;
      },
      onSaved: () => {
        // The dialogs already invalidated on success.
      },
    }),
    [adminUserId, queryClient],
  );
};
