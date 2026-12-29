import { queryOptions } from "@tanstack/react-query";
import { contentAnyIdSchema } from "@vitnode/api/content/ids";
import { z } from "zod";

import type { AdminTablePage } from "@/views/admin/table/params";

import { RECORD_STALE_TIME } from "@/lib/query-freshness";

import type { ContentApiRequest, ContentApiTarget } from "../content-request";
import type { ContentRowData } from "./cells";

import { contentListQueryKey } from "../content-query";
import { contentApiFetch, readContentApiJson } from "../content-request";

/** One page of an admin content list. */
export type ContentListPage = AdminTablePage<ContentRowData>;

const zodPageInfo = z.object({
  count: z.number(),
  currentPage: z.number().nullable(),
  totalPages: z.number(),
  endCursor: z.string().nullable(),
  hasNextPage: z.boolean(),
  hasPreviousPage: z.boolean(),
  pageSize: z.number(),
  startCursor: z.string().nullable(),
  totalCount: z.number(),
});

const zodListRow = z
  .object({
    id: contentAnyIdSchema,
    labels: z.record(z.string(), z.string().nullable()),
    translation: z
      .object({
        locale: z.string(),
        status: z.string().optional(),
        title: z.string(),
        values: z.record(z.string(), z.unknown()),
      })
      .nullable()
      .optional(),
  })
  .loose();

export const zodContentListPage = z.object({
  edges: z.array(zodListRow),
  pageInfo: zodPageInfo,
});

export interface ContentListRequest {
  contentTypeId: string;

  locale?: string;
  query: Record<string, string | undefined>;
  target: ContentApiTarget;
}

export const contentListWireQuery = ({
  locale,
  query,
}: Pick<ContentListRequest, "locale" | "query">): Record<string, string> =>
  Object.fromEntries(
    Object.entries({
      ...query,
      ...(locale === undefined ? {} : { locale }),
    })
      .filter((entry): entry is [string, string] => entry[1] !== undefined)
      .sort(([a], [b]) => a.localeCompare(b)),
  );

/** Where one page of one content list is cached. */
export const contentListRequestKey = (
  request: ContentListRequest,
): readonly unknown[] =>
  contentListQueryKey(request.contentTypeId, contentListWireQuery(request));

/** The generated route this request addresses. */
export const contentListApiRequest = (
  request: ContentListRequest,
): ContentApiRequest => ({
  method: "get",
  query: contentListWireQuery(request),
  target: request.target,
});

export type ContentListPageFetcher = (
  request: ContentListRequest,
  /**
   * The read's cancellation. Optional so the SSR branch - handed no signal,
   * deliberately - satisfies this with one parameter.
   */
  options?: { signal?: AbortSignal },
) => Promise<ContentListPage>;

/** What a failed read says it was reading. */
export const describeContentList = (request: ContentListRequest): string =>
  `the ${request.contentTypeId} list`;

/**
 * One page. Throws on a refusal, a schema mismatch and an abort, so a cancelled
 * read never reaches the table as an empty list.
 */
export const fetchContentListPage: ContentListPageFetcher = async (
  request,
  { signal } = {},
) =>
  await readContentApiJson(
    await contentApiFetch(contentListApiRequest(request), { signal }),
    {
      describe: describeContentList(request),
      schema: zodContentListPage,
    },
  );

/**
 * The list. A loader and the component must build it with the same request, or
 * the warmed entry is never read.
 *
 * `retry: false`: a `403` will not become a `200`, and a `429` asks for fewer
 * requests, so a failure belongs on screen at once.
 */
export const contentListQueryOptions = ({
  fetchPage,
  request,
}: {
  fetchPage: ContentListPageFetcher;
  request: ContentListRequest;
}) =>
  queryOptions({
    // Reading `signal` is what makes the query cancellable, so typing in the
    // search box leaves one request in flight rather than one per keystroke.
    queryFn: async ({ signal }) => await fetchPage(request, { signal }),
    queryKey: contentListRequestKey(request),
    retry: false,
    /** {@link RECORD_STALE_TIME} - Records are written by editors; a publish elsewhere is exactly what this catches. */
    staleTime: RECORD_STALE_TIME,
  });
