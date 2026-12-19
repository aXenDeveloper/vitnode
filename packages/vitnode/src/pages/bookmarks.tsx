import type { PluginRoutePageProps } from "@/routing";

import type { BookmarksRouteSearch } from "../tanstack/bookmarks/route-search";

import { contentBookmarksQueryOptions } from "../tanstack/bookmarks/list-query";
import { BookmarksScreen } from "../tanstack/bookmarks/screen";
import { defineAuthenticatedRoute } from "../tanstack/plugin-routes";

interface BookmarksData {
  type?: string;
  userId: number;
}

const BookmarksPage = ({
  loaderData,
}: PluginRoutePageProps<BookmarksData, BookmarksRouteSearch>) => (
  <BookmarksScreen type={loaderData.type} userId={loaderData.userId} />
);

export const route = defineAuthenticatedRoute<
  BookmarksData,
  BookmarksRouteSearch
>({
  load: async ({ context, search }) => {
    const userId = context.auth.user.id;

    // Private to this member: keyed by their id, never a shared render.
    await context.queryClient
      .infiniteQuery({
        ...contentBookmarksQueryOptions({
          locale: context.locale,
          type: search.type,
          userId,
        }),
        staleTime: "static",
      })
      .catch(() => undefined);

    return { type: search.type, userId };
  },
  head: ({ t }) => ({
    robots: "noindex, nofollow",
    title: t("core.bookmarks.page.title"),
  }),
});

export default BookmarksPage;
