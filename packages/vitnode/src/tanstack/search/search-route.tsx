import type { QueryClient } from "@tanstack/react-query";

import { redirect } from "@tanstack/react-router";

import type { PluginRouteTranslator } from "@/routing";
import type { SearchFeedParams } from "@/views/search/search-feed-query";

import { contentTagSearchHref } from "@/components/tags/tag-href";

import { localizeHref } from "../i18n/locale";
import { feedQueryOptions } from "./feed";
import { canonicalSearchTags, searchRouteFeedParams } from "./route-search";

export { SEARCH_NAMESPACES } from "./namespaces";

/** The narrowest slice of a route's context this loader reads. */
export interface SearchLoaderContext {
  locale: string;
  queryClient: QueryClient;
}

/** What {@link loadSearchRoute} returns, and therefore what `head` receives. */
export interface SearchRouteData {
  description: string;
  params: SearchFeedParams;
  title: string;
}

export const loadSearchRoute = async ({
  locale,
  queryClient,
  search,
  tags,
  t,
}: SearchLoaderContext & {
  search?: string;
  t: PluginRouteTranslator;
  tags?: string;
}): Promise<SearchRouteData> => {
  const params = searchRouteFeedParams({ search, tags });

  const feed = await queryClient.infiniteQuery({
    ...feedQueryOptions({ locale, params }),
    staleTime: "static",
  });
  // A shared link with an old or merged slug lands on the current one.
  const canonical = canonicalSearchTags(feed.pages[0], params.tags);
  if (canonical !== undefined) {
    // oxlint-disable-next-line typescript/only-throw-error
    throw redirect({
      href: localizeHref(
        contentTagSearchHref(canonical.split(","), params.search),
        locale,
      ),
      replace: true,
    });
  }

  return {
    description: t("core.search.desc"),
    params,
    title: t("core.search.title"),
  };
};
