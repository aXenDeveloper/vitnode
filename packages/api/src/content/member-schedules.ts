import { z } from "zod";

/**
 * Member scheduling: an author asks for their own new record to go live at a
 * later instant. Browser-safe - the composer and the server read the same
 * limits, codes and time-zone rules from here.
 */

/** The bounds of a member's publish request. */
export const CONTENT_MEMBER_SCHEDULE_LIMITS = {
  /**
   * Records one member may have waiting at once - booked, held or still with a
   * moderator - across every content type.
   */
  maxActivePerMember: 25,
  /** The furthest ahead a member may schedule, in days. */
  maxLeadDays: 365,
  /** The soonest a member may schedule, in minutes from the server's clock. */
  minLeadMinutes: 5,
} as const;

/**
 * Where a member's publish request stands, as its author sees it.
 *
 * - `scheduled`: booked; the record goes live at `publishAt`.
 * - `awaiting_approval`: a moderator has to approve the record first. Nothing
 *   runs until they do.
 * - `held`: it will not go live by itself. `holdReason` says why; the author
 *   picks a new time, publishes now (where allowed) or cancels.
 * - `cancelled`: the author withdrew it. The record stays a private draft.
 */
export const CONTENT_MEMBER_SCHEDULE_STATES = [
  "scheduled",
  "awaiting_approval",
  "held",
  "cancelled",
] as const;

export type ContentMemberScheduleStatus =
  (typeof CONTENT_MEMBER_SCHEDULE_STATES)[number];

/**
 * Why a member's schedule was held instead of published. Each is safe to show
 * the author: none names a moderator, a rule or another member.
 *
 * - `late_approval`: approved after the requested time had passed.
 * - `grant_revoked`: none of the author's roles allows scheduling any more.
 * - `account_unavailable`: the account is suspended, banned or gone.
 * - `access_lost`: the author may no longer post where the record is filed.
 * - `moved`: the record moved to another container since it was scheduled.
 * - `not_draft`: the record is hidden, deleted or already public.
 * - `changed`: the record changed since it was approved or scheduled.
 * - `review_required`: the record now needs a moderator's approval first.
 */
export const CONTENT_MEMBER_SCHEDULE_HOLD_REASONS = [
  "late_approval",
  "grant_revoked",
  "account_unavailable",
  "access_lost",
  "moved",
  "not_draft",
  "changed",
  "review_required",
] as const;

export type ContentMemberScheduleHoldReason =
  (typeof CONTENT_MEMBER_SCHEDULE_HOLD_REASONS)[number];

/** Machine-readable refusals of the member scheduling routes. */
export const CONTENT_MEMBER_SCHEDULE_CODES = {
  /** Already published, cancelled, or changed by another request. */
  conflict: "CONTENT_MEMBER_SCHEDULE_CONFLICT",
  /** The instant is not a valid ISO 8601 date-time with an offset. */
  invalidTime: "CONTENT_MEMBER_SCHEDULE_INVALID_TIME",
  /** The time zone is not an IANA zone this runtime knows. */
  invalidTimeZone: "CONTENT_MEMBER_SCHEDULE_INVALID_TIME_ZONE",
  /** The member's roles do not allow scheduling, or the type does not opt in. */
  notAllowed: "CONTENT_MEMBER_SCHEDULE_NOT_ALLOWED",
  /** No publish request of the member's on that record. */
  notFound: "CONTENT_MEMBER_SCHEDULE_NOT_FOUND",
  /** The member already has `maxActivePerMember` records waiting. */
  quota: "CONTENT_MEMBER_SCHEDULE_QUOTA",
  /** The scheduler has not run recently, so a booked time would be missed. */
  runnerUnavailable: "CONTENT_MEMBER_SCHEDULE_RUNNER_UNAVAILABLE",
  /** Further ahead than `maxLeadDays`. */
  tooLate: "CONTENT_MEMBER_SCHEDULE_TOO_LATE",
  /** Sooner than `minLeadMinutes`, or already past. */
  tooSoon: "CONTENT_MEMBER_SCHEDULE_TOO_SOON",
} as const;

export type ContentMemberScheduleCode =
  (typeof CONTENT_MEMBER_SCHEDULE_CODES)[keyof typeof CONTENT_MEMBER_SCHEDULE_CODES];

