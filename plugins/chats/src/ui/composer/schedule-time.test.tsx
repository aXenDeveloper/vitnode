import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useScheduleTime } from "./schedule-time";

const open = (now: Date, initial?: string) => {
  vi.setSystemTime(now);

  return renderHook(() => useScheduleTime(initial)).result;
};
/** Tuesday; months count from 0, in the time zone of the browser. */
const TUESDAY = new Date(2026, 2, 10, 14, 20);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it.each([
  [
    "in the afternoon",
    TUESDAY,
    {
      later_today: new Date(2026, 2, 10, 17),
      monday: new Date(2026, 2, 16, 9),
      tomorrow: new Date(2026, 2, 11, 9),
    },
  ],
  [
    "late, when today is over",
    new Date(2026, 2, 10, 22, 30),
    {
      monday: new Date(2026, 2, 16, 9),
      tomorrow: new Date(2026, 2, 11, 9),
    },
  ],
  [
    "on a Sunday, when tomorrow is Monday",
    new Date(2026, 2, 15, 9),
    {
      later_today: new Date(2026, 2, 15, 11),
      tomorrow: new Date(2026, 2, 16, 9),
    },
  ],
  [
    "on a Monday, meaning the next one",
    new Date(2026, 2, 16, 9),
    {
      later_today: new Date(2026, 2, 16, 11),
      monday: new Date(2026, 2, 23, 9),
      tomorrow: new Date(2026, 2, 17, 9),
    },
  ],
])("offers times that make sense %s", (_when, now, expected) => {
  const { presets } = open(now).current;

  expect(Object.fromEntries(presets.map(({ date, id }) => [id, date]))).toEqual(
    expected,
  );
});

it("gives the chosen local time as UTC", () => {
  const time = open(TUESDAY);

  act(() => time.current.setValue("2026-03-10T18:45"));

  expect(time.current.check()).toBe(
    new Date(2026, 2, 10, 18, 45).toISOString(),
  );
});

it.each(["2026-03-10T14:21", "2026-03-09T09:00", ""])(
  "refuses %j, and says so until it is changed",
  value => {
    const time = open(TUESDAY);
    act(() => time.current.setValue(value));

    let checked: null | string = "";
    act(() => {
      checked = time.current.check();
    });
    expect(checked).toBeNull();
    expect(time.current.hasError).toBe(true);

    act(() => time.current.setValue("2026-03-11T09:00"));
    expect(time.current.hasError).toBe(false);
  },
);

it("checks against the clock when it is sent, not when the dialog opened", () => {
  const time = open(TUESDAY);
  act(() => time.current.setValue("2026-03-10T14:30"));

  vi.setSystemTime(new Date(2026, 2, 10, 14, 29));

  let checked: null | string = "";
  act(() => {
    checked = time.current.check();
  });
  expect(checked).toBeNull();
});
