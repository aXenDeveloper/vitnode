import { parseEmojiIcon } from "@vitnode/api/lib/emoji-icon";
import { cn } from "cn";

import { EmojiIcon } from "@/components/ui/emoji-icon";

// Use a static image marker if an older animated upload has no poster.
// <picture> resolves this before hydration without a media listener per icon.
const MISSING_POSTER =
  "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%2024%2024'%20fill='none'%20stroke='%23888888'%20stroke-width='2'%3E%3Crect%20x='3'%20y='3'%20width='18'%20height='18'%20rx='4'/%3E%3Cpath%20d='M3%2017l7-7%2011%2010M14%2014l3-3%204%204'/%3E%3C/svg%3E";

/** What a reaction looks like, as the catalog sends it. */
export interface ReactionLook {
  icon: null | string;
  image: null | {
    animated: boolean;
    height: null | number;
    posterUrl: null | string;
    url: string;
    width: null | number;
  };
  kind: "emoji" | "icon" | "image";
}

/**
 * One reaction's emoji, Phosphor icon or uploaded image at icon size.
 * Decorative: the button around it carries the label. An animated image shows
 * its still first frame to people who prefer reduced motion. Universal.
 */
export const ReactionIcon = ({
  className,
  reaction,
}: {
  className?: string;
  reaction: ReactionLook;
}) => {
  if (reaction.kind === "image" && reaction.image) {
    const { animated, height, posterUrl, url, width } = reaction.image;
    const img = (
      <img
        alt=""
        aria-hidden="true"
        className={cn("size-4 shrink-0 object-contain", className)}
        decoding="async"
        height={height ?? 16}
        loading="lazy"
        src={url}
        width={width ?? 16}
      />
    );

    return animated ? (
      <picture className="contents">
        <source
          media="(prefers-reduced-motion: reduce)"
          srcSet={posterUrl ?? MISSING_POSTER}
        />
        {img}
      </picture>
    ) : (
      img
    );
  }

  return (
    <EmojiIcon
      className={cn("text-base", className)}
      value={parseEmojiIcon(reaction.icon ?? undefined)}
    />
  );
};
