import { describe, expect, it } from "vitest";

import { isAtThatTime, listWhole, momentAt } from "./times";

describe("momentAt", () => {
  it.each([
    ["2027-01-05", "09:00", "2027-01-05T08:00:00.000Z"],
    ["2027-07-05", "09:00", "2027-07-05T07:00:00.000Z"],
    // The night the clocks go forward, before and after.
    ["2027-03-28", "01:30", "2027-03-28T00:30:00.000Z"],
    ["2027-03-28", "03:30", "2027-03-28T01:30:00.000Z"],
  ])("reads the clock of Warsaw on %s at %s", (day, time, moment) => {
    expect(new Date(momentAt(day, time, "Europe/Warsaw")).toISOString()).toBe(
      moment,
    );
  });
});

describe("isAtThatTime", () => {
  const inDays = (days: number) =>
    new Date(Date.now() + days * 86_400_000).toISOString();

  it("counts today as upcoming, and a moment until it has passed", () => {
    const today = inDays(0).slice(0, 10);

    expect(isAtThatTime({ kind: "date" }, today, "upcoming", "UTC")).toBe(true);
    expect(
      isAtThatTime({ kind: "datetime" }, inDays(-0.01), "past", "UTC"),
    ).toBe(true);
    expect(isAtThatTime({ kind: "datetime" }, null, "past", "UTC")).toBe(false);
  });
});

describe("listWhole", () => {
  const page = (where: Record<string, unknown>) => ({
    table: "matches",
    where,
  });
  const upcoming = page({ kickoff: "upcoming" });

  it("takes a page for all, or one for each side of now", () => {
    expect(listWhole([page({})], "matches")).toBe(true);
    expect(listWhole([upcoming, page({ kickoff: "past" })], "matches")).toBe(
      true,
    );
    expect(listWhole([upcoming], "matches")).toBe(false);
    expect(
      listWhole([upcoming, page({ home: true, kickoff: "past" })], "matches"),
    ).toBe(false);
    expect(listWhole([page({})], "teams")).toBe(false);
  });
});
