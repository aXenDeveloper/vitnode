import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import {
  cart,
  choice,
  date,
  decision,
  datetime,
  defineFeature,
  flag,
  int,
  number,
  ref,
  steps,
  text,
} from "@/feature";

import type { ResolvedFeature, ResolvedRule } from "./define";

import { featureViewOf } from "./client";
import { resolveFeature } from "./define";
import { seedSearchStatement } from "./search";
import { seedStatements } from "./seed";
import { featureSchema } from "./tables";
import { createFieldsOf, parseFeatureValues, updateFieldsOf } from "./write";

const ideas = {
  columns: {
    title: text({ max: 20 }),
    status: choice(["open", "done"], { default: "open" }),
  },
  create: "member",
  read: "everyone",
} as const;

const tableIn = (tables: ResolvedFeature["tables"], name: string) => {
  const table = tables.get(name);
  if (!table) throw new Error(`No table ${name}`);

  return table;
};

const problem = (tables: Record<string, unknown>, rest = {}) => {
  try {
    resolveFeature("ideas", { tables, title: "Ideas", ...rest });
  } catch (error) {
    return (error as Error).message;
  }

  return null;
};

describe("resolveFeature", () => {
  it("leaves every change to staff that the declaration does not open", () => {
    const { tables } = resolveFeature(
      "ideas",
      defineFeature({
        tables: { ideas: { columns: { title: text() }, read: "everyone" } },
        title: "Ideas",
      }),
    );

    expect(tables.get("ideas")).toMatchObject({
      create: { by: "staff" },
      remove: { by: "staff" },
      update: { by: "staff" },
    });
  });

  it.each([
    [{}, "at least one table"],
    [
      { ideas: { ...ideas, read: "public" } },
      "Use everyone, staff, owner, parentOwner, member, ",
    ],
    [{ ideas: { ...ideas, create: "anyone" } }, "tables.ideas.create"],
    [{ ideas: { ...ideas, create: "owner" } }, "nobody owns a row before"],
    [{ ideas: { ...ideas, delete: "owner" } }, "no option `delete`"],
    [
      { ideas: { ...ideas, columns: { title: text } } },
      "tables.ideas.columns.title is not a column",
    ],
    [
      { ideas: { ...ideas, columns: { userId: int() } } },
      "every row already has `userId`",
    ],
    [
      {
        ideas: {
          ...ideas,
          columns: { title: { ...text(), maxLength: 5 } },
        },
      },
      "no option `maxLength`",
    ],
    [
      { ideas: { ...ideas, update: { by: "owner", fields: ["name"] } } },
      'update.fields names "name"',
    ],
    [
      {
        ideas: { ...ideas, authorJoins: "votes" },
        votes: { columns: { idea: ref("idea") }, read: "everyone" },
      },
      'refers to "idea", which is not a table of this feature. Use one of: ideas, votes.',
    ],
    [
      { ideas: { ...ideas, seed: [{ title: "A title that is too long" }] } },
      "tables.ideas.seed[0]",
    ],
    [
      {
        ideas: {
          ...ideas,
          columns: { day: { ...date(), closed: ["Monday"] } },
        },
      },
      'closed takes weekdays: Sun, Mon, Tue, Wed, Thu, Fri, Sat, e.g. closed: ["Mon"]',
    ],
    [
      { ideas: { ...ideas, columns: { day: date({ from: -1 }) } } },
      '"today", "tomorrow" or a number of days',
    ],
    [
      { ideas: { ...ideas, columns: { day: date({ from: 9, maxDays: 7 }) } } },
      "no date is left",
    ],
    [
      { ideas: { ...ideas, columns: { state: steps(["new"]) } } },
      "needs at least two steps",
    ],
    [
      {
        ideas: {
          ...ideas,
          columns: { state: steps(["new", "done"], { cancel: "done" }) },
        },
      },
      "`cancel` is one of them: new, done, done",
    ],
    [
      { ideas: { ...ideas, columns: { title: text({ ask: false }) } } },
      "is never asked for, so it needs a `default`",
    ],
    [{ ideas: { ...ideas, check: true } }, "tables.ideas.check is a function"],
    [
      {
        ideas,
        offers: {
          columns: {
            idea: ref("ideas"),
            state: decision({ also: { idea: { status: "done" } } }),
          },
          read: "owner",
        },
      },
      'also.idea needs idea: ref("…", { where: { status: … } })',
    ],
    [
      {
        ideas,
        votes: {
          columns: { idea: ref("ideas", { where: { state: "open" } }) },
          read: "everyone",
        },
      },
      'where names "state", which is not a choice(), steps(), flag() or int() column of ideas',
    ],
    [
      {
        ideas,
        votes: {
          columns: { idea: ref("ideas", { where: { status: "new" } }) },
          read: "everyone",
        },
      },
      "choose one of open, done",
    ],
    [
      {
        ideas: {
          ...ideas,
          columns: { day: date() },
          seed: [{ day: "in two days" }],
        },
      },
      "Or a number of days from now, e.g. 2.",
    ],
  ])("says what to change in %j", (tables, message) => {
    const actual = problem(tables);

    expect(actual).toContain("src/features/ideas/server.ts: ");
    expect(actual).toContain(message);
  });

  it("refuses an icon and a folder name that can't work", () => {
    expect(problem({ ideas }, { icon: "light" })).toContain("lightbulb");
    expect(() => resolveFeature("My_Ideas", {})).toThrow("lowercase letters");
    expect(() => resolveFeature("api", {})).toThrow("taken by VitNode");
  });
});

