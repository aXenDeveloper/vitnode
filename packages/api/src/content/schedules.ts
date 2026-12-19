import type {
  CONTENT_SCHEDULE_ACTIONS,
  CONTENT_SCHEDULE_CODES,
  CONTENT_SCHEDULE_ORIGINS,
  CONTENT_SCHEDULE_STATUSES,
} from "./const";

import { CONTENT_SCHEDULE_PAST_TOLERANCE_MS } from "./const";

export type ContentScheduleAction = (typeof CONTENT_SCHEDULE_ACTIONS)[number];

export type ContentScheduleStatus = (typeof CONTENT_SCHEDULE_STATUSES)[number];

export type ContentScheduleOrigin = (typeof CONTENT_SCHEDULE_ORIGINS)[number];

export type ContentScheduleCode =
  (typeof CONTENT_SCHEDULE_CODES)[keyof typeof CONTENT_SCHEDULE_CODES];

/** One schedule, as the AdminCP and the API both see it. */
export interface ContentSchedule {
  action: ContentScheduleAction;
  /** Display name of the person who asked for it, when it is resolvable. */
  actorName: null | string;
  completedAt: Date | null | string;
  createdAt: Date | string;
  createdBy: null | number;

  effectsError: null | string;
  /** Why a member's schedule is `held`; `null` otherwise. */
  holdReason?: null | string;
  id: number;
  lastError: null | string;
  /** `member` for an author's own request; `staff` for the AdminCP. */
  origin?: ContentScheduleOrigin;
  scheduledFor: Date | string;
  status: ContentScheduleStatus;
}

export interface ContentScheduleTimingInput {
  action: ContentScheduleAction;
  now: Date;
  /** The pending schedules already on this record, of any action. */
  pending: { action: ContentScheduleAction; scheduledFor: Date | string }[];
  scheduledFor: Date;
}

/**
 * Validates a new schedule's time against the clock and the record's pending
 * schedules. `null` when it is acceptable; otherwise the error code:
 * `CONTENT_SCHEDULE_IN_PAST` (more than a short tolerance before `now`) or
 * `CONTENT_SCHEDULE_ORDER` (an unpublish at or before a pending publish).
 */
export const contentScheduleTimingError = ({
  action,
  now,
  pending,
  scheduledFor,
}: ContentScheduleTimingInput): ContentScheduleCode | null => {
  if (Number.isNaN(scheduledFor.getTime())) return "CONTENT_SCHEDULE_IN_PAST";

  // A browser clock a minute behind the server is ordinary, and one cron tick
  // is a minute wide - so "just now" is accepted and fires on the next tick.
  if (
    scheduledFor.getTime() <
    now.getTime() - CONTENT_SCHEDULE_PAST_TOLERANCE_MS
  ) {
    return "CONTENT_SCHEDULE_IN_PAST";
  }

  if (action === "unpublish") {
    const publish = pending.find(entry => entry.action === "publish");

    // Unpublishing before the publish that has not happened yet would fire
    // against a draft, no-op, and then the record would go live afterwards -
    // the opposite of what was asked for.
    if (
      publish &&
      new Date(publish.scheduledFor).getTime() >= scheduledFor.getTime()
    ) {
      return "CONTENT_SCHEDULE_ORDER";
    }
  }

  return null;
};
