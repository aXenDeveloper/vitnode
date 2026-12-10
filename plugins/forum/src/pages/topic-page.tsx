import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { useRouter } from "@tanstack/react-router";
import { RichTextContent } from "@vitnode/core/components/rich-text";
import { buttonVariants } from "@vitnode/core/components/ui/button";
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
import { useEffect, useLayoutEffect, useRef } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { topicContentType } from "@/content/topic";
import {
  FORUM_TOPIC_ZONE_IDS,
  forumTopicPage,
} from "@/editable-pages/forum-topic";

import type { TopicSearch } from "./forum-links";
import type { TopicPageData } from "./topic-data";

import { useMarkTopicRead } from "./feed-reads";
import { forumColor } from "./forum-cover";
import { FORUM_HREF, topicHref } from "./forum-links";
import { useTopicPermissions } from "./forum-permissions";
import { TopicComments } from "./topic-comments";
import { loadTopic, topicTarget } from "./topic-data";
import { TopicFollowButton } from "./topic-follow-button";
import { TOPIC_TITLE_ID, TopicHeader } from "./topic-header";
import { TopicJsonLd } from "./topic-json-ld";
import { TopicRail } from "./topic-rail";
import {
  morphTopicBack,
  nameTopicPicture,
  rememberTopic,
} from "./topic-transitions";
import { MorphStyles } from "./view-morph";

export const route = defineRoute<TopicPageData, TopicSearch>({
  load: async ({ context, params }) =>
    await loadTopic(context.queryClient, {
      locale: context.locale,
      slug: params.slug,
    }),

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
    <TopicView {...props} loaderData={props.loaderData} />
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
  // page shared by every visitor the composer waits in a skeleton instead.
  const permissions = useTopicPermissions([topic.id]);
  const topicPermissions = permissions.of(topic.id);
  const created = search.created === true;
  const announcedRef = useRef(false);
  // Counts the view and ranks the topic in search, in one request. A hidden
  // topic is not counted.
  const viewCount = useContentView({
    contentTypeId: topicContentType.id,
    id: topic.id,
  });
  useMarkTopicRead(topic.id);
  const bodyRef = useRef<HTMLDivElement>(null);
  // Before the page is captured for the morph from its feed card. No deps:
  // a new body (a translation) brings a new picture element.
  useLayoutEffect(() => {
    nameTopicPicture(bodyRef.current, topic.id);
  });
  const { elementRef, ...translation } = useAutoTranslation({
    contentTypeId: topicContentType.id,
    fields: { body: topic.body },
    id: topic.id,
  });

  const router = useRouter();

  useEffect(() => {
    rememberTopic(topic.id);
  }, [topic.id]);

  useEffect(
    () =>
      router.subscribe("onBeforeNavigate", ({ pathChanged, toLocation }) => {
        if (pathChanged) morphTopicBack(toLocation.pathname);
      }),
    [router],
  );

  useEffect(() => {
    // oxlint-disable-next-line react-you-might-not-need-an-effect/no-event-handler -- the event happened on the previous page; landing here is all that is left of it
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
    onCommentsClick: followAnchor,
    onReactionsClick: followAnchor,
    starter: topic.author,
    topicId: topic.id,
    trail,
    viewCount,
  };

  return (
    <div className="container mx-auto flex max-w-7xl flex-col gap-6 px-4 pt-4 pb-6 md:pt-6 md:pb-8">
      <TopicJsonLd data={loaderData} />
      <MorphStyles />

      {/* Full width, above the rail too: the first thing on the page. */}
      <PageWidgetsZone
        className="flex flex-col gap-6"
        id={FORUM_TOPIC_ZONE_IDS.header}
      />

      <TopicHeader railProps={railProps} topic={topic} />

      {/* Not `items-start`: the aside stretches to the post and comments'
        height, which is the room its sticky rail travels in. */}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-10">
        <div className="flex min-w-0 flex-col gap-8">
          <article
            aria-labelledby={TOPIC_TITLE_ID}
            className="flex min-w-0 flex-col gap-6"
            ref={elementRef}
          >
            <div ref={bodyRef}>
              <RichTextContent
                className="text-foreground leading-relaxed text-pretty"
                content={translation.values.body}
              />
            </div>
            <AutoTranslateNote translation={translation} />

            {/* The `#reactions` target of the points; clears the sticky site
              header and takes focus after the jump, like `#comments`. */}
            <footer
              className="border-border flex scroll-mt-24 flex-wrap items-center gap-3 border-t pt-4 outline-none"
              id="reactions"
              tabIndex={-1}
            >
              <ReactionBar target={topicTarget(topic.id)} />
            </footer>
          </article>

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

        <aside className="flex flex-col gap-6 max-lg:hidden">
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
