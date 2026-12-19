import type { QueryClient } from "@tanstack/react-query";
import type { PluginRoutePageProps } from "@vitnode/core/routing";

import {
  ArrowLeftIcon,
  MagnifyingGlassMinusIcon,
  NotePencilIcon,
} from "@phosphor-icons/react/ssr";
import {
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@vitnode/core/components/ui/breadcrumb";
import { buttonVariants } from "@vitnode/core/components/ui/button";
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
  contentPageItem,
} from "@vitnode/core/tanstack/content";
import {
  contentFeedLinks,
  ContentFeedSubscribe,
} from "@vitnode/core/tanstack/feeds";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import {
  loadPageWidgets,
  PageWidgets,
  PageWidgetsZone,
} from "@vitnode/core/tanstack/widgets";
import { cn } from "cn";
import { Fragment } from "react";
import { useTranslations } from "use-intl";

import { topicRef } from "@/content/refs";
import { FORUM_PAGE_ZONE_IDS, forumPage } from "@/editable-pages/forum-page";

import type { ForumTreeStats } from "./forum-data";
import type { ForumSearch } from "./forum-links";

import {
  forumBranchSummary,
  forumColor,
  ForumCover,
  ForumIconTile,
} from "./forum-cover";
import { forumTreeStats, indexBy } from "./forum-data";
import { ForumFollowButton } from "./forum-follow-button";
import { FORUM_HREF, forumHref, topicNewHref } from "./forum-links";
import { ForumModeration } from "./forum-moderation";
import {
  feedInfiniteQueryOptions,
  forumStatsQueryOptions,
  queryForum,
} from "./forum-queries";
import { ForumSidebar } from "./forum-sidebar";
import { FeedSortNav, TopicFeed, useTopicFeed } from "./topic-feed";

const loadForum = async (
  queryClient: QueryClient,
  { locale, slug }: { locale: string; slug: string },
  search: ForumSearch,
) => {
  const { ancestors, children, container } = contentPageItem(
    await queryForum(queryClient, slug, locale),
  );

  // A forum the viewer may see but not read lists nothing - not even how
  // many topics it holds.
  const canRead = container.access.canRead;
  const [, forumStats] = await Promise.all([
    canRead
      ? queryClient.infiniteQuery(
          feedInfiniteQueryOptions({ ...search, forumId: container.id }),
        )
      : Promise.resolve(null),
    // Shared with /forum and cached: the header's counts and cover.
    queryClient.query(forumStatsQueryOptions()),
    // Never throws: without a layout the page renders without its zones.
    loadPageWidgets(queryClient, forumPage),
  ]);

  // The cache serves every forum. Only this branch is rendered or hydrated.
  const branch = new Set(children.map(child => child.id));
  branch.add(container.id);
  return {
    ancestors: ancestors.map(({ id, name, slug }) => ({ id, name, slug })),
    canRead,
    children,
    container,
    forumStats: forumStats
      .filter(item => branch.has(item.forumId))
      .map(forumTreeStats),
    search,
  };
};

type ForumPageData = Awaited<ReturnType<typeof loadForum>>;

