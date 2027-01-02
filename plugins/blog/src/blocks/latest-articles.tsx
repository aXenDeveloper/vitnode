import { NewspaperIcon, NotePencilIcon } from "@phosphor-icons/react/ssr";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import { Card, CardContent } from "@vitnode/core/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { RECORD_STALE_TIME } from "@vitnode/core/lib/query-freshness";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { HrefLink } from "@vitnode/core/tanstack/link";
import {
  PageBlock,
  PageBlockHeader,
  PageBlockSkeleton,
} from "@vitnode/core/tanstack/page-block";
import { cn } from "cn";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { BlogPostCard } from "@/pages/blog-card";
import { BLOG_HREF } from "@/pages/blog-list";
import {
  blogIndexCategories,
  fetchBlogCategories,
  fetchBlogPosts,
} from "@/pages/blog-queries";
import { blogQueryKeys } from "@/pages/post-query";

const MAX_ARTICLES = 24;

/** Props of {@link LatestArticles}. */
export interface LatestArticlesProps {
  className?: string;
  /** How many articles to show, from 1 to 24. Defaults to 3. */
  limit?: number;
  /** The heading, "Latest articles" by default. `null` hides the whole header. */
  title?: React.ReactNode;
}

/**
 * The newest articles with their categories. Its own entry beside the blog
 * pages' lists, whose loaders keep them out of the HTML; the key starts with
 * theirs, so a published article expires it too.
 */
const latestArticlesQueryOptions = ({
  limit,
  locale,
}: {
  limit: number;
  locale: string;
}) =>
  queryOptions({
    queryFn: async () => {
      const [{ edges }, categories] = await Promise.all([
        fetchBlogPosts({ limit, locale, search: {} }),
        // Without them the cards only lose their category labels.
        fetchBlogCategories(locale).catch(() => ({ items: [], total: 0 })),
      ]);

      return { articles: edges, categories: blogIndexCategories(categories) };
    },
    queryKey: [...blogQueryKeys.posts, "latest", { limit, locale }],
    staleTime: RECORD_STALE_TIME,
  });

/** One card fills the row; more of them share it, as many as fit. */
const gridClassName = (count: number): string =>
  cn(
    "grid grid-cols-1 gap-4",
    count > 1 && "@xl/block:grid-cols-2",
    count > 2 && count !== 4 && "@4xl/block:grid-cols-3",
  );

const LatestArticlesSkeleton = ({
  count,
  hasHeader,
}: {
  count: number;
  hasHeader: boolean;
}) => (
  <PageBlockSkeleton hasHeader={hasHeader}>
    <div className={gridClassName(count)}>
      {Array.from({ length: count }, (_, card) => (
        <Card key={card}>
          <CardContent className="overflow-hidden p-0">
            <Skeleton className="aspect-video w-full rounded-none" />
            <div className="flex flex-col gap-2.5 p-4">
              <Skeleton className="h-6 w-20 rounded-full" />
              <Skeleton className="h-7 w-4/5" />
              <Skeleton className="h-6 w-3/5" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  </PageBlockSkeleton>
);

const LatestArticlesContent = ({
  limit,
  title,
}: Pick<LatestArticlesProps, "title"> & { limit: number }) => {
  const t = useTranslations("@vitnode/blog.blocks.latest_articles");
  const locale = useLocale();
  const { data: session } = useSessionQuery();
  const {
    data: { articles, categories },
  } = useSuspenseQuery(latestArticlesQueryOptions({ limit, locale }));
  const categoryById = React.useMemo(
    () => new Map(categories.items.map(category => [category.id, category])),
    [categories.items],
  );
  const hasCovers = articles.some(({ coverImage }) => coverImage);

  return (
    <>
      <PageBlockHeader
        href={BLOG_HREF}
        linkLabel={t("all")}
        title={title === undefined ? t("title") : title}
      />
      {articles.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia illustration="post" variant="icon">
              <NewspaperIcon aria-hidden="true" weight="duotone" />
            </EmptyMedia>
            <EmptyTitle render={<h3 />}>{t("empty.title")}</EmptyTitle>
            <EmptyDescription>{t("empty.desc")}</EmptyDescription>
          </EmptyHeader>
          {session?.user?.isAdmin ? (
            <EmptyContent>
              <HrefLink
                className={buttonVariants({ variant: "outline" })}
                href="/admin/blog/articles/create"
              >
                <NotePencilIcon aria-hidden="true" weight="duotone" />
                {t("empty.action")}
              </HrefLink>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        <ul className={gridClassName(articles.length)}>
          {articles.map(article => (
            <li className="grid min-w-0 grid-cols-1" key={article.id}>
              <BlogPostCard
                categories={categoryById}
                hasCover={hasCovers}
                post={article}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
};

/**
 * The newest published articles as the blog's own cards: cover, categories,
 * title, authors and date. Loads its own data and texts, so it needs no route
 * loader.
 *
 * @example
 * ```tsx
 * import { LatestArticles } from "@vitnode/blog/blocks";
 *
 * <LatestArticles limit={3} title="From the bakery" />;
 * ```
 */
export const LatestArticles = ({
  className,
  limit = 3,
  title,
}: LatestArticlesProps) => {
  const count = Math.min(Math.max(Math.trunc(limit) || 1, 1), MAX_ARTICLES);

  return (
    <PageBlock
      className={className}
      fallback={
        <LatestArticlesSkeleton count={count} hasHeader={title !== null} />
      }
      namespaces={["@vitnode/blog.blocks", "@vitnode/blog.list", "core.views"]}
    >
      <LatestArticlesContent limit={count} title={title} />
    </PageBlock>
  );
};
