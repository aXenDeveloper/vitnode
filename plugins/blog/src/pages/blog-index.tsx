import {
  ArrowsClockwiseIcon,
  FolderOpenIcon,
  NewspaperIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import {
  ContentAccessRequired,
  ContentListPagination,
  useContentViewCounts,
} from "@vitnode/core/tanstack/content";
import { ContentFeedSubscribe } from "@vitnode/core/tanstack/feeds";
import { HrefLink } from "@vitnode/core/tanstack/link";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { blogPostRef } from "@/content/refs";

import type { BlogListSearch } from "./blog-list";
import type {
  blogIndexCategories,
  BlogIndexCategory,
  BlogPostCardData,
  BlogPostPage,
} from "./blog-queries";

import { BlogCategorySwatch, BlogPostCard, BlogPostTile } from "./blog-card";
import { BlogCategoryChips, BlogCategorySidebar } from "./blog-categories";
import { BLOG_HREF, blogCategoryHref } from "./blog-list";
import {
  blogViewerCategoriesQueryOptions,
  blogViewerPostsQueryOptions,
} from "./blog-queries";

const TOP_STORIES = 6;

const BlogEmpty = ({
  action,
  description,
  icon,
  title,
}: {
  action?: React.ReactNode;
  description: string;
  icon: React.ReactNode;
  title: string;
}) => (
  <Empty className="border">
    <EmptyHeader>
      <EmptyMedia variant="icon">{icon}</EmptyMedia>
      <EmptyTitle render={<h2 />}>{title}</EmptyTitle>
      <EmptyDescription>{description}</EmptyDescription>
    </EmptyHeader>
    {action ? <EmptyContent>{action}</EmptyContent> : null}
  </Empty>
);

const TopStories = ({
  categories,
  posts,
  viewCounts,
}: {
  categories: ReadonlyMap<number, BlogIndexCategory>;
  posts: BlogPostCardData[];
  viewCounts: Map<string, number> | undefined;
}) => {
  const t = useTranslations("@vitnode/blog.list");
  const [lead, ...rest] = posts;

  return (
    <section aria-labelledby="blog-top-stories" className="flex flex-col gap-4">
      <h2 className="sr-only" id="blog-top-stories">
        {t("top_stories")}
      </h2>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:grid-rows-2">
        <BlogPostTile
          categories={categories}
          className="lg:col-span-2 lg:row-span-2 lg:aspect-auto"
          isLead
          post={lead}
          viewCount={viewCounts?.get(String(lead.id))}
        />
        {rest.slice(0, 2).map(post => (
          <BlogPostTile
            categories={categories}
            key={post.id}
            post={post}
            viewCount={viewCounts?.get(String(post.id))}
          />
        ))}
      </div>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {rest.slice(2).map(post => (
          <li key={post.id}>
            <BlogPostTile
              categories={categories}
              post={post}
              viewCount={viewCounts?.get(String(post.id))}
            />
          </li>
        ))}
      </ul>
    </section>
  );
};

const useSharedRenderViewerId = (): null | number => {
  const session = useSessionQuery();
  const [isSharedRender] = React.useState(session.isPending);

  return isSharedRender ? (session.data?.user?.id ?? null) : null;
};

interface BlogIndexProps {
  categories: ReturnType<typeof blogIndexCategories>;
  hrefFor: (page: number) => string;
  page: number;
  posts: BlogPostPage | null;
  search: BlogListSearch;
  selected?: BlogIndexCategory;
}

export const BlogIndex = ({
  categories: renderedCategories,
  hrefFor,
  page,
  posts: renderedPosts,
  search,
  selected: renderedSelected,
}: BlogIndexProps) => {
  const t = useTranslations("@vitnode/blog.list");
  const locale = useLocale();
  const viewerId = useSharedRenderViewerId();
  const isViewerRead = viewerId !== null;
  const { data: viewerPosts } = useQuery({
    ...blogViewerPostsQueryOptions({
      locale,
      search,
      viewerId: viewerId ?? 0,
    }),
    enabled: isViewerRead,
  });
  const { data: viewerCategories } = useQuery({
    ...blogViewerCategoriesQueryOptions({ locale, viewerId: viewerId ?? 0 }),
    enabled: isViewerRead,
  });
  const posts = isViewerRead ? (viewerPosts ?? renderedPosts) : renderedPosts;
  const categories = isViewerRead
    ? (viewerCategories ?? renderedCategories)
    : renderedCategories;
  const categoryById = React.useMemo(
    () => new Map(categories.items.map(category => [category.id, category])),
    [categories.items],
  );
  const selected = renderedSelected
    ? (categoryById.get(renderedSelected.id) ?? renderedSelected)
    : undefined;
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const edges = posts?.edges ?? [];
  // After hydration: the list itself renders once, shared by every reader.
  const viewCounts = useContentViewCounts({
    contentTypeId: blogPostRef.id,
    ids: edges.map(post => post.id),
  });
  const hasTop = !selected && page === 1 && edges.length >= TOP_STORIES;
  const list = hasTop ? edges.slice(TOP_STORIES) : edges;
  const nav = {
    categories: categories.items,
    categoryHref: (category: BlogIndexCategory | undefined) =>
      category ? blogCategoryHref(category.slug) : BLOG_HREF,
    selected: selected?.id,
    total: categories.total,
  };

  const body = () => {
    // A category the viewer may see but not read lists nothing at all.
    if (selected && !selected.access.canRead) {
      return <ContentAccessRequired headingLevel="h3" />;
    }

    if (!posts) {
      return (
        <BlogEmpty
          action={
            <Button
              isLoading={isPending}
              onClick={() => {
                startTransition(async () => {
                  await router.invalidate();
                });
              }}
              variant="outline"
            >
              <ArrowsClockwiseIcon aria-hidden="true" weight="duotone" />
              {t("error.retry")}
            </Button>
          }
          description={t("error.desc")}
          icon={<WarningIcon aria-hidden="true" weight="duotone" />}
          title={t("error.title")}
        />
      );
    }

    if (edges.length === 0) {
      return selected ? (
        <BlogEmpty
          action={
            <HrefLink
              className={buttonVariants({ variant: "outline" })}
              href={BLOG_HREF}
            >
              {t("no_results.action")}
            </HrefLink>
          }
          description={t("no_results.desc")}
          icon={<FolderOpenIcon aria-hidden="true" weight="duotone" />}
          title={t("no_results.title")}
        />
      ) : (
        <BlogEmpty
          description={t("empty.desc")}
          icon={<NewspaperIcon aria-hidden="true" weight="duotone" />}
          title={t("empty.title")}
        />
      );
    }

    return (
      <>
        {list.length > 0 ? (
          <ul aria-label={t("articles")} className="flex flex-col gap-5">
            {list.map(post => (
              <li key={post.id}>
                <BlogPostCard
                  categories={categoryById}
                  post={post}
                  viewCount={viewCounts?.get(String(post.id))}
                />
              </li>
            ))}
          </ul>
        ) : null}
        <ContentListPagination
          hrefFor={hrefFor}
          label={t("pagination")}
          pageInfo={posts.pageInfo}
        />
      </>
    );
  };

  return (
    <div className="container mx-auto flex max-w-7xl flex-col gap-5 px-4 py-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="flex min-w-0 flex-col gap-3">
          <h1 className="text-foreground flex items-center gap-2 text-xl font-semibold tracking-tight text-balance">
            {selected ? (
              <BlogCategorySwatch
                category={selected}
                className="size-5 rounded-md"
              />
            ) : null}
            {selected?.name ?? t("title")}
          </h1>
          <p className="text-muted-foreground max-w-2xl text-sm leading-relaxed text-pretty">
            {selected
              ? selected.access.canRead
                ? t("article_count", { count: selected.articleCount })
                : null
              : t("desc")}
          </p>
        </div>
        {/* Feeds are read as a guest, so a category only a member can read
            has none to offer. */}
        {!selected || selected.guestCanRead ? (
          <ContentFeedSubscribe
            className="shrink-0 self-start"
            feedKey={blogPostRef.feed.key}
            name={selected?.name ?? t("title")}
            scope={selected?.id ?? null}
          />
        ) : null}
      </header>

      {hasTop ? (
        <TopStories
          categories={categoryById}
          posts={edges.slice(0, TOP_STORIES)}
          viewCounts={viewCounts}
        />
      ) : null}

      {categories.items.length > 0 ? (
        <div className="lg:hidden">
          <BlogCategoryChips {...nav} />
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_17rem]">
        <section
          aria-labelledby="blog-list-heading"
          className="flex min-w-0 flex-col gap-4"
        >
          <h2
            className="text-foreground text-xl font-semibold tracking-tight"
            id="blog-list-heading"
          >
            {hasTop
              ? t("more_articles")
              : selected
                ? t("articles")
                : t("all_articles")}
          </h2>
          {body()}
        </section>
        {categories.items.length > 0 ? (
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <BlogCategorySidebar {...nav} />
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
};
