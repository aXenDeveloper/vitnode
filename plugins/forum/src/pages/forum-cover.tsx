import type { RichTextMedia } from "@vitnode/api/content/rich-text";
import type { ContentContainerTreeNode } from "@vitnode/core/content";

import { parseContentContainerColor } from "@vitnode/api/content/containers/color";
import { cn } from "cn";

import type { Forum, ForumStats } from "./forum-data";
import type { ForumMorphProps } from "./forum-ui";

import { ForumIcon } from "./forum-ui";

export type ForumTreeNode = ContentContainerTreeNode<Forum>;

type Stats = ReadonlyMap<number, ForumStats>;

/** The forum's color, or the primary color when it has none. */
export const forumColor = (forum: Pick<Forum, "metadata">): string =>
  parseContentContainerColor(forum.metadata.color) ?? "var(--primary)";

/** The forum and every subforum under it that the viewer may read. */
const readableBranch = (node: ForumTreeNode): ForumTreeNode[] =>
  node.access.canRead
    ? [node, ...node.children.flatMap(child => readableBranch(child))]
    : [];

const time = (value: null | string | undefined): number =>
  value ? new Date(value).getTime() : 0;

/**
 * A forum's counts, cover and last post: a parent counts its subforums, and
 * its last post and cover are the newest of the whole branch.
 */
export const forumBranchSummary = (node: ForumTreeNode, stats: Stats) => {
  const branch = readableBranch(node).flatMap(forum => {
    const item = stats.get(forum.id);

    return item ? [item] : [];
  });
  const newest = <TValue,>(
    pick: (item: ForumStats) => null | TValue,
    dateOf: (item: ForumStats) => null | string | undefined,
  ): null | TValue =>
    branch
      .filter(item => pick(item) !== null)
      .toSorted((a, b) => time(dateOf(b)) - time(dateOf(a)))
      .map(pick)[0] ?? null;

  return {
    comments: branch.reduce((sum, item) => sum + item.commentCount, 0),
    cover: newest(
      item => item.cover,
      item => item.latestTopic?.publishedAt,
    ),
    lastPost: newest(
      item => item.lastPost,
      item => item.lastPost?.publishedAt,
    ),
    topics: branch.reduce((sum, item) => sum + item.topicCount, 0),
  };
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
  morph,
}: {
  /** Its height, at least. */
  className?: string;
  color: string;
  media: null | RichTextMedia;
  /** Makes the cover a part of the forum morph. */
  morph?: ForumMorphProps;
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
      data-forum-part={morph?.["data-forum-part"]}
      style={{
        ...morph?.style,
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
  morph,
}: {
  /** Size and background; the background must match the surface below. */
  className: string;
  forum: Pick<Forum, "metadata">;
  /** The size of the icon or emoji inside, as child selectors. */
  glyphClassName?: string;
  /**
   * Makes the tile a part of the forum morph. The whole tile moves, not only
   * the icon: the icon's tint is translucent, and the tile's solid background
   * - drawn over the cover, itself a moving part - has to move with it.
   */
  morph?: ForumMorphProps;
}) => (
  <span
    className={cn(
      "flex shrink-0 rounded-2xl p-1 shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_2px_8px_-2px_rgb(0_0_0/0.12)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1)]",
      className,
    )}
    data-forum-part={morph?.["data-forum-part"]}
    style={morph?.style}
  >
    <ForumIcon
      className={cn("size-full rounded-xl", glyphClassName)}
      color={forum.metadata.color}
      icon={forum.metadata.icon}
    />
  </span>
);
