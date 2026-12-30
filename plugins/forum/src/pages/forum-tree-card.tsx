import { ClockIcon, LockIcon, NotePencilIcon } from "@phosphor-icons/react/ssr";
import { AuthorAttribution } from "@vitnode/core/components/author-attribution";
import { Avatar } from "@vitnode/core/components/avatar";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import { UserFormat } from "@vitnode/core/components/user-format";
import { useAutoTranslation } from "@vitnode/core/tanstack/auto-translate";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { sharedItemPart } from "@vitnode/core/tanstack/view-transitions";
import { useFormatter, useLocale, useTranslations } from "use-intl";

import { topicRef } from "@/content/refs";

import type { ForumTreeNode } from "./forum-cover";
import type { ForumTreeStats } from "./forum-data";

import { useCardOpen } from "./feed-card-open";
import { forumBranchSummary, ForumCover, ForumIconTile } from "./forum-cover";
import {
  commentPermalink,
  forumHref,
  topicHref,
  topicNewHref,
} from "./forum-links";
import { forumRedirect } from "./forum-redirect";
import { ForumIcon, TimeAgo } from "./forum-ui";
import { canStartTopic } from "./topic-destinations";

/** `null` when the counts could not be loaded. */
type Stats = null | ReadonlyMap<number, ForumTreeStats>;

type LastPost = NonNullable<ForumTreeStats["lastPost"]>;

/**
 * The newest post, opened by a click anywhere on it. The title is the
 * keyboard way in; the author's name keeps its own link.
 */
