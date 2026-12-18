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

/** The `name` every {@link MyFilesRequestError} carries. See below. */
const MY_FILES_REQUEST_ERROR = "MyFilesRequestError";

export const describeMyFilesParams = (params: MyFilesParams): string =>
  Object.entries(params)
    .map(([key, value]) => `${key}=${value}`)
    .join(", ") || "no filters";

/**
 * The files API refused, and this is what it refused with.
 *
 * A thrown error rather than a returned one, because the alternative is the bug
 * this class exists to prevent: the fetchers hand non-2xx responses back rather
 * than throwing on them, and `json()` would happily parse a `401` or a `429`
 * body. Read as a page it has no `edges`, so the table renders empty - a failure
 * that looks exactly like an account with nothing uploaded. TanStack Query can
 * only retry, report, or keep the last good page if the promise actually
 * rejects.
 *
 * `status` is on the error rather than folded into the message so a caller can
 * tell the finite cases apart without parsing English: `401` and `403` mean the
 * session ended or was never allowed - the route guard is a navigation rule, not
 * the boundary, so this is the *authorization* answer and it can arrive on a
 * page the guard already let through. `429` is the rate limiter. `404` and `400`
 * are a request nobody should have been able to build. A `500` never reaches
 * here at all: `rawApiFetch` throws on those with the body attached.
 *
 * Recognised by `name` rather than by `instanceof`, and that is not fussiness.
 * `@vitnode/core` is imported from `dist` by the apps and from `src` by its own
 * tests, so two copies of this class can exist in one process and `instanceof`
 * would answer `false` across them.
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
    /** {@link RECORD_STALE_TIME} - A delete here invalidates immediately; this catches one performed on another device. */
    staleTime: RECORD_STALE_TIME,
  });

export type MyFilesQueryOptions = ReturnType<typeof myFilesQueryOptions>;
