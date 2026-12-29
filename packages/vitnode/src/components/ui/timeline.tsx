import type { ComponentProps, ReactNode } from "react";

import { cn } from "cn";

/**
 * An ordered history. Render TimelineItem children in the order readers should
 * encounter them. Appending another page extends the connecting line.
 *
 * @example
 * <Timeline aria-label="Article history">
 *   <TimelineItem>Published</TimelineItem>
 *   <TimelineItem>Draft created</TimelineItem>
 * </Timeline>
 */
export const Timeline = ({ className, ...props }: ComponentProps<"ol">) => (
  <ol
    className={cn("flex min-w-0 flex-col", className)}
    data-slot="timeline"
    {...props}
  />
);

/** A history entry with a decorative marker beside its accessible content. */
export const TimelineItem = ({
  children,
  className,
  marker,
  ...props
}: ComponentProps<"li"> & {
  /** A noninteractive icon hidden from assistive technology. Defaults to a dot. */
  marker?: ReactNode;
}) => (
  <li
    className={cn("group/timeline-item flex min-w-0 gap-3", className)}
    data-slot="timeline-item"
    {...props}
  >
    <span
      aria-hidden="true"
      className="flex shrink-0 flex-col items-center gap-1"
      data-slot="timeline-rail"
    >
      <span
        className="bg-primary/10 text-primary flex size-8 items-center justify-center rounded-full [&_svg]:size-4"
        data-slot="timeline-marker"
      >
        {marker ?? <span className="size-2 rounded-full bg-current" />}
      </span>
      <span className="bg-border mb-1 min-h-3 w-px flex-1 group-last/timeline-item:hidden" />
    </span>
    <div
      className="min-w-0 flex-1 pb-5 wrap-anywhere group-last/timeline-item:pb-0"
      data-slot="timeline-content"
    >
      {children}
    </div>
  </li>
);
