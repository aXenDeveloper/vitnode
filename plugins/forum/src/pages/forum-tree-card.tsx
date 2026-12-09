import { Avatar } from "@vitnode/core/components/avatar";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import { UserFormat } from "@vitnode/core/components/user-format";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { ClockIcon, LockIcon, PenSquareIcon } from "lucide-react";
import { useFormatter, useTranslations } from "use-intl";

import type { ForumTreeNode } from "./forum-cover";
import type { ForumStats } from "./forum-data";

import { useCardOpen } from "./feed-card-open";
import { forumBranchSummary, ForumCover, ForumIconTile } from "./forum-cover";
import {
  commentPermalink,
  forumHref,
  topicHref,
  topicNewHref,
} from "./forum-links";
import { forumScope, morphForum } from "./forum-transitions";
import { ForumIcon, TimeAgo } from "./forum-ui";

type Stats = ReadonlyMap<number, ForumStats>;

type LastPost = NonNullable<ForumStats["lastPost"]>;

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
          className="text-foreground focus-visible:ring-ring truncate rounded-sm font-semibold underline-offset-4 group-hover/post:underline focus-visible:ring-2 focus-visible:outline-none"
          href={href}
          title={post.topic.title}
        >
          {post.topic.title}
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
                <span className="font-medium">{t("deleted_user")}</span>
              ),
          })}
        </span>
        {post.publishedAt ? (
          <span className="text-muted-foreground flex items-center gap-1.5">
            <ClockIcon aria-hidden="true" className="size-3.5" />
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
 * subforums and New topic.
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
  const summary = forumBranchSummary(node, stats);
  const number = (chunks: React.ReactNode) => (
    <span className="text-foreground font-medium">{chunks}</span>
  );

  return (
    <div
      className="animate-in fade-in flex flex-col duration-150 motion-reduce:animate-none"
      {...forumScope(node.id, "hover")}
    >
      <ForumCover
        className="h-24"
        color={color}
        media={summary.cover}
        morph={{ "data-forum-part": "cover" }}
      />
      <div className="relative -mt-8 flex flex-col gap-3 px-4 pb-4">
        <ForumIconTile
          className="bg-popover size-16"
          forum={node}
          morph={{ "data-forum-part": "icon" }}
        />
        <div className="flex flex-col gap-1">
          <HrefLink
            className="text-foreground focus-visible:ring-ring min-w-0 truncate rounded-sm text-lg font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
            data-forum-part="name"
            href={forumHref(node.slug)}
            onClick={event => {
              morphForum(event, node.id, { scope: "hover" });
            }}
          >
            {node.name}
          </HrefLink>
          {node.metadata.description ? (
            <p className="text-muted-foreground line-clamp-2 text-sm leading-relaxed text-pretty">
              {node.metadata.description}
            </p>
          ) : null}
        </div>

        {node.access.canRead ? (
          <>
            <div className="text-muted-foreground flex flex-wrap gap-1.5 text-xs tabular-nums">
              <span className="bg-muted rounded-full px-2.5 py-1">
                {t.rich("card.topics", { count: summary.topics, n: number })}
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
                  {t("no_topics_yet")}
                </p>
              )}
            </div>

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
                        href={forumHref(child.slug)}
                      >
                        <ForumIcon
                          className="size-6 rounded-md"
                          color={child.metadata.color}
                          icon={child.metadata.icon}
                        />
                        <span className="text-foreground min-w-0 flex-1 truncate font-medium">
                          {child.name}
                        </span>
                        {child.access.canRead ? (
                          <span className="text-muted-foreground text-xs tabular-nums">
                            <span className="sr-only">
                              {t("stats.topics")}:{" "}
                            </span>
                            {format.number(
                              stats.get(child.id)?.topicCount ?? 0,
                            )}
                          </span>
                        ) : (
                          <LockIcon
                            aria-label={t("members_only")}
                            className="text-muted-foreground size-3.5"
                            role="img"
                          />
                        )}
                      </HrefLink>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <HrefLink
              className={buttonVariants({ className: "w-full", size: "sm" })}
              href={topicNewHref(node.id)}
            >
              <PenSquareIcon aria-hidden="true" />
              {t("new_topic")}
            </HrefLink>
          </>
        ) : (
          <span className="text-muted-foreground flex items-center gap-1.5 text-sm">
            <LockIcon aria-hidden="true" className="size-3.5" />
            {t("access_required")}
          </span>
        )}
      </div>
    </div>
  );
};