describe("the columns a member fills in", () => {
  const { tables } = resolveFeature(
    "ideas",
    defineFeature({
      tables: {
        ideas: {
          columns: {
            amount: int({ default: 1, max: 5, min: 1 }),
            anonymous: flag(),
            kind: choice(["bug", "wish"], { ask: true, default: "wish" }),
            pinned: flag({ default: false }),
            score: int({ default: 0 }),
            status: choice(["open", "done"], { default: "open" }),
          },
          create: "member",
          read: "everyone",
          update: { by: "staff", fields: ["status", "score"] },
        },
      },
      title: "Ideas",
    }),
  );
  const table = tableIn(tables, "ideas");

  it("leaves out what the server decides", () => {
    expect(createFieldsOf(table)).toEqual(["amount", "anonymous", "kind"]);
    expect(updateFieldsOf(table, true)).toEqual(["score", "status"]);
  });

  it("refuses a member who sends one of those anyway", () => {
    expect(() =>
      parseFeatureValues(
        table,
        { amount: 1, anonymous: false, kind: "bug", status: "done" },
        {
          fields: createFieldsOf(table),
          partial: false,
          today: "2030-01-01",
        },
      ),
    ).toThrow('"status" can’t be set here');
  });
});

describe("a table only staff add to", () => {
  const { tables } = resolveFeature(
    "shop",
    defineFeature({
      tables: {
        cakes: {
          columns: {
            available: flag({ default: true }),
            rank: int({ ask: false, default: 0 }),
            size: choice(["S", "L"], { default: "L" }),
            state: steps(["draft", "live"]),
          },
          read: "everyone",
        },
      },
      title: "Shop",
    }),
  );
  const table = tableIn(tables, "cakes");

  it("asks for columns with a default too, but not for steps", () => {
    expect(createFieldsOf(table)).toEqual(["available", "size"]);
  });

  it("leaves steps to their buttons when a row is edited", () => {
    expect(updateFieldsOf(table, true)).toEqual(["available", "rank", "size"]);
  });
});

