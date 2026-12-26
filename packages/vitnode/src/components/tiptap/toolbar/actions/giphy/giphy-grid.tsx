import React from "react";
import { useTranslations } from "use-intl";

import { useReducedMotion } from "@/hooks/use-reduced-motion";

import type { GiphyGif } from "../../../giphy/giphy-api";

const LANES = 2;

interface GridItem {
  gif: GiphyGif;
  index: number;
}

/**
 * Fills the shorter column first, so GIFs keep GIPHY's order (its terms forbid
 * reordering) and the ones on screen stay put when more arrive.
 */
const lanesOf = (gifs: GiphyGif[]): GridItem[][] => {
  const lanes = Array.from({ length: LANES }, () => ({
    height: 0,
    items: [] as GridItem[],
  }));
  gifs.forEach((gif, index) => {
    const lane = lanes.reduce((shortest, next) =>
      next.height < shortest.height ? next : shortest,
    );
    lane.items.push({ gif, index });
    lane.height += gif.height / gif.width;
  });

  return lanes.map(lane => lane.items);
};

const nextFocus = (
  current: HTMLElement,
  key: string,
  isRtl: boolean,
): HTMLElement | null | undefined => {
  if (key === "ArrowDown") return current.nextElementSibling as HTMLElement;
  if (key === "ArrowUp") return current.previousElementSibling as HTMLElement;
  if (key !== "ArrowLeft" && key !== "ArrowRight") return null;

  const isForward = (key === "ArrowRight") !== isRtl;
  const lane = isForward
    ? current.parentElement?.nextElementSibling
    : current.parentElement?.previousElementSibling;
  if (!lane) return null;

  // The columns aren't aligned: go to the neighbour closest in height.
  const top = current.offsetTop;

  return ([...lane.children] as HTMLElement[]).reduce<HTMLElement | undefined>(
    (closest, item) =>
      closest &&
      Math.abs(closest.offsetTop - top) <= Math.abs(item.offsetTop - top)
        ? closest
        : item,
    undefined,
  );
};

/** Two columns of GIFs. One tab stop; the arrow keys move between them. */
export const GiphyGrid = ({
  gifs,
  onSelect,
  ref,
}: {
  gifs: GiphyGif[];
  onSelect: (gif: GiphyGif) => void;
  ref?: React.Ref<HTMLDivElement>;
}) => {
  const t = useTranslations("core.global.editor.giphy");
  const prefersStill = useReducedMotion(true);
  const [active, setActive] = React.useState(0);
  const lanes = React.useMemo(() => lanesOf(gifs), [gifs]);

  return (
    <div
      aria-label={t("results")}
      className="flex gap-2"
      onKeyDown={event => {
        const next = nextFocus(
          event.target as HTMLElement,
          event.key,
          getComputedStyle(event.currentTarget).direction === "rtl",
        );
        if (!next) return;

        event.preventDefault();
        next.focus();
      }}
      ref={ref}
      role="group"
    >
      {lanes.map((lane, laneIndex) => (
        <div
          className="flex min-w-0 flex-1 flex-col gap-2"
          // oxlint-disable-next-line react/no-array-index-key -- a fixed number of columns
          key={laneIndex}
        >
          {lane.map(({ gif, index }) => (
            <button
              aria-label={gif.alt}
              className="bg-muted focus-visible:ring-ring block w-full cursor-pointer scroll-m-2 overflow-hidden rounded-md transition-opacity duration-150 outline-none hover:opacity-80 focus-visible:ring-3 active:opacity-70 motion-reduce:transition-none"
              key={`${gif.id}-${index}`}
              onClick={() =>
                onSelect(
                  gif.still === null && gif.previewStill !== null
                    ? { ...gif, still: gif.previewStill }
                    : gif,
                )
              }
              onFocus={() => setActive(index)}
              tabIndex={index === active ? 0 : -1}
              type="button"
            >
              {prefersStill && gif.previewStill === null && gif.still === null ? (
                <span
                  className="grid place-items-center overflow-hidden p-2 text-sm"
                  style={{ aspectRatio: `${gif.width}/${gif.height}` }}
                >
                  <span className="line-clamp-2">{gif.alt}</span>
                </span>
              ) : (
                <img
                  alt=""
                  className="h-auto w-full"
                  decoding="async"
                  draggable={false}
                  height={gif.height}
                  loading="lazy"
                  src={
                    prefersStill
                      ? (gif.previewStill ?? gif.still ?? undefined)
                      : gif.preview
                  }
                  width={gif.width}
                />
              )}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
};
