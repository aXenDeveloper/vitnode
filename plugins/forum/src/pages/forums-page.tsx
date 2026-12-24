import type { QueryClient } from "@tanstack/react-query";
import type { PluginRoutePageProps } from "@vitnode/core/routing";

import {
  ArrowLeftIcon,
  ChatsIcon,
  NotePencilIcon,
  TreeStructureIcon,
} from "@phosphor-icons/react/ssr";
import { useLocation, useRouter } from "@tanstack/react-router";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { Tabs, TabsList, TabsTrigger } from "@vitnode/core/components/ui/tabs";
import { contentContainerTree } from "@vitnode/core/content";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import {
  loadPageWidgets,
  PageWidgets,
  PageWidgetsZone,
} from "@vitnode/core/tanstack/widgets";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import {
  FORUM_HOME_ZONE_IDS,
  forumHomePage,
} from "@/editable-pages/forum-home";

import type { ForumSearch } from "./forum-links";

import { forumTreeStats, indexBy } from "./forum-data";
import { feedHref, topicNewHref } from "./forum-links";
import {
  feedInfiniteQueryOptions,
  forumsQueryOptions,
  forumStatsQueryOptions,
} from "./forum-queries";
import { ForumTree } from "./forum-tree";
import { ForumShell } from "./forum-ui";
import { canStartTopic } from "./topic-destinations";
import {
  FeedSortNav,
  MarkAllReadButton,
  TopicFeed,
  useTopicFeed,
} from "./topic-feed";

const loadForums = async (
  queryClient: QueryClient,
  locale: string,
  search: ForumSearch,
) => {
  const [forums, stats] = await Promise.all([
    queryClient.query(forumsQueryOptions(locale)),
    queryClient.query(forumStatsQueryOptions()),
    queryClient.infiniteQuery(feedInfiniteQueryOptions(search)),
    // Never throws: without a layout the page renders without its zones.
    loadPageWidgets(queryClient, forumHomePage),
  ]);

  return { forums, search, stats: stats.map(forumTreeStats) };
};

type ForumsPageData = Awaited<ReturnType<typeof loadForums>>;

export const route = defineRoute<ForumsPageData, ForumSearch>({
  load: async ({ context, search }) =>
    await loadForums(context.queryClient, context.locale, search),

  head: ({ t }) => ({
    description: t("@vitnode/forum.forums.desc"),
    title: t("@vitnode/forum.forums.title"),
  }),
});

const narrowScreen = () => window.matchMedia("(width < 64rem)");
const subscribe = (notify: () => void) => {
  const media = narrowScreen();
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};