describe("decision", () => {
  const { tables } = resolveFeature(
    "shop",
    defineFeature({
      tables: {
        bikes: {
          columns: { state: choice(["free", "sold"], { default: "free" }) },
          create: "member",
          read: "everyone",
        },
        offers: {
          columns: {
            bike: ref("bikes", { where: { state: "free" } }),
            state: decision({
              also: { bike: { state: "sold" } },
              by: "parentOwner",
              labels: { approve: "Accept" },
              values: ["open", "accepted", "declined"],
            }),
          },
          create: "member",
          read: "parentOwner",
          update: "owner",
        },
      },
      title: "Shop",
    }),
  );
  const { actions, columns, update } = tableIn(tables, "offers");
  const ask = (
    { by = 1, state = "open", bike = "free" },
    { id = 2, staff = false } = {},
  ) =>
    Object.values(actions).map(action =>
      action.if?.({
        row: {
          bike: { createdAt: "", id: 1, state: bike, userId: 2 },
          createdAt: "",
          id: 1,
          state,
          userId: by,
        },
        staff,
        today: "2030-01-01",
        user: { id, name: "Ada" },
      }),
    );

  it("takes the row it is for, and gives it back", () => {
    expect(columns.state.default).toBe("open");
    expect(actions).toMatchObject({
      approve: {
        also: {
          bike: { state: "sold" },
          offers: { set: { state: "declined" }, where: { state: "open" } },
        },
        by: "parentOwner",
        label: "Accept",
        set: { state: "accepted" },
      },
      reject: { label: "Reject", set: { state: "declined" } },
      reopen: { also: { bike: { state: "free" } }, set: { state: "open" } },
    });
  });

  it("allows what fits the state, and nobody to decide on their own", () => {
    const closed = "It’s already accepted.";

    expect(ask({})).toEqual([true, true, "It isn’t accepted."]);
    expect(ask({ state: "declined" })).toEqual([
      true,
      "It’s already declined.",
      "It isn’t accepted.",
    ]);
    expect(ask({ bike: "sold" })[0]).toBe("This isn’t available right now.");
    expect(ask({ bike: "sold", state: "accepted" })).toEqual([
      closed,
      closed,
      true,
    ]);
    expect(new Set(ask({ by: 2 }))).toEqual(
      new Set(["You can’t decide on your own."]),
    );
    expect(ask({ by: 2 }, { staff: true })[0]).toBe(true);
  });

  it("closes the row to its author once decided", () => {
    const edit = (state: string) =>
      update.if?.({
        row: { createdAt: "", id: 1, state, userId: 1 },
        staff: false,
        today: "2030-01-01",
        user: { id: 1, name: "Ada" },
      });

    expect(edit("open")).toBe(true);
    expect(edit("declined")).toContain("already declined");
  });
});

describe("steps", () => {
  const { tables } = resolveFeature(
    "shop",
    defineFeature({
      tables: {
        orders: {
          actions: {
            collected: { by: "owner", label: "Got it", set: { paid: true } },
          },
          columns: {
            paid: flag({ default: false }),
            status: steps(["New", "Ready for pickup", "collected"], {
              cancel: "cancelled",
            }),
          },
          create: "member",
          labels: { cancel: "Cancel order" },
          read: "owner",
          remove: { by: "owner", if: () => true },
          update: "owner",
        },
      },
      title: "Shop",
    }),
  );
  const table = tableIn(tables, "orders");
  const ask = (rule: Pick<ResolvedRule, "if">, status: string, staff = true) =>
    rule.if?.({
      row: { createdAt: "", id: 1, status, userId: 7 },
      staff,
      today: "2030-01-01",
      user: { id: 7, name: "Leo" },
    });

  it("starts at the first and gives staff a button for each next one", () => {
    expect(table.columns.status).toMatchObject({
      default: "New",
      options: ["New", "Ready for pickup", "collected", "cancelled"],
    });
    expect(
      Object.entries(table.actions).map(([name, { by, label }]) => [
        name,
        by,
        label,
      ]),
    ).toEqual([
      ["readyForPickup", "staff", "Mark as ready for pickup"],
      ["collected", "owner", "Got it"],
      ["cancel", "owner", "Cancel order"],
    ]);
  });

  it("moves a row only from the step before", () => {
    const { readyForPickup } = table.actions;

    expect(ask(readyForPickup, "New")).toBe(true);
    expect(ask(readyForPickup, "collected")).toBe("It’s already collected.");
    expect(ask(readyForPickup, "cancelled")).toBe("It’s already cancelled.");
  });

  it("is called off by its author at first, by staff until the last step", () => {
    const { cancel } = table.actions;

    expect(ask(cancel, "New", false)).toBe(true);
    expect(ask(cancel, "Ready for pickup", false)).toMatch(/only staff/);
    expect(ask(cancel, "Ready for pickup")).toBe(true);
    expect(ask(cancel, "collected")).toBe("It’s already collected.");
    expect(ask(cancel, "cancelled")).toBe("It’s already cancelled.");
  });

  it("closes a row to its author after the first step, unless a rule has its own if", () => {
    expect(ask(table.update, "New", false)).toBe(true);
    expect(ask(table.update, "Ready for pickup", false)).toBe(
      "It’s already ready for pickup, so you can’t change it any more.",
    );
    expect(ask(table.update, "Ready for pickup")).toBe(true);
    expect(ask(table.remove, "collected", false)).toBe(true);
  });

  it("finds an action name for a step that has no usable one", () => {
    const { tables: others } = resolveFeature("tasks", {
      tables: {
        tasks: {
          columns: {
            review: steps(["new", "done"]),
            status: steps(["new", "update", "3D", "done"]),
          },
          read: "staff",
        },
      },
      title: "Tasks",
    });

    expect(Object.keys(tableIn(others, "tasks").actions)).toEqual([
      "done",
      "statusUpdate",
      "status3D",
      "statusDone",
    ]);
  });
});

