import type { AdminTablePageInfo } from "@vitnode/core/views/admin/table/params";

import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { adminQueryRoot } from "@vitnode/core/tanstack/admin";

import type {
  AdminSettings,
  Restriction,
  SilenceInput,
} from "@/contract/admin";
import type { ChatPeople } from "@/contract/messages";

import { send } from "@/client/transport";

export const adminSettingsQueryOptions = () =>
  queryOptions({
    queryFn: async ({ signal }) =>
      await send<AdminSettings>({
        method: "get",
        module: "admin",
        path: "/settings",
        signal,
      }),
    queryKey: adminQueryRoot("chats-settings"),
  });

export const saveAdminSettings = async (
  body: Omit<AdminSettings, "isPrivateStorageReady">,
) =>
  await send<AdminSettings>({
    body,
    method: "put",
    module: "admin",
    path: "/settings",
  });

export interface RestrictionsPage {
  edges: Restriction[];
  pageInfo: AdminTablePageInfo;
  people: ChatPeople;
}

export type RestrictionsParams = Partial<
  Record<"active" | "cursor" | "first" | "last" | "page", string>
>;

export const restrictionsRoot = () => adminQueryRoot("chats-restrictions");

export const restrictionsQueryOptions = (params: RestrictionsParams) =>
  queryOptions({
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) =>
      await send<RestrictionsPage>({
        method: "get",
        module: "admin",
        path: "/restrictions",
        query: params,
        signal,
      }),
    queryKey: [...restrictionsRoot(), params] as const,
  });

export const addRestriction = async (body: SilenceInput) =>
  await send<Restriction>({
    body,
    method: "post",
    module: "admin",
    path: "/restrictions",
  });

export const endRestriction = async (id: number) =>
  await send<undefined>({
    method: "delete",
    module: "admin",
    params: { id },
    path: "/restrictions/{id}",
  });
