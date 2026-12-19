import type { ContentBookmarksPage } from "@vitnode/api/content/bookmarks";

import { infiniteQueryOptions } from "@tanstack/react-query";
import { zodContentBookmarksPage } from "@vitnode/api/content/bookmarks";

import { fetcher } from "@/tanstack/fetcher";

import { ContentBookmarkRequestError, contentBookmarksListRoot } from "./query";

/**
 * The viewer's Bookmarks, newest saved first, one page of cards at a time.
 * `type` keeps one content type. A page may be short, even empty, while more
 * follow: saves the viewer can no longer read are skipped. Universal.
 */
export const contentBookmarksQueryOptions = ({
  locale,
  type,
  userId,
}: {
  locale: string;
  type?: string;
  userId: number;
}) =>
  infiniteQueryOptions({
    getNextPageParam: (page: ContentBookmarksPage) =>
      page.pageInfo.hasNextPage
        ? (page.pageInfo.endCursor ?? undefined)
        : undefined,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const res = await fetcher({
        plugin: "@vitnode/core",
        method: "get",
        module: "content",
        path: "/bookmarks",
        args: {
          query: {
            ...(pageParam ? { cursor: pageParam } : {}),
            locale,
            ...(type ? { type } : {}),
          },
        },
        options: { signal },
      });
      if (!res.ok) throw new ContentBookmarkRequestError(res.status);

      return zodContentBookmarksPage.parse(await res.json());
    },
    queryKey: [
      ...contentBookmarksListRoot(userId),
      locale,
      type ?? null,
    ] as const,
    staleTime: 30_000,
  });
