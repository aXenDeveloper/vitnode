import type { QueryClient } from "@tanstack/react-query";
import type {
  UserBlockErrorCode,
  UserBlockLevel,
} from "@vitnode/api/lib/user-blocks/const";

import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import {
  USER_BLOCK_ERROR_CODES,
  USER_BLOCK_LEVELS,
} from "@vitnode/api/lib/user-blocks/const";
import { manifest } from "@vitnode/api/manifest";

import { fetcher } from "@/tanstack/fetcher";

/** Everything the signed-in member's block lists are cached under. */
export const USER_BLOCKS_QUERY_ROOT = ["vitnode", "user-blocks"] as const;

const BLOCKS_PAGE_SIZE = 50;

/** Why a block write was refused; each code has an `errors.*` message. */
export type UserBlockFailure = "server_error" | UserBlockErrorCode;

export const isUserBlockLevel = (value: unknown): value is UserBlockLevel =>
  USER_BLOCK_LEVELS.some(level => level === value);

export class UserBlocksRequestError extends Error {
  constructor(status: number, what: string) {
    super(`The blocks API answered ${status} for ${what}.`);
    this.name = "UserBlocksRequestError";
    this.status = status;
  }

  readonly status: number;
}

/**
 * Who the signed-in member ignores (`ignored`, every level) and blocks
 * (`blocked`), from `GET /users/blocks/ids`. Keyed by viewer and read only in
 * the browser (`enabled` with a viewer), so it never lands in SSR output or a
 * shared page cache. Fresh until a block write invalidates it.
 */
export const userBlockIdsQueryOptions = ({
  viewerId,
}: {
  viewerId: null | number;
}) =>
  queryOptions({
    enabled: viewerId !== null,
    queryFn: async () => {
      const response = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "users/blocks",
        path: "/ids",
      });
      if (!response.ok) {
        throw new UserBlocksRequestError(response.status, "the block ids");
      }

      const { blocked, ignored } = await response.json();

      return { blocked: new Set(blocked), ignored: new Set(ignored) };
    },
    queryKey: [...USER_BLOCKS_QUERY_ROOT, "ids", viewerId] as const,
    retry: false,
    staleTime: "static",
  });

/** The signed-in member's ignored and blocked members, newest first, 50 a page. */
export const userBlocksListQueryOptions = ({
  viewerId,
}: {
  viewerId: number;
}) =>
  infiniteQueryOptions({
    getNextPageParam: (page: {
      pageInfo: { endCursor: null | string; hasNextPage: boolean };
    }) =>
      page.pageInfo.hasNextPage && page.pageInfo.endCursor
        ? page.pageInfo.endCursor
        : undefined,
    initialPageParam: null as null | string,
    queryFn: async ({ pageParam, signal }) => {
      const response = await fetcher({
        plugin: manifest.id,
        args: {
          query: {
            first: String(BLOCKS_PAGE_SIZE),
            ...(pageParam ? { cursor: pageParam } : {}),
          },
        },
        method: "get",
        module: "users/blocks",
        options: { signal },
        path: "/",
      });
      if (!response.ok) {
        throw new UserBlocksRequestError(response.status, "the block list");
      }

      return await response.json();
    },
    queryKey: [...USER_BLOCKS_QUERY_ROOT, "list", viewerId] as const,
    retry: false,
  });

/** Refreshes every block list after a write, so content collapses or opens at once. */
export const invalidateUserBlocks = async (queryClient: QueryClient) =>
  await queryClient.invalidateQueries({ queryKey: USER_BLOCKS_QUERY_ROOT });

const failureOf = async (response: Response): Promise<UserBlockFailure> => {
  const body: unknown = await response.json().catch(() => null);
  const code =
    body !== null && typeof body === "object" && "error" in body
      ? body.error
      : null;

  return USER_BLOCK_ERROR_CODES.find(known => known === code) ?? "server_error";
};

/** Ignores or blocks a member, or changes the level. Never throws. */
export const saveUserBlock = async ({
  level,
  userId,
}: {
  level: UserBlockLevel;
  userId: number;
}): Promise<{ failure: UserBlockFailure; ok: false } | { ok: true }> => {
  try {
    const response = await fetcher({
      plugin: manifest.id,
      args: { body: { level }, params: { userId: String(userId) } },
      method: "put",
      module: "users/blocks",
      path: "/{userId}",
    });
    if (response.ok) return { ok: true };

    return { failure: await failureOf(response), ok: false };
  } catch {
    return { failure: "server_error", ok: false };
  }
};

/** Stops ignoring or blocking a member. Never throws; `false` on failure. */
export const removeUserBlock = async (userId: number): Promise<boolean> => {
  try {
    const response = await fetcher({
      plugin: manifest.id,
      args: { params: { userId: String(userId) } },
      method: "delete",
      module: "users/blocks",
      path: "/{userId}",
    });

    return response.ok;
  } catch {
    return false;
  }
};
