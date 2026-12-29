import type { ContentId } from "@vitnode/api/content/ids";
import type { AnyContentTypeDefinition } from "@vitnode/api/content/types";

import { queryOptions } from "@tanstack/react-query";
import { contentAnyIdSchema } from "@vitnode/api/content/ids";
import { resolveLangValue } from "@vitnode/api/lib/helpers/multi-lang";
import { z } from "zod";

import { RECORD_STALE_TIME } from "@/lib/query-freshness";

import type { TranslationRow } from "../content-mutation";
import type { ContentApiTarget } from "../content-request";

import {
  contentItemQueryKey,
  contentTranslationsQueryKey,
} from "../content-query";
import { contentApiFetch, readContentApiJson } from "../content-request";

export const zodContentItem = z
  .object({
    id: contentAnyIdSchema,
    labels: z.record(z.string(), z.string().nullable()),
  })
  .loose();

export type ContentItem = Record<string, unknown> & { id: ContentId };

export const zodContentTranslationList = z.object({
  edges: z.array(z.object({ locale: z.string() }).loose()),
});

/** Which record is being read, and from which generated module. */
export interface ContentItemRequest {
  contentTypeId: string;
  itemId: ContentId;
  target: ContentApiTarget;
}

/** What a failed read says it was reading. */
export const describeContentItem = ({
  contentTypeId,
  itemId,
}: ContentItemRequest): string => `${contentTypeId} #${itemId}`;

/** How the record itself is fetched - the seam a server render swaps. */
export type ContentItemFetcher = (
  request: ContentItemRequest,
) => Promise<ContentItem>;

/** How its translations are fetched. */
export type ContentTranslationsFetcher = (
  request: ContentItemRequest,
) => Promise<TranslationRow[]>;

export const fetchContentItem: ContentItemFetcher = async request =>
  await readContentApiJson(
    await contentApiFetch({
      method: "get",
      path: `/${request.itemId}`,
      target: request.target,
    }),
    { describe: describeContentItem(request), schema: zodContentItem },
  );

export const fetchContentTranslations: ContentTranslationsFetcher =
  async request =>
    (
      await readContentApiJson(
        await contentApiFetch({
          method: "get",
          path: `/${request.itemId}/translations`,
          target: request.target,
        }),
        {
          describe: `${describeContentItem(request)} translations`,
          schema: zodContentTranslationList,
        },
      )
    ).edges as unknown as TranslationRow[];

/**
 * The record. A loader and the screen must build it with the same request, or
 * the warmed entry is never read.
 *
 * `retry: false`: a `404`, `403` or `429` is an answer, not a reason to ask again.
 */
export const contentItemQueryOptions = ({
  fetchItem,
  request,
}: {
  fetchItem: ContentItemFetcher;
  request: ContentItemRequest;
}) =>
  queryOptions({
    queryFn: async () => await fetchItem(request),
    queryKey: contentItemQueryKey(request.contentTypeId, request.itemId),
    retry: false,
    /** {@link RECORD_STALE_TIME} - One record, whose version may have moved under a second editor. */
    staleTime: RECORD_STALE_TIME,
  });

/** Every language of one record. Only ever asked for a localized content type. */
export const contentTranslationsQueryOptions = ({
  fetchTranslations,
  request,
}: {
  fetchTranslations: ContentTranslationsFetcher;
  request: ContentItemRequest;
}) =>
  queryOptions({
    queryFn: async () => await fetchTranslations(request),
    queryKey: contentTranslationsQueryKey(
      request.contentTypeId,
      request.itemId,
    ),
    retry: false,
  });

/**
 * The record's title for a heading or toast. A localized title comes from the
 * translation in the administrator's language; without one it is `#id`.
 */
export const contentItemTitle = ({
  definition,
  locale,
  row,
  translations,
}: {
  definition: AnyContentTypeDefinition;
  locale: string;
  row: ContentItem;
  translations: readonly TranslationRow[];
}): string => {
  const titleField = definition.admin.titleField;

  if (titleField === null) return `#${row.id}`;

  const raw =
    definition.fields[titleField]?.localized === true
      ? resolveLangValue(
          translations.map(entry => ({
            languageCode: entry.locale,
            value:
              typeof entry.values[titleField] === "string"
                ? entry.values[titleField]
                : "",
          })),
          {
            defaultLanguage: definition.localization.defaultLocale,
            locale,
          },
        )
      : row[titleField];

  return typeof raw === "string" && raw.trim() !== "" ? raw : `#${row.id}`;
};
