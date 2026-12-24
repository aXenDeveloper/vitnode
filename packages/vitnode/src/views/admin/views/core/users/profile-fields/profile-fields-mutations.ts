import type {
  profileFieldCategoryInputSchema,
  profileFieldCreateInputSchema,
  profileFieldUpdateInputSchema,
  ProfileNameKey,
} from "@vitnode/api/lib/profile-fields/contract";
import type { z } from "zod";

import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import {
  type AdminMutationResult,
  runAdminAction,
  runAdminJsonAction,
} from "@/views/admin/views/core/shared/admin-mutation";

const module = "admin/profile-fields";

export const createAdminProfileField = async (
  body: z.output<typeof profileFieldCreateInputSchema>,
): Promise<AdminMutationResult<{ id: number; key: string }>> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "post",
        module,
        path: "/create",
      }),
    201,
  );

export const updateAdminProfileField = async (
  id: number,
  body: z.output<typeof profileFieldUpdateInputSchema>,
): Promise<AdminMutationResult<{ id: number }>> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body, params: { id } },
        method: "patch",
        module,
        path: "/{id}",
      }),
  );

export const moveAdminProfileName = async (
  key: ProfileNameKey,
  categoryId: number,
) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { categoryId }, params: { key } },
        method: "patch",
        module,
        path: "/built-in/{key}",
      }),
  );

export const reorderAdminProfileFields = async (
  ids: number[],
  categoryId: number,
) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { ids, categoryId } },
        method: "put",
        module,
        path: "/reorder",
      }),
  );

export const archiveAdminProfileField = async (id: number) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "post",
        module,
        path: "/{id}/archive",
      }),
  );

export const restoreAdminProfileField = async (id: number) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "post",
        module,
        path: "/{id}/restore",
      }),
  );

export const adminProfileFieldImpact = async (
  id: number,
): Promise<AdminMutationResult<{ answers: number }>> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "get",
        module,
        path: "/{id}/impact",
      }),
  );

export const deleteAdminProfileField = async (
  id: number,
  confirmKey: string,
): Promise<AdminMutationResult<{ answers: number }>> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id }, query: { confirmKey } },
        method: "delete",
        module,
        path: "/{id}",
      }),
  );

export const saveAdminProfileCategory = async (
  body: z.output<typeof profileFieldCategoryInputSchema>,
  id?: number,
): Promise<AdminMutationResult<{ id: number }>> =>
  await runAdminJsonAction(
    async () =>
      id === undefined
        ? await fetcherClient({
            plugin: manifest.id,
            module,
            method: "post",
            path: "/categories",
            args: { body },
          })
        : await fetcherClient({
            plugin: manifest.id,
            module,
            method: "patch",
            path: "/categories/{id}",
            args: { params: { id }, body },
          }),
    [200, 201],
  );

export const deleteAdminProfileCategory = async (id: number) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        module,
        method: "delete",
        path: "/categories/{id}",
        args: { params: { id } },
      }),
  );

export const reorderAdminProfileCategories = async (ids: number[]) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        module,
        method: "put",
        path: "/categories/reorder",
        args: { body: { ids } },
      }),
  );
