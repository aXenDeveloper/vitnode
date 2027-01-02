import type { Context } from "hono";

import { drizzle } from "drizzle-orm/pg-proxy";
import { describe, expect, it } from "vitest";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import {
  commentsOn,
  decision,
  defineFeature,
  ref,
  steps,
  text,
} from "@/feature";

import type { FeatureScope } from "./context";

import { resolveFeature } from "./define";
import {
  answererOf,
  buildFeatureNotifications,
  rowTitle,
  statusColumnsOf,
} from "./notify";
import { buildFeatureTables } from "./tables";

const feature = resolveFeature(
  "trips",
  defineFeature({
    tables: {
      trips: {
        columns: { name: text() },
        create: "member",
        read: "everyone",
        rowPages: true,
      },
      seats: {
        columns: {
          status: decision({ by: "parentOwner" }),
          trip: ref("trips"),
        },
        create: "member",
        read: "parentOwner",
      },
      orders: {
        columns: { item: text(), status: steps(["new", "Ready"]) },
        create: "member",
        read: "owner",
      },
      comments: commentsOn("trips"),
    },
    title: "Trips",
  }),
);
const runtime = {
  feature,
  pg: buildFeatureTables(feature),
  timeZone: "UTC",
};
const tableIn = (name: string) => {
  const table = feature.tables.get(name);
  if (!table) throw new Error(`No table ${name}`);

  return table;
};

const AUTHOR = 7;
const TRAVELLER = 8;
const STAFF = 3;

type Rows = Record<string, Record<string, unknown>[]>;

const trip = { id: 1, name: "Alps", userId: AUTHOR };
const seat = (id: number, status: string) => ({
  id,
  status,
  trip: 1,
  userId: TRAVELLER,
});

/** A request of `viewer` on a site that has `rows` and one moderator. */
const siteOf = (rows: Rows, publish?: () => never) => {
  const published: Record<string, unknown>[] = [];
  const errors: string[] = [];
  const answers: Rows = {
    core_moderators_permissions: [
      { permissions: [], roleId: null, unrestricted: true, userId: STAFF },
    ],
    core_users: [{ id: STAFF, roleId: 2, userId: STAFF }],
    ...rows,
  };
  const db = drizzle(async (sql, params) => {
    const table = /from "(\w+)"/.exec(sql)?.[1] ?? "";
    const columns = [
      ...sql.slice(0, sql.indexOf(" from ")).matchAll(/"(\w+)"(?=,|$)/g),
    ].map(([, name]) => name);
    const byId = table.startsWith("app_")
      ? (answers[table] ?? []).filter(({ id }) => params.includes(id))
      : (answers[table] ?? []);

    return Promise.resolve({
      rows: byId.map(row => columns.map(name => row[name] ?? null)),
    });
  });
  const variables: Record<string, unknown> = {
    db,
    log: {
      error: async (message: string) => {
        errors.push(message);

        return Promise.resolve();
      },
    },
    notifications: {
      publish: async ({
        data,
        recipients,
        type,
      }: {
        data: { title: string; url: string; value?: string };
        recipients: number[];
        type: { id: string };
      }) => {
        publish?.();
        published.push({
          recipients,
          title: data.title,
          type: type.id,
          url: data.url,
          ...(data.value === undefined ? {} : { value: data.value }),
        });

        return Promise.resolve({ duplicate: false, eventId: 1 });
      },
    },
  };
  const c = {
    get: (key: string) => variables[key],
  } as unknown as Context<EnvVitNode>;

  return { c, errors, published };
};

const scopeOf = (
  viewerId: number,
  touched: FeatureScope["touched"] = [],
): FeatureScope =>
  ({
    ...runtime,
    touched,
    viewer: { id: viewerId, name: "Ada", staff: viewerId === STAFF },
  }) as unknown as FeatureScope;

const before = (id: number, userId: number, status: string) => ({
  createdAt: "",
  id,
  status,
  userId,
});

