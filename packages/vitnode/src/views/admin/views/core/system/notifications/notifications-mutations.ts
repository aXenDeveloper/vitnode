import type { NotificationEmailMode } from "@vitnode/api/lib/notifications/types";

import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";

import type { SuccessJson } from "../../shared/admin-read";

export type NotificationsMutationResult<T> =
  | { data: T; error?: never; status?: never }
  | { data?: never; error: string; status: number };

export interface NotificationTypePolicyPatch {
  allowEmail?: boolean;
  allowInApp?: boolean;
  allowPush?: boolean;
  email?: NotificationEmailMode;
  enabled?: boolean;
  inApp?: boolean;
  memberCanEdit?: boolean;
}

export interface NotificationsAdminActions {
  cancelQueuedEmails: () => Promise<
    NotificationsMutationResult<{ cancelled: number }>
  >;
  deleteAll: () => Promise<
    NotificationsMutationResult<{ events: number; items: number }>
  >;
  markEverythingRead: () => Promise<
    NotificationsMutationResult<{ items: number; members: number }>
  >;
  pause: () => Promise<NotificationsMutationResult<{ success: boolean }>>;
  resetMemberPreferences: () => Promise<
    NotificationsMutationResult<{ members: number }>
  >;
  resume: () => Promise<
    NotificationsMutationResult<{ requeuedEvents: number }>
  >;
  updateTypePolicy: (
    type: string,
    body: NotificationTypePolicyPatch,
  ) => Promise<NotificationsMutationResult<{ success: boolean }>>;
}

const send = async <TResponse extends Response>(
  request: () => Promise<TResponse>,
): Promise<NotificationsMutationResult<SuccessJson<TResponse>>> => {
  try {
    const response = await request();
    if (!response.ok) {
      return { error: await response.text(), status: response.status };
    }

    return { data: (await response.json()) as SuccessJson<TResponse> };
  } catch (error) {
    // The result only says that it failed; this says why.
    // oxlint-disable-next-line no-console
    console.error("[admin] a notifications change could not be sent", error);

    return { error: "Request failed", status: 500 };
  }
};

export const notificationsAdminActionsInBrowser: NotificationsAdminActions = {
  cancelQueuedEmails: async () =>
    await send(
      async () =>
        await fetcherClient({
          plugin: manifest.id,
          method: "post",
          module: "admin/notifications",
          path: "/emails/cancel",
        }),
    ),
  deleteAll: async () =>
    await send(
      async () =>
        await fetcherClient({
          plugin: manifest.id,
          method: "post",
          module: "admin/notifications",
          path: "/delete-all",
        }),
    ),
  markEverythingRead: async () =>
    await send(
      async () =>
        await fetcherClient({
          plugin: manifest.id,
          method: "post",
          module: "admin/notifications",
          path: "/read-all",
        }),
    ),
  pause: async () =>
    await send(
      async () =>
        await fetcherClient({
          plugin: manifest.id,
          method: "post",
          module: "admin/notifications",
          path: "/pause",
        }),
    ),
  resetMemberPreferences: async () =>
    await send(
      async () =>
        await fetcherClient({
          plugin: manifest.id,
          method: "post",
          module: "admin/notifications",
          path: "/members/reset-preferences",
        }),
    ),
  resume: async () =>
    await send(
      async () =>
        await fetcherClient({
          plugin: manifest.id,
          method: "post",
          module: "admin/notifications",
          path: "/resume",
        }),
    ),
  updateTypePolicy: async (type, body) =>
    await send(
      async () =>
        await fetcherClient({
          plugin: manifest.id,
          args: { body, params: { type } },
          method: "put",
          module: "admin/notifications",
          path: "/types/{type}",
        }),
    ),
};
