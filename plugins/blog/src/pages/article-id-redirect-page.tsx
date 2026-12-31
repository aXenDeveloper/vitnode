import { queryOptions } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { CONTENT_SERIAL_MAX } from "@vitnode/core/content";
import { LOADER_DATA_QUERY_META } from "@vitnode/core/lib/query-client";
import { RECORD_STALE_TIME } from "@vitnode/core/lib/query-freshness";
import { contentPageItem } from "@vitnode/core/tanstack/content";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { localizeHref } from "@vitnode/core/tanstack/i18n";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";

import { manifest } from "@/manifest.gen";

import { blogPostHref } from "./blog-post-href";
import { blogQueryKeys } from "./post-query";

const ARTICLE_ID = /^[1-9]\d{0,9}$/;

const articleLinkQueryOptions = (request: { id: number; locale: string }) =>
  queryOptions({
    meta: LOADER_DATA_QUERY_META,
    queryFn: async () => {
      const article = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "posts",
        path: "/{id}/slug",
        args: {
          params: { id: request.id },
          query: { locale: request.locale },
        },
      });

      if (article.status === 404) return null;
      if (article.status !== 200) {
        throw new Error(`Resolving the article #${request.id} failed.`);
      }

      return (await article.json()).slug;
    },
    queryKey: blogQueryKeys.articleLink(request),
    staleTime: ({ state }) => (state.data ? RECORD_STALE_TIME : 0),
  });

/**
 * `/blog/articles/:id`: an article's link by id, for notifications that
 * cannot know its localized friendly URL. Redirects to the article in the
 * reader's language.
 */
export const route = defineRoute({
  load: async ({ context, params }) => {
    const id =
      ARTICLE_ID.test(params.id) && Number(params.id) <= CONTENT_SERIAL_MAX
        ? Number(params.id)
        : null;
    const slug = contentPageItem(
      id === null
        ? null
        : await context.queryClient.query(
            articleLinkQueryOptions({ id, locale: context.locale }),
          ),
    );

    // oxlint-disable-next-line typescript/only-throw-error
    throw redirect({
      href: localizeHref(blogPostHref(slug), context.locale),
      statusCode: 302,
    });
  },

  head: () => ({ robots: "noindex, nofollow" }),
});

const ArticleIdRedirectPage = () => null;

export default ArticleIdRedirectPage;
