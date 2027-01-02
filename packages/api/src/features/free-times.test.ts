import { drizzle } from "drizzle-orm/pg-proxy";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { datetime, defineFeature, int, ref, slot, steps } from "@/feature";

import type { FeatureScope } from "./context";

import { resolveFeature } from "./define";
import { claimSlot, freeTimes } from "./free-times";
import { buildFeatureTables } from "./tables";

const salon = resolveFeature(
  "salon",
  defineFeature({
    tables: {
      appointments: {
        columns: {
          service: ref("services"),
          stylist: ref("stylists"),
          at: slot({
            closed: "timeOff",
            lasts: "service.minutes",
            maxDays: 1,
            open: { Tue: "09:00-12:00" },
            per: "stylist",
          }),
          status: steps(["booked", "done"], { cancel: "cancelled" }),
        },
        create: "member",
        read: "owner",
      },
      services: { columns: { minutes: int() }, read: "everyone" },
      stylists: { columns: { age: int() }, read: "everyone" },
      timeOff: {
        columns: {
          from: datetime(),
          to: datetime(),
          stylist: ref("stylists", { optional: true }),
        },
        read: "staff",
      },
    },
    title: "Salon",
  }),
);

const scopeOf = () => {
  const asked: string[] = [];
  const db = drizzle(async sql => {
    asked.push(sql);
    const table = /from "app_salon_(\w+)"/.exec(sql)?.[1] ?? "";
    const rows: Record<string, unknown[][]> = {
      // An hour for somebody else, at nine.
      appointments: [[3, "2027-01-05 09:00:00+00"]],
      services: sql.includes('select "id", "minutes"') ? [[3, 60]] : [[30]],
      timeOff: [
        [1, "", 1, "2027-01-05 11:00:00+00", "2027-01-05 13:00:00+00", null],
      ],
    };

    return Promise.resolve({ rows: rows[table] ?? [] });
  });

  return {
    asked,
    scope: {
      db,
      feature: salon,
      pg: buildFeatureTables(salon),
      timeZone: "UTC",
      today: "2027-01-05",
      viewer: { id: 7, name: "Ada", staff: false },
    } as unknown as FeatureScope,
  };
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-01-05T06:00:00Z"), toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

const row = (time: string, status = "booked") => ({
  at: `2027-01-05T${time}:00.000Z`,
  service: { id: 2 },
  status,
  stylist: 4,
});

it("leaves out other bookings, each as long as it takes, and the time off", async () => {
  const { asked, scope } = scopeOf();

  expect(
    await freeTimes(scope, "appointments", { service: 2, stylist: 4 }),
  ).toEqual({
    "2027-01-05": ["2027-01-05T10:00:00.000Z", "2027-01-05T10:30:00.000Z"],
  });
  expect(asked[0]).toContain('"stylist" = ');
  expect(asked[0]).toContain("is distinct from 'cancelled'");
  // Time off without a stylist is everybody's.
  expect(asked.find(sql => sql.includes("timeOff"))).toContain("is null");
});

it("refuses a time that is not free, and waits for who was first", async () => {
  const { asked, scope } = scopeOf();

  await expect(
    claimSlot(scope, "appointments", row("10:30")),
  ).resolves.toBeUndefined();
  expect(asked[0]).toContain("pg_advisory_xact_lock");
  for (const time of ["09:30", "10:15", "11:00", "14:00"]) {
    await expect(
      claimSlot(scope, "appointments", row(time)),
    ).rejects.toMatchObject({ field: "at", status: 409 });
  }
  await expect(
    claimSlot(scope, "appointments", row("09:30", "cancelled")),
  ).resolves.toBeUndefined();
});

it("asks for what it goes by first", async () => {
  await expect(
    freeTimes(scopeOf().scope, "appointments", { service: 2 }),
  ).rejects.toMatchObject({ field: "stylist", status: 400 });
});
