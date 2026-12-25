import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { adminQueryRoot } from "@vitnode/core/tanstack/admin";
import { fetcher } from "@vitnode/core/tanstack/fetcher";

import type { AdminSettings, SilenceInput } from "@/contract/admin";

import { answerOf, chatsCall } from "@/client/transport";
import { manifest } from "@/manifest.gen";

export const adminSettingsQueryOptions = () =>
  queryOptions({
    queryFn: async ({ signal }) =>
      await answerOf(
        fetcher({
          ...chatsCall(signal),
          method: "get",
          module: "admin",
          path: "/settings",
          plugin: manifest.id,
        }),
      ),
    queryKey: adminQueryRoot("chats-settings"),
  });

export const saveAdminSettings = async (
  body: Omit<AdminSettings, "isPrivateStorageReady">,
) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body },
      method: "put",
      module: "admin",
      path: "/settings",
      plugin: manifest.id,
    }),
  );

export type RestrictionsParams = Partial<
  Record<"cursor" | "first" | "last" | "page", string>
> & { active?: "false" | "true" };

export const restrictionsRoot = () => adminQueryRoot("chats-restrictions");

export const restrictionsQueryOptions = (params: RestrictionsParams) =>
  queryOptions({
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) =>
      await answerOf(
        fetcher({
          ...chatsCall(signal),
          args: { query: params },
          method: "get",
          module: "admin",
          path: "/restrictions",
          plugin: manifest.id,
        }),
      ),
    queryKey: [...restrictionsRoot(), params] as const,
  });

export const addRestriction = async (body: SilenceInput) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { body },
      method: "post",
      module: "admin",
      path: "/restrictions",
      plugin: manifest.id,
    }),
  );

export const endRestriction = async (id: number) =>
  await answerOf(
    fetcher({
      ...chatsCall(),
      args: { params: { id } },
      method: "delete",
      module: "admin",
      path: "/restrictions/{id}",
      plugin: manifest.id,
    }),
  );
