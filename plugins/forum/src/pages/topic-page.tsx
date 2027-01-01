import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { ArrowLeftIcon, EyeSlashIcon } from "@phosphor-icons/react/ssr";
import { IgnoredContent } from "@vitnode/core/components/ignored-content";
import { RichTextContent } from "@vitnode/core/components/rich-text";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@vitnode/core/components/ui/alert";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import { Card, CardContent } from "@vitnode/core/components/ui/card";
import {
  AutoTranslateNote,
  AutoTranslateScope,
  useAutoTranslation,
} from "@vitnode/core/tanstack/auto-translate";
import {
  ContentAccessRequired,
  useContentView,
} from "@vitnode/core/tanstack/content";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import { ReactionBar } from "@vitnode/core/tanstack/reactions";
import {
  PageWidgets,
  PageWidgetsZone,
  usePageWidgetsZoneActive,
} from "@vitnode/core/tanstack/widgets";
import { cn } from "cn";
import React, { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { topicRef } from "@/content/refs";
import {
  FORUM_TOPIC_ZONE_IDS,
  forumTopicPage,
} from "@/editable-pages/forum-topic";
import { forumPollSettingsOf } from "@/polls/forum-settings";

import type { TopicSearch } from "./forum-links";
import type { TopicPageData } from "./topic-data";

import { useMarkTopicRead } from "./feed-reads";
import { FoldReveal } from "./fold-reveal";
import { forumColor } from "./forum-cover";
import { FORUM_HREF, topicHref } from "./forum-links";
import { useTopicPermissions } from "./forum-permissions";
import { HiddenTopicPoll } from "./poll/hidden-topic-poll";
import {
  LazyTopicPoll,
  loadPollManage,
  loadTopicPoll,
} from "./poll/lazy-topic-poll";
import { TopicAnswers } from "./topic-answers";
import { TopicComments } from "./topic-comments";
import { loadTopic, topicTarget } from "./topic-data";
import { TopicFollowButton } from "./topic-follow-button";
import { TOPIC_TITLE_ID, TopicHeader, TopicByline } from "./topic-header";
import { TopicJsonLd } from "./topic-json-ld";
import { TopicDetails, TopicRail } from "./topic-rail";
import {
  TopicSolutionClosedNote,
  TopicSolutionSummary,
} from "./topic-solution";

export const route = defineRoute<TopicPageData, TopicSearch>({
  load: async ({ context, params }) =>
    await loadTopic(context.queryClient, {
      locale: context.locale,
      slug: params.slug,
    }),

  // Hydration must find the poll's code loaded, or React replaces the server's
  // poll with its placeholder.
  loadComponents: async ({ loaderData }) => {
    if (loaderData.accessRequired || !loaderData.hasPoll) return;
    await Promise.all([
      loadTopicPoll(),
      loaderData.managesPoll ? loadPollManage() : undefined,
    ]);
  },

  head: ({ loaderData, t }) =>
    !loaderData || loaderData.accessRequired
      ? {
          robots: "noindex, nofollow",
          title: t("@vitnode/forum.forums.access_required"),
        }
      : {
          alternates: {
            [loaderData.locale]: topicHref(loaderData.topic.slug),
          },
          description: loaderData.description,
          openGraph: {
            type: "article",
            ...(loaderData.ogImage ? { image: loaderData.ogImage } : {}),
          },
          title: loaderData.topic.title,
        },
});

/**
 * Follows an in-page link (`#comments`, `#reactions`) smoothly, then moves
 * focus there as a plain jump would, so the next Tab starts from it.
 */
const followAnchor = (event: React.MouseEvent<HTMLAnchorElement>) => {
  const target = document.getElementById(event.currentTarget.hash.slice(1));
  if (!target || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return;
  }
  event.preventDefault();
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  target.scrollIntoView({
    behavior: reduce.matches ? "auto" : "smooth",
    block: "start",
  });
  target.focus({ preventScroll: true });
};

const TopicAccessRequired = () => {
  const t = useTranslations("@vitnode/forum.forums");

  return (
    <div className="container mx-auto flex max-w-3xl px-4 py-8 md:py-12">
      <ContentAccessRequired>
        <HrefLink
          className={buttonVariants({ variant: "outline" })}
          href={FORUM_HREF}
        >
          <ArrowLeftIcon aria-hidden="true" />
          {t("not_found.back")}
        </HrefLink>
      </ContentAccessRequired>
    </div>
  );
};

const TopicPage = (props: PluginRoutePageProps<TopicPageData, TopicSearch>) =>
  props.loaderData.accessRequired ? (
    <TopicAccessRequired />
  ) : (
    // A fresh view for each topic: an unsent comment or vote stays with its own.
    <TopicView
      {...props}
      key={props.loaderData.topic.id}
      loaderData={props.loaderData}
    />
  );

type TopicViewProps = Omit<
  PluginRoutePageProps<TopicPageData, TopicSearch>,
  "loaderData"
> & {
  loaderData: Extract<TopicPageData, { accessRequired: false }>;
};

const TopicView = (props: TopicViewProps) => (
  <AutoTranslateScope initial={props.loaderData.translations}>
    <PageWidgets page={forumTopicPage}>
      <TopicViewInner {...props} />
    </PageWidgets>
  </AutoTranslateScope>
);

const TopicViewInner = ({ loaderData, navigate, search }: TopicViewProps) => {
  const t = useTranslations("@vitnode/forum.topics.detail");
  const { canComment, forumMetadata, topic, trail } = loaderData;
  const closed = topic.closedAt !== null;
  // A closed topic stays open to moderators with `can_comment_closed`, which
  // only the permissions route knows. The loader asks it on the server; on a
  // page shared by every visitor the composer appears once they are known.
  const permissions = useTopicPermissions([topic.id]);
  const topicPermissions = permissions.of(topic.id);
  const created = search.created === true;
  const announcedRef = useRef(false);
  // Counts the view and ranks the topic in search, in one request. A hidden
  // topic is not counted.
  const viewCount = useContentView({
    contentTypeId: topicRef.id,
    id: topic.id,
  });
  useMarkTopicRead(topic.id);
  const { elementRef, ...translation } = useAutoTranslation({
    contentTypeId: topicRef.id,
    fields: { title: topic.title, body: topic.body },
    id: topic.id,
  });

  useEffect(() => {
    if (!created || announcedRef.current) return;
    announcedRef.current = true;

    toast.success(t("created.title"), { description: t("created.desc") });
    void navigate({ resetScroll: false, search: {} });
  }, [created, navigate, t]);

  // A column beside the topic only once a widget is in it: one layout serves
  // every topic, and most never need the room.
  const sidebar = usePageWidgetsZoneActive(FORUM_TOPIC_ZONE_IDS.sidebar);

  const color = forumMetadata ? forumColor({ metadata: forumMetadata }) : null;

  const railProps = {
    color,
    commentCount: loaderData.commentCount,
    follow: <TopicFollowButton topicId={topic.id} />,
    forumMetadata,
    forumStats: loaderData.forumStats,
    onCommentsClick: followAnchor,
    onReactionsClick: followAnchor,
    starter: topic.author,
    topicId: topic.id,
    topicSlug: topic.slug,
    topicTitle: topic.title,
    trail,
    viewCount,
  };

  return (
    <div className="container mx-auto flex flex-col gap-4 px-4 pt-4 pb-6 md:pt-6 md:pb-8">
      <TopicJsonLd data={loaderData} />

      {/* Full width, above the rail too: the first thing on the page. */}
      <PageWidgetsZone
        className="flex flex-col gap-6"
        id={FORUM_TOPIC_ZONE_IDS.header}
      />

      {/* The hidden notice belongs to the header: it opens below it when a
        moderator hides the topic and folds away again on Unhide. */}
      <div className="flex flex-col">
        <TopicHeader
          banner={
            forumMetadata
              ? {
                  color: color ?? "var(--primary)",
                  media: loaderData.forumStats?.cover ?? null,
                  metadata: forumMetadata,
                }
              : undefined
          }
          forum={trail.at(-1)}
          title={translation.values.title}
          topic={topic}
        />
        <FoldReveal className="pt-4" open={loaderData.hidden}>
          <Alert
            icon={<EyeSlashIcon aria-hidden weight="duotone" />}
            variant="warning"
          >
            <AlertTitle>{t("hidden_notice.title")}</AlertTitle>
            <AlertDescription>{t("hidden_notice.desc")}</AlertDescription>
          </Alert>
        </FoldReveal>
      </div>

      {/* Not `items-start`: the aside stretches to the post and comments'
        height, which is the room its sticky rail travels in. */}
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-5">
        <div className="flex min-w-0 flex-col gap-4">
          <Card
            render={
              <article aria-labelledby={TOPIC_TITLE_ID} ref={elementRef} />
            }
          >
            <TopicByline
              hidden={loaderData.hidden}
              permissions={topicPermissions}
              forum={trail.at(-1)}
              topic={topic}
            />
            <CardContent className="flex flex-col text-base">
              {/* An ignored or blocked starter's post folds to one line, its
              reactions with it; the title above stays. */}
              <IgnoredContent
                authorId={topic.author?.id}
                className="rounded-lg border border-dashed px-4"
              >
                <TopicAnswers
                  config={forumMetadata?.topicFields}
                  raw={topic.topicAnswers}
                />
                <RichTextContent
                  className="text-foreground leading-relaxed text-pretty"
                  content={translation.values.body}
                />
                <AutoTranslateNote translation={translation} />

                {loaderData.poll ? (
                  <LazyTopicPoll
                    allowResultsBeforeVote={
                      forumPollSettingsOf(forumMetadata).resultsBeforeVote
                    }
                    initial={loaderData.poll}
                    pending={loaderData.poll}
                    topicId={topic.id}
                  />
                ) : (
                  <HiddenTopicPoll
                    allowResultsBeforeVote={
                      forumPollSettingsOf(forumMetadata).resultsBeforeVote
                    }
                    authorId={topic.author?.id ?? null}
                    topicId={topic.id}
                  />
                )}

                {/* The `#reactions` target of the points; clears the sticky site
                header and takes focus after the jump, like `#comments`. */}
                <footer
                  className="flex scroll-mt-24 flex-wrap items-center gap-3 pt-3 outline-none"
                  id="reactions"
                  tabIndex={-1}
                >
                  <ReactionBar target={topicTarget(topic.id)} />
                </footer>
              </IgnoredContent>

              {/* The answer in short, closing the question; its link leads to
              the answer in its place in the replies. */}
              <TopicSolutionSummary topicId={topic.id} />
            </CardContent>
            <TopicDetails className="px-2 py-1 lg:hidden" {...railProps} />
          </Card>

          <TopicSolutionClosedNote
            closed={closed}
            starterId={topic.author?.id ?? null}
            topicId={topic.id}
          />

          <PageWidgetsZone id={FORUM_TOPIC_ZONE_IDS.afterPost} />

          {/* The `#comments` target, here rather than on the comment section so
            it exists while the comments load. Clears the sticky site header when
            scrolled to, and takes focus after the jump so the next Tab moves
            into the comments. */}
          <div
            className="scroll-mt-24 outline-none"
            id="comments"
            tabIndex={-1}
          >
            <TopicComments
              canComment={canComment}
              canCommentClosed={
                permissions.isPending ? null : topicPermissions.canComment
              }
              closed={closed}
              starterId={topic.author?.id ?? null}
              topicId={topic.id}
              topicSlug={topic.slug}
              topicTitle={topic.title}
            />
          </div>

          <PageWidgetsZone id={FORUM_TOPIC_ZONE_IDS.footer} />
        </div>

        <aside className="flex min-w-0 flex-col gap-4 max-lg:hidden">
          {/* Rides beside the comments while reading. Widgets under it would
            scroll beneath a stuck rail, so it sticks only when there are none. */}
          <div className={cn(!sidebar && "lg:sticky lg:top-24")}>
            <TopicRail {...railProps} />
          </div>
          {sidebar ? (
            <PageWidgetsZone
              className="flex flex-col gap-4"
              id={FORUM_TOPIC_ZONE_IDS.sidebar}
            />
          ) : null}
        </aside>
      </div>
    </div>
  );
};

export default TopicPage;
