import type { RichTextMedia } from "@vitnode/api/content/rich-text";

import { youtubeEmbedUrl } from "@vitnode/api/content/rich-text";
import {
  LightboxGroup,
  LightboxImage,
} from "@vitnode/core/components/ui/lightbox";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { cn } from "cn";
import { ArrowRightIcon, PlayIcon } from "lucide-react";
import React from "react";
import { useTranslations } from "use-intl";

/** Widest and tallest a lone picture is shown at, like a timeline post. */
const ASPECT_MIN = 4 / 5;
const ASPECT_MAX = 16 / 9;

/**
 * Where each tile sits, by how many there are: one fills the box, two sit
 * side by side, three are one tall tile and two stacked, four a 2×2 grid.
 */
const TILE_LAYOUTS: Record<number, string[]> = {
  2: ["", ""],
  3: ["row-span-2", "", ""],
  4: ["", "", "", ""],
};

const aspectOf = (media: RichTextMedia): number => {
  if (media.kind === "youtube" || !media.width || !media.height) {
    return 16 / 9;
  }

  return Math.min(ASPECT_MAX, Math.max(ASPECT_MIN, media.width / media.height));
};

/**
 * A YouTube preview: the video's still and a play button. The player (the
 * privacy-enhanced embed) loads only when the reader presses play.
 */
const YoutubeTile = ({
  thumbnail,
  title,
  videoId,
}: {
  thumbnail: string;
  title: string;
  videoId: string;
}) => {
  const t = useTranslations("@vitnode/forum.forums.media");
  const [playing, setPlaying] = React.useState(false);

  if (playing) {
    return (
      <iframe
        allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        allowFullScreen
        className="size-full border-0"
        referrerPolicy="strict-origin-when-cross-origin"
        // oxlint-disable-next-line react/iframe-missing-sandbox -- the player is cross-origin (youtube-nocookie.com), so allow-same-origin grants it only its own origin; YouTube needs both to play
        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
        src={youtubeEmbedUrl(videoId, { autoplay: true })}
        title={t("video_title", { title })}
      />
    );
  }

  return (
    <button
      aria-label={t("play", { title })}
      className="group grid size-full cursor-pointer bg-black"
      onClick={() => {
        setPlaying(true);
      }}
      type="button"
    >
      {/* The still and the play button share one grid cell; the faded still
          paints in its own layer, so the button is raised above it. */}
      <img
        alt=""
        className="col-start-1 row-start-1 size-full object-cover opacity-90 transition-opacity group-hover:opacity-100"
        decoding="async"
        loading="lazy"
        src={thumbnail}
      />
      <span className="z-10 col-start-1 row-start-1 flex items-center justify-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-black/70 text-white shadow-lg transition-transform group-hover:scale-105 group-focus-visible:scale-105 motion-reduce:transition-none">
          <PlayIcon aria-hidden="true" className="size-6 fill-current" />
        </span>
      </span>
    </button>
  );
};

/** How wide a tile is shown, for picking the right size of an upload. */
const TILE_SIZES = {
  half: "(min-width: 48rem) 20rem, 50vw",
  whole: "(min-width: 48rem) 40rem, 100vw",
};

/**
 * The pictures and YouTube videos of a topic, laid out like a social post:
 * pictures open full screen (swipe between them, with a link to the topic),
 * videos play in place.
 */
export const FeedMedia = ({
  firstPicture,
  href,
  media,
  title,
}: {
  /**
   * Props for the first tile when it is a picture, so it can morph into the
   * topic's own picture; see `topic-transitions.tsx`.
   */
  firstPicture?: { "data-topic-morph": string; style?: React.CSSProperties };
  /** The topic, linked from the full-screen view. */
  href: string;
  media: readonly RichTextMedia[];
  /** The topic title, for the labels of videos and links. */
  title: string;
}) => {
  const t = useTranslations("@vitnode/forum.forums.media");
  const tiles = media.slice(0, 4);
  const [first] = tiles;
  if (!first) return null;

  const layout = TILE_LAYOUTS[tiles.length];

  return (
    <LightboxGroup
      footer={() => (
        <HrefLink
          className="inline-flex items-center gap-1.5 font-medium text-white underline-offset-4 hover:underline"
          href={href}
        >
          {t("open_topic")}
          <ArrowRightIcon
            aria-hidden="true"
            className="size-4 rtl:rotate-180"
          />
        </HrefLink>
      )}
      label={title}
    >
      <div
        className={cn(
          "bg-border overflow-hidden rounded-xl border",
          layout && "grid aspect-video grid-cols-2 gap-0.5",
          // A lone tall picture is cropped rather than filling the screen.
          !layout && "max-h-128",
          tiles.length > 2 && "grid-rows-2",
        )}
        style={layout ? undefined : { aspectRatio: aspectOf(first) }}
      >
        {tiles.map((item, index) => (
          <div
            className={cn(
              "bg-muted min-h-0",
              layout?.[index],
              !layout && "size-full",
            )}
            key={
              item.kind === "image"
                ? `${item.src}-${index}`
                : `${item.videoId}-${index}`
            }
            {...(index === 0 && item.kind === "image" ? firstPicture : {})}
          >
            {item.kind === "youtube" ? (
              <YoutubeTile
                thumbnail={item.thumbnail}
                title={title}
                videoId={item.videoId}
              />
            ) : (
              <LightboxImage
                alt={item.alt}
                className="size-full rounded-none"
                height={item.height ?? undefined}
                imageClassName="size-full object-cover transition-opacity duration-150 hover:opacity-90"
                placeholder={item.placeholder}
                sizes={
                  tiles.length === 1 || (tiles.length === 3 && index === 0)
                    ? TILE_SIZES.whole
                    : TILE_SIZES.half
                }
                src={item.src}
                variants={item.variants}
                width={item.width ?? undefined}
              />
            )}
          </div>
        ))}
      </div>
    </LightboxGroup>
  );
};
