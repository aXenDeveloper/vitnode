import type { QueryClient } from "@tanstack/react-query";
import type { PluginRoutePageProps } from "@vitnode/core/routing";

import {
  ArrowLeftIcon,
  MagnifyingGlassMinusIcon,
  NotePencilIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import {
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@vitnode/core/components/ui/breadcrumb";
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
import { AutoTranslateScope } from "@vitnode/core/tanstack/auto-translate";
import {
  ContentAccessRequired,
  contentPageItem,
} from "@vitnode/core/tanstack/content";
import { localizeHref } from "@vitnode/core/tanstack/i18n";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import { sharedPagePart } from "@vitnode/core/tanstack/view-transitions";
import {
  loadPageWidgets,
  PageWidgets,
  PageWidgetsZone,
} from "@vitnode/core/tanstack/widgets";
import { cn } from "cn";
import { Fragment } from "react";
import { useTranslations } from "use-intl";

import { FORUM_PAGE_ZONE_IDS, forumPage } from "@/editable-pages/forum-page";

import type { ForumTreeStats } from "./forum-data";
import type { ForumSearch } from "./forum-links";

import { loadFeedTranslations } from "./feed-translations";
import {
  forumBranchSummary,
  forumColor,
  ForumCover,
  ForumIconTile,
  ForumCounts,
} from "./forum-cover";
import { forumTreeStats, indexBy } from "./forum-data";
import { ForumFollowButton } from "./forum-follow-button";
import { FORUM_HREF, forumHref, topicNewHref } from "./forum-links";
import { ForumModeration } from "./forum-moderation";
import {
  feedInfiniteQueryOptions,
  forumsQueryOptions,
  forumStatsQueryOptions,
  queryForum,
} from "./forum-queries";
import { forumRedirect } from "./forum-redirect";
import { ForumSidebar } from "./forum-sidebar";
import { forumPrefixesQueryOptions } from "./prefix-queries";
import { canStartTopic } from "./topic-destinations";
import { FeedSortNav, TopicFeed, useTopicFeed } from "./topic-feed";

const loadForum = async (
  queryClient: QueryClient,
  { locale, slug }: { locale: string; slug: string },
  search: ForumSearch,
) => {
  const { ancestors, children, container } = contentPageItem(
    await queryForum(queryClient, slug, locale),
  );

  const destination = forumRedirect(container, locale);
  if (destination) {
    // oxlint-disable-next-line typescript/only-throw-error
    throw redirect({
      href: destination.startsWith("/")
        ? localizeHref(destination, locale)
        : destination,
      statusCode: 302,
    });
  }

  // A forum the viewer may see but not read lists nothing - not even how
  // many topics it holds.
  const canRead = container.access.canRead;
  const [feed, forumStats, forums] = await Promise.all([
    canRead
      ? queryClient.infiniteQuery(
          feedInfiniteQueryOptions({ ...search, forumId: container.id }),
        )
      : Promise.resolve(null),
    // Shared with /forum and cached: the header's counts and cover. A failed
    // read only costs those.
    queryClient.query(forumStatsQueryOptions()).catch(() => null),
    // Without subforums the sidebar lists every forum, as on /forum. A failed
    // read only costs that list.
    children.length > 0
      ? []
      : queryClient.query(forumsQueryOptions(locale)).catch(() => []),
    // Never throws: without a layout the page renders without its zones.
    loadPageWidgets(queryClient, forumPage),
    // The prefix filter above the feed; without it the feed still works.
    canRead
      ? queryClient
          .query(forumPrefixesQueryOptions(container.id))
          .catch(() => null)
      : null,
  ]);

  // A list of only this forum leads nowhere.
  const directory = forums.length > 1 ? forums : [];
  // The cache serves every forum. Only the listed ones are rendered or hydrated.
  const branch = new Set([...children, ...directory].map(forum => forum.id));
  branch.add(container.id);
  const branchStats =
    forumStats?.filter(item => branch.has(item.forumId)).map(forumTreeStats) ??
    null;
  return {
    ancestors: ancestors.map(({ id, name, slug }) => ({ id, name, slug })),
    canRead,
    children,
    container,
    directory,
    forumStats: branchStats,
    search,
    translations: feed
      ? await loadFeedTranslations(queryClient, {
          locale,
          stats: branchStats ?? [],
          topics: feed.pages.flatMap(page => page.topics),
        })
      : null,
  };
};

type ForumPageData = Awaited<ReturnType<typeof loadForum>>;

const ForumNotFound = () => {
  const t = useTranslations("@vitnode/forum.forums.not_found");

  return (
    <div className="container mx-auto flex max-w-3xl px-4 py-8 md:py-12">
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon" illustration="search">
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
            <ArrowLeftIcon aria-hidden="true" />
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

/** Use the forum color behind the avatar when no readable cover is available. */
const ForumHeader = ({
  canRead,
  container,
  stats,
  subforums,
}: {
  canRead: boolean;
  container: ForumPageData["container"];
  /** `null` when the counts could not be loaded. */
  stats: null | ReadonlyMap<number, ForumTreeStats>;
  subforums: ForumPageData["children"];
}) => {
  const t = useTranslations("@vitnode/forum.forums");
  const summary =
    stats && forumBranchSummary({ ...container, children: subforums }, stats);
  const cover = summary?.cover ?? null;
  return (
    <Card render={<header />} className="@container/forum-header">
      <CardContent className="p-0">
        <ForumCover
          className={cn(
            "rounded-t-lg",
            cover ? "h-32 md:h-44" : "h-20 md:h-24",
          )}
          color={forumColor(container)}
          media={cover}
        />
        <div className="relative -mt-10 flex min-w-0 flex-col gap-3 px-4 pb-4 sm:-mt-12 sm:px-6 sm:pb-6">
          <ForumIconTile
            className="bg-card dark:bg-popover size-20 sm:size-24"
            forum={container}
            glyphClassName="*:size-9 *:text-4xl sm:*:size-11 sm:*:text-5xl"
            {...sharedPagePart("avatar")}
          />
          <div className="flex min-w-0 flex-col gap-4 @2xl/forum-header:flex-row @2xl/forum-header:items-end @2xl/forum-header:justify-between">
            <div className="flex min-w-0 flex-col gap-1">
              <h1
                className="text-foreground w-fit max-w-full text-2xl font-semibold tracking-tight text-balance sm:text-3xl"
                {...sharedPagePart("title")}
              >
                {container.name}
              </h1>
              {container.metadata.description ? (
                <p className="text-muted-foreground leading-relaxed text-pretty">
                  {container.metadata.description}
                </p>
              ) : null}
              {canRead && summary ? (
                <ForumCounts
                  comments={summary.comments}
                  topics={summary.topics}
                />
              ) : null}
            </div>
            {canRead ? (
              <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2 @max-xs/forum-header:*:grow @max-xs/forum-header:[&>[data-slot=button-group]>*:first-child]:grow">
                <ForumFollowButton forumId={container.id} />
                {canStartTopic(container) ? (
                  <HrefLink
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                    })}
                    href={topicNewHref(container.id)}
                  >
                    <NotePencilIcon aria-hidden="true" weight="duotone" />
                    {t("new_topic")}
                  </HrefLink>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

const ForumTopics = ({ page }: { page: ForumPageData }) => {
  const { container, children, search } = page;
  const request = { ...search, forumId: container.id };
  const feed = useTopicFeed(request);
  const { data: prefixes } = useQuery(forumPrefixesQueryOptions(container.id));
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
            <div className="bg-background text-foreground @container/filters sticky top-14 z-10 flex min-h-14 min-w-0 items-center justify-between gap-2 py-1 sm:top-16 sm:items-start sm:py-1.5">
              <div className="min-w-0 max-sm:w-full sm:pt-1">
                <FeedSortNav
                  hrefFor={hrefFor}
                  prefixes={prefixes?.prefixes}
                  search={search}
                  solutions={feed.solutions}
                />
              </div>
              {selectAll}
            </div>
            <TopicFeed
              canCreate={canStartTopic(container)}
              forumId={container.id}
              forums={indexBy(children, item => item.id)}
              hrefFor={hrefFor}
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
  const { ancestors, canRead, children, container, directory, forumStats } =
    page;
  const hasSidebar = children.length > 0 || directory.length > 0;
  const parent = ancestors.at(-1);
  const stats = forumStats && indexBy(forumStats, item => item.forumId);
  return (
    <AutoTranslateScope initial={page.translations}>
      <PageWidgets page={forumPage}>
        <div className="container mx-auto flex max-w-7xl flex-col gap-3 px-4 pt-3 pb-28">
          <HrefLink
            className="text-muted-foreground hover:text-foreground group flex min-h-11 w-fit items-center gap-2 text-sm font-medium underline-offset-4 hover:underline"
            data-page-transition="back"
            href={parent ? forumHref(parent.slug) : FORUM_HREF}
          >
            <ArrowLeftIcon
              aria-hidden
              className="size-4 motion-safe:transition-transform motion-safe:group-hover:-translate-x-0.5 rtl:rotate-180"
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
              hasSidebar && "lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-5",
            )}
          >
            <ForumSidebar
              currentId={container.id}
              directory={directory}
              stats={stats}
              subforums={children}
            />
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
    </AutoTranslateScope>
  );
};

export default ForumPage;
