import type { QueryClient } from "@tanstack/react-query";
import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { ArrowLeftIcon, ShareNetworkIcon } from "@phosphor-icons/react/ssr";
import { useRouter } from "@tanstack/react-router";
import { SharePopover } from "@vitnode/core/components/share-popover";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import {
  TooltipGroup,
  TooltipGroupTrigger,
} from "@vitnode/core/components/ui/tooltip";
import { contentTarget } from "@vitnode/core/content";
import { LOADER_DATA_QUERY_META } from "@vitnode/core/lib/query-client";
import {
  autoTranslateItem,
  AutoTranslateNote,
  AutoTranslateScope,
  loadAutoTranslateSnapshot,
  useAutoTranslation,
} from "@vitnode/core/tanstack/auto-translate";
import { contentCommentRecords } from "@vitnode/core/tanstack/comments";
import {
  ContentAccessRequired,
  ContentSlot,
  hasContentSlot,
  contentDeliveryPage,
  contentDeliveryPageHead,
  useContentView,
} from "@vitnode/core/tanstack/content";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { ContentFollowButton } from "@vitnode/core/tanstack/follow";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { ReportButton } from "@vitnode/core/tanstack/moderation";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import { ReactionBar } from "@vitnode/core/tanstack/reactions";
import {
  loadPageWidgets,
  PageWidgets,
  PageWidgetsZone,
  usePageWidgetsZoneActive,
} from "@vitnode/core/tanstack/widgets";
import React from "react";
import { useFormatter, useLocale, useTranslations } from "use-intl";

import { blogPostRef } from "@/content/refs";
import {
  BLOG_ARTICLE_ZONE_IDS,
  blogArticlePage,
} from "@/editable-pages/blog-article";
import { manifest } from "@/manifest.gen";

import type { BlogCategories } from "./blog-queries";

import { BLOG_HREF } from "./blog-list";
import { blogPostHref } from "./blog-post-href";
import { blogCategoriesQueryOptions } from "./blog-queries";
import { BlogArticle } from "./post-article";
import { postCategories } from "./post-categories";
import { PostComments } from "./post-comments";
import {
  postCommentAutoTranslateItem,
  postCommentsQueryOptions,
} from "./post-comments-data";
import { blogPostQueryOptions } from "./post-query";
import { PostReading } from "./post-reading";

const loadBlogPost = async (
  queryClient: QueryClient,
  request: { locale: string; slug: string },
) => {
  const [answer, categories] = await Promise.all([
    queryClient.query(blogPostQueryOptions(request)),
    queryClient
      .query({
        ...blogCategoriesQueryOptions(request.locale),
        meta: LOADER_DATA_QUERY_META,
      })
      .catch((): BlogCategories => ({ items: [], total: 0 })),
    // Never throws: without a layout the page renders without its zones.
    loadPageWidgets(queryClient, blogArticlePage),
  ]);

  if (answer.accessRequired) return { accessRequired: true as const };

  const page = contentDeliveryPage(answer);
  const comments = page.metadata.hidden
    ? null
    : await queryClient
        .infiniteQuery(postCommentsQueryOptions(page.item.id))
        .catch(() => null);
  const translations = page.metadata.hidden
    ? null
    : await loadAutoTranslateSnapshot(queryClient, {
        items: () => [
          autoTranslateItem(
            blogPostRef.id,
            page.item.id,
            { content: page.item.content },
            { recordLocale: page.item.locale },
          ),
          ...contentCommentRecords(comments?.pages).map(
            postCommentAutoTranslateItem,
          ),
        ],
        locale: request.locale,
      });
  // Keep the full resolution in the query cache. Only the computed head and
  // the article controls' metadata need to cross the SSR boundary.
  const { hidden, itemId, locale, requestedLocale } = page.metadata;
  return {
    accessRequired: false as const,
    head: contentDeliveryPageHead(page.metadata, { title: page.item.title }),
    item: page.item,
    metadata: { hidden, itemId, locale, requestedLocale },
    ...postCategories(page.item.categoryId, categories.items),
    translations,
  };
};