/** An IANA zone name: `Europe/Warsaw`, `UTC`, `America/Argentina/Buenos_Aires`. */
const TIME_ZONE_MAX_LENGTH = 64;

/**
 * What a member sends to schedule a record: one unambiguous instant, plus the
 * zone they picked it in. The zone is display metadata only - the instant
 * alone decides when the record goes live.
 */
export interface ContentMemberScheduleRequest {
  /** An ISO 8601 date-time with `Z` or an explicit offset, e.g. `2027-03-28T09:00:00+02:00`. */
  publishAt: string;
  /** The IANA zone the author chose the time in, e.g. `Europe/Warsaw`. */
  timeZone: string;
}

/** Validates a {@link ContentMemberScheduleRequest}. */
export const zodContentMemberScheduleRequest = z.strictObject({
  publishAt: z.iso.datetime({ offset: true }),
  timeZone: z.string().trim().min(1).max(TIME_ZONE_MAX_LENGTH),
});

/** A member's publish request, as its author reads it back. */
export interface ContentMemberScheduleState {
  /** Why it is `held`; `null` in every other state. */
  holdReason: ContentMemberScheduleHoldReason | null;
  /** The instant the author asked for. */
  publishAt: Date;
  status: ContentMemberScheduleStatus;
  /** The zone the author picked the time in. */
  timeZone: null | string;
}

/** Validates a {@link ContentMemberScheduleState}; dates are coerced. */
export const zodContentMemberScheduleState = z.object({
  holdReason: z.enum(CONTENT_MEMBER_SCHEDULE_HOLD_REASONS).nullable(),
  publishAt: z.coerce.date(),
  status: z.enum(CONTENT_MEMBER_SCHEDULE_STATES),
  timeZone: z.string().nullable(),
});

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/**
 * Checks a member's requested instant against the server clock. `null` when
 * it is acceptable; otherwise `tooSoon` (elapsed or under `minLeadMinutes`
 * away), `tooLate` (over `maxLeadDays`) or `invalidTime`.
 */
export const contentMemberScheduleTimingError = ({
  now,
  publishAt,
}: {
  now: Date;
  publishAt: Date;
}): ContentMemberScheduleCode | null => {
  const at = publishAt.getTime();
  if (Number.isNaN(at)) return CONTENT_MEMBER_SCHEDULE_CODES.invalidTime;

  const lead = at - now.getTime();
  if (lead < CONTENT_MEMBER_SCHEDULE_LIMITS.minLeadMinutes * MINUTE) {
    return CONTENT_MEMBER_SCHEDULE_CODES.tooSoon;
  }
  if (lead > CONTENT_MEMBER_SCHEDULE_LIMITS.maxLeadDays * DAY) {
    return CONTENT_MEMBER_SCHEDULE_CODES.tooLate;
  }

  return null;
};

/**
 * Parses an ISO 8601 date-time that carries `Z` or an offset. `null` for
 * anything else - a bare local time is ambiguous, so it is never guessed.
 */
export const parseContentMemberScheduleInstant = (
  value: string,
): Date | null => {
  if (!zodContentMemberScheduleRequest.shape.publishAt.safeParse(value).success)
    return null;
  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
};

const formatters = new Map<string, Intl.DateTimeFormat>();

const formatterFor = (timeZone: string): Intl.DateTimeFormat => {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      day: "numeric",
      hour: "numeric",
      hourCycle: "h23",
      minute: "numeric",
      month: "numeric",
      timeZone,
      year: "numeric",
    });
    formatters.set(timeZone, formatter);
  }

  return formatter;
};

/** The zone's canonical IANA name, or `null` when the runtime does not know it. */
export const canonicalContentScheduleTimeZone = (
  timeZone: string,
): null | string => {
  if (timeZone.length === 0 || timeZone.length > TIME_ZONE_MAX_LENGTH)
    return null;
  try {
    return formatterFor(timeZone).resolvedOptions().timeZone;
  } catch {
    return null;
  }
};

/** A wall-clock date and time, as a member picks it: month is 1-12. */
export interface ContentScheduleWallTime {
  day: number;
  hour: number;
  minute: number;
  month: number;
  year: number;
}

