import { ArrowLeftIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { discoverContent } from "@vitnode/api/content/discovery";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { useContentViewCounts } from "@vitnode/core/tanstack/content";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { sharedPagePart } from "@vitnode/core/tanstack/view-transitions";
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

import { BlogCategorySwatch, BlogPostTile } from "./blog-card";
import { BlogCategoryChips, BlogCategorySidebar } from "./blog-categories";
import { BlogIndexList } from "./blog-index-list";
import { BLOG_HREF, blogCategoryHref } from "./blog-list";
import { blogPostHref } from "./blog-post-href";
import {
  blogViewerCategoriesQueryOptions,
  blogViewerPostsQueryOptions,
} from "./blog-queries";
import { ReadingShelf, useArticleReading } from "./post-reading";

const TOP_STORIES = 6;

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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:grid-rows-2">
        <BlogPostTile
          categories={categories}
          className="sm:col-span-2 lg:row-span-2"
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
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {rest.slice(2).map(post => (
          <li className="grid grid-cols-1" key={post.id}>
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
  /** Rendered between the top stories and the list, e.g. a widget zone. */
  beforeList?: React.ReactNode;
  categories: ReturnType<typeof blogIndexCategories>;
  /** Rendered below the list and the sidebar, across the full width. */
  footer?: React.ReactNode;
  /** Rendered under the title, across the full width, e.g. a widget zone. */
  header?: React.ReactNode;
  hrefFor: (page: number) => string;
  page: number;
  posts: BlogPostPage | null;
  search: BlogListSearch;
  selected?: BlogIndexCategory;
  /** Below the categories in the sidebar; sticks together with them. */
  sidebarBottom?: React.ReactNode;
  /** Above the categories in the sidebar; hidden, like them, below `lg`. */
  sidebarTop?: React.ReactNode;
}

/**
 * The rendered page, or the signed-in viewer's own version of it once loaded:
 * a render shared by every reader leaves out what only some may see.
 */
const useViewerBlogIndex = ({
  categories: renderedCategories,
  posts: renderedPosts,
  search,
  selected: renderedSelected,
}: Pick<BlogIndexProps, "categories" | "posts" | "search" | "selected">) => {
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

  return { categories, categoryById, posts, selected };
};

/** The blog's title, or the category's with a way back to every article. */
const BlogIndexHeader = ({ selected }: { selected?: BlogIndexCategory }) => {
  const t = useTranslations("@vitnode/blog.list");

  return (
    <header className="flex min-w-0 flex-col gap-1.5">
      {selected ? (
        <HrefLink
          href={BLOG_HREF}
          data-page-transition="back"
          className="text-muted-foreground hover:text-foreground inline-flex min-h-11 w-fit items-center gap-2 text-sm font-medium underline-offset-4 hover:underline"
        >
          <ArrowLeftIcon aria-hidden="true" className="size-4 rtl:rotate-180" />
          {t("all_articles")}
        </HrefLink>
      ) : null}
      <h1 className="text-foreground flex items-center gap-2 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
        {selected ? (
          <BlogCategorySwatch
            category={selected}
            className="size-5 rounded-md"
            {...sharedPagePart("avatar")}
          />
        ) : null}
        <span {...sharedPagePart("title")}>{selected?.name ?? t("title")}</span>
      </h1>
      <p className="text-muted-foreground max-w-2xl text-sm leading-relaxed text-pretty">
        {selected
          ? selected.access.canRead
            ? t("article_count", { count: selected.articleCount })
            : null
          : t("desc")}
      </p>
    </header>
  );
};

/** A blog without articles and categories: one narrow column. */
const EmptyBlogIndex = ({
  children,
  footer,
  header,
}: Pick<BlogIndexProps, "footer" | "header"> & {
  children: React.ReactNode;
}) => {
  const t = useTranslations("@vitnode/blog.list");

  return (
    <div className="container mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 md:gap-8 md:py-12">
      <header className="flex flex-col gap-2">
        <h1
          className="text-foreground text-3xl font-semibold tracking-tight text-balance"
          {...sharedPagePart("title")}
        >
          {t("title")}
        </h1>
        <p className="text-muted-foreground leading-relaxed text-pretty">
          {t("desc")}
        </p>
      </header>
      {header}
      {children}
      {footer}
    </div>
  );
};

/** The categories, with the widgets above and below them, from `lg` up. */
const BlogIndexSidebar = ({
  bottom,
  nav,
  top,
}: {
  bottom?: React.ReactNode;
  /** Left out while the blog has no categories. */
  nav?: React.ComponentProps<typeof BlogCategorySidebar>;
  top?: React.ReactNode;
}) => {
  if (!nav && top == null && bottom == null) return null;

  return (
    <aside className="hidden min-w-0 flex-col gap-4 lg:flex">
      {/* The top widgets scroll away; the categories and the widgets
          under them stick together, so nothing slides beneath them. */}
      {top}
      <div className="sticky top-24 flex flex-col gap-4">
        {nav ? <BlogCategorySidebar {...nav} /> : null}
        {bottom}
      </div>
    </aside>
  );
};

export const BlogIndex = ({
  beforeList,
  categories: renderedCategories,
  footer,
  header,
  hrefFor,
  page,
  posts: renderedPosts,
  search,
  selected: renderedSelected,
  sidebarBottom,
  sidebarTop,
}: BlogIndexProps) => {
  const t = useTranslations("@vitnode/blog.list");
  const { categories, categoryById, posts, selected } = useViewerBlogIndex({
    categories: renderedCategories,
    posts: renderedPosts,
    search,
    selected: renderedSelected,
  });
  const original = posts?.edges ?? [];
  const reading = useArticleReading(
    original.map(post => post.id),
    selected?.id ?? 0,
  );
  const items = reading.query.data?.items ?? [];
  const muted = new Set(items.filter(item => item.muted).map(item => item.id));
  const edges = original.filter(post => !muted.has(post.id));
  // After hydration: the list itself renders once, shared by every reader.
  const viewCounts = useContentViewCounts({
    contentTypeId: blogPostRef.id,
    ids: edges.map(post => post.id),
  });
  const hasTop = !selected && page === 1 && edges.length >= TOP_STORIES;
  const list = hasTop ? edges.slice(TOP_STORIES) : edges;
  const [popular, setPopular] = React.useState(0);
  const ranked =
    popular && viewCounts
      ? discoverContent(
          list.map(post => ({
            key: String(post.id),
            post,
            publishedAt: post.publishedAt
              ? new Date(post.publishedAt).getTime()
              : 0,
            views: viewCounts.get(String(post.id)) ?? 0,
          })),
          { mode: "popular", now: popular, limit: 100 },
        ).map(row => row.post)
      : [];
  const sorted = ranked.length
    ? [...ranked, ...list.filter(post => !ranked.includes(post))]
    : list;
  const nav =
    categories.items.length > 0
      ? {
          categories: categories.items,
          categoryHref: (category: BlogIndexCategory | undefined) =>
            category ? blogCategoryHref(category.slug) : BLOG_HREF,
          selected: selected?.id,
          total: categories.total,
        }
      : undefined;
  const body = (
    <BlogIndexList
      articles={sorted}
      categories={categoryById}
      hrefFor={hrefFor}
      posts={posts}
      selected={selected}
      viewCounts={viewCounts}
    />
  );

  if (posts && !selected && !edges.length && !nav) {
    return (
      <EmptyBlogIndex footer={footer} header={header}>
        {body}
      </EmptyBlogIndex>
    );
  }

  return (
    <div className="container mx-auto flex flex-col gap-4 px-4 py-4 sm:py-6">
      <BlogIndexHeader selected={selected} />

      {header}

      {page === 1 ? <ReadingShelf reading={reading} /> : null}
      {muted.size > 0 ? (
        <details className="rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer">{t("muted")}</summary>
          {original
            .filter(post => muted.has(post.id))
            .map(post => (
              <HrefLink
                key={post.id}
                className="block py-2 underline-offset-4 hover:underline"
                href={blogPostHref(post.friendlyUrl)}
              >
                {post.title}
              </HrefLink>
            ))}
        </details>
      ) : null}
      {items.some(
        item => item.progress > 0 && item.progress < 100 && !item.muted,
      ) ? (
        <div className="flex flex-wrap gap-3 text-sm">
          <strong>{t("continueReading")}</strong>
          {items.map(item => {
            const post = original.find(article => article.id === item.id);
            return post &&
              !item.muted &&
              item.progress > 0 &&
              item.progress < 100 ? (
              <HrefLink
                key={post.id}
                className="underline-offset-4 hover:underline"
                href={blogPostHref(post.friendlyUrl)}
              >
                {post.title} · {item.progress}%
              </HrefLink>
            ) : null;
          })}
        </div>
      ) : null}

      {nav ? (
        <div className="lg:hidden">
          <BlogCategoryChips {...nav} />
        </div>
      ) : null}

      {hasTop ? (
        <TopStories
          categories={categoryById}
          posts={edges.slice(0, TOP_STORIES)}
          viewCounts={viewCounts}
        />
      ) : null}

      {beforeList}

      <div className="grid grid-cols-1 gap-5 lg:has-[>aside]:grid-cols-[minmax(0,1fr)_20rem]">
        <section
          aria-labelledby="blog-list-heading"
          className="flex min-w-0 flex-col gap-4"
        >
          <h2
            className="text-foreground text-lg font-semibold tracking-tight text-balance"
            id="blog-list-heading"
          >
            {hasTop
              ? t("more_articles")
              : selected
                ? t("articles")
                : t("all_articles")}
          </h2>
          {list.length > 1 && viewCounts?.size ? (
            <button
              type="button"
              className="text-muted-foreground aria-pressed:bg-secondary aria-pressed:text-foreground w-fit rounded-full border px-3 py-1.5 text-sm"
              aria-pressed={popular > 0}
              onClick={() => setPopular(popular ? 0 : Date.now())}
            >
              {t("popular_page")}
            </button>
          ) : null}
          {body}
        </section>
        <BlogIndexSidebar bottom={sidebarBottom} nav={nav} top={sidebarTop} />
      </div>

      {footer}
    </div>
  );
};
