import type {
  zodAiActionSettingsInput,
  zodAiSettings,
} from "@vitnode/api/modules/admin/ai/ai.schema";
import type { z } from "zod";

import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import { runAdminAction } from "@/views/admin/views/core/shared/admin-mutation";

export type AdminAiSettingsInput = z.infer<typeof zodAiSettings>;
export type AdminAiActionInput = z.infer<typeof zodAiActionSettingsInput>;

export interface AdminAiRoleAccessInput {
  grants: {
    dailyLimit: null | number;
    granted: boolean | null;
    permission: string;
  }[];
  monthlyPoints: null | string;
  roleId: number;
  unlimited: boolean;
}

export interface AdminAiUserOverrideInput {
  blocked: boolean;
  monthlyPoints: null | string;
  unlimited: boolean;
  userId: number;
}

export const updateAdminAiSettings = async (body: AdminAiSettingsInput) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "put",
        module: "admin/ai",
        path: "/settings",
      }),
  );

export const updateAdminAiAction = async (body: AdminAiActionInput) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "put",
        module: "admin/ai",
        path: "/actions",
      }),
  );

export const updateAdminAiRoleAccess = async (body: AdminAiRoleAccessInput) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "put",
        module: "admin/ai",
        path: "/access/roles",
      }),
  );

export const updateAdminAiUserOverride = async (
  body: AdminAiUserOverrideInput,
) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "put",
        module: "admin/ai",
        path: "/access/users",
      }),
  );

export const deleteAdminAiUserOverride = async (userId: number) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { query: { userId } },
        method: "delete",
        module: "admin/ai",
        path: "/access/users",
      }),
  );
