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

import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { sessionQueryOptions } from "@/tanstack/auth/session-query";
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

/** The cached lists, as the API answers them: plain arrays, so they survive the server-to-browser hand-off. */
interface UserBlockIdLists {
  blocked: number[];
  ignored: number[];
}

/** What {@link userBlockIdsQueryOptions} gives its readers. */
export interface UserBlockIdSets {
  /** Members at level `block`; a subset of `ignored`. */
  blocked: ReadonlySet<number>;
  /** Every member ignored or blocked. */
  ignored: ReadonlySet<number>;
}

/** How far `sets` shut out `userId`: `block`, `ignore`, or `null`. */
export const userBlockLevelOf = (
  sets: undefined | UserBlockIdSets,
  userId: number,
): null | UserBlockLevel => {
  if (sets?.blocked.has(userId)) return "block";

  return sets?.ignored.has(userId) ? "ignore" : null;
};

const toUserBlockIdSets = ({
  blocked,
  ignored,
}: UserBlockIdLists): UserBlockIdSets => ({
  blocked: new Set(blocked),
  ignored: new Set(ignored),
});

/**
 * Who the signed-in member ignores (`ignored`, every level) and blocks
 * (`blocked`), from `GET /users/blocks/ids`. Keyed by viewer. The main shell
 * loads it with the session (`loadUserBlockIds`), so a signed-in render
 * collapses content and shows labels in its HTML; a shared render (prerender,
 * page cache) has no session and asks for it in the browser. Fresh until a
 * block write invalidates it.
 */
export const userBlockIdsQueryOptions = ({
  viewerId,
}: {
  viewerId: null | number;
}) =>
  queryOptions({
    enabled: viewerId !== null,
    queryFn: async (): Promise<UserBlockIdLists> => {
      const response = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "users/blocks",
        path: "/ids",
      });
      if (!response.ok) {
        throw new UserBlocksRequestError(response.status, "the block ids");
      }

      return await response.json();
    },
    select: toUserBlockIdSets,
    queryKey: [...USER_BLOCKS_QUERY_ROOT, "ids", viewerId] as const,
    retry: false,
    // Not `"static"`: a static query ignores `invalidateQueries`, so a block
    // write would never reach the menu or the collapsed content.
    staleTime: Number.POSITIVE_INFINITY,
  });

/**
 * Whether `userId` has blocked the signed-in member, from
 * `GET /users/blocks/{userId}/status`. Keyed by viewer. Answers `false`
 * without a request for guests and on the member's own profile, and when
 * the request fails - the API still refuses what a block shuts out - so it
 * is safe to read with `useSuspenseQuery`.
 */
export const userBlockStatusQueryOptions = ({
  userId,
  viewerId,
}: {
  userId: number;
  viewerId: null | number;
}) =>
  queryOptions({
    queryFn: async ({ signal }): Promise<{ blocksYou: boolean }> => {
      if (viewerId === null || viewerId === userId) return { blocksYou: false };

      const response = await fetcher({
        plugin: manifest.id,
        args: { params: { userId: String(userId) } },
        method: "get",
        module: "users/blocks",
        options: { signal },
        path: "/{userId}/status",
      }).catch(() => null);
      if (!response?.ok) return { blocksYou: false };

      return await response.json();
    },
    queryKey: [...USER_BLOCKS_QUERY_ROOT, "status", viewerId, userId] as const,
    retry: false,
    staleTime: RECORD_STALE_TIME,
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

/**
 * Loads the signed-in member's block lists into the cache, for a loader that
 * has loaded the session (`loadMainShell` does). Does nothing for guests.
 * Never throws: without the lists, content simply renders uncollapsed.
 */
export const loadUserBlockIds = async (
  queryClient: QueryClient,
): Promise<void> => {
  const viewerId =
    queryClient.getQueryData(sessionQueryOptions().queryKey)?.user?.id ?? null;
  if (viewerId === null) return;

  await queryClient
    .query({ ...userBlockIdsQueryOptions({ viewerId }), staleTime: "static" })
    .catch(() => undefined);
};
