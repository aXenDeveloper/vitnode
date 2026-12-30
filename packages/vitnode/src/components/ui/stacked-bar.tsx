import { cn } from "cn";

export interface StackedBarPart {
  /** CSS color of the part. */
  color: string;
  /** Fades the part while another one is inspected. */
  dimmed?: boolean;
  /** Keep the ID while the value changes, so the part grows from its old size. */
  id: string;
  value: number;
}

export interface StackedBarProps {
  /** Sets the bar's height. */
  className?: string;
  /** Hatches the track after the marker, for the part past a budget. */
  hatched?: boolean;
  /** A position on the track from 0 to 1, drawn as a thin line across the bar. */
  marker?: number;
  /** Classes for the marker line, such as its color. */
  markerClassName?: string;
  /** The value at the end of the track. */
  max: number;
  /** Every part, including zeros: a part that starts at zero can grow. */
  parts: readonly StackedBarPart[];
}

const MOVE =
  "ease-fluid duration-300 motion-reduce:transition-none forced-color-adjust-none";

const toPercent = (value: number, max: number) =>
  max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;

/**
 * A decorative track split into colored parts that grow and slide to their new
 * sizes. Give the element around it `role="meter"` or a text alternative.
 * Clipping keeps the round ends and gaps crisp, which scaling would stretch.
 */
export const StackedBar = ({
  className,
  hatched = false,
  marker,
  markerClassName,
  max,
  parts,
}: StackedBarProps) => {
  const slices = parts.map((part, index) => {
    const before = parts
      .slice(0, index)
      .reduce((sum, item) => sum + item.value, 0);

    return {
      ...part,
      end: toPercent(before + part.value, max),
      start: toPercent(before, max),
    };
  });
  const filled = slices.at(-1)?.end ?? 0;

  return (
    <div aria-hidden className={cn("relative h-2 rtl:-scale-x-100", className)}>
      <div className="bg-foreground/10 absolute inset-0 overflow-hidden rounded-full">
        {hatched && marker !== undefined && (
          <div
            className={cn(
              "text-foreground/20 absolute inset-0 bg-[repeating-linear-gradient(135deg,currentColor_0_1px,transparent_1px_5px)] transition-[clip-path]",
              MOVE,
            )}
            style={{ clipPath: `inset(0 0 0 ${marker * 100}%)` }}
          />
        )}
        <div
          className={cn("absolute inset-0 transition-[clip-path]", MOVE)}
          style={{ clipPath: `inset(0 ${100 - filled}% 0 0 round 99px)` }}
        >
          {slices.map(({ color, dimmed, end, id, start }) => (
            <div
              className={cn(
                "absolute inset-0 transition-[clip-path,opacity,background-color]",
                MOVE,
                dimmed && "opacity-20",
              )}
              key={id}
              style={{
                backgroundColor: color,
                clipPath: `inset(0 ${100 - end}% 0 calc(${start}% + ${start > 0 ? 2 : 0}px))`,
              }}
            />
          ))}
        </div>
      </div>
      {marker !== undefined && (
        <div className="pointer-events-none absolute inset-x-0 -inset-y-1 overflow-x-clip">
          <div
            className={cn("h-full transition-transform", MOVE)}
            style={{ transform: `translateX(${marker * 100}%)` }}
          >
            <div
              className={cn(
                "bg-foreground/60 h-full w-0.5 -translate-x-1/2 rounded-full transition-colors duration-150",
                markerClassName,
              )}
            />
          </div>
        </div>
      )}
    </div>
  );
};
