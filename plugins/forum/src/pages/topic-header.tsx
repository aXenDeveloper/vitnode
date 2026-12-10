import { SharePopover } from "@vitnode/core/components/share-popover";
import { Button } from "@vitnode/core/components/ui/button";
import { Share2Icon } from "lucide-react";
import { useTranslations } from "use-intl";

import type { TopicPageData } from "./topic-data";
import type { TopicRailProps } from "./topic-rail";

import { topicHref } from "./forum-links";
import { PersonAvatar, PersonName, TimeAgo } from "./forum-ui";
import { TopicActionsMenu } from "./topic-actions-menu";
import { TopicFollowButton } from "./topic-follow-button";
import { TopicLabels } from "./topic-labels";
import { TopicDetails } from "./topic-rail";
import {
  topicAvatarTransition,
  topicTitleTransition,
} from "./topic-transitions";

/** Links the post's `<article>` to the page's heading. */
export const TOPIC_TITLE_ID = "topic-title";

/** Updated more than a minute after it was published: an edit, not the save. */
const EDITED_AFTER_MS = 60_000;

/**
 * The topic's header: its labels, the full-width title, the author's row with
 * Share, Follow and More actions, and below `lg` the rail's Details block.
 */
export const TopicHeader = ({
  railProps,
  topic,
}: {
  railProps: TopicRailProps;
  topic: Extract<TopicPageData, { accessRequired: false }>["topic"];
}) => {
  const t = useTranslations("@vitnode/forum.topics.detail");
  const tShare = useTranslations("core.global.share");
  const closed = topic.closedAt !== null;
  const posted = topic.publishedAt ?? topic.createdAt;
  const edited =
    new Date(topic.updatedAt).getTime() - new Date(posted).getTime() >
    EDITED_AFTER_MS;

  return (
    <header className="flex flex-col gap-4 border-b pb-6">
      <TopicLabels closed={closed} topicId={topic.id} />
      <h1
        className="text-foreground text-2xl leading-tight font-semibold tracking-tight text-balance sm:text-3xl md:text-4xl"
        data-topic-morph="title"
        id={TOPIC_TITLE_ID}
        style={topicTitleTransition(topic.id)}
      >
        {topic.title}
      </h1>
      {/* The title keeps the full width; the actions sit on the author's row. */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3 text-sm leading-relaxed">
          <span
            className="flex shrink-0 rounded-full"
            data-topic-morph="avatar"
            style={topicAvatarTransition(topic.id)}
          >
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
          <SharePopover
            align="end"
            title={topic.title}
            url={topicHref(topic.slug)}
          >
            {/* The bell's size on phones, leaving the author's row the room. */}
            <Button className="max-sm:size-9 max-sm:px-0" variant="ghost">
              <Share2Icon aria-hidden="true" />
              <span className="max-sm:sr-only">{tShare("title")}</span>
            </Button>
          </SharePopover>
          {/* From `lg` up the rail has the full Follow control. */}
          <TopicFollowButton
            className="lg:hidden"
            iconOnly
            topicId={topic.id}
          />
          <TopicActionsMenu
            author={topic.author}
            closed={closed}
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