type BlogPostPageData = Awaited<ReturnType<typeof loadBlogPost>>;

type BlogPostArticleData = Extract<BlogPostPageData, { accessRequired: false }>;

export const route = defineRoute({
  load: async ({ context, params }) =>
    await loadBlogPost(context.queryClient, {
      locale: context.locale,
      slug: params.slug,
    }),

  head: ({ loaderData, t }) =>
    loaderData?.accessRequired
      ? {
          robots: "noindex, nofollow",
          title: t("@vitnode/blog.post.access_required"),
        }
      : (loaderData?.head ?? {}),
});

const BlogPostAccessRequired = () => {
  const t = useTranslations("@vitnode/blog.post");

  return (
    <div className="container mx-auto flex max-w-3xl px-4 py-8 md:py-12">
      <ContentAccessRequired>
        <HrefLink
          className={buttonVariants({ variant: "outline" })}
          href={BLOG_HREF}
        >
          <ArrowLeftIcon aria-hidden="true" />
          {t("back")}
        </HrefLink>
      </ContentAccessRequired>
    </div>
  );
};

const BlogPostPage = ({ loaderData }: PluginRoutePageProps<BlogPostPageData>) =>
  loaderData.accessRequired ? (
    <BlogPostAccessRequired />
  ) : (
    <AutoTranslateScope initial={loaderData.translations}>
      <PageWidgets page={blogArticlePage}>
        {/* A fresh view for each article: an unsent comment stays with its own. */}
        <BlogPostArticle key={loaderData.item.id} loaderData={loaderData} />
      </PageWidgets>
    </AutoTranslateScope>
  );

/** Follow the article: hear about new comments on it, in any of its languages. */
const BlogPostFollowButton = ({ postId }: { postId: number }) => (
  <ContentFollowButton
    contentTypeId={blogPostRef.id}
    followers={async ({ cursor }) =>
      await fetcher({
        plugin: manifest.id,
        module: "content/blog",
        method: "get",
        path: "/{id}/followers",
        args: { params: { id: postId }, query: { cursor } },
      })
    }
    id={postId}
    read={async () =>
      await fetcher({
        plugin: manifest.id,
        module: "content/blog",
        method: "get",
        path: "/{id}/follow",
        args: { params: { id: postId } },
      })
    }
    save={async body =>
      await fetcher({
        plugin: manifest.id,
        module: "content/blog",
        method: "put",
        path: "/{id}/follow",
        args: { params: { id: postId }, body },
      })
    }
    unfollow={async () =>
      await fetcher({
        plugin: manifest.id,
        module: "content/blog",
        method: "delete",
        path: "/{id}/follow",
        args: { params: { id: postId } },
      })
    }
  />
);

