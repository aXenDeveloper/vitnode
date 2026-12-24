import type { SsoProfileField } from "@vitnode/api/lib/shared/sso-profile";

import { manifest } from "@vitnode/api/manifest";

import type { NotificationPreferenceTypeView } from "@/views/notifications/notifications-query";

import { fetcherClient } from "@/lib/fetcher-client";
import {
  type AdminMutationResult,
  runAdminAction,
  runAdminApiMutation,
  runAdminJsonAction,
} from "@/views/admin/views/core/shared/admin-mutation";

import type { AdminUserPasskey } from "./user-account-query";

export const setAdminUserPassword = async (id: number, password: string) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { password }, params: { id: String(id) } },
        method: "put",
        module: "admin/users",
        path: "/{id}/password",
      }),
  );

export const revokeAdminUserDevice = async (id: number, publicId: string) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: {
          params: { id: String(id), publicId: encodeURIComponent(publicId) },
        },
        method: "delete",
        module: "admin/users",
        path: "/{id}/devices/{publicId}",
      }),
  );

export const revokeAdminUserDevices = async (id: number) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id: String(id) } },
        method: "delete",
        module: "admin/users",
        path: "/{id}/devices",
      }),
  );

export const renameAdminUserPasskey = async (
  id: number,
  passkeyId: number,
  name: string,
): Promise<AdminMutationResult<AdminUserPasskey>> =>
  await runAdminJsonAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: {
          body: { name },
          params: { id: String(id), passkeyId: String(passkeyId) },
        },
        method: "patch",
        module: "admin/users",
        path: "/{id}/passkeys/{passkeyId}",
      }),
  );

export const deleteAdminUserPasskey = async (id: number, passkeyId: number) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id: String(id), passkeyId: String(passkeyId) } },
        method: "delete",
        module: "admin/users",
        path: "/{id}/passkeys/{passkeyId}",
      }),
  );

export const disconnectAdminUserSso = async (id: number, providerId: string) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: {
          params: {
            id: String(id),
            providerId: encodeURIComponent(providerId),
          },
        },
        method: "delete",
        module: "admin/users",
        path: "/{id}/sso/{providerId}",
      }),
  );

export interface AdminUserSsoPreferencesInput {
  sources: Partial<Record<SsoProfileField, null | string>>;
  sync: Record<string, boolean>;
}

export const updateAdminUserSsoPreferences = async (
  id: number,
  body: AdminUserSsoPreferencesInput,
) =>
  await runAdminAction(
    async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body, params: { id: String(id) } },
        method: "put",
        module: "admin/users",
        path: "/{id}/sso/preferences",
      }),
  );

export type AdminUserNotificationPatch = Partial<
  NotificationPreferenceTypeView["value"]
>;

export const updateAdminUserNotificationPreferences = async (
  id: number,
  types: Record<string, AdminUserNotificationPatch>,
): Promise<AdminMutationResult<NotificationPreferenceTypeView[]>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response =>
      ((await response.json()) as { types: NotificationPreferenceTypeView[] })
        .types,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { types }, params: { id: String(id) } },
        method: "put",
        module: "admin/users",
        path: "/{id}/notification-preferences",
      }),
  });