describe("parseFeatureValues", () => {
  const { tables } = resolveFeature(
    "visits",
    defineFeature({
      tables: {
        visits: {
          columns: {
            day: date({ from: "tomorrow", maxDays: 30 }),
            note: text({ optional: true }),
          },
          create: "member",
          read: "owner",
        },
      },
      title: "Visits",
    }),
  );
  const parse = (input: Record<string, unknown>) =>
    parseFeatureValues(tableIn(tables, "visits"), input, {
      fields: ["day", "note"],
      partial: false,
      today: "2030-01-31",
    });

  it("counts days from the site's today", () => {
    expect(parse({ day: "2030-02-01", note: " " })).toEqual({
      day: "2030-02-01",
      note: null,
    });
    expect(() => parse({ day: "2030-01-31" })).toThrow();
    expect(() => parse({ day: "2030-01-01" })).toThrow();
    expect(() => parse({ day: "2030-03-03" })).toThrow();
    expect(() => parse({ day: "2030-02-30" })).toThrow();
    expect(() => parse({})).toThrow();
  });

  it("refuses days before the notice and closed weekdays", () => {
    const pickup = tableIn(
      resolveFeature("pickups", {
        tables: {
          pickups: {
            columns: { pickup: date({ closed: ["Sun", "Mon"], from: 2 }) },
            read: "owner",
          },
        },
        title: "Pickups",
      }).tables,
      "pickups",
    );
    // A Wednesday.
    const on = (day: string) =>
      parseFeatureValues(
        pickup,
        { pickup: day },
        { fields: ["pickup"], partial: false, today: "2030-01-02" },
      );

    expect(on("2030-01-04")).toEqual({ pickup: "2030-01-04" });
    expect(() => on("2030-01-03")).toThrow(
      "Pickup must be at least 2 days ahead.",
    );
    expect(() => on("2030-01-06")).toThrow(
      "Pickup can’t be a Sunday or Monday.",
    );
  });
});

