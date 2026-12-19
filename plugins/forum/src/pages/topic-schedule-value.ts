import type {
  ContentMemberScheduleRequest,
  ContentScheduleWallTime,
} from "@vitnode/core/content";

import {
  formatContentScheduleInstant,
  resolveContentScheduleWallTime,
} from "@vitnode/core/content";
import { z } from "zod";

// The composer's schedule choice and how it turns into an API request - plain
// functions, shared by the composer and the Scheduled page.

/** The limits the server reported, and how far its clock is from this one. */
export interface TopicScheduleLimits {
  limits: { maxLeadDays: number; minLeadMinutes: number };
  /** Server time minus browser time, in ms. */
  skewMs: number;
}

/**
 * The composer's choice: post now, or a wall-clock date and time in an IANA
 * zone. `pick` settles a time that happens twice (autumn clock change).
 */
export interface TopicScheduleValue {
  date: string;
  mode: "later" | "now";
  pick: "earlier" | "later" | null;
  time: string;
  timeZone: string;
}

export const TOPIC_SCHEDULE_NOW: TopicScheduleValue = {
  date: "",
  mode: "now",
  pick: null,
  time: "",
  timeZone: "",
};

/** The schedule choice as a form field: a plain object AutoForm can describe. */
export const zodTopicScheduleValue = z.object({
  date: z.string(),
  mode: z.enum(["now", "later"]),
  pick: z.enum(["earlier", "later"]).nullable(),
  time: z.string(),
  timeZone: z.string(),
});

export const isTopicScheduleValue = (
  value: unknown,
): value is TopicScheduleValue =>
  typeof value === "object" &&
  value !== null &&
  "mode" in value &&
  (value.mode === "now" || value.mode === "later");

export const wallOf = (
  value: TopicScheduleValue,
): ContentScheduleWallTime | null => {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.date);
  const time = /^(\d{2}):(\d{2})$/.exec(value.time);
  if (!date || !time) return null;

  return {
    day: Number(date[3]),
    hour: Number(time[1]),
    minute: Number(time[2]),
    month: Number(date[2]),
    year: Number(date[1]),
  };
};

export type TopicScheduleResolution =
  | { earlier: Date; kind: "ambiguous"; later: Date }
  | { instant: Date; kind: "ready"; request: ContentMemberScheduleRequest }
  | { instant: Date; kind: "too_late" | "too_soon" }
  | { kind: "gap"; next: Date }
  | { kind: "incomplete" }
  | { kind: "now" };

/**
 * Turns the composer's choice into what the API takes, or says what is wrong
 * with it: an incomplete date, a time that does not exist (`gap`) or happens
 * twice and was not picked (`ambiguous`), or one outside the limits measured
 * on the server's clock.
 */
export const resolveTopicSchedule = (
  value: TopicScheduleValue,
  eligibility: TopicScheduleLimits,
  now: number = Date.now(),
): TopicScheduleResolution => {
  if (value.mode === "now") return { kind: "now" };
  const wall = wallOf(value);
  if (!wall || !value.timeZone) return { kind: "incomplete" };

  const zoned = resolveContentScheduleWallTime(wall, value.timeZone);
  if (zoned.kind === "gap") return { kind: "gap", next: zoned.next };
  if (zoned.kind === "ambiguous" && value.pick === null) return zoned;
  const instant =
    zoned.kind === "exact"
      ? zoned.instant
      : value.pick === "earlier"
        ? zoned.earlier
        : zoned.later;

  const lead = instant.getTime() - (now + eligibility.skewMs);
  if (lead < eligibility.limits.minLeadMinutes * 60_000) {
    return { instant, kind: "too_soon" };
  }
  if (lead > eligibility.limits.maxLeadDays * 24 * 60 * 60_000) {
    return { instant, kind: "too_late" };
  }

  return {
    instant,
    kind: "ready",
    request: {
      publishAt: formatContentScheduleInstant(instant, value.timeZone),
      timeZone: value.timeZone,
    },
  };
};

export const pad = (value: number) => String(value).padStart(2, "0");

/** The wall date and time of `instant` in `timeZone`, as the inputs take them. */
export const wallInputsAt = (instant: Date, timeZone: string) => {
  const iso = formatContentScheduleInstant(instant, timeZone);

  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
};

/** An hour ahead, on the next quarter hour: a sensible first suggestion. */
export const defaultTopicSchedule = (
  timeZone: string,
  now: number = Date.now(),
): TopicScheduleValue => {
  const quarter = 15 * 60_000;
  const start = new Date(Math.ceil((now + 60 * 60_000) / quarter) * quarter);

  return {
    ...wallInputsAt(start, timeZone),
    mode: "later",
    pick: null,
    timeZone,
  };
};

/**
 * Prefills the picker from a saved request: its own date, time and zone, or a
 * fresh suggestion when that time has already passed.
 */
export const topicScheduleFromState = (
  state: { publishAt: Date | string; timeZone: null | string },
  fallbackZone: string,
  now: number = Date.now(),
): TopicScheduleValue => {
  const timeZone = state.timeZone ?? fallbackZone;
  const instant = new Date(state.publishAt);
  if (instant.getTime() <= now) return defaultTopicSchedule(timeZone, now);

  const inputs = wallInputsAt(instant, timeZone);
  const value: TopicScheduleValue = {
    ...inputs,
    mode: "later",
    pick: null,
    timeZone,
  };
  const wall = wallOf(value);
  const zoned = wall ? resolveContentScheduleWallTime(wall, timeZone) : null;

  return zoned?.kind === "ambiguous"
    ? {
        ...value,
        pick:
          zoned.earlier.getTime() === instant.getTime() ? "earlier" : "later",
      }
    : value;
};
