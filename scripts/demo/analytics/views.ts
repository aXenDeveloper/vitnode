/** Turns the lifetime view count of one record into views per day. Pure. */
import type { DemoStream } from "../lib/random";
import type { DemoCalendar } from "./calendar";

import { allocate, DAY_MS, dayOf, daysBetween, startOfDay } from "./calendar";

/** Views per day from `start` on, one number per day. */
export interface DatedViews {
  counts: number[];
  start: string;
}

/**
 * Spreads exactly `total` views over the days from `publishedAt` to `until`
 * (or today). Most readers come early, a few keep finding it for months, and
 * weekends are quieter. `spotlight`: an article that was shared around, with
 * a sharp peak in its first days.
 */
export const spreadViews = ({
  calendar,
  publishedAt,
  spotlight = false,
  stream,
  total,
  until,
}: {
  calendar: DemoCalendar;
  publishedAt: Date;
  spotlight?: boolean;
  stream: DemoStream;
  total: number;
  /** When it stopped being public: a hidden topic collects nothing after. */
  until?: Date;
}): DatedViews => {
  const start = dayOf(publishedAt);
  const last = until ? dayOf(until) : calendar.end;
  const length = Math.max(0, daysBetween(start, last)) + 1;
  // How fast it is forgotten: news in days, a good recipe in weeks.
  const fade = spotlight ? 2.2 : stream.between(1.5, 9);
  const tail = spotlight ? 0.035 : stream.between(0.05, 0.4);
  const weights = Array.from({ length }, (_, age) => {
    const day = dayOf(new Date(startOfDay(start) + age * DAY_MS));
    // The day it went out only counts from that hour on.
    const open =
      age === 0 ? 1 - (publishedAt.getTime() - startOfDay(day)) / DAY_MS : 1;
    const interest = Math.exp(-age / fade) + tail / Math.sqrt(1 + age / 7);

    return (
      interest *
      Math.max(0.05, open) *
      Math.max(0.02, calendar.elapsed(day)) *
      calendar.busy(day) *
      stream.between(0.7, 1.3)
    );
  });

  return { counts: allocate(total, weights), start };
};
