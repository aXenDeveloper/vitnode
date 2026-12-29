import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";

import type { MyFilesParams } from "./my-files-params";

export * from "./my-files-params";

/** One row of the table, as JSON delivers it. */
export interface MyFile {
  /** ISO string over the wire; a `Date` when a server render passes it in. */
  createdAt: Date | string;
  dimensions: null | { height: number; width: number };
  folder: string;
  id: number;
  metadata: Record<string, unknown>;
  mimeType: null | string;
  name: string;
  size: number;
  /** `null` when no storage adapter is configured, so there is nothing to link. */
  url: null | string;
}

export interface MyFilesPage {
  edges: MyFile[];
  storage?: { limitBytes: null | number; usedBytes: number };
  pageInfo: {
    count: number;
    currentPage: null | number;
    endCursor: null | string;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
    pageSize: number;
    startCursor: null | string;
    totalCount: number;
    totalPages: number;
  };
}

export type MyFilesPageFetcher = (
  params: MyFilesParams,
  options?: { signal?: AbortSignal },
) => Promise<MyFilesPage>;

const MY_FILES_REQUEST_ERROR = "MyFilesRequestError";

export const describeMyFilesParams = (params: MyFilesParams): string =>
  Object.entries(params)
    .map(([key, value]) => `${key}=${value}`)
    .join(", ") || "no filters";

/**
 * The files API refused. Thrown, because the fetcher returns non-2xx responses
 * and a `401` or `429` body read as a page would look like an empty account.
 *
 * `status` tells the cases apart: `401` and `403` mean the session ended or was
 * never allowed, `429` is the rate limiter.
 *
 * Check it with {@link isMyFilesRequestError}, not `instanceof`: a `dist` and a
 * `src` copy of this class can exist in one process.
 */
export class MyFilesRequestError extends Error {
  constructor(status: number, params: MyFilesParams) {
    super(
      `The files API answered ${status} for the current user's files (${describeMyFilesParams(params)}).`,
    );
    this.name = MY_FILES_REQUEST_ERROR;
    this.params = params;
    this.status = status;
  }
  readonly params: MyFilesParams;

  readonly status: number;
}

export const isMyFilesRequestError = (
  error: unknown,
): error is MyFilesRequestError =>
  error instanceof Error && error.name === MY_FILES_REQUEST_ERROR;

export const fetchMyFilesPage: MyFilesPageFetcher = async (
  params,
  { signal } = {},
) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { query: params },
    method: "get",
    module: "users/files",
    options: { signal },
    path: "/",
  });

  if (!response.ok) throw new MyFilesRequestError(response.status, params);

  return await response.json();
};

export const MY_FILES_IDENTITY_ROOT = ["files", "user"] as const;

export const myFilesQueryRoot = (userId: number) =>
  [...MY_FILES_IDENTITY_ROOT, userId] as const;

export const myFilesQueryKey = ({
  params,
  userId,
}: {
  params: MyFilesParams;
  userId: number;
}) => [...myFilesQueryRoot(userId), params] as const;

export const myFilesQueryOptions = ({
  fetchPage = fetchMyFilesPage,
  params,
  userId,
}: {
  fetchPage?: MyFilesPageFetcher;
  params: MyFilesParams;
  userId: number;
}) =>
  queryOptions({
    // `userId` is deliberately absent from the request: the owner comes from
    // the session cookie, on the server, on every call.
    queryFn: async ({ signal }) => await fetchPage(params, { signal }),
    queryKey: myFilesQueryKey({ params, userId }),
    retry: false,
    /** A delete here invalidates at once; this catches one made on another device. */
    staleTime: RECORD_STALE_TIME,
  });

export type MyFilesQueryOptions = ReturnType<typeof myFilesQueryOptions>;
