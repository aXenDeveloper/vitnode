import { describe, expect, it } from "vitest";

import {
  choice,
  date,
  datetime,
  defineFeature,
  flag,
  int,
  ref,
  text,
} from "@/feature";
import { resolveFeature } from "@/features/define";
import { todayIn, valueSchema } from "@/features/schema";

import { columnValue, inOrder, otherValue, rowValues } from "./feature-values";

const feature = resolveFeature(
  "classes",
  defineFeature({
    tables: {
      signups: {
        columns: { class: ref("classes", { max: "places" }) },
        create: "member",
        read: "member",
      },
      // Referred to above, declared below.
      classes: {
        columns: {
          cancelled: flag({ default: false }),
          code: text({ max: 6, unique: true }),
          day: date({ from: "tomorrow", maxDays: 7 }),
          level: choice(["Easy", "Hard"]),
          note: text({ optional: true }),
          places: int({ max: 30, min: 1 }),
          title: text({ max: 80, min: 30 }),
        },
        read: "everyone",
        seed: [
          {
            code: "a",
            day: "2020-01-01",
            level: "Hard",
            places: 12,
            title: "Yoga for everybody who is new to it",
          },
        ],
      },
    },
    title: "Classes",
  }),
);
const classes = [...feature.tables.values()].find(
  ({ name }) => name === "classes",
);
if (!classes) throw new Error("No classes");
const values = (round: number) =>
  rowValues(classes, { placeColumns: ["places"], round, timeZone: "UTC" });

describe("rowValues", () => {
  it("prefers the seed, without its dates and unique values", () => {
    expect(values(0)).toMatchObject({
      level: "Hard",
      places: 2,
      title: "Yoga for everybody who is new to it",
    });
    expect(values(0).day).not.toBe("2020-01-01");
    expect(values(0).code).not.toBe("a");
  });

  it("leaves defaults and optional columns to the feature", () => {
    expect(Object.keys(values(0))).not.toContain("cancelled");
    expect(Object.keys(values(0))).not.toContain("note");
  });

  it("ends after it starts", () => {
    const { tables } = resolveFeature(
      "salon",
      defineFeature({
        tables: {
          timeOff: {
            columns: { from: datetime(), to: datetime() },
            read: "staff",
          },
        },
        title: "Salon",
      }),
    );
    const { from, to } = rowValues(tables.get("timeOff") ?? classes, {
      round: 0,
      timeZone: "UTC",
    });

    expect(Date.parse(String(to))).toBeGreaterThan(Date.parse(String(from)));
  });

  it("fills in what its default leaves empty", () => {
    const { tables } = resolveFeature(
      "orders",
      defineFeature({
        tables: {
          orders: {
            columns: {
              name: text({ default: "" }),
              size: text({ default: "M" }),
            },
            create: "member",
            read: "owner",
          },
        },
        title: "Orders",
      }),
    );
    const orders = [...tables.values()][0];

    expect(
      Object.keys(rowValues(orders, { round: 0, timeZone: "UTC" })),
    ).toEqual(["name"]);
  });

  it("makes values the columns accept, and unique ones differ", () => {
    const codes = new Set<unknown>();
    for (let round = 0; round < 30; round += 1) {
      const row = values(round);
      codes.add(row.code);
      for (const [key, value] of Object.entries(row)) {
        const result = valueSchema(
          key,
          classes.columns[key],
          todayIn("UTC"),
        ).safeParse(value);
        expect(result.success, `${key}: ${String(value)}`).toBe(true);
      }
    }
    expect(codes.size).toBe(30);
  });
});

it("picks open days after the notice", () => {
  const column = date({ closed: ["Sat", "Sun"], from: 2, maxDays: 9 });
  const days = Array.from({ length: 9 }, (_, round) =>
    columnValue(column, { round, timeZone: "UTC" }),
  );

  for (const day of days) {
    expect(
      valueSchema("day", column, todayIn("UTC")).safeParse(day).success,
    ).toBe(true);
  }
  expect(new Set(days).size).toBeGreaterThan(4);
});

describe("otherValue", () => {
  it("finds another value, or says that there is none", () => {
    const { level } = classes.columns;

    expect(otherValue(level, "Easy", "UTC")).toBe("Hard");
    expect(
      otherValue({ ...level, options: ["Easy"] }, "Easy", "UTC"),
    ).toBeUndefined();
  });
});

describe("inOrder", () => {
  it("puts a table after those it refers to", () => {
    expect(inOrder(feature.tables).map(({ name }) => name)).toEqual([
      "classes",
      "signups",
    ]);
  });
});