describe("who is told", () => {
  it("names who answers the rows of a table", () => {
    expect(
      ["trips", "seats", "orders", "comments"].map(name =>
        answererOf(tableIn(name)),
      ),
    ).toEqual([null, "parentOwner", "staff", "parentOwner"]);
  });

  it("counts only what others decide as a status", () => {
    expect(
      ["trips", "seats", "orders", "comments"].map(name =>
        statusColumnsOf(tableIn(name)),
      ),
    ).toEqual([[], ["status"], ["status"], []]);
  });

  it("calls a row what it refers to when it has no name", () => {
    const parent = { createdAt: "", id: 1, name: "Alps", userId: AUTHOR };

    expect(
      rowTitle(feature, tableIn("seats"), {
        createdAt: "",
        id: 4,
        trip: parent,
        userId: TRAVELLER,
      }),
    ).toBe("Alps");
  });
});

describe("buildFeatureNotifications", () => {
  const notify = buildFeatureNotifications([runtime]);

  it("tells whoever answers about a new row", async () => {
    const { c, published } = siteOf({
      app_trips_orders: [
        { id: 5, item: "Map", status: "new", userId: TRAVELLER },
      ],
      app_trips_seats: [seat(4, "pending")],
      app_trips_trips: [trip],
    });
    await notify.added(c, runtime, "seats", 4);
    await notify.added(c, runtime, "orders", 5);
    await notify.added(c, runtime, "trips", 1);

    expect(published).toEqual([
      {
        recipients: [AUTHOR],
        title: "Alps",
        type: "features.added",
        url: "/trips",
      },
      {
        recipients: [STAFF],
        title: "Map",
        type: "features.added",
        url: "/trips",
      },
    ]);
  });

  it("tells the authors of every row an answer changed", async () => {
    const { c, published } = siteOf({
      app_trips_seats: [seat(4, "approved"), seat(6, "rejected")],
      app_trips_trips: [trip],
    });
    await notify.changed(
      c,
      scopeOf(AUTHOR, [{ id: 6, table: "seats" }]),
      "seats",
      before(4, TRAVELLER, "pending"),
    );

    expect(published).toMatchObject([
      { recipients: [TRAVELLER], type: "features.status", value: "approved" },
      { recipients: [TRAVELLER], type: "features.status", value: "rejected" },
    ]);
  });

  it("tells staff when the author changes the status", async () => {
    const { c, published } = siteOf({
      app_trips_orders: [
        { id: 5, item: "Map", status: "Ready", userId: TRAVELLER },
      ],
    });
    await notify.changed(
      c,
      scopeOf(TRAVELLER),
      "orders",
      before(5, TRAVELLER, "new"),
    );

    expect(published).toMatchObject([{ recipients: [STAFF] }]);
  });

  it("says nothing when the status stays, or a guest wrote the row", async () => {
    const { c, published } = siteOf({
      app_trips_orders: [
        { id: 5, item: "Map", status: "new", userId: TRAVELLER },
        { id: 6, item: "Map", status: "Ready", userId: null },
      ],
    });
    await notify.changed(
      c,
      scopeOf(STAFF),
      "orders",
      before(5, TRAVELLER, "new"),
    );
    await notify.changed(c, scopeOf(STAFF), "orders", {
      ...before(6, 0, "new"),
      userId: null,
    });

    expect(published).toEqual([]);
  });

  it("keeps what was saved when nobody can be told", async () => {
    const { c, errors } = siteOf(
      { app_trips_seats: [seat(4, "pending")], app_trips_trips: [trip] },
      () => {
        throw new Error("down");
      },
    );
    await notify.added(c, runtime, "seats", 4);

    expect(errors).toEqual(["Feature notification failed: down"]);
  });

  it("shows a notification only to who is part of the row", async () => {
    const { c } = siteOf({
      app_trips_orders: [
        { id: 5, item: "Map", status: "new", userId: TRAVELLER },
      ],
      app_trips_seats: [seat(4, "pending")],
      app_trips_trips: [trip],
    });
    const visible = async (table: string, id: number) =>
      await notify.types[1].access?.({
        c,
        data: {
          feature: "trips",
          id,
          place: "",
          table,
          title: "",
          url: "/trips",
          value: "",
        },
        subject: null,
        userIds: [STAFF, AUTHOR, TRAVELLER, 99],
      });

    expect(await visible("seats", 4)).toEqual([AUTHOR, TRAVELLER]);
    expect(await visible("orders", 5)).toEqual([STAFF, TRAVELLER]);
    expect(await visible("orders", 404)).toEqual([]);
  });
});
