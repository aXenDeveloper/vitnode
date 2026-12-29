import { describe, expect, it } from "vitest";

import {
  defaultTopicSchedule,
  resolveTopicSchedule,
  topicScheduleFromState,
  type TopicScheduleValue,
} from "./topic-schedule-value";

const limits = { limits: { maxLeadDays: 365, minLeadMinutes: 5 }, skewMs: 0 };
const NOW = Date.parse("2027-03-01T12:00:00.000Z");
const later = (
  date: string,
  time: string,
  pick: TopicScheduleValue["pick"] = null,
): TopicScheduleValue => ({
  date,
  mode: "later",
  pick,
  time,
  timeZone: "Europe/Warsaw",
});

describe("resolveTopicSchedule", () => {
  it("posts now without asking anything", () => {
    expect(
      resolveTopicSchedule({ ...later("", ""), mode: "now" }, limits, NOW),
    ).toEqual({ kind: "now" });
  });

  it("sends one instant with the zone's offset for an ordinary time", () => {
    expect(
      resolveTopicSchedule(later("2027-06-01", "09:00"), limits, NOW),
    ).toEqual({
      instant: new Date("2027-06-01T07:00:00.000Z"),
      kind: "ready",
      request: {
        publishAt: "2027-06-01T09:00:00+02:00",
        timeZone: "Europe/Warsaw",
      },
    });
  });

  it("stops at the spring gap instead of shifting the time silently", () => {
    expect(
      resolveTopicSchedule(later("2027-03-28", "02:30"), limits, NOW).kind,
    ).toBe("gap");
  });

  it("asks which repeated autumn hour, then sends the one picked", () => {
    expect(
      resolveTopicSchedule(later("2027-10-31", "02:30"), limits, NOW).kind,
    ).toBe("ambiguous");
    expect(
      resolveTopicSchedule(later("2027-10-31", "02:30", "later"), limits, NOW),
    ).toMatchObject({
      kind: "ready",
      request: { publishAt: "2027-10-31T02:30:00+01:00" },
    });
  });

  it.each([
    ["incomplete", later("", "09:00")],
    ["too_soon", later("2027-03-01", "13:04")],
    ["too_late", later("2028-03-02", "13:00")],
  ])("reports %s", (kind, value) => {
    expect(resolveTopicSchedule(value, limits, NOW).kind).toBe(kind);
  });

  it("measures lead time on the server's clock", () => {
    // 13:10 Warsaw is 10 minutes ahead locally, but the server is 6 minutes
    // ahead of this browser - so only 4 minutes ahead where it counts.
    expect(
      resolveTopicSchedule(
        later("2027-03-01", "13:10"),
        { ...limits, skewMs: 6 * 60_000 },
        NOW,
      ).kind,
    ).toBe("too_soon");
  });
});

describe("defaultTopicSchedule / topicScheduleFromState", () => {
  it("suggests the next quarter hour an hour from now, in the zone", () => {
    expect(defaultTopicSchedule("Europe/Warsaw", NOW)).toEqual(
      later("2027-03-01", "14:00"),
    );
  });

  it("reopens a saved request at its own wall time and settles a repeated hour", () => {
    expect(
      topicScheduleFromState(
        {
          publishAt: "2027-10-31T00:30:00.000Z",
          timeZone: "Europe/Warsaw",
        },
        "UTC",
        NOW,
      ),
    ).toEqual(later("2027-10-31", "02:30", "earlier"));
  });

  it("suggests a fresh time when the saved one has passed", () => {
    expect(
      topicScheduleFromState(
        { publishAt: "2027-02-01T09:00:00.000Z", timeZone: null },
        "Europe/Warsaw",
        NOW,
      ),
    ).toEqual(defaultTopicSchedule("Europe/Warsaw", NOW));
  });
});
