import { queryOptions } from "@tanstack/react-query";
import { LOADER_DATA_QUERY_META } from "@vitnode/core/lib/query-client";
import { RECORD_STALE_TIME } from "@vitnode/core/lib/query-freshness";
import { fetcher } from "@vitnode/core/tanstack/fetcher";

import { manifest } from "@/manifest.gen";

const POST_STALE_TIME = RECORD_STALE_TIME;

const all = [manifest.id] as const;

/**
 * TanStack Query keys for the blog. Every key starts with `["@vitnode/blog"]`,
 * so `queryClient.invalidateQueries({ queryKey: blogQueryKeys.all })` refreshes
 * all of them.
 */
export const blogQueryKeys = {
  all,
  articleLink: (request: { id: number; locale: string }) =>
    [...all, "article-link", request] as const,
  categories: (locale: string) => [...all, "categories", locale] as const,
  commentLink: (request: { locale: string; slug: string }) =>
    [...all, "comment-link", request] as const,
  comments: (articleId: number) => [...all, "comments", articleId] as const,
  post: (request: { locale: string; slug: string }) =>
    [...all, "post", request] as const,
  /** Every page of every article list, in every locale. */
  posts: [...all, "posts"] as const,
};

const fetchBlogPost = async ({
  locale,
  slug,
}: {
  locale: string;
  slug: string;
}) => {
  const encodedSlug = encodeURIComponent(slug);
  const [resolution, detail] = await Promise.all([
    fetcher({
      plugin: manifest.id,
      method: "get",
      module: "content/blog",
      path: "/delivery/resolve/{slug}",
      args: {
        params: { slug: encodedSlug },
        query: { locale },
      },
    }),
    fetcher({
      plugin: manifest.id,
      method: "get",
      module: "content/blog",
      path: "/{slug}",
      args: {
        params: { slug: encodedSlug },
        query: { locale },
      },
    }),
  ]);

  if (resolution.status !== 200) {
    throw new Error(
      `Resolving the blog article "${slug}" answered ${resolution.status}.`,
    );
  }

  const item = detail.status === 200 ? await detail.json() : null;
  if (!item && detail.status !== 403 && detail.status !== 404) {
    throw new Error(
      `Loading the blog article "${slug}" answered ${detail.status}.`,
    );
  }

  return {
    // In a category the viewer may see but not read: no article, only that.
    accessRequired: detail.status === 403,
    item,
    resolution: await resolution.json(),
  };
};

/**
 * One article lookup: the delivery `resolution` (content, redirect or not
 * found) and the localized `item`, or `null` when there is none the viewer may
 * read.
 */
export type BlogPostAnswer = Awaited<ReturnType<typeof fetchBlogPost>>;

export type BlogPostDetail = NonNullable<BlogPostAnswer["item"]>;

const isSharedAnswer = ({ item, resolution }: BlogPostAnswer): boolean =>
  resolution.type === "redirect" ||
  (resolution.type === "content" && !resolution.hidden && item !== null);

/**
 * Query options for the article at `/blog/article/:slug` in one locale, used by
 * the page's loader. The resolve and detail routes are fetched in parallel.
 *
 * A published article or a redirect is the same for every reader, so it stays
 * fresh for `RECORD_STALE_TIME` (one minute); a hidden article (only staff see it) or a miss
 * is stale at once, so the next load asks again. The result is kept out of SSR
 * dehydration, because the route's loader data already carries it to the
 * browser. The query fails when either route fails.
 *
 * @example
 * ```ts
 * const answer = await queryClient.query(
 *   blogPostQueryOptions({ locale: "en", slug: "hello-world" }),
 * );
 * ```
 */
export const blogPostQueryOptions = (request: {
  locale: string;
  slug: string;
}) =>
  queryOptions({
    meta: LOADER_DATA_QUERY_META,
    queryFn: async () => await fetchBlogPost(request),
    queryKey: blogQueryKeys.post(request),
    staleTime: ({ state }) =>
      state.data && isSharedAnswer(state.data) ? POST_STALE_TIME : 0,
  });
