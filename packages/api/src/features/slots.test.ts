import { describe, expect, it } from "vitest";

import {
  date,
  datetime,
  defineFeature,
  int,
  ref,
  slot,
  steps,
  text,
} from "@/feature";

import type { AnyFeatureRow } from "./define";

import { resolveFeature } from "./define";
import { closedColumns, slotOf, timesLeft } from "./slots";

const HOUR = 3_600_000;
const open = {
  "Tue-Fri": ["09:00-12:00", "13:00-15:00"],
  Sat: "09:00-10:00",
} as const;

const salon = (rule: Partial<Parameters<typeof slot>[0]> = {}) =>
  resolveFeature(
    "salon",
    defineFeature({
      tables: {
        appointments: {
          columns: {
            service: ref("services"),
            at: slot({
              closed: "timeOff",
              lasts: "service.minutes",
              open,
              ...rule,
            }),
            status: steps(["booked", "done"], { cancel: "cancelled" }),
          },
          create: "member",
          read: "owner",
        },
        services: {
          columns: { minutes: int(), name: text() },
          read: "everyone",
        },
        timeOff: {
          columns: { from: datetime(), to: datetime() },
          read: "staff",
        },
      },
      title: "Salon",
    }),
  );
const tableOf = (feature: ReturnType<typeof salon>) => {
  const table = feature.tables.get("appointments");
  if (!table) throw new Error("No appointments");

  return table;
};
const ruleOf = (feature = salon()) => {
  const found = slotOf(tableOf(feature));
  if (!found) throw new Error("No slot");

  return found;
};

describe("timesLeft", () => {
  // A Monday. The clocks of Warsaw go forward on Sunday 2027-03-28.
  const now = Date.parse("2027-03-22T08:00:00Z");
  const left = (
    {
      busy = [],
      minutes = 60,
    }: { busy?: [string, string][]; minutes?: number } = {},
    at = now,
  ) =>
    timesLeft(
      { maxDays: 9, rule: ruleOf().rule },
      {
        busy: busy.map(([start, end]) => ({
          end: Date.parse(end),
          start: Date.parse(start),
        })),
        minutes,
        now: at,
        timeZone: "Europe/Warsaw",
      },
    );

  it("offers what fits into the hours of each open day, across a clock change", () => {
    const days = left();

    expect(Object.keys(days)).toEqual([
      "2027-03-23",
      "2027-03-24",
      "2027-03-25",
      "2027-03-26",
      "2027-03-27",
      "2027-03-30",
    ]);
    expect(days["2027-03-23"]).toEqual(
      [
        "08:00",
        "08:30",
        "09:00",
        "09:30",
        "10:00",
        "12:00",
        "12:30",
        "13:00",
      ].map(time => `2027-03-23T${time}:00.000Z`),
    );
    expect(days["2027-03-27"]).toHaveLength(1);
    expect(days["2027-03-30"][0]).toBe("2027-03-30T07:00:00.000Z");
  });

  it("leaves out what runs into something taken, and what has begun", () => {
    const busy: [string, string][] = [
      ["2027-03-23T09:00:00Z", "2027-03-23T10:00:00Z"],
    ];
    const noon = Date.parse("2027-03-23T11:00:00Z");

    expect(left({ busy })["2027-03-23"].slice(0, 2)).toEqual([
      "2027-03-23T08:00:00.000Z",
      "2027-03-23T10:00:00.000Z",
    ]);
    expect(left({}, noon + HOUR)["2027-03-23"]).toEqual([
      "2027-03-23T12:30:00.000Z",
      "2027-03-23T13:00:00.000Z",
    ]);
  });

  it("offers nothing that takes longer than it is open", () => {
    expect(left({ minutes: 240 })).toEqual({});
  });
});

describe("cancelBefore", () => {
  const row = (hours: number) =>
    ({
      at: new Date(Date.now() + hours * HOUR).toISOString(),
      status: "booked",
    }) as unknown as AnyFeatureRow;
  const cancel = (
    rule: Parameters<typeof salon>[0],
    hours: number,
    staff = false,
  ) => {
    const args = {
      row: row(hours),
      staff,
      today: "",
      user: { id: 1, name: "" },
    };

    return tableOf(salon(rule)).actions.cancel.if?.(args);
  };

  it("lets members cancel until then, and staff always", () => {
    expect(cancel({ cancelBefore: "2 days" }, 49)).toBe(true);
    expect(cancel({ cancelBefore: "2 days" }, 47)).toBe(
      "This can only be changed until 2 days before.",
    );
    expect(cancel({ cancelBefore: "2 days" }, 47, true)).toBe(true);
  });

  it("ends when it begins without one", () => {
    expect(cancel({}, 1)).toBe(true);
    expect(cancel({}, -1)).toBe("It’s too late to change this.");
  });
});

it("knows what takes times out: whole days, or from and to", () => {
  expect(closedColumns({ columns: { day: date() } })).toEqual({ day: "day" });
  expect(
    closedColumns({ columns: { start: datetime(), end: datetime() } }),
  ).toEqual({
    from: "start",
    to: "end",
  });
  expect(closedColumns({ columns: { name: text() } })).toBeUndefined();
});

it.each([
  [{ open: {} }, "open says when it is open"],
  [{ open: { Funday: "09:00-10:00" } }, 'names "Funday"'],
  [{ open: { Mon: "9-17" } }, 'Write it like "09:00-17:00"'],
  [{ open: { Mon: "17:00-09:00" } }, 'Write it like "09:00-17:00"'],
  [{ lasts: "service.name" }, 'like "service.minutes"'],
  [{ per: "service.minutes" }, "must name a ref() column"],
  [{ closed: "services" }, "two datetime() columns"],
  [{ cancelBefore: "a while" }, 'Write it like "2 days"'],
  [{ every: 1 }, "at least 5"],
  [{ maxDays: 1000 }, "up to 180"],
])("says what is wrong with %j", (rule, message) => {
  expect(() => salon(rule as never)).toThrow(message);
});