const BlogPostArticle = ({
  loaderData: { canComment, categories, item, metadata },
}: {
  loaderData: BlogPostArticleData;
}) => {
  const t = useTranslations("@vitnode/blog.post");
  const readerLocale = useLocale();
  const { elementRef, ...translation } = useAutoTranslation({
    contentTypeId: blogPostRef.id,
    fields: { content: item.content },
    id: item.id,
    recordLocale: item.locale,
  });
  const format = useFormatter();
  const router = useRouter();

  React.useEffect(() => {
    void router.preloadRoute({ to: BLOG_HREF } as Parameters<
      typeof router.preloadRoute
    >[0]);
  }, [router]);

  const articleAuthorIds = React.useMemo(
    () => item.authorId.map(author => author.id),
    [item.authorId],
  );

  // A column beside the article only once a widget is in it: one layout
  // serves every article, and most never need the room.
  const sidebarTop = usePageWidgetsZoneActive(BLOG_ARTICLE_ZONE_IDS.sidebarTop);
  const sidebarBottom = usePageWidgetsZoneActive(
    BLOG_ARTICLE_ZONE_IDS.sidebarBottom,
  );

  // Counts the view and ranks the article in search, in one request.
  const viewCount = useContentView({
    contentTypeId: blogPostRef.id,
    id: metadata.hidden ? null : metadata.itemId,
  });

  const slot = (name: React.ComponentProps<typeof ContentSlot>["slot"]) =>
    !metadata.hidden &&
    metadata.itemId !== null &&
    hasContentSlot(blogPostRef.id, name) ? (
      <ContentSlot
        contentTypeId={blogPostRef.id}
        itemId={item.id}
        slot={name}
        title={item.title}
      />
    ) : null;
  const sidebar = slot("sidebar");

  return (
    <BlogArticle
      beforeContent={slot("beforeContent")}
      categories={categories}
      contentHeader={slot("contentHeader")}
      contentLocale={translation.isTranslated ? readerLocale : null}
      elementRef={elementRef}
      footer={
        !metadata.hidden && metadata.itemId !== null ? (
          <>
            {slot("contentActions")}
            <ReactionBar
              target={contentTarget(manifest.id, blogPostRef, metadata.itemId)}
            />
            <div className="ms-auto flex flex-wrap items-center justify-end gap-1">
              {typeof metadata.itemId === "number" ? (
                <BlogPostFollowButton postId={metadata.itemId} />
              ) : null}
              <TooltipGroup>
                <SharePopover
                  title={item.title}
                  url={blogPostHref(item.friendlyUrl)}
                >
                  <TooltipGroupTrigger
                    content={t("share")}
                    render={
                      <Button
                        aria-label={t("share")}
                        className="text-muted-foreground"
                        size="icon-sm"
                        variant="ghost"
                      />
                    }
                  >
                    <ShareNetworkIcon aria-hidden="true" weight="duotone" />
                  </TooltipGroupTrigger>
                </SharePopover>
              </TooltipGroup>
              <ReportButton
                className="text-muted-foreground"
                locale={metadata.locale}
                preview={{
                  imageUrl: item.coverImage?.url ?? null,
                  meta: item.publishedAt
                    ? format.dateTime(new Date(item.publishedAt), {
                        dateStyle: "medium",
                      })
                    : null,
                  title: item.title,
                }}
                requestedLocale={metadata.requestedLocale}
                target={contentTarget(
                  manifest.id,
                  blogPostRef,
                  metadata.itemId,
                )}
                typeLabel={t("report_type")}
              />
            </div>
          </>
        ) : null
      }
      hidden={metadata.hidden}
      item={{ ...item, content: translation.values.content }}
      locale={metadata.locale}
      note={<AutoTranslateNote translation={translation} />}
      sidebarBottom={
        sidebarBottom ? (
          <PageWidgetsZone
            className="flex flex-col gap-4"
            id={BLOG_ARTICLE_ZONE_IDS.sidebarBottom}
          />
        ) : undefined
      }
      sidebarTop={
        sidebarTop || sidebar ? (
          <>
            {sidebar}
            <PageWidgetsZone
              className="flex flex-col gap-4"
              id={BLOG_ARTICLE_ZONE_IDS.sidebarTop}
            />
          </>
        ) : undefined
      }
      top={
        <>
          <PageWidgetsZone id={BLOG_ARTICLE_ZONE_IDS.header} />
          {!metadata.hidden ? (
            <PostReading id={item.id} categories={categories} />
          ) : null}
        </>
      }
      viewCount={metadata.hidden ? undefined : (viewCount ?? null)}
    >
      <div className="flex flex-col gap-5">
        {slot("afterContent")}
        <PageWidgetsZone id={BLOG_ARTICLE_ZONE_IDS.afterArticle} />
        {canComment ? slot("composer") : null}
        {metadata.itemId !== null ? (
          <PostComments
            articleAuthorIds={articleAuthorIds}
            articleHref={blogPostHref(item.friendlyUrl)}
            articleId={item.id}
            articleTitle={item.title}
            canComment={canComment}
          />
        ) : null}
        {slot("contentFooter")}
        <PageWidgetsZone id={BLOG_ARTICLE_ZONE_IDS.footer} />
      </div>
    </BlogArticle>
  );
};

export default BlogPostPage;
