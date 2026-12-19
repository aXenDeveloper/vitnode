import type { ContentPermissions } from "@vitnode/core/tanstack/content";

import { ContentBookmarkButton } from "@vitnode/core/tanstack/bookmarks";
import { useTranslations } from "use-intl";

import { topicRef } from "@/content/refs";

import type { TopicPageData } from "./topic-data";
import type { TopicRailProps } from "./topic-rail";

import { PersonAvatar, PersonName, TimeAgo } from "./forum-ui";
import { TopicActionsMenu } from "./topic-actions-menu";
import { TopicFollowButton } from "./topic-follow-button";
import { TopicLabels } from "./topic-labels";
import { TopicDetails } from "./topic-rail";

/** Links the post's `<article>` to the page's heading. */
export const TOPIC_TITLE_ID = "topic-title";

/** Updated more than a minute after it was published: an edit, not the save. */
const EDITED_AFTER_MS = 60_000;

/**
 * The topic's header: the title with its pinned and closed icons, the
 * author's row with More actions, and below `lg` the rail's Details block.
 * Share, Follow and Save live in the rail; below `lg` Share sits beside
 * Details, and Follow (as a bell) and Save sit beside More actions.
 */
export const TopicHeader = ({
  permissions,
  railProps,
  title,
  topic,
}: {
  permissions?: ContentPermissions;
  railProps: TopicRailProps;
  /** The title as shown: its automatic translation while one is on screen. */
  title: string;
  topic: Extract<TopicPageData, { accessRequired: false }>["topic"];
}) => {
  const t = useTranslations("@vitnode/forum.topics.detail");
  const closed = topic.closedAt !== null;
  const posted = topic.publishedAt ?? topic.createdAt;
  const edited =
    new Date(topic.updatedAt).getTime() - new Date(posted).getTime() >
    EDITED_AFTER_MS;

  return (
    <header className="flex flex-col gap-4 border-b pb-6">
      <div className="flex items-start gap-3">
        <TopicLabels closed={closed} topicId={topic.id} />
        <h1
          className="text-foreground min-w-0 flex-1 text-2xl leading-tight font-semibold tracking-tight text-balance sm:text-3xl md:text-4xl"
          id={TOPIC_TITLE_ID}
        >
          {title}
        </h1>
      </div>
      {/* The title keeps the full width; the actions sit on the author's row. */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3 text-sm leading-relaxed">
          <span className="flex shrink-0 rounded-full">
            <PersonAvatar person={topic.author} size={40} />
          </span>
          <div className="flex min-w-0 flex-col">
            {/* A flex row, so a long name truncates instead of overflowing. */}
            <span className="flex min-w-0 font-medium">
              <PersonName person={topic.author} />
            </span>
            <span className="text-muted-foreground tabular-nums">
              <TimeAgo date={posted} />
              {edited ? ` · ${t("edited")}` : null}
            </span>
          </div>
        </div>
        <nav
          aria-label={t("actions")}
          className="-me-2 flex shrink-0 items-center gap-1"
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
            closed={closed}
            forumId={topic.forum}
            permissions={permissions}
            title={topic.title}
            topicId={topic.id}
          />
        </nav>
      </div>
      {/* Below `lg` the rail lives in a drawer behind this block. */}
      <TopicDetails className="lg:hidden" {...railProps} />
    </header>
  );
};
