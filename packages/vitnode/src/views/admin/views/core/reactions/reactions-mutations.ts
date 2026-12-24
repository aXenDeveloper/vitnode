import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import {
  type AdminMutationResult,
  runAdminAction,
  runAdminJsonAction,
} from "@/views/admin/views/core/shared/admin-mutation";

/** What the AdminCP sends to create or edit a reaction. */
export interface AdminReactionInput {
  allRoles: boolean;
  code: string;
  enabled: boolean;
  fileId: null | number;
  icon: null | string;
  kind: "emoji" | "icon" | "image";
  points: number;
  posterFileId: null | number;
  roles: { dailyLimit: null | number; roleId: number }[];
  title: { languageCode: string; value: string }[];
}

/** A role's reaction settings, as the role form saves them. */
export interface AdminRoleReactionsInput {
  allowReact: boolean;
  allowReactOwnContent: boolean;
  maxReactionsPerItem: null | number;
  reactionsPerDay: null | number;
}

export const createAdminReaction = async (
  body: AdminReactionInput,
): Promise<AdminMutationResult<{ id: number }>> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "post",
        module: "admin/reactions",
        path: "/create",
      }),
    201,
  );

export const updateAdminReaction = async (
  id: number,
  body: AdminReactionInput,
): Promise<AdminMutationResult<{ id: number; recounting: boolean }>> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body, params: { id } },
        method: "patch",
        module: "admin/reactions",
        path: "/{id}",
      }),
  );

export const deleteAdminReaction = async (id: number) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "delete",
        module: "admin/reactions",
        path: "/{id}",
      }),
  );

export const fetchAdminReactionImpact = async (
  id: number,
): Promise<AdminMutationResult<{ reactions: number; reputation: number }>> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "get",
        module: "admin/reactions",
        path: "/{id}/impact",
      }),
  );

export const reorderAdminReactions = async (ids: number[]) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { ids } },
        method: "put",
        module: "admin/reactions",
        path: "/reorder",
      }),
  );

export const recountAdminReputation = async () =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        method: "post",
        module: "admin/reactions",
        path: "/recount",
      }),
    202,
  );

/** Uploads one reaction image; the API checks and scales it. */
export const uploadAdminReactionImage = async (file: File) => {
  const formData = new FormData();
  formData.append("file", file);

  return await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        formData,
        method: "post",
        module: "admin/reactions",
        path: "/upload",
      }),
  );
};

export const updateAdminRoleReactions = async (
  roleId: number,
  body: AdminRoleReactionsInput,
) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body, params: { roleId } },
        method: "put",
        module: "admin/reactions",
        path: "/roles/{roleId}",
      }),
  );
