import {
  ArrowsClockwiseIcon,
  BookmarkSimpleIcon,
  FolderOpenIcon,
  NewspaperIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { useRouter } from "@tanstack/react-router";
import { EmptyList } from "@vitnode/core/components/empty-list";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import {
  ContentAccessRequired,
  ContentListPagination,
} from "@vitnode/core/tanstack/content";
import { HrefLink } from "@vitnode/core/tanstack/link";
import React from "react";
import { useTranslations } from "use-intl";

import type {
  BlogIndexCategory,
  BlogPostCardData,
  BlogPostPage,
} from "./blog-queries";

import { BlogPostCard } from "./blog-card";
import { BLOG_HREF } from "./blog-list";
import { blogQueryKeys } from "./post-query";

const BlogEmpty = ({
  action,
  description,
  icon,
  role,
  title,
}: {
  action?: React.ReactNode;
  description: string;
  icon: React.ReactNode;
  role?: "alert";
  title: string;
}) => (
  <Empty className="border" role={role}>
    <EmptyHeader>
      <EmptyMedia variant="icon" illustration="article">
        {icon}
      </EmptyMedia>
      <EmptyTitle render={<h2 />}>{title}</EmptyTitle>
      <EmptyDescription>{description}</EmptyDescription>
    </EmptyHeader>
    {action ? <EmptyContent>{action}</EmptyContent> : null}
  </Empty>
);

/** The articles could not be loaded: reads the page again in place. */
const BlogLoadError = () => {
  const t = useTranslations("@vitnode/blog.list");
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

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
          <ArrowsClockwiseIcon aria-hidden="true" />
          {t("error.retry")}
        </Button>
      }
      description={t("error.desc")}
      icon={<WarningIcon aria-hidden="true" weight="duotone" />}
      role="alert"
      title={t("error.title")}
    />
  );
};

/** No articles, in one category or on the whole blog. */
const BlogNoArticles = ({ inCategory }: { inCategory: boolean }) => {
  const t = useTranslations("@vitnode/blog.list");

  return inCategory ? (
    <BlogEmpty
      action={
        <HrefLink
          className={buttonVariants({ variant: "outline" })}
          href={BLOG_HREF}
        >
          <NewspaperIcon aria-hidden="true" weight="duotone" />
          {t("no_results.action")}
        </HrefLink>
      }
      description={t("no_results.desc")}
      icon={<FolderOpenIcon aria-hidden="true" weight="duotone" />}
      title={t("no_results.title")}
    />
  ) : (
    <EmptyList
      illustration="article"
      queryKey={blogQueryKeys.posts}
      description={t("empty.desc")}
      icon={<BookmarkSimpleIcon aria-hidden weight="duotone" />}
      title={t("empty.title")}
    />
  );
};

/**
 * The list under the top stories with its pages, or what stands in for it: no
 * access to the category, a failed load, or nothing to read yet.
 */
export const BlogIndexList = ({
  articles,
  categories,
  hrefFor,
  posts,
  selected,
  viewCounts,
}: {
  /** The page's articles without its top stories. */
  articles: BlogPostCardData[];
  categories: ReadonlyMap<number, BlogIndexCategory>;
  hrefFor: (page: number) => string;
  posts: BlogPostPage | null;
  selected?: BlogIndexCategory;
  viewCounts: Map<string, number> | undefined;
}) => {
  const t = useTranslations("@vitnode/blog.list");

  // A category the viewer may see but not read lists nothing at all.
  if (selected && !selected.access.canRead) {
    return <ContentAccessRequired headingLevel="h3" />;
  }

  if (!posts) return <BlogLoadError />;

  if (posts.edges.length === 0) {
    return <BlogNoArticles inCategory={selected !== undefined} />;
  }

  // No row of empty pictures on a page where no article has a cover.
  const hasCovers = articles.some(({ coverImage }) => coverImage);

  return (
    <>
      {articles.length > 0 ? (
        <ul aria-label={t("articles")} className="flex flex-col gap-4">
          {articles.map(post => (
            <li key={post.id}>
              <BlogPostCard
                categories={categories}
                hasCover={hasCovers}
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
