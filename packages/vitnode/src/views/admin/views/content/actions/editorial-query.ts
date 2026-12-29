import type { ContentId } from "@vitnode/api/content/ids";
import type {
  ContentAnyRevisionSnapshot,
  ContentRevisionDetail,
  ContentRevisionMeta,
} from "@vitnode/api/content/revisions";

import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import type {
  ContentDeliveryPanelResult,
  ContentRevisionPageResult,
  ContentScheduleListResult,
} from "./editorial-api";
import type { ContentEditorialTransport } from "./editorial-transport";

import {
  contentDeliveryQueryKey,
  contentHistoryQueryKey,
  contentSchedulesQueryKey,
} from "../content-query";

/**
 * The transport answers a failure with an `error` beside an empty result.
 * Thrown, it reaches the panel as an error instead of being cached as "nothing
 * there".
 */
const orThrow = async <TResult extends { error?: string }>(
  read: Promise<TResult>,
): Promise<TResult> => {
  const result = await read;
  if (result.error !== undefined) throw new Error(result.error);

  return result;
};

/** The one entry the whole revision timeline pages into. */
export const contentHistoryListQueryKey = (
  contentTypeId: string,
  itemId: ContentId,
  locale?: string,
) => contentHistoryQueryKey(contentTypeId, itemId, { kind: "list", locale });

export const contentRevisionQueryKey = (
  contentTypeId: string,
  itemId: ContentId,
  revisionId: number,
  locale?: string,
) =>
  contentHistoryQueryKey(contentTypeId, itemId, {
    revision: revisionId,
    locale,
  });

export const contentDeliveryLocaleQueryKey = (
  contentTypeId: string,
  itemId: ContentId,
  locale: string | undefined,
) => [...contentDeliveryQueryKey(contentTypeId, itemId), locale ?? ""] as const;

/** One record's schedules - re-exported so a panel has one import to reach for. */
export { contentSchedulesQueryKey };

/** Every schedule on one record, and whether anything will run them. */
export const contentSchedulesQueryOptions = ({
  contentTypeId,
  itemId,
  listSchedules,
}: {
  contentTypeId: string;
  itemId: ContentId;
  listSchedules: ContentEditorialTransport["listSchedules"];
}) =>
  queryOptions<ContentScheduleListResult>({
    queryFn: async () => await orThrow(listSchedules(contentTypeId, itemId)),
    queryKey: contentSchedulesQueryKey(contentTypeId, itemId),
    refetchOnMount: "always",
    retry: false,
  });

export const contentRevisionHistoryQueryOptions = ({
  contentTypeId,
  itemId,
  listRevisions,
  locale,
}: {
  locale?: string;
  contentTypeId: string;
  itemId: ContentId;
  listRevisions: ContentEditorialTransport["listRevisions"];
}) =>
  infiniteQueryOptions<
    ContentRevisionPageResult,
    Error,
    { pageParams: (number | undefined)[]; pages: ContentRevisionPageResult[] },
    readonly unknown[],
    number | undefined
  >({
    getNextPageParam: nextContentRevisionCursor,
    initialPageParam: undefined,
    queryFn: async ({ pageParam }) =>
      await orThrow(listRevisions(contentTypeId, itemId, pageParam, locale)),
    queryKey: contentHistoryListQueryKey(contentTypeId, itemId, locale),
    refetchOnMount: "always",
    retry: false,
  });

export const contentRevisionQueryOptions = ({
  contentTypeId,
  getRevision,
  itemId,
  revisionId,
  locale,
}: {
  locale?: string;
  contentTypeId: string;
  getRevision: ContentEditorialTransport["getRevision"];
  itemId: ContentId;
  revisionId: number;
}) =>
  queryOptions<{
    error?: string;
    revision?: ContentRevisionDetail<ContentAnyRevisionSnapshot>;
  }>({
    queryFn: async () =>
      await orThrow(getRevision(contentTypeId, itemId, revisionId, locale)),
    queryKey: contentRevisionQueryKey(
      contentTypeId,
      itemId,
      revisionId,
      locale,
    ),
    retry: false,
  });

/** One record's delivery state, in one language. */
export const contentDeliveryQueryOptions = ({
  contentTypeId,
  itemId,
  locale,
  readDelivery,
}: {
  contentTypeId: string;
  itemId: ContentId;
  locale?: string;
  readDelivery: ContentEditorialTransport["readDelivery"];
}) =>
  queryOptions<ContentDeliveryPanelResult>({
    queryFn: async () =>
      await orThrow(readDelivery(contentTypeId, itemId, locale)),
    queryKey: contentDeliveryLocaleQueryKey(contentTypeId, itemId, locale),
    refetchOnMount: "always",
    retry: false,
  });

export const flattenContentRevisionPages = (
  pages: readonly { edges: ContentRevisionMeta[] }[],
): ContentRevisionMeta[] => {
  const seen = new Set<number>();

  return pages.flatMap(page =>
    page.edges.filter(edge => {
      if (seen.has(edge.id)) return false;
      seen.add(edge.id);

      return true;
    }),
  );
};

export const nextContentRevisionCursor = (page: {
  pageInfo: { endCursor: null | number; hasNextPage: boolean };
}): number | undefined =>
  page.pageInfo.hasNextPage && page.pageInfo.endCursor !== null
    ? page.pageInfo.endCursor
    : undefined;
