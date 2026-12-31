import { useQuery } from "@tanstack/react-query";
import { discoverContent } from "@vitnode/api/content/discovery";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { HrefLink } from "@vitnode/core/tanstack/link";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import type { BlogArticleItem } from "./post-article";

import { blogListSearch } from "./blog-list";
import { blogPostHref } from "./blog-post-href";
import { blogViewerPostsQueryOptions } from "./blog-queries";

/** One viewer-scoped page on demand. Never feed an editor preview into discovery. */
export const RelatedArticles = ({ item }: { item: BlogArticleItem }) => {
  const locale = useLocale();
  const t = useTranslations("@vitnode/blog.post");
  const session = useSessionQuery();
  const [openedAt, setOpenedAt] = React.useState(0);
  const category = item.categoryId[0];
  const query = useQuery({
    ...blogViewerPostsQueryOptions({
      locale,
      search: blogListSearch({ category }),
      viewerId: session.data?.user?.id ?? 0,
    }),
    enabled: Boolean(openedAt) && !session.isPending && !session.isError,
    retry: false,
  });
  if (category === undefined || session.isError) return null;
  const rows = discoverContent(
    (query.data?.edges ?? [])
      .filter(post => !post.hidden)
      .map(post => ({
        key: String(post.id),
        containers: post.categoryId.map(String),
        publishedAt: post.publishedAt
          ? new Date(post.publishedAt).getTime()
          : 0,
        post,
      })),
    {
      mode: "related",
      now: openedAt,
      source: {
        key: String(item.id),
        containers: item.categoryId.map(String),
        publishedAt: 0,
      },
      limit: 3,
    },
  );

  return (
    <details
      className="rounded-xl border p-4"
      onToggle={event => setOpenedAt(event.currentTarget.open ? Date.now() : 0)}
    >
      <summary className="cursor-pointer font-medium">{t("related")}</summary>
      {openedAt > 0 ? (
        <div className="mt-3 space-y-3" aria-live="polite">
          {query.isPending || session.isPending ? (
            <p>{t("loading_related")}</p>
          ) : query.isError ? (
            <button type="button" onClick={() => void query.refetch()}>
              {t("retry_related")}
            </button>
          ) : rows.length ? (
            rows.map(({ post }) => (
              <HrefLink
                key={post.id}
                className="block underline-offset-4 hover:underline"
                href={blogPostHref(post.friendlyUrl)}
              >
                {post.title}
              </HrefLink>
            ))
          ) : (
            <p>{t("no_related")}</p>
          )}
        </div>
      ) : null}
    </details>
  );
};
