import type { QueryClient } from "@tanstack/react-query";
import type { ContentId } from "@vitnode/api/content/ids";
import type { ContentPublicationAction } from "@vitnode/api/content/publication";
import type { AnyContentTypeDefinition } from "@vitnode/api/content/types";
import type { ContentVisibilityAction } from "@vitnode/api/content/visibility";

import type { RegisteredFrontendContentType } from "@/content/index";
import type { ContentApiTarget } from "@/views/admin/views/content/content-request";
import type { ContentItem } from "@/views/admin/views/content/form/item-query";
import type {
  ContentDuplicateInput,
  ContentDuplicateMutationResult,
  ContentMoveMutationResult,
  ContentRowMutationArgs,
  ContentRowMutationResult,
  ContentTrashMutationResult,
} from "@/views/admin/views/content/table/list-mutations";
import type { ContentListRequest } from "@/views/admin/views/content/table/list-query";

import {
  contentItemQueryOptions,
  contentItemTitle,
  contentTranslationsQueryOptions,
  fetchContentItem,
  fetchContentTranslations,
} from "@/views/admin/views/content/form/item-query";
import {
  invalidateContentItem,
  invalidateContentList,
  removeContentItem,
  removeContentOptions,
} from "@/views/admin/views/content/lib/invalidate";
import {
  contentRelationAvailableQuery,
  contentRequiredRelations,
} from "@/views/admin/views/content/required-relations";
import {
  deleteContentInBrowser,
  duplicateContentInBrowser,
  moveContentInBrowser,
  setContentPublicationInBrowser,
  setContentVisibilityInBrowser,
  trashContentInBrowser,
} from "@/views/admin/views/content/table/list-mutations";
import {
  contentListQueryOptions,
  fetchContentListPage,
} from "@/views/admin/views/content/table/list-query";
import { SEARCH_QUERY_ROOT } from "@/views/search/search-feed-query";

import type { ContentListParams } from "./route-search";

import { contentListQuery } from "./route-search";

/** Which generated module serves one content type's admin routes. */
export const contentApiTarget = (
  definition: AnyContentTypeDefinition,
  pluginId: string,
): ContentApiTarget => ({
  permissionModule: definition.permissionModule,
  pluginId,
});

export interface ContentListQueryArgs {
  definition: AnyContentTypeDefinition;
  /** The administrator's own AdminCP language. */
  locale: string;
  /** The **normalised** URL contract - see `./route-search`. */
  params: ContentListParams;
  pluginId: string;
}

export const contentListRequestFor = ({
  definition,
  locale,
  params,
  pluginId,
}: ContentListQueryArgs): ContentListRequest => ({
  contentTypeId: definition.id,
  ...(definition.localization.enabled ? { locale } : {}),
  query: contentListQuery(params),
  target: contentApiTarget(definition, pluginId),
});

export const contentListPageQuery = (args: ContentListQueryArgs) =>
  contentListQueryOptions({
    fetchPage: fetchContentListPage,
    request: contentListRequestFor(args),
  });

/**
 * One "is there anything to pick?" query per required relation of a content
 * type - built here so the list loader and the create button share a key.
 */
export const contentRequiredRelationQueries = ({
  definition,
  pluginId,
}: Pick<RegisteredFrontendContentType, "definition" | "pluginId">) =>
  contentRequiredRelations(definition).map(relation => ({
    query: contentRelationAvailableQuery({
      contentTypeId: definition.id,
      relation,
      target: contentApiTarget(definition, pluginId),
    }),
    relation,
  }));

export const invalidateContentAfterWrite = async (
  queryClient: QueryClient,
  {
    contentTypeId,
    itemId,
    removed = false,
  }: { contentTypeId: string; itemId?: ContentId; removed?: boolean },
): Promise<void> => {
  removeContentOptions(queryClient, contentTypeId);

  if (itemId !== undefined) {
    if (removed) removeContentItem(queryClient, contentTypeId, itemId);
    else await invalidateContentItem(queryClient, contentTypeId, itemId);
  }

  await Promise.all([
    invalidateContentList(queryClient, contentTypeId),
    queryClient.invalidateQueries({ queryKey: SEARCH_QUERY_ROOT }),
  ]);
};

export const invalidateContentAfterBulkWrite = async (
  queryClient: QueryClient,
  {
    contentTypeId,
    itemIds,
    removed,
  }: { contentTypeId: string; itemIds: readonly ContentId[]; removed: boolean },
): Promise<void> => {
  removeContentOptions(queryClient, contentTypeId);

  await Promise.all([
    ...itemIds.map(async itemId => {
      if (removed) removeContentItem(queryClient, contentTypeId, itemId);
      else await invalidateContentItem(queryClient, contentTypeId, itemId);
    }),
    invalidateContentList(queryClient, contentTypeId),
    queryClient.invalidateQueries({ queryKey: SEARCH_QUERY_ROOT }),
  ]);
};

