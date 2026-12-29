import type { ReactNode } from "react";

import { useWindowVirtualList } from "@/hooks/use-window-virtual-list";

/** Display options for a page-scrolling list of activity records. */
export interface ActivityFeedProps<T> {
  /** Localized accessible name for the list. */
  "aria-label"?: string;
  /** Expected row height in pixels before measurement. Defaults to 160. */
  estimateSize?: (item: T) => number;
  /** Stable identity across page appends and changes to the sort order. */
  getKey: (item: T) => number | string;
  /** More records are available, so the final list length is unknown. */
  hasMore?: boolean;
  /** Loaded events in display order. */
  items: readonly T[];
  /** Render the event and any interactive controls. */
  renderItem: (item: T) => ReactNode;
  /** Optional decorative icon on the connecting line. Keep its meaning in the event text. */
  renderMarker?: (item: T) => ReactNode;
}

/**
 * Render one screen of events on the server and measure nearby rows as the
 * page scrolls. Keep pagination and loading controls outside the list.
 *
 * @example
 * <ActivityFeed items={events} getKey={event => event.id} renderItem={event => event.title} />
 */
export const ActivityFeed = <T,>({
  "aria-label": label,
  estimateSize,
  getKey,
  hasMore = false,
  items,
  renderItem,
  renderMarker,
}: ActivityFeedProps<T>) => {
  const list = useWindowVirtualList<HTMLUListElement>({
    count: items.length,
    estimateSize: index => {
      const item = items.at(index);

      return item === undefined ? 160 : (estimateSize?.(item) ?? 160);
    },
    gap: 12, // Match gap-3 during server rendering and after measurement.
    getItemKey: index => {
      const item = items.at(index);

      return item === undefined ? index : getKey(item);
    },
  });

  return (
    <ul
      aria-label={label}
      className="flex min-w-0 flex-col gap-3"
      data-slot="activity-feed"
      {...list.listProps}
    >
      {list.items.map(row => {
        const item = items.at(row.index);
        if (item === undefined) return null;

        return (
          <li
            aria-posinset={row.index + 1}
            aria-setsize={hasMore ? -1 : items.length}
            className="flex min-w-0 gap-2 sm:gap-3"
            key={row.key}
            {...list.rowProps(row)}
          >
            {renderMarker && (
              <div aria-hidden className="flex shrink-0 flex-col items-center">
                <span className="bg-muted text-muted-foreground flex size-7 items-center justify-center rounded-full sm:size-9">
                  {renderMarker(item)}
                </span>
                {row.index < items.length - 1 && (
                  <span className="bg-border -mb-3 w-px flex-1" />
                )}
              </div>
            )}
            <div className="min-w-0 flex-1 wrap-anywhere">
              {renderItem(item)}
            </div>
          </li>
        );
      })}
    </ul>
  );
};
