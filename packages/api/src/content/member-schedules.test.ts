import { describe, expect, it } from "vitest";

import {
  canonicalContentScheduleTimeZone,
  CONTENT_MEMBER_SCHEDULE_CODES,
  contentMemberScheduleTimingError,
  formatContentScheduleInstant,
  parseContentMemberScheduleInstant,
  resolveContentScheduleWallTime,
} from "./member-schedules";

const NOW = new Date("2027-03-01T12:00:00.000Z");
const minutes = (value: number) => new Date(NOW.getTime() + value * 60_000);

describe("contentMemberScheduleTimingError", () => {
  it.each([
    ["an elapsed instant", minutes(-1), CONTENT_MEMBER_SCHEDULE_CODES.tooSoon],
    [
      "under five minutes ahead",
      minutes(4),
      CONTENT_MEMBER_SCHEDULE_CODES.tooSoon,
    ],
    ["exactly five minutes ahead", minutes(5), null],
    ["a year ahead", minutes(365 * 24 * 60), null],
    [
      "over a year ahead",
      minutes(365 * 24 * 60 + 1),
      CONTENT_MEMBER_SCHEDULE_CODES.tooLate,
    ],
    [
      "an invalid date",
      new Date(Number.NaN),
      CONTENT_MEMBER_SCHEDULE_CODES.invalidTime,
    ],
  ])("answers %s", (_label, publishAt, expected) => {
    expect(contentMemberScheduleTimingError({ now: NOW, publishAt })).toBe(
      expected,
    );
  });
});

describe("parseContentMemberScheduleInstant", () => {
  it.each([
    ["2027-06-01T09:00:00Z", "2027-06-01T09:00:00.000Z"],
    ["2027-06-01T09:00:00+02:00", "2027-06-01T07:00:00.000Z"],
    ["2027-06-01T09:00:00.500-03:30", "2027-06-01T12:30:00.500Z"],
  ])("reads %s as one instant", (value, expected) => {
    expect(parseContentMemberScheduleInstant(value)?.toISOString()).toBe(
      expected,
    );
  });

  it.each(["2027-06-01T09:00:00", "2027-06-01", "next friday", ""])(
    "refuses %j, which names no single instant",
    value => {
      expect(parseContentMemberScheduleInstant(value)).toBeNull();
    },
  );
});

describe("canonicalContentScheduleTimeZone", () => {
  it.each([
    ["Europe/Warsaw", "Europe/Warsaw"],
    ["UTC", "UTC"],
    ["Mars/Olympus", null],
    ["", null],
  ])("%j -> %j", (zone, expected) => {
    expect(canonicalContentScheduleTimeZone(zone)).toBe(expected);
  });
});

describe("resolveContentScheduleWallTime in Europe/Warsaw", () => {
  const zone = "Europe/Warsaw";

  it("resolves an ordinary time to one instant", () => {
    expect(
      resolveContentScheduleWallTime(
        { day: 1, hour: 9, minute: 0, month: 6, year: 2027 },
        zone,
      ),
    ).toEqual({ instant: new Date("2027-06-01T07:00:00.000Z"), kind: "exact" });
  });

  it("reports the spring gap instead of guessing, suggesting the shifted time", () => {
    expect(
      resolveContentScheduleWallTime(
        { day: 28, hour: 2, minute: 30, month: 3, year: 2027 },
        zone,
      ),
    ).toEqual({ kind: "gap", next: new Date("2027-03-28T01:30:00.000Z") });
  });

  it("reports both instants of the repeated autumn hour", () => {
    expect(
      resolveContentScheduleWallTime(
        { day: 31, hour: 2, minute: 30, month: 10, year: 2027 },
        zone,
      ),
    ).toEqual({
      earlier: new Date("2027-10-31T00:30:00.000Z"),
      kind: "ambiguous",
      later: new Date("2027-10-31T01:30:00.000Z"),
    });
  });
});

describe("formatContentScheduleInstant", () => {
  it.each([
    ["2027-10-31T00:30:00.000Z", "Europe/Warsaw", "2027-10-31T02:30:00+02:00"],
    ["2027-10-31T01:30:00.000Z", "Europe/Warsaw", "2027-10-31T02:30:00+01:00"],
    [
      "2027-06-01T07:00:00.000Z",
      "America/St_Johns",
      "2027-06-01T04:30:00-02:30",
    ],
    ["2027-06-01T07:00:00.000Z", "UTC", "2027-06-01T07:00:00+00:00"],
  ])("%s in %s keeps the offset of that date", (instant, zone, expected) => {
    const formatted = formatContentScheduleInstant(new Date(instant), zone);

    expect(formatted).toBe(expected);
    expect(parseContentMemberScheduleInstant(formatted)?.toISOString()).toBe(
      instant,
    );
  });
});
