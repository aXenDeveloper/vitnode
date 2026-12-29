import type { RichTextMedia } from "@vitnode/api/content/rich-text";
import type { ContentContainerTreeNode } from "@vitnode/core/content";

import { ChatsIcon, ChatTextIcon } from "@phosphor-icons/react/ssr";
import { parseContentContainerColor } from "@vitnode/api/content/containers/color";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { Forum, ForumTreeStats } from "./forum-data";

import { ForumIcon } from "./forum-ui";

export type ForumTreeNode = ContentContainerTreeNode<Forum>;

type Stats = ReadonlyMap<number, ForumTreeStats>;

/** The forum's color, or the primary color when it has none. */
export const forumColor = (forum: Pick<Forum, "metadata">): string =>
  parseContentContainerColor(forum.metadata.color) ?? "var(--primary)";

const time = (value: null | string | undefined) =>
  value ? Date.parse(value) : 0;

interface ForumBranch extends Pick<Forum, "access" | "id"> {
  children?: readonly ForumBranch[];
}

/** Sum readable branches and keep the first cover and post on equal dates. */
export const forumBranchSummary = (node: ForumBranch, stats: Stats) => {
  let topics = 0;
  let comments = 0;
  let cover: ForumTreeStats["cover"] = null;
  let coverTime = -Infinity;
  let lastPost: ForumTreeStats["lastPost"] = null;
  let lastPostTime = -Infinity;
  const stack = [node];
  while (stack.length) {
    const current = stack.pop();
    if (!current?.access.canRead) continue;
    const { children } = current;
    if (children) {
      for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
    }
    const item = stats.get(current.id);
    if (!item) continue;
    comments += item.commentCount;
    topics += item.topicCount;
    if (item.cover) {
      const published = time(item.latestTopic?.publishedAt);
      if (!cover || published > coverTime) {
        cover = item.cover;
        coverTime = published;
      }
    }
    if (item.lastPost) {
      const published = time(item.lastPost.publishedAt);
      if (!lastPost || published > lastPostTime) {
        lastPost = item.lastPost;
        lastPostTime = published;
      }
    }
  }

  return { comments, cover, lastPost, topics };
};

/**
 * A decorative cover: the picture (or a video's thumbnail) fading out at the
 * bottom, over the forum's color as a gradient - the whole cover when there
 * is no picture.
 */
export const ForumCover = ({
  className,
  color,
  media,
}: {
  /** Its height, at least. */
  className?: string;
  color: string;
  media: null | RichTextMedia;
}) => {
  const src = media
    ? media.kind === "image"
      ? media.src
      : media.thumbnail
    : null;

  return (
    <div
      aria-hidden="true"
      className={cn("overflow-hidden select-none", className)}
      style={{
        background: `linear-gradient(135deg, color-mix(in oklch, ${color} 45%, transparent), color-mix(in oklch, ${color} 12%, transparent))`,
      }}
    >
      {src ? (
        <img
          alt=""
          className="size-full object-cover"
          decoding="async"
          src={src}
          style={{
            maskImage: "linear-gradient(to bottom, black 40%, transparent)",
          }}
        />
      ) : null}
    </div>
  );
};

/**
 * The forum's icon on a solid tile, to sit over a cover: the forum's tint is
 * translucent, so without the tile the cover would show through. 16px outer
 * radius - 4px padding = the icon's 12px.
 */
export const ForumIconTile = ({
  className,
  forum,
  glyphClassName = "*:size-7 *:text-3xl",
  ...props
}: Omit<React.ComponentProps<"span">, "children"> & {
  /** Size and background; the background must match the surface below. */
  className: string;
  forum: Pick<Forum, "metadata">;
  /** The size of the icon or emoji inside, as child selectors. */
  glyphClassName?: string;
}) => (
  <span
    className={cn(
      "flex shrink-0 rounded-2xl p-1 shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_2px_8px_-2px_rgb(0_0_0/0.12)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1)]",
      className,
    )}
    {...props}
  >
    <ForumIcon
      className={cn("size-full rounded-xl", glyphClassName)}
      color={forum.metadata.color}
      icon={forum.metadata.icon}
    />
  </span>
);

/** Localized forum totals, shared by the forum header and the topic sidebar. */
export const ForumCounts = ({
  comments,
  topics,
}: {
  comments: number;
  topics: number;
}) => {
  const t = useTranslations("@vitnode/forum.forums");
  const number = (chunks: React.ReactNode) => (
    <span className="text-foreground font-medium">{chunks}</span>
  );
  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-sm tabular-nums">
      <span className="inline-flex items-center gap-1">
        <ChatsIcon aria-hidden="true" className="size-4" weight="duotone" />
        <span>{t.rich("card.topics", { count: topics, n: number })}</span>
      </span>
      <span className="inline-flex items-center gap-1">
        <ChatTextIcon aria-hidden="true" className="size-4" weight="duotone" />
        <span>{t.rich("card.comments", { count: comments, n: number })}</span>
      </span>
    </div>
  );
};
