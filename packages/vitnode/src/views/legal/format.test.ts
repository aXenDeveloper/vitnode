import { describe, expect, it } from "vitest";

import { formatLegalDate, languageName } from "./format";

const DATE = "2027-06-01T07:00:00.000Z";

describe("formatLegalDate", () => {
  it.each([
    ["en-US", "Europe/Warsaw", /June 1, 2027.*09:00.*GMT\+2/],
    ["en-US", "UTC", /June 1, 2027.*07:00.*UTC/],
    ["pl", "Europe/Warsaw", /1 czerwca 2027.*09:00/],
  ])(
    "spells out the date, time and zone in %s for %s",
    (locale, timeZone, expected) => {
      // Regression: `dateStyle`/`timeStyle` with `timeZoneName` throws a
      // TypeError, which crashed every page showing an effective date.
      expect(formatLegalDate(DATE, locale, timeZone)).toMatch(expected);
    },
  );

  it("formats a Date and its ISO string alike", () => {
    expect(formatLegalDate(new Date(DATE), "en-US", "UTC")).toBe(
      formatLegalDate(DATE, "en-US", "UTC"),
    );
  });

  it("formats without an explicit time zone", () => {
    expect(() => formatLegalDate(DATE, "en-US")).not.toThrow();
  });
});

describe("languageName", () => {
  it.each([
    ["pl", "en", "Polish"],
    ["en", "pl", "angielski"],
    ["not a language!", "en", "not a language!"],
  ])("names %s in %s as %s", (code, locale, expected) => {
    expect(languageName(code, locale)).toBe(expected);
  });
});