export { invalidateContentList };

export interface ContentRowWriteArgs extends ContentRowMutationArgs {
  contentTypeId: string;
}

export const setContentPublication = async (
  queryClient: QueryClient,
  {
    action,
    contentTypeId,
    id,
    target,
  }: ContentRowWriteArgs & {
    /** The transition to perform, from `contentPublicationTransition`. */
    action: ContentPublicationAction;
  },
): Promise<ContentRowMutationResult> => {
  const result = await setContentPublicationInBrowser({
    action,
    id,
    target,
  });

  if (result.error === undefined) {
    await invalidateContentAfterWrite(queryClient, {
      contentTypeId,
      itemId: id,
    });
  }

  return result;
};

export const duplicateContentRow = async (
  queryClient: QueryClient,
  {
    contentTypeId,
    id,
    input,
    target,
  }: ContentRowWriteArgs & { input?: ContentDuplicateInput },
): Promise<ContentDuplicateMutationResult> => {
  const result = await duplicateContentInBrowser({ id, input, target });

  if (result.error === undefined) {
    await invalidateContentAfterWrite(queryClient, { contentTypeId });
  }

  return result;
};

export const setContentVisibility = async (
  queryClient: QueryClient,
  {
    action,
    contentTypeId,
    expectedVersion,
    id,
    target,
  }: ContentRowWriteArgs & {
    action: ContentVisibilityAction;
    expectedVersion?: number;
  },
): Promise<ContentRowMutationResult> => {
  const result = await setContentVisibilityInBrowser({
    action,
    expectedVersion,
    id,
    target,
  });

  if (result.error === undefined) {
    await invalidateContentAfterWrite(queryClient, {
      contentTypeId,
      itemId: id,
    });
  }

  return result;
};

export const moveContentRow = async (
  queryClient: QueryClient,
  {
    contentTypeId,
    expectedVersion,
    id,
    target,
    to,
  }: ContentRowWriteArgs & { expectedVersion?: number; to: ContentId },
): Promise<ContentMoveMutationResult> => {
  const result = await moveContentInBrowser({
    expectedVersion,
    id,
    target,
    to,
  });

  if (result.error === undefined) {
    await invalidateContentAfterWrite(queryClient, {
      contentTypeId,
      itemId: id,
    });
  }

  return result;
};

export const readDuplicatedContent = async (
  queryClient: QueryClient,
  {
    definition,
    fallback,
    id,
    locale,
    pluginId,
  }: {
    definition: AnyContentTypeDefinition;
    fallback: Record<string, unknown>;
    id: ContentId;
    locale: string;
    pluginId: string;
  },
): Promise<{ row: ContentItem; title: string }> => {
  const request = {
    contentTypeId: definition.id,
    itemId: id,
    target: contentApiTarget(definition, pluginId),
  };
  const base: ContentItem = { ...fallback, id };

  try {
    const [row, translations] = await Promise.all([
      queryClient.query(
        contentItemQueryOptions({ fetchItem: fetchContentItem, request }),
      ),
      definition.localization.enabled
        ? queryClient.query(
            contentTranslationsQueryOptions({
              fetchTranslations: fetchContentTranslations,
              request,
            }),
          )
        : [],
    ]);

    return {
      row,
      title: contentItemTitle({ definition, locale, row, translations }),
    };
  } catch {
    return {
      row: base,
      title: contentItemTitle({
        definition,
        locale,
        row: base,
        translations: [],
      }),
    };
  }
};

/** Moves a row to the Recycle Bin, then drops everything that listed it. */
export const trashContentRow = async (
  queryClient: QueryClient,
  {
    contentTypeId,
    id,
    target,
    version,
  }: ContentRowWriteArgs & { version?: number },
): Promise<ContentTrashMutationResult> => {
  const result = await trashContentInBrowser({ id, target, version });

  if (result.error === undefined) {
    await invalidateContentAfterWrite(queryClient, {
      contentTypeId,
      itemId: id,
      removed: true,
    });
  }

  return result;
};

/** Deletes a row, then drops everything that was about it. */
export const deleteContentRow = async (
  queryClient: QueryClient,
  {
    contentTypeId,
    editorial,
    id,
    target,
    version,
  }: ContentRowWriteArgs & {
    editorial: boolean;
    version?: number;
  },
): Promise<ContentRowMutationResult> => {
  const result = await deleteContentInBrowser({
    editorial,
    id,
    target,
    version,
  });

  if (result.error === undefined) {
    await invalidateContentAfterWrite(queryClient, {
      contentTypeId,
      itemId: id,
      removed: true,
    });
  }

  return result;
};
