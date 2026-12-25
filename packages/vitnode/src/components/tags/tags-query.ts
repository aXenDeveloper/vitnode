import type { ContentTagChoice } from "@vitnode/api/content";

import { queryOptions } from "@tanstack/react-query";

import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";

export const CONTENT_TAGS_QUERY_ROOT = ["@vitnode/core", "tags"] as const;

/**
 * The active tags the signed-in author can add that contain `search`, without
 * `exclude`, and whether their roles may suggest a new one.
 */
export const fetchContentTagPicker = async ({
  exclude = [],
  search,
  signal,
}: {
  exclude?: readonly number[];
  search: string;
  signal?: AbortSignal;
}) => {
  const response = await fetcher({
    plugin: "@vitnode/core",
    method: "get",
    module: "tags",
    path: "/",
    args: {
      query: {
        ...(search === "" ? {} : { search }),
        ...(exclude.length > 0 ? { exclude: exclude.join(",") } : {}),
      },
    },
    options: { signal },
  });
  if (!response.ok) {
    throw new Error(`Loading tags answered ${response.status}.`);
  }

  return await response.json();
};

/**
 * The tag picker's options. They depend on the member's roles (restricted
 * tags, suggesting), and the query cache is per signed-in session, so the key
 * needs no viewer; it is never fetched for a guest. Tags already chosen are
 * included: hide them when rendering, so picking one never reloads the list.
 */
export const contentTagPickerQueryOptions = ({ search }: { search: string }) =>
  queryOptions({
    queryFn: async ({ signal }) =>
      await fetchContentTagPicker({ search, signal }),
    queryKey: [...CONTENT_TAGS_QUERY_ROOT, "picker", { search }] as const,
    staleTime: RECORD_STALE_TIME,
  });

/**
 * How many tags one record of `contentTypeId` may carry on this site, for the
 * `max` of `ContentTagInput` and the form's schema. The app can configure it, so
 * load it instead of repeating a number. Warm it in the route's loader; the same
 * for every viewer.
 *
 * @example
 * ```ts
 * const max = await context.queryClient.query({
 *   ...contentTagLimitQueryOptions("forum.topic"),
 *   staleTime: "static",
 * });
 * ```
 */
export const contentTagLimitQueryOptions = (contentTypeId: string) =>
  queryOptions({
    queryFn: async ({ signal }) => {
      const response = await fetcher({
        plugin: "@vitnode/core",
        method: "get",
        module: "tags",
        path: "/limit",
        args: { query: { contentTypeId } },
        options: { signal },
      });
      if (response.status !== 200) {
        throw new Error(`Loading the tag limit answered ${response.status}.`);
      }

      return (await response.json()).max;
    },
    queryKey: [...CONTENT_TAGS_QUERY_ROOT, "limit", contentTypeId] as const,
    staleTime: RECORD_STALE_TIME,
  });

/** Why a suggestion was refused, as the picker words it. */
export type ContentTagSuggestError =
  | "error"
  | "filtered"
  | "forbidden"
  | "limit"
  | "restricted"
  | "retired";

const SUGGEST_ERRORS: Record<string, ContentTagSuggestError> = {
  CONTENT_TAG_RESTRICTED: "restricted",
  TAG_FILTERED: "filtered",
  TAG_SUGGESTION_LIMIT: "limit",
  TAG_SUGGEST_FORBIDDEN: "forbidden",
  TAG_WRONG_STATUS: "retired",
};

/**
 * Suggests `label` for the vocabulary. Resolves with the tag to add - a
 * `pending` suggestion, or the existing tag the label already names - or why
 * it was refused. Browser-only.
 */
export const suggestContentTag = async (
  label: string,
): Promise<
  | { created: boolean; ok: true; tag: ContentTagChoice }
  | { error: ContentTagSuggestError; ok: false; words?: string[] }
> => {
  try {
    const response = await fetcherClient({
      plugin: "@vitnode/core",
      args: { body: { label } },
      method: "post",
      module: "tags",
      path: "/suggest",
    });
    if (response.status === 200 || response.status === 201) {
      const { created, tag } = await response.json();

      return { created, ok: true, tag };
    }
    const body = (await response.json().catch(() => null)) as null | {
      code?: string;
      words?: string[];
    };

    return {
      error: SUGGEST_ERRORS[body?.code ?? ""] ?? "error",
      ok: false,
      words: body?.words,
    };
  } catch {
    return { error: "error", ok: false };
  }
};
