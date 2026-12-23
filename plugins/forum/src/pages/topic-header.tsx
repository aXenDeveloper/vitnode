import type { ContentPermissions } from "@vitnode/core/tanstack/content";

import { ArrowLeftIcon } from "@phosphor-icons/react/ssr";
import { ContentTagLinks } from "@vitnode/core/components/tags/tag-links";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { sharedPagePart } from "@vitnode/core/tanstack/view-transitions";
import { useTranslations } from "use-intl";

import type { TopicPageData } from "./topic-data";
import type { TopicRailProps } from "./topic-rail";

import { FORUM_HREF, forumHref } from "./forum-links";
import { PersonAvatar, PersonName, TimeAgo } from "./forum-ui";
import { TopicActionsMenu } from "./topic-actions-menu";
import { TopicLabels } from "./topic-labels";
import { TopicDetails } from "./topic-rail";
import { TopicSolutionBadge } from "./topic-solution";

/** Links the post's `<article>` to the page's heading. */
export const TOPIC_TITLE_ID = "topic-title";

/** Updated more than a minute after it was published: an edit, not the save. */
const EDITED_AFTER_MS = 60_000;

/**
 * The topic's header: the title with its pinned and closed icons, the
 * **Answered by …** pill once it has an answer, the author's row with More
 * actions, and below `lg` the rail's Details block.
 * Share and Follow live in the rail; below `lg` Share sits beside Details and
 * Follow is in its drawer.
 */
export const TopicHeader = ({
  hidden,
  permissions,
  railProps,
  title,
  topic,
}: {
  /** Hidden from readers, so More actions offers Unhide. */
  hidden: boolean;
  permissions?: ContentPermissions;
  railProps: TopicRailProps;
  /** The title as shown: its automatic translation while one is on screen. */
  title: string;
  topic: Extract<TopicPageData, { accessRequired: false }>["topic"];
}) => {
  const t = useTranslations("@vitnode/forum.topics.detail");
  const tForums = useTranslations("@vitnode/forum.forums");
  const tNew = useTranslations("@vitnode/forum.topics.new");
  const forum = railProps.trail.at(-1);
  const closed = topic.closedAt !== null;
  const posted = topic.publishedAt ?? topic.createdAt;
  const edited =
    new Date(topic.updatedAt).getTime() - new Date(posted).getTime() >
    EDITED_AFTER_MS;

  return (
    <header className="flex flex-col gap-4 border-b pb-6">
      <div className="flex flex-col items-start gap-1.5">
        {/* Back to the topic's forum, like the new and edit topic pages. */}
        <HrefLink
          className="text-muted-foreground hover:text-foreground flex items-center gap-1.5 text-sm underline-offset-4 transition-colors duration-150 hover:underline"
          data-page-transition="back"
          href={forum ? forumHref(forum.slug) : FORUM_HREF}
        >
          <ArrowLeftIcon aria-hidden="true" className="size-4" />
          {forum ? tForums("back", { name: forum.name }) : tNew("back")}
        </HrefLink>
        {/* No gap: the pill's folding part brings its own space above. */}
        <div className="flex w-full flex-col">
          <div className="flex items-start gap-3">
            <TopicLabels closed={closed} topicId={topic.id} />
            <h1
              className="text-foreground min-w-0 text-2xl leading-tight font-semibold tracking-tight text-balance sm:text-3xl md:text-4xl"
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
      {/* The title keeps the full width; the actions sit on the author's row. */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3 text-sm leading-relaxed">
          <span
            className="flex shrink-0 rounded-full"
            {...sharedPagePart("avatar")}
          >
            <PersonAvatar person={topic.author} size={40} />
          </span>
          <div className="flex min-w-0 flex-col">
            {/* A flex row, so a long name truncates instead of overflowing. */}
            <span className="flex min-w-0 font-medium">
              <PersonName
                attribution={topic.authorAttribution}
                person={topic.author}
              />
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
          <TopicActionsMenu
            author={topic.author}
            authorAttribution={topic.authorAttribution}
            closed={closed}
            forumId={topic.forum}
            forumSlug={railProps.trail.at(-1)?.slug}
            hidden={hidden}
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
