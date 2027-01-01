import type { z } from "@hono/zod-openapi";

import { queryOptions } from "@tanstack/react-query";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { runAdminJsonAction } from "@vitnode/core/views/admin/views/core/shared/admin-mutation";
import { readAdminJson } from "@vitnode/core/views/admin/views/core/shared/admin-read";

import type { zodPrefixBody } from "@/api/modules/admin/prefixes/prefixes.schema";

import { manifest } from "@/manifest.gen";

import type { PrefixesQuery } from "./prefixes-search";

type AdminUserId = null | number;
export type PrefixInput = z.input<typeof zodPrefixBody>;

const root = (adminUserId: AdminUserId) =>
  [manifest.id, "admin", "prefixes", adminUserId] as const;

export const adminPrefixKeys = { root };

const readPage = async ({ forumIds, search, ...query }: PrefixesQuery) =>
  await readAdminJson(
    await fetcher({
      plugin: manifest.id,
      module: "admin/prefixes",
      method: "get",
      path: "/",
      args: {
        query: {
          ...query,
          ...(forumIds ? { forumIds } : {}),
          ...(search ? { search } : {}),
        },
      },
    }),
    "the prefixes",
  );

export type PrefixPage = Awaited<ReturnType<typeof readPage>>;
export type AdminPrefix = PrefixPage["prefixes"][number];

/** One page of the library, keyed by everything the table filters by. */
export const prefixPageQueryOptions = (
  adminUserId: AdminUserId,
  query: PrefixesQuery,
) =>
  queryOptions({
    queryFn: async () => await readPage(query),
    queryKey: [...root(adminUserId), "page", query] as const,
    staleTime: 30_000,
  });

export const prefixForumsQueryOptions = (adminUserId: AdminUserId) =>
  queryOptions({
    queryFn: async () =>
      (
        await readAdminJson(
          await fetcher({
            plugin: manifest.id,
            module: "admin/prefixes",
            method: "get",
            path: "/forums",
          }),
          "the forums",
        )
      ).forums,
    queryKey: [...root(adminUserId), "forums"] as const,
    staleTime: 30_000,
  });

/** Every prefix, for pickers. */
export const prefixChoicesQueryOptions = (adminUserId: AdminUserId) =>
  queryOptions({
    queryFn: async () =>
      (
        await readAdminJson(
          await fetcher({
            plugin: manifest.id,
            module: "admin/prefixes",
            method: "get",
            path: "/choices",
          }),
          "the prefixes",
        )
      ).prefixes,
    queryKey: [...root(adminUserId), "choices"] as const,
    staleTime: 30_000,
  });

export type PrefixForum = Awaited<
  ReturnType<
    NonNullable<ReturnType<typeof prefixForumsQueryOptions>["queryFn"]>
  >
>[number];

export const createPrefix = async (body: PrefixInput) =>
  await runAdminJsonAction(
    async () =>
      await fetcher({
        plugin: manifest.id,
        module: "admin/prefixes",
        method: "post",
        path: "/",
        args: { body },
      }),
  );

export const updatePrefix = async (id: number, body: PrefixInput) =>
  await runAdminJsonAction(
    async () =>
      await fetcher({
        plugin: manifest.id,
        module: "admin/prefixes",
        method: "put",
        path: "/{id}",
        args: { body, params: { id } },
      }),
  );

export const mergePrefix = async (id: number, targetId: number) =>
  await runAdminJsonAction(
    async () =>
      await fetcher({
        plugin: manifest.id,
        module: "admin/prefixes",
        method: "post",
        path: "/{id}/merge",
        args: { body: { targetId }, params: { id } },
      }),
  );

export const deletePrefix = async (id: number) =>
  await runAdminJsonAction(
    async () =>
      await fetcher({
        plugin: manifest.id,
        module: "admin/prefixes",
        method: "delete",
        path: "/{id}",
        args: { params: { id } },
      }),
  );
