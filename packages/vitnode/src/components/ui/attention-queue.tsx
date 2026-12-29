import type { Key, ReactNode } from "react";

import { cn } from "cn";

import { SlidingNumber } from "./sliding-number";

interface AttentionQueueProps<T> {
  /** Optional shortcut for the first visible item in the supplied order. */
  action?: (first: T) => ReactNode;
  /** Keeps the previous page visible while a filter or page change settles. */
  busy?: boolean;
  /** Recovery or completion state when this page has no items. */
  empty: ReactNode;
  /** Authorized items for the current page, in priority order. */
  items: readonly T[];
  /** Localized name of the active queue. */
  label: string;
  /** The full interactive row, without the list item wrapper. */
  renderItem: (item: T) => ReactNode;
  /** Count across all matching pages. Defaults to the visible count. */
  total?: number;
}

/**
 * A work list with a live total and a shortcut to the next task. The caller
 * controls priority, pagination and navigation. Each item needs a stable id.
 *
 * @example
 * <AttentionQueue
 *   action={task => <a href={task.url}>Review next</a>}
 *   empty="All caught up"
 *   items={tasks}
 *   label="Pending"
 *   renderItem={task => <a href={task.url}>{task.title}</a>}
 * />
 */
export const AttentionQueue = <T extends { id: Key },>({
  action,
  busy = false,
  empty,
  items,
  label,
  renderItem,
  total = items.length,
}: AttentionQueueProps<T>) => {
  const first = items[0];

  return (
    <div
      aria-busy={busy}
      className={cn("min-w-0", busy && "opacity-60")}
      data-slot="attention-queue"
    >
      {first === undefined ? (
        empty
      ) : (
        <>
          <div className="bg-muted/40 text-foreground flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-3">
            <div
              aria-atomic="true"
              className="flex min-w-0 items-center gap-2 text-sm font-medium"
              role="status"
            >
              <SlidingNumber
                className="bg-card text-card-foreground ring-foreground/10 min-w-8 justify-center rounded-lg px-2 py-1.5 text-lg font-semibold shadow-xs ring-1"
                value={total}
              />
              <span className="wrap-anywhere">{label}</span>
            </div>
            {action?.(first)}
          </div>
          <ul aria-label={label} className="divide-foreground/10 divide-y">
            {items.map(item => (
              <li key={item.id}>{renderItem(item)}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
};
