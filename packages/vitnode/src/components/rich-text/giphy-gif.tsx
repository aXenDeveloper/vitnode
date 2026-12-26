import type { RichTextGiphy } from "@vitnode/api/content/rich-text/elements";

import { PlayIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { useReducedMotion } from "@/hooks/use-reduced-motion";

/**
 * Plays and pauses one GIF. A pause copies the frame on screen to a canvas
 * over the image, so it stops at once and playing goes on from there. Readers
 * who prefer reduced motion start on the still frame.
 */
export const useGiphyPlayback = (gif: null | RichTextGiphy) => {
  const imageRef = React.useRef<HTMLImageElement>(null);
  const frameRef = React.useRef<HTMLCanvasElement>(null);
  // No poster means <picture> cannot suppress autoplay before hydration.
  const prefersStill = useReducedMotion(gif?.still === null);
  /** `null` until the first click. */
  const [choice, setChoice] = React.useState<"paused" | "playing" | null>(null);
  const isPlaying = choice === null ? !prefersStill : choice === "playing";

  const toggle = () => {
    if (!isPlaying) {
      setChoice("playing");

      return;
    }

    const image = imageRef.current;
    const frame = frameRef.current;
    if (!image?.naturalWidth || !frame) return;

    frame.width = image.naturalWidth;
    frame.height = image.naturalHeight;
    frame.getContext("2d")?.drawImage(image, 0, 0);
    setChoice("paused");
  };

  const picture = gif && (
    <span className="grid *:col-start-1 *:row-start-1">
      {choice === null && prefersStill && gif.still === null ? (
        <span
          className="bg-muted text-muted-foreground flex min-h-24 max-w-full items-end justify-center rounded-md p-2 text-sm"
          style={{
            aspectRatio:
              gif.width && gif.height
                ? `${gif.width}/${gif.height}`
                : undefined,
            width: gif.width ?? undefined,
          }}
        >
          <span className="truncate">{gif.alt}</span>
        </span>
      ) : (
        <picture>
          {choice === null && gif.still !== null && (
            <source
              media="(prefers-reduced-motion: reduce)"
              srcSet={gif.still}
            />
          )}
          <img
            alt={gif.alt}
            // Off while paused, or it moves behind the canvas’s rounded corners.
            className={cn(choice === "paused" && "invisible")}
            decoding="async"
            draggable={false}
            height={gif.height ?? undefined}
            loading="lazy"
            ref={imageRef}
            src={gif.src}
            width={gif.width ?? undefined}
          />
        </picture>
      )}
      <canvas aria-hidden="true" hidden={choice !== "paused"} ref={frameRef} />
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none z-10 flex size-12 items-center justify-center self-center justify-self-center rounded-full bg-black/70 text-white shadow-lg transition-opacity duration-150 ease-out motion-reduce:transition-none",
          isPlaying && "opacity-0",
        )}
      >
        <PlayIcon className="size-5" weight="duotone" />
      </span>
    </span>
  );

  return { isPlaying, picture, toggle };
};

/** A posted GIF. Clicking it pauses it, clicking again plays it. */
export const GiphyGif = ({ gif }: { gif: RichTextGiphy }) => {
  const t = useTranslations("core.global.editor.giphy");
  const { isPlaying, picture, toggle } = useGiphyPlayback(gif);

  return (
    <button
      aria-label={t(isPlaying ? "pause" : "play", { name: gif.alt })}
      className="focus-visible:ring-ring block max-w-full cursor-pointer rounded-md outline-none focus-visible:ring-3"
      onClick={toggle}
      type="button"
    >
      {picture}
    </button>
  );
};