const LastPostCard = ({ post }: { post: LastPost }) => {
  const t = useTranslations("@vitnode/forum.forums");
  const href = post.commentSlug
    ? commentPermalink(post.commentSlug)
    : topicHref(post.topic.slug);
  const open = useCardOpen(href);
  const { title } = useAutoTranslation({
    contentTypeId: topicRef.id,
    fields: { title: post.topic.title },
    id: post.topic.id,
    readOnly: true,
  }).values;

  return (
    <div
      className="group/post hover:bg-muted/60 flex cursor-pointer items-start gap-3 rounded-xl p-2 transition-colors duration-150 ease-out"
      {...open}
    >
      {post.author ? (
        <Avatar
          alt=""
          className="size-10 shrink-0 rounded-full"
          size={40}
          user={post.author}
        />
      ) : (
        <span
          aria-hidden="true"
          className="bg-muted size-10 shrink-0 rounded-full"
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm leading-relaxed">
        <HrefLink
          className="text-foreground focus-visible:ring-ring w-fit max-w-full truncate rounded-sm font-semibold underline-offset-4 group-hover/post:underline focus-visible:ring-2 focus-visible:outline-none"
          href={href}
          title={title}
          {...sharedItemPart(topicHref(post.topic.slug), "title")}
        >
          {title}
        </HrefLink>
        <span className="text-muted-foreground flex min-w-0 items-center gap-1">
          {t.rich("card.by", {
            name: () =>
              post.author ? (
                <UserFormat
                  className="truncate"
                  format
                  link
                  preview={false}
                  user={post.author}
                />
              ) : (
                <AuthorAttribution attribution={post.authorAttribution} />
              ),
          })}
        </span>
        {post.publishedAt ? (
          <span className="text-muted-foreground flex items-center gap-1.5">
            <ClockIcon
              aria-hidden="true"
              className="size-3.5"
              weight="duotone"
            />
            <TimeAgo date={post.publishedAt} />
          </span>
        ) : null}
      </div>
    </div>
  );
};

/**
 * The hover card of a forum in the sidebar tree: a cover (the newest topic's
 * picture, or the forum's color), the forum, its counts, the last post,
 * subforums and, where the viewer may start one, New topic.
 */
export const ForumTreeCard = ({
  color,
  node,
  stats,
}: {
  /** The forum's color, for the cover when there is no picture. */
  color: string;
  node: ForumTreeNode;
  stats: Stats;
}) => {
  const t = useTranslations("@vitnode/forum.forums");
  const format = useFormatter();
  const locale = useLocale();
  const summary = stats && forumBranchSummary(node, stats);
  const destination = forumRedirect(node, locale);
  if (destination)
    return <ForumLinkCard name={node.name} destination={destination} />;
  const number = (chunks: React.ReactNode) => (
    <span className="text-foreground font-medium">{chunks}</span>
  );

  return (
    <div className="animate-in fade-in flex flex-col duration-150 motion-reduce:animate-none">
      <ForumCover
        className="h-24"
        color={color}
        media={summary?.cover ?? null}
      />
      <div className="relative -mt-8 flex flex-col gap-3 px-4 pb-4">
        <ForumIconTile
          className="bg-popover size-16"
          forum={node}
          {...sharedItemPart(forumHref(node.slug), "avatar")}
        />
        <div className="flex flex-col gap-1">
          <HrefLink
            className="text-foreground focus-visible:ring-ring w-fit max-w-full truncate rounded-sm text-lg font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
            href={forumHref(node.slug)}
            {...sharedItemPart(forumHref(node.slug), "title")}
          >
            {node.name}
          </HrefLink>
          {node.access.canRead && node.metadata.description ? (
            <p className="text-muted-foreground line-clamp-2 text-sm leading-relaxed text-pretty wrap-anywhere">
              {node.metadata.description}
            </p>
          ) : null}
        </div>

        {node.access.canRead ? (
          <>
            {summary ? (
              <>
                <div className="text-muted-foreground flex flex-wrap gap-1.5 text-xs tabular-nums">
                  <span className="bg-muted rounded-full px-2.5 py-1">
                    {t.rich("card.topics", {
                      count: summary.topics,
                      n: number,
                    })}
                  </span>
                  <span className="bg-muted rounded-full px-2.5 py-1">
                    {t.rich("card.comments", {
                      count: summary.comments,
                      n: number,
                    })}
                  </span>
                </div>

                <div className="-mx-2 flex flex-col gap-1">
                  <span className="text-muted-foreground px-2 text-xs font-medium">
                    {t("card.last_post")}
                  </span>
                  {summary.lastPost ? (
                    <LastPostCard post={summary.lastPost} />
                  ) : (
                    <p className="text-muted-foreground px-2 text-sm leading-relaxed">
                      {t(canStartTopic(node) ? "no_topics_yet" : "no_topics")}
                    </p>
                  )}
                </div>
              </>
            ) : null}

            {node.children.length > 0 ? (
              <div className="-mx-1.5 flex flex-col gap-1 border-t pt-2">
                <span className="text-muted-foreground px-1.5 text-xs font-medium">
                  {t("subforums")}
                </span>
                <ul className="flex flex-col">
                  {node.children.map(child => (
                    <li key={child.id}>
                      <HrefLink
                        className="hover:bg-muted/60 focus-visible:ring-ring flex items-center gap-2.5 rounded-lg p-1.5 text-sm transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:outline-none"
                        href={
                          forumRedirect(child, locale) ?? forumHref(child.slug)
                        }
                      >
                        <ForumIcon
                          className="size-6 rounded-md"
                          color={child.metadata.color}
                          icon={child.metadata.icon}
                          {...sharedItemPart(forumHref(child.slug), "avatar")}
                        />
                        <span
                          className="text-foreground me-auto min-w-0 truncate font-medium"
                          {...sharedItemPart(forumHref(child.slug), "title")}
                        >
                          {child.name}
                        </span>
                        {child.access.canRead ? (
                          stats && (
                            <span className="text-muted-foreground text-xs tabular-nums">
                              <span className="sr-only">
                                {t("stats.topics")}:{" "}
                              </span>
                              {format.number(
                                stats.get(child.id)?.topicCount ?? 0,
                              )}
                            </span>
                          )
                        ) : (
                          <LockIcon
                            aria-label={t("members_only")}
                            className="text-muted-foreground size-3.5"
                            role="img"
                            weight="duotone"
                          />
                        )}
                      </HrefLink>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {canStartTopic(node) ? (
              <HrefLink
                className={buttonVariants({ className: "w-full", size: "sm" })}
                href={topicNewHref(node.id)}
              >
                <NotePencilIcon aria-hidden="true" weight="duotone" />
                {t("new_topic")}
              </HrefLink>
            ) : null}
          </>
        ) : (
          <span className="text-muted-foreground flex items-center gap-1.5 text-sm">
            <LockIcon
              aria-hidden="true"
              className="size-3.5"
              weight="duotone"
            />
            {t("access_required")}
          </span>
        )}
      </div>
    </div>
  );
};

const ForumLinkCard = ({
  name,
  destination,
}: {
  name: string;
  destination: string;
}) => {
  const t = useTranslations("@vitnode/forum.forums");
  return (
    <HrefLink
      className="hover:bg-muted flex flex-col gap-1 p-4 wrap-anywhere"
      href={destination}
    >
      <span className="font-semibold">{name}</span>
      <span className="text-primary text-sm">
        {t("redirect", { destination })}
      </span>
    </HrefLink>
  );
};
