import type { QueryClient } from "@tanstack/react-query";
import type { ContentContainerTreeNode } from "@vitnode/core/content";
import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { useRouter } from "@tanstack/react-router";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import { ButtonGroup } from "@vitnode/core/components/ui/button-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@vitnode/core/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { contentContainerTree } from "@vitnode/core/content";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import {
  loadPageWidgets,
  PageWidgets,
  PageWidgetsZone,
} from "@vitnode/core/tanstack/widgets";
import {
  ChevronDownIcon,
  MessagesSquareIcon,
  PenSquareIcon,
} from "lucide-react";
import { useTranslations } from "use-intl";

import {
  FORUM_HOME_ZONE_IDS,
  forumHomePage,
} from "@/editable-pages/forum-home";

import type { Forum } from "./forum-data";
import type { ForumSearch } from "./forum-links";

import { indexBy } from "./forum-data";
import { feedHref, forumHref, topicNewHref } from "./forum-links";
import {
  feedInfiniteQueryOptions,
  forumsQueryOptions,
  forumStatsQueryOptions,
} from "./forum-queries";
import { forumLinkPart, forumScope, morphForum } from "./forum-transitions";
import { ForumTree } from "./forum-tree";
import { ForumIcon, ForumShell } from "./forum-ui";
import {
  FeedSortNav,
  MarkAllReadButton,
  TopicFeed,
  useTopicFeed,
} from "./topic-feed";
import { MorphStyles } from "./view-morph";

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

  return {
    forums,
    search,
    stats,
    tree: contentContainerTree(forums),
  };
};

type ForumsPageData = Awaited<ReturnType<typeof loadForums>>;

const ForumsBreadcrumb = () => {
  const t = useTranslations("@vitnode/forum.forums");

  return <span>{t("title")}</span>;
};

export const route = defineRoute<ForumsPageData, ForumSearch>({
  load: async ({ context, search }) =>
    await loadForums(context.queryClient, context.locale, search),

  head: ({ t }) => ({
    description: t("@vitnode/forum.forums.desc"),
    title: t("@vitnode/forum.forums.title"),
  }),

  breadcrumb: ForumsBreadcrumb,
});

/**
 * The page's one way to start a topic: New topic, and a chevron that lists
 * the forums to start in (subforums under their parent).
 */
const NewTopicSplit = ({
  tree,
}: {
  tree: ContentContainerTreeNode<Forum>[];
}) => {
  const t = useTranslations("@vitnode/forum.forums");
  const router = useRouter();
  const rows = tree.flatMap(node => [
    { depth: 0, node },
    ...node.children.map(child => ({ depth: 1, node: child })),
  ]);

  return (
    <ButtonGroup>
      <HrefLink className={buttonVariants()} href={topicNewHref()}>
        <PenSquareIcon aria-hidden="true" />
        {t("new_topic")}
      </HrefLink>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button aria-label={t("new_topic_choose")} size="icon">
              <ChevronDownIcon aria-hidden="true" />
            </Button>
          }
        />
        <DropdownMenuContent align="end" className="max-h-96 min-w-60">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t("new_topic_in")}</DropdownMenuLabel>
            {rows.map(({ depth, node }) => (
              <DropdownMenuItem
                className={depth === 1 ? "ps-8" : undefined}
                disabled={!node.access.canRead}
                key={node.id}
                onClick={() => {
                  void router.navigate({ href: topicNewHref(node.id) });
                }}
              >
                <ForumIcon
                  className="size-6 rounded-md"
                  color={node.metadata.color}
                  icon={node.metadata.icon}
                />
                {node.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </ButtonGroup>
  );
};

const ForumsPage = ({
  loaderData,
}: PluginRoutePageProps<ForumsPageData, ForumSearch>) => {
  const t = useTranslations("@vitnode/forum.forums");
  const { forums, search, tree } = loaderData;
  const stats = indexBy(loaderData.stats, item => item.forumId);
  const forumsById = indexBy(forums, item => item.id);
  const feed = useTopicFeed(search);

  if (tree.length === 0) {
    return (
      <ForumShell description={t("desc")} title={t("title")}>
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <MessagesSquareIcon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle render={<h2 />}>{t("empty.title")}</EmptyTitle>
            <EmptyDescription>{t("empty.desc")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <HrefLink
              className={buttonVariants({ variant: "outline" })}
              href="/"
            >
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
      <MorphStyles />
      <div className="container mx-auto grid max-w-6xl gap-6 px-4 py-8 md:py-12 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="flex min-w-0 flex-col gap-6 md:gap-8">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <h1 className="text-foreground text-3xl font-semibold tracking-tight text-balance">
              {t("title")}
            </h1>
            <NewTopicSplit tree={tree} />
          </header>

          <PageWidgetsZone id={FORUM_HOME_ZONE_IDS.header} />

          <section
            aria-labelledby="forum-feed"
            className="flex min-w-0 flex-col gap-4"
          >
            <h2 className="sr-only" id="forum-feed">
              {t("feed.title")}
            </h2>

            <nav
              aria-label={t("tree")}
              className="flex gap-2 overflow-x-auto lg:hidden"
            >
              {tree.map(node => (
                <HrefLink
                  className={buttonVariants({
                    className: "shrink-0",
                    size: "sm",
                    variant: "outline",
                  })}
                  href={forumHref(node.slug)}
                  key={node.id}
                  onClick={event => {
                    morphForum(event, node.id, { scope: "pill" });
                  }}
                  {...forumScope(node.id, "pill")}
                >
                  <ForumIcon
                    className="size-5"
                    color={node.metadata.color}
                    icon={node.metadata.icon}
                    morph={forumLinkPart(
                      { forumId: node.id, scope: "pill" },
                      "icon",
                    )}
                  />
                  <span
                    {...forumLinkPart(
                      { forumId: node.id, scope: "pill" },
                      "name",
                    )}
                  >
                    {node.name}
                  </span>
                </HrefLink>
              ))}
            </nav>

            <div className="flex flex-wrap items-start justify-between gap-3">
              <FeedSortNav hrefFor={feedHref} search={search} />
              <MarkAllReadButton reads={feed.reads} />
            </div>
            <TopicFeed forums={forumsById} request={search} state={feed} />
          </section>
        </div>

        <aside className="hidden flex-col gap-4 lg:flex">
          <PageWidgetsZone
            className="flex flex-col gap-4"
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
            className="flex flex-col gap-4"
            id={FORUM_HOME_ZONE_IDS.sidebarBottom}
          />
        </aside>
      </div>
    </PageWidgets>
  );
};

export default ForumsPage;
