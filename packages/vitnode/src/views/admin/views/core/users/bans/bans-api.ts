import type { BanKind, BanScope } from "@vitnode/api/lib/moderation/bans";

import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type {
  AdminTableContract,
  AdminTableParams,
} from "@/views/admin/table/params";

import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import {
  AdminRequestError,
  describeAdminParams,
} from "@/views/admin/admin-request";
import { adminQueryRoot } from "@/views/admin/table/query";
import {
  type AdminMutationResult,
  runAdminApiMutation,
} from "@/views/admin/views/core/shared/admin-mutation";

export const ADMIN_BANS_ORDER_BY = ["createdAt", "hits", "expiresAt"] as const;
export type AdminBansOrderBy = (typeof ADMIN_BANS_ORDER_BY)[number];

/** The table's URL contract: three sortable columns and a search box. */
export const ADMIN_BANS_TABLE_CONTRACT: AdminTableContract<AdminBansOrderBy> = {
  orderBy: ADMIN_BANS_ORDER_BY,
  search: true,
};

export type AdminBansParams = AdminTableParams<AdminBansOrderBy>;

const fetchAdminBansPage = async (params: AdminBansParams) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { query: params },
    method: "get",
    module: "admin/bans",
    path: "/",
  });
  if (!response.ok) {
    throw new AdminRequestError(
      response.status,
      "the ban list",
      describeAdminParams(params),
    );
  }

  return await response.json();
};

export type AdminBansPage = Awaited<ReturnType<typeof fetchAdminBansPage>>;

export type AdminBan = AdminBansPage["edges"][number];

/** The root every cached page of the ban list hangs off. */
export const adminBansQueryRoot = adminQueryRoot("bans");

export const adminBansQueryOptions = (params: AdminBansParams) =>
  queryOptions({
    queryFn: async () => await fetchAdminBansPage(params),
    queryKey: [...adminBansQueryRoot, params] as const,
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });

const options = { credentials: "include" } as const;

export interface AdminBanInput {
  /** ISO string; `null` never expires. */
  expiresAt: null | string;
  kind: BanKind;
  reason: null | string;
  scope: BanScope;
  value: string;
}

export const createAdminBan = async (
  values: AdminBanInput,
): Promise<AdminMutationResult<{ id: number; value: string }>> =>
  await runAdminApiMutation({
    expected: 201,
    parse: async response =>
      (await response.json()) as { id: number; value: string },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: values },
        method: "post",
        module: "admin/bans",
        options,
        path: "/",
      }),
  });

export const deleteAdminBan = async (
  id: number,
): Promise<AdminMutationResult<true>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: () => true as const,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "delete",
        module: "admin/bans",
        options,
        path: "/{id}",
      }),
  });

export interface AdminBanMatch {
  id: number;
  kind: BanKind;
  scope: BanScope;
  value: string;
}

export interface AdminBanCheck {
  signIn: AdminBanMatch | null;
  signUp: AdminBanMatch | null;
  write: AdminBanMatch | null;
}

export const checkAdminBan = async (body: {
  email?: string;
  ip?: string;
}): Promise<AdminMutationResult<AdminBanCheck>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response => (await response.json()) as AdminBanCheck,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body },
        method: "post",
        module: "admin/bans",
        options,
        path: "/check",
      }),
  });