const ForumNotFound = () => {
  const t = useTranslations("@vitnode/forum.forums.not_found");

  return (
    <div className="container mx-auto flex max-w-3xl px-4 py-8 md:py-12">
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <MagnifyingGlassMinusIcon aria-hidden="true" weight="duotone" />
          </EmptyMedia>
          <EmptyTitle render={<h1 />}>{t("title")}</EmptyTitle>
          <EmptyDescription>{t("desc")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <HrefLink
            className={buttonVariants({ variant: "outline" })}
            href={FORUM_HREF}
          >
            {t("back")}
          </HrefLink>
        </EmptyContent>
      </Empty>
    </div>
  );
};

const ForumsCrumb = () => {
  const t = useTranslations("@vitnode/forum.forums");

  return <>{t("title")}</>;
};

export const route = defineRoute<ForumPageData, ForumSearch>({
  load: async ({ context, params, search }) =>
    await loadForum(
      context.queryClient,
      { locale: context.locale, slug: params.slug },
      search,
    ),

  head: ({ loaderData, t }) => ({
    description:
      loaderData?.container.metadata.description ??
      t("@vitnode/forum.forums.forum_desc_fallback", {
        name: loaderData?.container.name ?? "",
      }),
    // A forum a guest cannot read has no feed: feeds are read as a guest.
    feeds: loaderData
      ? contentFeedLinks({
          available: loaderData.container.guestCanRead,
          feedKey: topicRef.feed.key,
          name: `${t("@vitnode/forum.forums.title")}: ${loaderData.container.name}`,
          scope: loaderData.container.id,
        })
      : [],
    title: loaderData?.container.name,
  }),

  breadcrumb: {
    group: ({ loaderData }) => (
      <>
        <BreadcrumbItem>
          <BreadcrumbLink render={<HrefLink href={FORUM_HREF} />}>
            <ForumsCrumb />
          </BreadcrumbLink>
        </BreadcrumbItem>
        {loaderData.ancestors.map(ancestor => (
          <Fragment key={ancestor.id}>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink
                render={<HrefLink href={forumHref(ancestor.slug)} />}
              >
                {ancestor.name}
              </BreadcrumbLink>
            </BreadcrumbItem>
          </Fragment>
        ))}
        <BreadcrumbSeparator />
        <BreadcrumbItem>
          <BreadcrumbPage>{loaderData.container.name}</BreadcrumbPage>
        </BreadcrumbItem>
      </>
    ),
  },

  notFound: ForumNotFound,
});

/**
 * The forum's cover (its newest topic's picture, or its color), its icon on a
 * tile over it, name, description, counts and New topic. A parent counts its
 * subforums and takes the newest cover among them.
 */
const ForumHeader = ({
  canRead,
  container,
  stats,
  subforums,
}: {
  canRead: boolean;
  container: ForumPageData["container"];
  stats: ReadonlyMap<number, ForumTreeStats>;
  subforums: ForumPageData["children"];
}) => {
  const t = useTranslations("@vitnode/forum.forums");
  const summary = forumBranchSummary(
    { ...container, children: subforums },
    stats,
  );
  const number = (chunks: React.ReactNode) => (
    <span className="text-foreground font-medium">{chunks}</span>
  );

  return (
    <header className="bg-card flex flex-col overflow-hidden rounded-2xl border shadow-xs">
      <ForumCover
        className="h-32 md:h-44"
        color={forumColor(container)}
        media={summary.cover}
      />
      <div className="relative -mt-10 flex flex-col gap-4 px-4 pb-5 md:-mt-12 md:flex-row md:items-end md:justify-between md:gap-6 md:px-6 md:pb-6">
        <div className="flex min-w-0 flex-col gap-3">
          <ForumIconTile
            className="bg-card size-20 md:size-24"
            forum={container}
            glyphClassName="*:size-9 *:text-4xl md:*:size-11 md:*:text-5xl"
          />
          <div className="flex min-w-0 flex-col gap-2">
            <h1 className="text-foreground text-3xl font-semibold tracking-tight text-balance">
              {container.name}
            </h1>
            {container.metadata.description ? (
              <p className="text-muted-foreground leading-relaxed text-pretty">
                {container.metadata.description}
              </p>
            ) : null}
          </div>
          {canRead ? (
            <div className="text-muted-foreground flex flex-wrap gap-1.5 text-sm tabular-nums">
              <span className="bg-muted rounded-full px-3 py-1">
                {t.rich("card.topics", { count: summary.topics, n: number })}
              </span>
              <span className="bg-muted rounded-full px-3 py-1">
                {t.rich("card.comments", {
                  count: summary.comments,
                  n: number,
                })}
              </span>
            </div>
          ) : null}
        </div>
        {canRead || container.guestCanRead ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 self-start md:self-end">
            {container.guestCanRead ? (
              <ContentFeedSubscribe
                feedKey={topicRef.feed.key}
                name={container.name}
                scope={container.id}
              />
            ) : null}
            {canRead ? (
              <>
                <ForumFollowButton forumId={container.id} />
                <HrefLink
                  className={buttonVariants()}
                  href={topicNewHref(container.id)}
                >
                  <NotePencilIcon aria-hidden="true" weight="duotone" />
                  {t("new_topic")}
                </HrefLink>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </header>
  );
};

const ForumTopics = ({ page }: { page: ForumPageData }) => {
  const { container, children, search } = page;
  const request = { ...search, forumId: container.id };
  const feed = useTopicFeed(request);
  const t = useTranslations("@vitnode/forum.forums");
  const hrefFor = (next: ForumSearch) => forumHref(container.slug, next);
  return (
    <section aria-label={t("topics")} className="flex min-w-0 flex-col gap-3">
      <ForumModeration
        forumId={container.id}
        key={container.id}
        onRefresh={feed.resetFresh}
        topics={[...feed.fresh, ...feed.topics]}
      >
        {({ selectAll, selectTopic }) => (
          <>
            <div className="bg-background text-foreground sticky top-14 z-10 flex min-h-14 min-w-0 items-center justify-between gap-2 py-1 sm:top-16">
              <div className="min-w-0 max-sm:w-full max-sm:[&_[role=tab]]:px-1 max-sm:[&_[role=tablist]]:gap-0">
                <FeedSortNav hrefFor={hrefFor} search={search} />
              </div>
              {selectAll}
            </div>
            <TopicFeed
              forumId={container.id}
              forums={indexBy([container, ...children], item => item.id)}
              request={request}
              selectTopic={selectTopic}
              state={feed}
            />
          </>
        )}
      </ForumModeration>
    </section>
  );
};

const ForumPage = ({
  loaderData: page,
}: PluginRoutePageProps<ForumPageData, ForumSearch>) => {
  const t = useTranslations("@vitnode/forum.forums");
  const { ancestors, canRead, children, container, forumStats } = page;
  const hasSubforums = children.length > 0;
  const parent = ancestors.at(-1);
  const stats = indexBy(forumStats, item => item.forumId);
  return (
    <PageWidgets page={forumPage}>
      <div
        className={cn(
          "mx-auto flex w-full flex-col gap-3 px-4 pt-3 pb-28",
          hasSubforums ? "max-w-7xl" : "max-w-4xl",
        )}
      >
        <HrefLink
          className="text-muted-foreground hover:text-foreground group flex min-h-11 w-fit items-center gap-2 text-sm font-medium underline-offset-4 hover:underline"
          href={parent ? forumHref(parent.slug) : FORUM_HREF}
        >
          <ArrowLeftIcon
            aria-hidden
            className="size-4 motion-safe:transition-transform motion-safe:group-hover:-translate-x-0.5 rtl:rotate-180"
            weight="duotone"
          />
          {t("back", { name: parent?.name ?? t("title") })}
        </HrefLink>
        <ForumHeader
          canRead={canRead}
          container={container}
          stats={stats}
          subforums={children}
        />
        <PageWidgetsZone id={FORUM_PAGE_ZONE_IDS.header} />
        <div
          className={cn(
            "grid min-w-0 grid-cols-1 items-start gap-4",
            hasSubforums && "lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-5",
          )}
        >
          <ForumSidebar stats={stats} subforums={children} />
          <div className="flex min-w-0 flex-col gap-3">
            <PageWidgetsZone id={FORUM_PAGE_ZONE_IDS.beforeFeed} />
            {canRead ? (
              <ForumTopics page={page} />
            ) : (
              <ContentAccessRequired headingLevel="h2" />
            )}
            <PageWidgetsZone id={FORUM_PAGE_ZONE_IDS.footer} />
          </div>
        </div>
      </div>
    </PageWidgets>
  );
};

export default ForumPage;
