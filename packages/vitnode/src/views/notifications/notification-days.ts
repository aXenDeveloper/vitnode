import type { NotificationItemView } from "./notifications-query";

export type NotificationFeedRow =
  | { date: Date; key: string; kind: "day" }
  | { item: NotificationItemView; key: number; kind: "item" };

/** The calendar day of `date` in the visitor's time zone, as `YYYY-M-D`. */
export const localDayKey = (date: Date) =>
  `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

/**
 * Interleaves a day header before the first notification of each calendar
 * day (by `lastActivityAt`, local time). Items stay in the order given.
 */
export const buildNotificationFeedRows = (
  items: readonly NotificationItemView[],
): NotificationFeedRow[] => {
  const rows: NotificationFeedRow[] = [];
  const headersPerDay = new Map<string, number>();
  let previousDay: null | string = null;

  for (const item of items) {
    const date = new Date(item.lastActivityAt);
    const day = localDayKey(date);
    if (day !== previousDay) {
      // A day can repeat while a live update briefly reorders the feed.
      const repeat = headersPerDay.get(day) ?? 0;
      headersPerDay.set(day, repeat + 1);
      rows.push({
        date,
        key: repeat === 0 ? `day-${day}` : `day-${day}-${repeat}`,
        kind: "day",
      });
      previousDay = day;
    }
    rows.push({ item, key: item.id, kind: "item" });
  }

  return rows;
};