const wallOf = (instant: number, timeZone: string): ContentScheduleWallTime => {
  const parts: Record<string, number> = {};
  for (const { type, value } of formatterFor(timeZone).formatToParts(instant)) {
    if (type !== "literal") parts[type] = Number(value);
  }

  return {
    day: parts.day ?? 1,
    hour: parts.hour ?? 0,
    minute: parts.minute ?? 0,
    month: parts.month ?? 1,
    year: parts.year ?? 1970,
  };
};

/** Minutes the zone is ahead of UTC at `instant`, e.g. `120` for CEST. */
export const contentScheduleOffsetMinutes = (
  instant: number,
  timeZone: string,
): number => {
  const wall = wallOf(instant, timeZone);
  const asUtc = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
  );

  return Math.round((asUtc - Math.floor(instant / MINUTE) * MINUTE) / MINUTE);
};

const sameWall = (a: ContentScheduleWallTime, b: ContentScheduleWallTime) =>
  a.year === b.year &&
  a.month === b.month &&
  a.day === b.day &&
  a.hour === b.hour &&
  a.minute === b.minute;

/**
 * What a wall-clock time means in a zone:
 *
 * - `exact`: one instant.
 * - `gap`: the time does not exist - clocks jumped over it (spring forward).
 *   `next` is the same time moved forward by the size of the jump (02:30 in
 *   a one-hour gap suggests 03:30), as a suggestion only.
 * - `ambiguous`: the time happens twice (autumn back). `earlier` and `later`
 *   are both instants; the author has to choose one.
 */
export type ContentScheduleZonedTime =
  | { earlier: Date; kind: "ambiguous"; later: Date }
  | { instant: Date; kind: "exact" }
  | { kind: "gap"; next: Date };

/**
 * Resolves a wall-clock time in an IANA zone without guessing: a skipped time
 * is a `gap` and a repeated one `ambiguous`, never silently shifted.
 *
 * @example
 * resolveContentScheduleWallTime(
 *   { year: 2027, month: 3, day: 28, hour: 2, minute: 30 },
 *   "Europe/Warsaw",
 * ); // { kind: "gap", next: 2027-03-28T01:30:00.000Z } - 03:30 CEST
 */
export const resolveContentScheduleWallTime = (
  wall: ContentScheduleWallTime,
  timeZone: string,
): ContentScheduleZonedTime => {
  const naive = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
  );
  const offsets = new Set([
    contentScheduleOffsetMinutes(naive + DAY, timeZone),
    contentScheduleOffsetMinutes(naive, timeZone),
    contentScheduleOffsetMinutes(naive - DAY, timeZone),
  ]);
  const instants = [
    ...new Set(
      [...offsets]
        .map(offset => naive - offset * MINUTE)
        .filter(instant => sameWall(wallOf(instant, timeZone), wall)),
    ),
  ].sort((a, b) => a - b);

  const [first, second] = instants;
  if (first !== undefined && second !== undefined) {
    return {
      earlier: new Date(first),
      kind: "ambiguous",
      later: new Date(second),
    };
  }
  if (first !== undefined) return { instant: new Date(first), kind: "exact" };

  // The wall time fell in a gap. Read with the offset from before the jump,
  // it lands that many minutes past the gap: the same time, moved forward.
  return { kind: "gap", next: new Date(naive - Math.min(...offsets) * MINUTE) };
};

/**
 * Formats an instant as ISO 8601 with the zone's offset at that instant, e.g.
 * `2027-10-31T02:30:00+01:00` - what {@link ContentMemberScheduleRequest}
 * carries, so the server never has to interpret a local time.
 */
export const formatContentScheduleInstant = (
  instant: Date,
  timeZone: string,
): string => {
  const offset = contentScheduleOffsetMinutes(instant.getTime(), timeZone);
  const wall = wallOf(instant.getTime(), timeZone);
  const pad = (value: number, length = 2) =>
    String(Math.abs(value)).padStart(length, "0");
  const sign = offset < 0 ? "-" : "+";

  return `${pad(wall.year, 4)}-${pad(wall.month)}-${pad(wall.day)}T${pad(wall.hour)}:${pad(wall.minute)}:00${sign}${pad(Math.trunc(offset / 60))}:${pad(offset % 60)}`;
};
