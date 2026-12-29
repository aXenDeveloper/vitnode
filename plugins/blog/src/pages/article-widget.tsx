import type { WidgetData } from "@vitnode/api/blocks";

import {
  ArrowLeftIcon,
  ArrowRightIcon,
  NewspaperIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { useState } from "react";
import { useFormatter, useLocale, useTranslations } from "use-intl";

import type { latestArticles } from "@/widget-schemas";

import type { BlogPostCardData } from "./blog-queries";

import { BlogPostCover } from "./blog-card";
import { blogPostHref } from "./blog-post-href";
import { articleWidgetQuery } from "./blog-queries";

const DateLine = ({ post }: { post: BlogPostCardData }) => {
  const format = useFormatter();
  if (!post.publishedAt) return null;
  const published = new Date(post.publishedAt);

  return (
    <time className="text-xs tabular-nums" dateTime={published.toISOString()}>
      {format.dateTime(published, { dateStyle: "medium" })}
    </time>
  );
};

const Slides = ({ posts }: { posts: BlogPostCardData[] }) => {
  const t = useTranslations("@vitnode/blog.widgets");
  const [selected, setSelected] = useState(0);
  const index = selected % posts.length;
  const post = posts[index];

  return (
    <CardPanel>
      <HrefLink
        className="group focus-visible:outline-ring relative isolate flex min-h-60 items-end overflow-hidden rounded-lg bg-neutral-800 p-5 text-white focus-visible:outline-2"
        href={blogPostHref(post.friendlyUrl)}
      >
        <BlogPostCover
          className="absolute inset-0 -z-20"
          post={post}
          sizes="(max-width: 768px) 100vw, 65vw"
        />
        <span
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-linear-to-t from-black/95 via-black/55 to-black/10"
        />
        <span className="grid gap-1">
          <DateLine post={post} />
          <span className="text-xl leading-tight font-semibold text-balance group-hover:underline">
            {post.title}
          </span>
        </span>
      </HrefLink>
      {posts.length > 1 ? (
        <div className="flex items-center justify-between gap-2 p-1">
          <Button
            aria-label={t("previous")}
            onClick={() =>
              setSelected((index + posts.length - 1) % posts.length)
            }
            size="icon"
            type="button"
            variant="ghost"
          >
            <ArrowLeftIcon aria-hidden="true" className="rtl:rotate-180" />
          </Button>
          <span
            aria-atomic="true"
            aria-live="polite"
            className="text-muted-foreground text-xs tabular-nums"
          >
            {t("position", { current: index + 1, total: posts.length })}
            <span className="sr-only"> {post.title}</span>
          </span>
          <Button
            aria-label={t("next")}
            onClick={() => setSelected((index + 1) % posts.length)}
            size="icon"
            type="button"
            variant="ghost"
          >
            <ArrowRightIcon aria-hidden="true" className="rtl:rotate-180" />
          </Button>
        </div>
      ) : null}
    </CardPanel>
  );
};

const ArticleList = ({
  featured,
  posts,
}: {
  featured: boolean;
  posts: BlogPostCardData[];
}) => (
  <CardPanel className="@container">
    <ul
      className={
        featured
          ? "grid gap-3 p-3 @md:grid-cols-2 @2xl:grid-cols-3"
          : "divide-border divide-y"
      }
    >
      {posts.map(post => (
        <li key={post.id}>
          <HrefLink
            className={
              featured
                ? "group hover:bg-muted focus-visible:outline-ring flex h-full flex-col gap-2 rounded-lg p-1.5 focus-visible:outline-2"
                : "group hover:bg-muted focus-visible:outline-ring flex items-center gap-3 rounded-lg p-3 focus-visible:outline-2"
            }
            href={blogPostHref(post.friendlyUrl)}
          >
            <BlogPostCover
              className={
                featured
                  ? "aspect-video w-full rounded-md"
                  : "size-14 shrink-0 rounded-md"
              }
              post={post}
              sizes={featured ? "(max-width: 768px) 100vw, 33vw" : "56px"}
            />
            <span className="grid min-w-0 gap-1">
              <span className="line-clamp-3 leading-snug font-semibold group-hover:underline">
                {post.title}
              </span>
              <span className="text-muted-foreground">
                <DateLine post={post} />
              </span>
            </span>
          </HrefLink>
        </li>
      ))}
    </ul>
  </CardPanel>
);

const ArticleWidget = ({
  kind,
  settings,
}: {
  kind: "latest" | "featured" | "carousel";
  settings: WidgetData<typeof latestArticles.fields>;
}) => {
  const t = useTranslations("@vitnode/blog.widgets");
  const locale = useLocale();
  const session = useSessionQuery();
  const viewerId = session.data?.user?.id ?? null;
  const query = useQuery({
    ...articleWidgetQuery(locale, viewerId, settings.categoryId),
    enabled: !session.isPending && !session.isError,
  });
  const title = settings.title?.trim();
  const heading = title?.length ? title : t(kind);
  const posts = query.data?.slice(0, settings.limit ?? 5);

  if (session.isError) return null;
  if (query.isPending) return <Skeleton className="h-60 rounded-xl" />;
  if (query.isError) {
    return (
      <Empty role="alert">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <NewspaperIcon aria-hidden="true" weight="duotone" />
          </EmptyMedia>
          <EmptyTitle>{t("load_error.title")}</EmptyTitle>
          <EmptyDescription>{t("load_error.desc")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            isLoading={query.isRefetching}
            onClick={() => void query.refetch()}
            type="button"
            variant="outline"
          >
            {t("retry")}
          </Button>
        </EmptyContent>
      </Empty>
    );
  }
  if (!posts?.length) return null;

  return (
    <Card render={<section />} size="sm">
      <CardHeader>
        <CardTitle render={<h2 />}>{heading}</CardTitle>
      </CardHeader>
      {kind === "carousel" ? (
        <Slides posts={posts} />
      ) : (
        <ArticleList featured={kind === "featured"} posts={posts} />
      )}
    </Card>
  );
};

export default ArticleWidget;
