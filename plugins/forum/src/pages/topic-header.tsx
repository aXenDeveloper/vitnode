import type { ContentPermissions } from "@vitnode/core/tanstack/content";

import { ContentTagLinks } from "@vitnode/core/components/tags/tag-links";
import { sharedPagePart } from "@vitnode/core/tanstack/view-transitions";
import { ContentBookmarkButton } from "@vitnode/core/tanstack/bookmarks";
import { useTranslations } from "use-intl";

import { topicRef } from "@/content/refs";

import type { Forum, ForumStats } from "./forum-data";
import type { TopicPageData } from "./topic-data";

import { ForumCover, ForumIconTile } from "./forum-cover";
import { FORUM_HREF, forumHref } from "./forum-links";
import {
  BackLink,
  PersonAvatar,
  PersonName,
  PersonRole,
  TimeAgo,
} from "./forum-ui";
import { TopicActionsMenu } from "./topic-actions-menu";
import { TopicFollowButton } from "./topic-follow-button";
import { TopicLabels } from "./topic-labels";
import { TopicSolutionBadge } from "./topic-solution";

/** Links the post's `<article>` to the page's heading. */
export const TOPIC_TITLE_ID = "topic-title";

/** Updated more than a minute after it was published: an edit, not the save. */
const EDITED_AFTER_MS = 60_000;

/** The back link and title stay outside the post, even when its author is ignored. */
export const TopicHeader = ({
  forum,
  banner,
  title,
  topic,
}: {
  banner?: {
    color: string;
    media: ForumStats["cover"];
    metadata: Forum["metadata"];
  };
  forum?: { name: string; slug: string };
  title: string;
  topic: Extract<TopicPageData, { accessRequired: false }>["topic"];
}) => {
  const tForums = useTranslations("@vitnode/forum.forums");
  const tNew = useTranslations("@vitnode/forum.topics.new");

  const closed = topic.closedAt !== null;
  return (
    <header className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-col items-start gap-3">
        <div className="flex w-full flex-col">
          {banner ? (
            <ForumCover
              className="h-24 rounded-lg lg:hidden"
              color={banner.color}
              media={banner.media}
            />
          ) : null}
          <div className="flex items-center gap-2">
            {banner ? (
              <ForumIconTile
                className="bg-background relative ms-3 -mt-7 size-14 lg:hidden"
                forum={{ metadata: banner.metadata }}
              />
            ) : null}
            <BackLink href={forum ? forumHref(forum.slug) : FORUM_HREF}>
              {forum ? tForums("back", { name: forum.name }) : tNew("back")}
            </BackLink>
          </div>
        </div>
        {/* No gap: the pill's folding part brings its own space above. */}
        <div className="flex w-full flex-col">
          <div className="flex items-start gap-3">
            <TopicLabels closed={closed} topicId={topic.id} />
            <h1
              className="text-foreground min-w-0 text-2xl leading-tight font-semibold tracking-tight text-balance wrap-anywhere sm:text-3xl"
              id={TOPIC_TITLE_ID}
              {...sharedPagePart("title")}
            >
              {title}
            </h1>
          </div>
          <TopicSolutionBadge topicId={topic.id} />
        </div>
      </div>
      <ContentTagLinks size="md" tags={topic.tags} />
    </header>
  );
};

/** The post author, publication date and actions share the card header. */
export const TopicByline = ({
  hidden,
  permissions,
  forum,
  topic,
}: Pick<React.ComponentProps<typeof TopicHeader>, "topic" | "forum"> & {
  hidden: boolean;
  permissions?: ContentPermissions;
}) => {
  const t = useTranslations("@vitnode/forum.topics.detail");
  const closed = topic.closedAt !== null;
  const posted = topic.publishedAt ?? topic.createdAt;
  const edited =
    new Date(topic.updatedAt).getTime() - new Date(posted).getTime() >
    EDITED_AFTER_MS;
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="flex min-w-0 items-center gap-3 text-sm leading-relaxed">
        <span
          className="flex shrink-0 rounded-full"
          {...sharedPagePart("avatar")}
        >
          <PersonAvatar person={topic.author} size={40} />
        </span>
        <div className="flex min-w-0 flex-col">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2">
            {/* A flex row, so a long name truncates instead of overflowing. */}
            <span className="flex min-w-0 font-medium">
              <PersonName
                attribution={topic.authorAttribution}
                person={topic.author}
              />
            </span>
            <PersonRole person={topic.author} />
          </div>
          <span className="text-muted-foreground tabular-nums">
            <TimeAgo date={posted} />
            {edited ? ` · ${t("edited")}` : null}
          </span>
        </div>
      </div>
      <nav
        aria-label={t("actions")}
        className="-me-1 flex shrink-0 items-center gap-1"
      >
        {/* Below `lg` the rail is in a drawer: Follow and Save stay at hand
          here. The full Follow control with its delivery panel is in the
          drawer. */}
        <TopicFollowButton
          className="lg:hidden"
          iconOnly
          topicId={topic.id}
        />
        <ContentBookmarkButton
          className="lg:hidden"
          contentTypeId={topicRef.id}
          itemId={topic.id}
        />
        <TopicActionsMenu
          author={topic.author}
          authorAttribution={topic.authorAttribution}
          closed={closed}
          forumId={topic.forum}
          forumSlug={forum?.slug}
          hidden={hidden}
          permissions={permissions}
          title={topic.title}
          topicId={topic.id}
        />
      </nav>
    </div>
  );
};
