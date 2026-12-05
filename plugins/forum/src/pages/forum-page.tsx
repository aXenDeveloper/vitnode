import type { QueryClient } from "@tanstack/react-query";
import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { useRouter } from "@tanstack/react-router";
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
import { HrefLink } from "@vitnode/core/tanstack/link";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import {
  loadPageWidgets,
  PageWidgets,
  PageWidgetsZone,
  usePageWidgetsZoneActive,
} from "@vitnode/core/tanstack/widgets";
import { cn } from "cn";
import { PenSquareIcon, SearchXIcon } from "lucide-react";
import { Fragment, useEffect } from "react";
import { useTranslations } from "use-intl";

import { FORUM_PAGE_ZONE_IDS, forumPage } from "@/editable-pages/forum-page";

import type { ForumTreeNode } from "./forum-cover";
import type { ForumStats } from "./forum-data";
import type { ForumSearch } from "./forum-links";
import type { FeedHref } from "./topic-feed";

import {
  forumBranchSummary,
  forumColor,
  ForumCover,
  ForumIconTile,
} from "./forum-cover";
import { indexBy } from "./forum-data";
import { ForumFollowButton } from "./forum-follow-button";
import { FORUM_HREF, forumHref, topicNewHref } from "./forum-links";
import { ForumList } from "./forum-list";
import {
  feedInfiniteQueryOptions,
  forumStatsQueryOptions,
  queryForum,
} from "./forum-queries";
import { forumHeaderPart, morphForumBack } from "./forum-transitions";
import { FeedSortNav, TopicFeed, useTopicFeed } from "./topic-feed";
import { MorphStyles } from "./view-morph";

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

  return {
    ancestors,
    canRead,
    children,
    container,
    forumStats,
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
            <SearchXIcon aria-hidden="true" />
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
  stats: ReadonlyMap<number, ForumStats>;
  subforums: ForumPageData["children"];
}) => {
  const t = useTranslations("@vitnode/forum.forums");
  const node: ForumTreeNode = {
    ...container,
    children: subforums.map(child => ({ ...child, children: [] })),
  };
  const summary = forumBranchSummary(node, stats);
  const number = (chunks: React.ReactNode) => (
    <span className="text-foreground font-medium">{chunks}</span>
  );

  return (
    <header className="bg-card flex flex-col overflow-hidden rounded-2xl border shadow-xs">
      <ForumCover
        className="h-32 md:h-44"
        color={forumColor(container)}
        media={summary.cover}
        morph={forumHeaderPart(container.id, "cover")}
      />
      <div className="relative -mt-10 flex flex-col gap-4 px-4 pb-5 md:-mt-12 md:flex-row md:items-end md:justify-between md:gap-6 md:px-6 md:pb-6">
        <div className="flex min-w-0 flex-col gap-3">
          <ForumIconTile
            className="bg-card size-20 md:size-24"
            forum={container}
            glyphClassName="*:size-9 *:text-4xl md:*:size-11 md:*:text-5xl"
            morph={forumHeaderPart(container.id, "icon")}
          />
          <div className="flex min-w-0 flex-col gap-2">
            <h1
              className="text-foreground text-3xl font-semibold tracking-tight text-balance"
              {...forumHeaderPart(container.id, "name")}
            >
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
        {canRead ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 self-start md:self-end">
            <ForumFollowButton forumId={container.id} />
            <HrefLink
              className={buttonVariants()}
              href={topicNewHref(container.id)}
            >
              <PenSquareIcon aria-hidden="true" />
              {t("new_topic")}
            </HrefLink>
          </div>
        ) : null}
      </div>
    </header>
  );
};

/** The forum's own feed: its sort and its topics, without forum labels. */
const ForumTopics = ({
  forumId,
  hrefFor,
  search,
}: {
  forumId: number;
  hrefFor: FeedHref;
  search: ForumSearch;
}) => {
  const request = { ...search, forumId };
  const feed = useTopicFeed(request);

  return (
    <>
      <FeedSortNav hrefFor={hrefFor} search={search} />
      <TopicFeed forumId={forumId} request={request} state={feed} />
    </>
  );
};

/**
 * The page's frame: the header and its widget zone across the top, then the
 * forum's subforums and topics. The sidebar zone gets a column beside them on
 * wide screens, only while it has widgets or the page is being edited - one
 * layout serves every forum, and most never need the room.
 */
const ForumPageLayout = ({
  children,
  header,
}: {
  children: React.ReactNode;
  header: React.ReactNode;
}) => {
  const sidebar = usePageWidgetsZoneActive(FORUM_PAGE_ZONE_IDS.sidebar);

  return (
    <div
      className={cn(
        "container mx-auto flex flex-col gap-6 px-4 py-8 md:gap-8 md:py-12",
        sidebar ? "max-w-7xl" : "max-w-5xl",
      )}
    >
      {header}
      <PageWidgetsZone id={FORUM_PAGE_ZONE_IDS.header} />
      <div
        className={cn(
          "grid gap-6",
          sidebar && "lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start",
        )}
      >
        <div className="flex min-w-0 flex-col gap-6 md:gap-8">{children}</div>
        {sidebar ? (
          <aside className="hidden flex-col gap-4 lg:flex">
            <PageWidgetsZone
              className="flex flex-col gap-4"
              id={FORUM_PAGE_ZONE_IDS.sidebar}
            />
          </aside>
        ) : null}
      </div>
    </div>
  );
};

const ForumPage = ({
  loaderData,
}: PluginRoutePageProps<ForumPageData, ForumSearch>) => {
  const t = useTranslations("@vitnode/forum.forums");
  const { canRead, children, container, forumStats, search } = loaderData;
  const hrefFor: FeedHref = next => forumHref(container.slug, next);
  const stats = indexBy(forumStats, item => item.forumId);
  const router = useRouter();

  useEffect(
    () =>
      router.subscribe("onBeforeNavigate", ({ pathChanged, toLocation }) => {
        if (pathChanged) morphForumBack(container.id, toLocation.pathname);
      }),
    [container.id, router],
  );

  return (
    <PageWidgets page={forumPage}>
      <MorphStyles />
      <ForumPageLayout
        header={
          <ForumHeader
            canRead={canRead}
            container={container}
            stats={stats}
            subforums={children}
          />
        }
      >
        {children.length > 0 ? (
          <section
            aria-labelledby="forum-children"
            className="flex flex-col gap-4"
          >
            <h2
              className="text-foreground text-xl font-semibold text-balance"
              id="forum-children"
            >
              {t("subforums")}
            </h2>
            <ForumList
              label={t("subforums")}
              nodes={children.map(child => ({ ...child, children: [] }))}
              stats={stats}
            />
          </section>
        ) : null}

        <section aria-labelledby="forum-topics" className="flex flex-col gap-4">
          <h2
            className="text-foreground text-xl font-semibold text-balance"
            id="forum-topics"
          >
            {t("topics")}
          </h2>

          {canRead ? (
            <ForumTopics
              forumId={container.id}
              hrefFor={hrefFor}
              search={search}
            />
          ) : (
            <ContentAccessRequired headingLevel="h3" />
          )}
        </section>
      </ForumPageLayout>
    </PageWidgets>
  );
};

export default ForumPage;
