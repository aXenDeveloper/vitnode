import { cn } from "cn";

/** One stretch of a {@link MeterBar}. */
export interface MeterSegment {
  /** Any CSS color. */
  color: string;
  /** Stable key, so a changed segment glides instead of being replaced. */
  id: string;
  value: number;
}

const GAP_PX = 2;
/** A small share still has to be visible. */
const MIN_PX = 3;
const GLIDE = "ease-fluid duration-300 motion-reduce:transition-none";

/**
 * A window onto the bar. The outer layer moves to where the segment starts and
 * the inner one uncovers its length, so segments resize without distorting
 * their round ends.
 */
const Segment = ({
  className,
  color,
  end,
  start,
}: {
  className?: string;
  color?: string;
  end: number;
  start: number;
}) => {
  const share = end - start;
  const gap = end < 100 ? GAP_PX : 0;
  const length = share > 0 ? `max(${share}% - ${gap}px, ${MIN_PX}px)` : "0%";

  return (
    <div
      className={cn(
        "absolute inset-0 overflow-hidden rounded-full transition-transform",
        GLIDE,
      )}
      style={{ transform: `translateX(${start}%)` }}
    >
      <div
        className={cn(
          "size-full rounded-full transition-[transform,background-color]",
          GLIDE,
          className,
        )}
        style={{
          backgroundColor: color,
          transform: `translateX(calc(-100% + ${length}))`,
        }}
      />
    </div>
  );
};

/**
 * The bar shared by the usage and storage meters: segments in order, then the
 * free space. Past `limit` the scale grows to fit, a mark shows where the limit
 * is and the part beyond it is hatched. Give the element its role and label.
 */
export const MeterBar = ({
  className,
  limit,
  segments,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  /** Null draws the segments across the whole bar. */
  limit: null | number;
  segments: readonly MeterSegment[];
}) => {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const scale = Math.max(limit ?? 0, total) || 1;
  const toPercent = (value: number) =>
    Math.round((value / scale) * 100_000) / 1000;
  const isOver = limit !== null && total > limit;
  const limitAt = isOver ? toPercent(limit) : 100;
  const placed = segments.map((segment, index) => {
    const start = segments
      .slice(0, index)
      .reduce((sum, before) => sum + before.value, 0);

    return {
      ...segment,
      end: toPercent(start + segment.value),
      start: toPercent(start),
    };
  });

  return (
    <div
      className={cn(
        "relative h-2 w-full overflow-x-clip rtl:-scale-x-100",
        className,
      )}
      {...props}
    >
      <Segment
        className="bg-foreground/10"
        end={100}
        start={total > 0 ? toPercent(total) : 0}
      />
      {placed.map(({ color, end, id, start }) => (
        <Segment color={color} end={end} key={id} start={start} />
      ))}
      <div className="absolute inset-0 overflow-hidden rounded-full">
        <div
          className={cn(
            "size-full bg-[repeating-linear-gradient(-45deg,transparent_0_2px,var(--background)_2px_4px)] transition-[transform,opacity]",
            GLIDE,
            isOver ? "opacity-70" : "opacity-0",
          )}
          style={{ transform: `translateX(${limitAt}%)` }}
        />
      </div>
      <div
        className={cn(
          "absolute inset-x-0 -inset-y-1 transition-[transform,opacity]",
          GLIDE,
          !isOver && "opacity-0",
        )}
        data-slot="meter-limit"
        style={{ transform: `translateX(${limitAt}%)` }}
      >
        <span className="bg-foreground block h-full w-0.5 -translate-x-1/2 rounded-full" />
      </div>
    </div>
  );
};