const ForumsPage = ({
  loaderData,
}: PluginRoutePageProps<ForumsPageData, ForumSearch>) => {
  const t = useTranslations("@vitnode/forum.forums");
  const { forums, search } = loaderData;
  // Serialize the directory only once. The tree and feed index share its rows.
  const tree = React.useMemo(() => contentContainerTree(forums), [forums]);
  const stats = indexBy(loaderData.stats, item => item.forumId);
  const forumsById = indexBy(forums, item => item.id);
  const canCreate = forums.some(canStartTopic);
  const feed = useTopicFeed(search);
  const router = useRouter();
  // Keep the mobile view on Back without changing the feed query or its cache key.
  const browse = useLocation({
    select: location =>
      new URLSearchParams(location.searchStr).get("browse") === "1",
  });
  const narrow = React.useSyncExternalStore(
    subscribe,
    () => narrowScreen().matches,
    () => false,
  );
  const changeMode = (value: unknown) => {
    const href = feedHref(search);
    const suffix = href.includes("?") ? "&browse=1" : "?browse=1";
    void router.navigate({
      href: value === "forums" ? href + suffix : href,
      replace: true,
      resetScroll: false,
    });
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  if (tree.length === 0) {
    return (
      <ForumShell description={t("desc")} title={t("title")}>
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ChatsIcon aria-hidden="true" weight="duotone" />
            </EmptyMedia>
            <EmptyTitle render={<h2 />}>{t("empty.title")}</EmptyTitle>
            <EmptyDescription>{t("empty.desc")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <HrefLink
              className={buttonVariants({ variant: "outline" })}
              href="/"
            >
              <ArrowLeftIcon aria-hidden="true" />
              {t("empty.home")}
            </HrefLink>
          </EmptyContent>
        </Empty>
      </ForumShell>
    );
  }

  // The title and the one "new topic" button head the feed column, so the
  // button ends where the feed does and the sidebar starts level with them.
  // Moderators arrange widgets in three zones: under the title, and above
  // and below the forum list.
  return (
    <PageWidgets page={forumHomePage}>
      <div className="container mx-auto grid max-w-7xl grid-cols-1 items-start gap-3 px-4 py-4 sm:gap-4 sm:py-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-5">
        <div className="contents min-w-0 flex-col gap-4 lg:flex">
          <header className="flex flex-wrap items-center justify-between gap-4 max-sm:min-h-11">
            <h1 className="text-foreground text-xl font-semibold tracking-tight text-balance">
              {t("title")}
            </h1>
            <div className="flex items-center gap-2">
              <MarkAllReadButton reads={feed.reads} />
              {canCreate ? (
                <HrefLink className={buttonVariants()} href={topicNewHref()}>
                  <NotePencilIcon aria-hidden="true" weight="duotone" />
                  {t("new_topic")}
                </HrefLink>
              ) : null}
            </div>
          </header>

          <PageWidgetsZone id={FORUM_HOME_ZONE_IDS.header} />

          <Tabs
            className="bg-background text-foreground sticky top-14 z-10 -my-1 py-1 sm:top-16 lg:hidden"
            onValueChange={changeMode}
            value={browse ? "forums" : "topics"}
          >
            <TabsList
              aria-label={t("title")}
              className="w-full *:touch-manipulation *:select-none"
            >
              <TabsTrigger value="topics">
                <ChatsIcon aria-hidden="true" weight="duotone" />
                {t("topics")}
              </TabsTrigger>
              <TabsTrigger value="forums">
                <TreeStructureIcon aria-hidden="true" weight="duotone" />
                {t("tree")}
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <section
            aria-labelledby="forum-feed"
            className={cn(
              "@container/filters min-w-0 flex-col gap-1.5 max-sm:-mt-1.5 sm:gap-4",
              browse ? "hidden lg:flex" : "flex",
            )}
          >
            <h2 className="sr-only" id="forum-feed">
              {t("feed.title")}
            </h2>
            <FeedSortNav
              hrefFor={feedHref}
              search={search}
              solutions={feed.solutions}
            />
            {/* A hidden virtual list must not adjust the directory's scroll position. */}
            <React.Activity mode={narrow && browse ? "hidden" : "visible"}>
              <TopicFeed
                canCreate={canCreate}
                forums={forumsById}
                hrefFor={feedHref}
                request={search}
                state={feed}
              />
            </React.Activity>
          </section>
        </div>

        <aside
          className={cn(
            "min-w-0 flex-col gap-4",
            browse ? "flex" : "hidden lg:flex",
          )}
        >
          <PageWidgetsZone
            className="hidden flex-col gap-4 lg:flex"
            id={FORUM_HOME_ZONE_IDS.sidebarTop}
          />
          <section
            aria-labelledby="forum-tree"
            className="bg-card flex flex-col gap-2 rounded-xl border p-2 shadow-xs"
          >
            <h2
              className="text-foreground px-2 pt-2 text-sm font-semibold"
              id="forum-tree"
            >
              {t("tree")}
            </h2>
            <ForumTree labelledBy="forum-tree" nodes={tree} stats={stats} />
          </section>
          <PageWidgetsZone
            className="hidden flex-col gap-4 lg:flex"
            id={FORUM_HOME_ZONE_IDS.sidebarBottom}
          />
        </aside>
      </div>
    </PageWidgets>
  );
};

export default ForumsPage;