describe("authorJoins", () => {
  const lobby = (remove: unknown, membersRemove: unknown = "owner") => {
    const { tables } = resolveFeature("lobby", {
      tables: {
        groups: {
          authorJoins: "members",
          columns: { name: text() },
          create: "member",
          read: "everyone",
          remove,
        },
        members: {
          columns: { group: ref("groups") },
          create: "member",
          read: "everyone",
          remove: membersRemove,
        },
      },
      title: "Lobby",
    });
    const row = { createdAt: "", group: { id: 1, userId: 7 }, id: 1 };

    return (userId: number, staff = false) =>
      tables.get("members")?.remove.if?.({
        row: { ...row, userId },
        staff,
        today: "2030-01-01",
        user: { id: userId, name: "Leo" },
      });
  };

  it("keeps whoever started something in it, and lets the others leave", () => {
    const leave = lobby("owner");

    expect(leave(7)).toMatch(/delete it instead/);
    expect(leave(8)).toBe(true);
    expect(leave(7, true)).toBe(true);
  });

  it("leaves it to a condition of the feature, and to who can't delete it", () => {
    expect(lobby("owner", { by: "owner", if: () => true })(7)).toBe(true);
    expect(lobby("staff")(7)).toBeUndefined();
  });
});

describe("what leaves the server", () => {
  const feature = resolveFeature(
    "ideas",
    defineFeature({
      tables: {
        ideas: {
          ...ideas,
          actions: {
            close: {
              by: "owner",
              if: ({ row }) => row.status === "open" || "secret reason",
              set: { status: "done" },
            },
          },
          seed: [{ title: "It's here" }],
        },
        votes: { columns: { idea: ref("ideas") }, read: "everyone" },
      },
      title: "Ideas",
    }),
  );

  it("keeps rules and starting rows out of the page's view", () => {
    const view = featureViewOf(feature, "UTC");

    expect(view.tables.ideas.actions).toEqual({ close: { label: "Close" } });
    expect(JSON.stringify(view)).not.toMatch(/secret reason|It's here/);
  });

  it("gives starting rows their author, who joins what they started", () => {
    const groups = resolveFeature(
      "lfg",
      defineFeature({
        tables: {
          groups: {
            authorJoins: "members",
            columns: { title: text() },
            read: "everyone",
            seed: [{ by: "Leo", title: "Ranked" }, { title: "Casual" }],
          },
          members: {
            columns: { group: ref("groups"), leader: flag({ default: false }) },
            read: "everyone",
          },
        },
        title: "Groups",
      }),
    );

    expect(seedStatements(groups).app_lfg_groups).toBe(
      [
        'INSERT INTO "app_lfg_groups" ("title", "userId") VALUES',
        // The newest is listed first, so the list starts with "Ranked".
        "('Casual', NULL),",
        `('Ranked', (SELECT "id" FROM "core_users" WHERE "name" = 'Leo' LIMIT 1));`,
        "--> statement-breakpoint",
        'INSERT INTO "app_lfg_members" ("group", "userId", "leader") SELECT "id", "userId", false FROM "app_lfg_groups" WHERE "userId" IS NOT NULL;',
        "--> statement-breakpoint",
        seedSearchStatement(groups, tableIn(groups.tables, "groups")),
      ].join("\n"),
    );
  });

  it("refers to starting rows by their place, wherever they are added", () => {
    const shop = resolveFeature(
      "shop",
      defineFeature({
        tables: {
          products: {
            columns: { name: text(), price: number() },
            read: "everyone",
            seed: [
              { name: "Mug", price: 9 },
              { name: "Lamp", price: 30 },
              { name: "Vase", price: 20 },
            ],
          },
          notes: {
            columns: { on: ref("products") },
            order: "createdAt",
            read: "everyone",
            seed: [{ on: 1 }, { on: 2 }],
          },
          orders: {
            columns: { items: cart("products", { price: "price" }) },
            read: "staff",
            seed: [{ items: [{ id: 1, quantity: 2 }] as never }],
          },
        },
        title: "Shop",
      }),
    );
    const statements = seedStatements(shop);

    expect(statements.app_shop_products).toContain(
      "('Vase', 20),\n('Lamp', 30),\n('Mug', 9);",
    );
    expect(statements.app_shop_notes).toContain("(3),\n(2);");
    expect(statements.app_shop_orders).toContain('"id":3,"name":"Mug"');
  });

  it("counts the days of starting rows from when they are written", () => {
    const visits = resolveFeature(
      "visits",
      defineFeature({
        tables: {
          visits: {
            columns: {
              call: datetime(),
              day: date({ closed: ["Mon"] }),
              next: date({ from: "tomorrow" }),
              status: steps(["new", "done"], { cancel: "off" }),
            },
            order: "day",
            read: "staff",
            seed: [
              { call: "+2 9:30", day: 1, next: -3, status: "off" },
              { call: "2030-01-01T10:00:00Z", day: "2030-01-01", next: 4 },
            ],
          },
        },
        title: "Visits",
      }),
    );

    expect(seedStatements(visits).app_visits_visits).toBe(
      [
        'INSERT INTO "app_visits_visits" ("call", "day", "next", "status") VALUES',
        `((CURRENT_DATE + 2 + TIME '9:30')::timestamptz, (SELECT "day"::date FROM generate_series(CURRENT_DATE + 1, CURRENT_DATE + 7, INTERVAL '1 day') AS "day" WHERE EXTRACT(DOW FROM "day") NOT IN (1) ORDER BY "day" LIMIT 1), CURRENT_DATE - 3, 'off'),`,
        "('2030-01-01T10:00:00Z', '2030-01-01', CURRENT_DATE + 4, 'new');",
      ].join("\n"),
    );
  });

  it("gives a text column its default in the database, also an empty one", () => {
    const schema = featureSchema(
      "notes",
      defineFeature({
        tables: {
          notes: { columns: { name: text({ default: "" }) }, read: "staff" },
        },
        title: "Notes",
      }),
    );
    const { columns } = getTableConfig(schema.notes);

    expect(columns.find(({ name }) => name === "name")).toMatchObject({
      default: "",
      hasDefault: true,
    });
  });

  it("writes starting rows as SQL with quotes escaped and defaults filled", () => {
    expect(seedStatements(feature)).toEqual({
      app_ideas_ideas: [
        `INSERT INTO "app_ideas_ideas" ("title", "status") VALUES\n('It''s here', 'open');`,
        seedSearchStatement(feature, tableIn(feature.tables, "ideas")),
      ].join("\n--> statement-breakpoint\n"),
    });
  });

  it("gives what is sold a page, and lets nobody send what is worked out", () => {
    const { tables } = resolveFeature("shop", {
      tables: {
        products: {
          columns: { name: text(), price: number() },
          read: "everyone",
        },
        orders: {
          columns: {
            items: cart("products", { price: "price" }),
            total: number(),
          },
          compute: { total: () => 1 },
          create: "member",
          read: "owner",
        },
      },
      title: "Shop",
    });

    expect(tableIn(tables, "products").rowPages).toBe(true);
    expect(tableIn(tables, "orders").rowPages).toBe(false);
    expect(createFieldsOf(tableIn(tables, "orders"))).toEqual(["items"]);
  });

  it("empties an optional reference when its row goes, and keeps the order", () => {
    const shop = featureSchema("shop", {
      tables: {
        codes: { columns: { code: text({ unique: true }) }, read: "staff" },
        orders: {
          columns: { code: ref("codes", { by: "code", optional: true }) },
          read: "owner",
        },
      },
      title: "Shop",
    });

    expect(
      getTableConfig(shop.orders).foreignKeys.map(({ onDelete }) => onDelete),
    ).toContain("set null");
  });

  it.each([
    [
      "a price that is not a number",
      { items: cart("ideas", { price: "title" }) },
      "price",
    ],
    [
      "a code nobody can look up",
      { idea: ref("ideas", { by: "status" }) },
      "by",
    ],
    [
      "places counted in a column that is not there",
      { idea: ref("ideas", { count: "people", max: 3 }) },
      "count",
    ],
    [
      "a required reference that is emptied",
      { idea: ref("ideas", { onDelete: "set null" }) },
      "optional",
    ],
  ])("refuses %s", (_, columns, message) => {
    expect(
      problem({ ideas, orders: { columns, create: "member", read: "owner" } }),
    ).toContain(message);
  });
});
