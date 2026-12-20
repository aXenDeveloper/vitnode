import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";
import {
  type AdminMutationResult,
  runAdminApiMutation,
} from "@/views/admin/views/core/shared/admin-mutation";
import {
  ADMIN_TAGS_SCREEN,
  adminScopedQueryKey,
  adminScopedQueryRoot,
} from "@/views/admin/views/core/shared/admin-scope";

export type AdminTagStatusFilter =
  | "active"
  | "all"
  | "archived"
  | "merged"
  | "pending";

export interface AdminTagsQuery {
  page: number;
  search?: string;
  status: AdminTagStatusFilter;
}

const fetchAdminTags = async ({ page, search, status }: AdminTagsQuery) => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "admin/tags",
    path: "/",
    args: {
      query: {
        ...(page > 1 ? { page } : {}),
        ...(search ? { search } : {}),
        status,
      },
    },
  });
  if (!response.ok) {
    throw new AdminRequestError(response.status, "the tags");
  }

  return await response.json();
};

export type AdminTagsPage = Awaited<ReturnType<typeof fetchAdminTags>>;
export type AdminTag = AdminTagsPage["tags"][number];

export const adminTagsQueryRoot = (adminUserId: AdminIdentity) =>
  adminScopedQueryRoot(ADMIN_TAGS_SCREEN, adminUserId);

/** One page of the vocabulary, keyed by every filter on it. */
export const adminTagsQueryOptions = (
  adminUserId: AdminIdentity,
  query: AdminTagsQuery,
) =>
  queryOptions({
    queryFn: async () => await fetchAdminTags(query),
    queryKey: [
      ...adminScopedQueryKey(ADMIN_TAGS_SCREEN, adminUserId),
      query,
    ] as const,
    staleTime: RECORD_STALE_TIME,
  });

const options = { credentials: "include" } as const;

interface TagWrite {
  created: boolean;
  tag: { id: number; label: string; slug: string };
}

const parseWrite = async (response: Response) =>
  (await response.json()) as TagWrite;

/** What staff set on a tag: its label, whether it is recommended, who may add it. */
export interface AdminTagInput {
  label: string;
  recommended: boolean;
  /** Roles that may add it; `null` for everyone. */
  roleIds: null | number[];
}

/** Adds a tag, or returns the one with the same normalized label (`created: false`). */
export const createAdminTag = async (
  input: AdminTagInput,
): Promise<AdminMutationResult<TagWrite>> =>
  await runAdminApiMutation({
    expected: [200, 201],
    parse: parseWrite,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: input },
        method: "post",
        module: "admin/tags",
        options,
        path: "/create",
      }),
  });

/** Renames a tag and sets its options; leave a key out to keep it. */
export const updateAdminTag = async (
  id: number,
  input: Partial<AdminTagInput>,
): Promise<AdminMutationResult<TagWrite>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: parseWrite,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: input, params: { id } },
        method: "patch",
        module: "admin/tags",
        options,
        path: "/{id}",
      }),
  });

/** Approves a member's suggestion: it joins the vocabulary. */
export const approveAdminTag = async (
  id: number,
): Promise<AdminMutationResult<TagWrite>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: parseWrite,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "post",
        module: "admin/tags",
        options,
        path: "/{id}/approve",
      }),
  });

/** Rejects a member's suggestion: the tag and its associations are deleted. */
export const rejectAdminTag = async (
  id: number,
): Promise<AdminMutationResult<{ records: number; tagId: number }>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: async response =>
      (await response.json()) as { records: number; tagId: number },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { params: { id } },
        method: "post",
        module: "admin/tags",
        options,
        path: "/{id}/reject",
      }),
  });

export const setAdminTagArchived = async (
  id: number,
  archived: boolean,
): Promise<AdminMutationResult<TagWrite>> =>
  await runAdminApiMutation({
    expected: 200,
    parse: parseWrite,
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { archived }, params: { id } },
        method: "post",
        module: "admin/tags",
        options,
        path: "/{id}/archive",
      }),
  });

/** What merging `id` into `targetId` would change, before it is confirmed. */
export const adminTagMergePreviewQueryOptions = (
  adminUserId: AdminIdentity,
  { id, targetId }: { id: number; targetId: null | number },
) =>
  queryOptions({
    enabled: targetId !== null,
    queryFn: async () => {
      const response = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "admin/tags",
        path: "/{id}/merge-preview",
        args: { params: { id }, query: { targetId: targetId ?? 0 } },
      });
      if (!response.ok) {
        throw new AdminRequestError(response.status, "the merge preview");
      }

      return await response.json();
    },
    queryKey: [
      ...adminScopedQueryKey(ADMIN_TAGS_SCREEN, adminUserId),
      "merge-preview",
      id,
      targetId,
    ] as const,
  });

export const mergeAdminTag = async (
  id: number,
  targetId: number,
): Promise<AdminMutationResult<{ sourceId: number; targetId: number }>> =>
  await runAdminApiMutation({
    expected: 202,
    parse: async response =>
      (await response.json()) as { sourceId: number; targetId: number },
    request: async () =>
      await fetcherClient({
        plugin: manifest.id,
        args: { body: { targetId }, params: { id } },
        method: "post",
        module: "admin/tags",
        options,
        path: "/{id}/merge",
      }),
  });
