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
  runAdminApiMutation,
} from "@/views/admin/views/core/shared/admin-mutation";

const options = { credentials: "include" } as const;
const module = "admin/profile-fields";

export const createAdminProfileField = async (
  body: z.output<typeof profileFieldCreateInputSchema>,
): Promise<AdminMutationResult<{ id: number; key: string }>> =>
  await runAdminApiMutation({
    expected: 201,
    parse: async response =>
      (await response.json()) as { id: number; key: string },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "post",
        module,
        options,
        path: "/create",
      }),
  });

export const updateAdminProfileField = async (
  id: number,
  body: z.output<typeof profileFieldUpdateInputSchema>,
): Promise<AdminMutationResult<{ id: number }>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response => (await response.json()) as { id: number },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body, params: { id } },
        method: "patch",
        module,
        options,
        path: "/{id}",
      }),
  });

export const moveAdminProfileName = async (
  key: ProfileNameKey,
  categoryId: number,
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { categoryId }, params: { key } },
        method: "patch",
        module,
        options,
        path: "/built-in/{key}",
      }),
  });

export const reorderAdminProfileFields = async (
  ids: number[],
  categoryId: number,
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true as const,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { ids, categoryId } },
        method: "put",
        module,
        options,
        path: "/reorder",
      }),
  });

export const archiveAdminProfileField = async (
  id: number,
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true as const,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "post",
        module,
        options,
        path: "/{id}/archive",
      }),
  });

export const restoreAdminProfileField = async (
  id: number,
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true as const,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "post",
        module,
        options,
        path: "/{id}/restore",
      }),
  });

export const adminProfileFieldImpact = async (
  id: number,
): Promise<AdminMutationResult<{ answers: number }>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response => (await response.json()) as { answers: number },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "get",
        module,
        options,
        path: "/{id}/impact",
      }),
  });

export const deleteAdminProfileField = async (
  id: number,
  confirmKey: string,
): Promise<AdminMutationResult<{ answers: number }>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response => (await response.json()) as { answers: number },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id }, query: { confirmKey } },
        method: "delete",
        module,
        options,
        path: "/{id}",
      }),
  });

export const saveAdminProfileCategory = async (
  body: z.output<typeof profileFieldCategoryInputSchema>,
  id?: number,
): Promise<AdminMutationResult<{ id: number }>> =>
  await runAdminApiMutation({
    expected: [200, 201],
    parse: async response => (await response.json()) as { id: number },
    request: async () =>
      id === undefined
        ? await fetcherClient({
            plugin: manifest.id,
            module,
            options,
            method: "post",
            path: "/categories",
            args: { body },
          })
        : await fetcherClient({
            plugin: manifest.id,
            module,
            options,
            method: "patch",
            path: "/categories/{id}",
            args: { params: { id }, body },
          }),
  });

export const deleteAdminProfileCategory = async (
  id: number,
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        module,
        options,
        method: "delete",
        path: "/categories/{id}",
        args: { params: { id } },
      }),
  });

export const reorderAdminProfileCategories = async (
  ids: number[],
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        module,
        options,
        method: "put",
        path: "/categories/reorder",
        args: { body: { ids } },
      }),
  });
