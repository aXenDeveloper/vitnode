import { afterEach, describe, expect, it, vi } from "vitest";

import type { FeatureScope } from "@/features/context";
import type {
  AnyFeatureRow,
  FeatureEffect,
  ResolvedFeature,
} from "@/features/define";

import {
  choice,
  decision,
  date,
  datetime,
  defineFeature,
  flag,
  image,
  member,
  rating,
  ref,
  steps,
  text,
} from "@/feature";
import {
  checkRefusalOf,
  createRefusalOf,
  FeatureError,
  isAvailable,
  refusalOf,
  UNAVAILABLE,
} from "@/features/context";
import {
  childrenOf,
  defaultsOf,
  isCreateField,
  referencesOf,
  resolveFeature,
} from "@/features/define";
import {
  ADDED_NOTIFICATION,
  answererOf,
  STATUS_NOTIFICATION,
  statusColumnsOf,
} from "@/features/notify";
import { todayIn } from "@/features/schema";
import {
  createFieldsOf,
  parseFeatureValues,
  updateFieldsOf,
} from "@/features/write";

import type { MemberOptions, TrialPeople } from "./people.server";

import { tryFeatures } from "./features.server";
import { TrialFindings } from "./findings";
import { Member } from "./people.server";

const shop = resolveFeature(
  "shop",
  defineFeature({
    tables: {
      cakes: {
        columns: { available: flag({ default: true }), name: text() },
        read: "everyone",
        seed: [{ available: false, name: "Sold out" }],
      },
      orders: {
        check: ({ row }) =>
          new Date(row.pickup).getUTCDay() !== 3 || "No cakes on Wednesdays.",
        columns: {
          cake: ref("cakes", { where: { available: true } }),
          note: text({ optional: true }),
          pickup: date({ closed: ["Mon"], from: 2, maxDays: 30 }),
          status: steps(["new", "ready", "collected"], {
            cancel: "cancelled",
          }),
        },
        create: "member",
        read: "owner",
        remove: "owner",
        update: "owner",
      },
    },
    title: "Shop",
  }),
);

const bikes = resolveFeature(
  "bikes",
  defineFeature({
    pages: {
      sold: { table: "bikes", title: "Sold bikes", where: { status: "sold" } },
    },
    tables: {
      bikes: {
        columns: {
          name: text({ max: 80 }),
          photo: image(),
          side: image({ optional: true }),
          status: choice(["for sale", "sold"], { default: "for sale" }),
        },
        create: "member",
        order: ["-createdAt", "-reviews"],
        read: "everyone",
        rowPages: true,
        seed: [{ name: "Red one", photo: "bicycle" }],
      },
      entries: {
        columns: {
          bike: ref("bikes", { own: true }),
          show: ref("shows", { oncePerUser: true, where: { open: true } }),
        },
        create: "member",
        order: "-votes",
        read: "everyone",
      },
      messages: {
        columns: { body: text({ multiline: true }) },
        create: "everyone",
        read: "staff",
      },
      offers: {
        actions: {
          accept: {
            also: {
              bike: { status: "sold" },
              offers: {
                set: { status: "declined" },
                where: { status: "open" },
              },
            },
            by: "staff",
            set: { status: "accepted" },
          },
        },
        columns: {
          bike: ref("bikes", { where: { status: "for sale" } }),
          status: choice(["open", "accepted", "declined"], { default: "open" }),
        },
        create: "member",
        read: "owner",
      },
      reviews: {
        columns: { bike: ref("bikes", { oncePerUser: true }), stars: rating() },
        create: "member",
        read: "everyone",
      },
      shows: {
        columns: { open: flag({ default: true }), title: text() },
        read: "everyone",
        winner: { of: "entries", when: { open: false } },
      },
      votes: {
        columns: { entry: ref("entries", { oncePerUser: "show" }) },
        create: "member",
        read: "everyone",
        remove: "owner",
      },
    },
    title: "Bikes",
  }),
);

/** Actions that undo each other, and a table with a page to itself. */
const shelter = resolveFeature(
  "animals",
  defineFeature({
    pages: {
      adopted: {
        table: "animals",
        title: "Home",
        where: { status: "adopted" },
      },
      visits: { table: "visits", title: "Visits" },
    },
    tables: {
      animals: {
        actions: {
          back: {
            by: "staff",
            if: ({ row }) => row.status === "adopted",
            set: { news: null, status: "available" },
          },
          home: { by: "staff", set: { status: "adopted" } },
        },
        columns: {
          name: text(),
          news: text({ optional: true }),
          status: choice(["available", "reserved", "adopted"], {
            default: "available",
          }),
        },
        read: "everyone",
      },
      applications: {
        actions: {
          approve: {
            also: {
              animal: { status: "reserved" },
              applications: {
                set: { status: "closed" },
                where: { status: "pending" },
              },
            },
            by: "staff",
            if: ({ row }) => row.status === "pending",
            set: { status: "approved" },
          },
          reject: {
            by: "staff",
            if: ({ row }) => row.status === "pending",
            set: { status: "rejected" },
          },
          reconsider: {
            by: "staff",
            if: ({ row }) => row.status === "rejected",
            set: { status: "pending" },
          },
          undo: {
            also: {
              animal: { status: "available" },
              applications: {
                set: { status: "pending" },
                where: { status: "closed" },
              },
            },
            by: "staff",
            if: ({ row }) => row.status === "approved",
            set: { status: "cancelled" },
          },
        },
        columns: {
          animal: ref("animals", {
            oncePerUser: true,
            where: { status: "available" },
          }),
          status: choice(
            ["pending", "approved", "rejected", "closed", "cancelled"],
            { default: "pending" },
          ),
        },
        create: "member",
        read: "owner",
        update: { by: "staff", fields: [] },
      },
      // The same as applications, in one line.
      requests: {
        columns: {
          animal: ref("animals", {
            oncePerUser: true,
            where: { status: "available" },
          }),
          status: decision({ also: { animal: { status: "reserved" } } }),
        },
        create: "member",
        read: "owner",
      },
      likes: {
        columns: { visit: ref("visits", { oncePerUser: true, own: false }) },
        create: "member",
        read: "everyone",
      },
      cheers: {
        columns: { visit: ref("visits") },
        create: {
          by: "member",
          if: ({ row, user }) =>
            row.visit.userId !== user.id || "Somebody else has to cheer.",
        },
        read: "everyone",
      },
      visits: {
        columns: { name: text() },
        create: "member",
        read: "everyone",
      },
    },
    title: "Animals",
  }),
);

const club = resolveFeature(
  "club",
  defineFeature({
    tables: {
      answers: {
        check: ({ row }) =>
          row.player.team === row.match.team || "They play for another team.",
        columns: {
          match: ref("matches"),
          note: text({ optional: true }),
          player: ref("players"),
        },
        create: {
          by: "member",
          if: ({ row }) =>
            new Date(row.match.kickoff).getTime() > Date.now() ||
            "The match has started.",
        },
        read: "everyone",
      },
      matches: {
        columns: {
          kickoff: datetime(),
          opponent: text(),
          team: ref("teams"),
        },
        create: "coach",
        read: "everyone",
        remove: "coach",
        update: "coach",
      },
      players: {
        columns: { name: text(), team: ref("teams") },
        create: "member",
        read: "everyone",
      },
      teams: {
        columns: { coach: member(), name: text() },
        read: "everyone",
      },
    },
    title: "Club",
  }),
);

/** What the site of a test forgets. */
type Forgets =
  | "also"
  | "alsoWhere"
  | "average"
  | "closed"
  | "coach"
  | "decided"
  | "guests"
  | "once"
  | "own"
  | "page"
  | "picture"
  | "sort"
  | "steps"
  | "where"
  | "winner";

/** The feature's API on rows in memory: the engine's own rules, without SQL. */
const siteOf = (feature: ResolvedFeature, forgets?: Forgets) => {
  const rows = new Map<number, AnyFeatureRow & { table: string }>();
  const ids = new Map<string, number>();
  const staff = new Set<string>();
  const today = todayIn("UTC");
  /** Who uploaded each picture. */
  const pictures = new Map<number, number | undefined>();
  let count = 0;

  const loaded = (table: string, row: Record<string, unknown>) => ({
    ...row,
    ...Object.fromEntries(
      referencesOf(tableOf(table)).map(({ key }) => [
        key,
        rows.get(Number(row[key])),
      ]),
    ),
  });
  const tableOf = (name: string) => {
    const table = feature.tables.get(name);
    if (!table) throw new FeatureError(404, "No such table.");

    return table;
  };
  const check = (refusal: FeatureError | null) => {
    if (refusal) throw refusal;
  };
  const isSame = (row: AnyFeatureRow, values: object) =>
    Object.entries(values).every(([key, value]) => row[key] === value);

  /** The rows that refer to a row, as they come with it. */
  const relations = (row: AnyFeatureRow & { table: string }) =>
    Object.fromEntries(
      childrenOf(feature, row.table).map(({ key, table }) => {
        const items = [...rows.values()].filter(
          child => child.table === table.name && child[key] === row.id,
        );
        const stars = items.map(({ stars }) => Number(stars));
        const votes = ({ id }: AnyFeatureRow) =>
          [...rows.values()].filter(({ entry }) => entry === id).length;
        const most = Math.max(...items.map(votes));
        const isOver = isSame(row, tableOf(row.table).winner?.when ?? {});
        const average = stars.reduce((a, b) => a + b, 0) / stars.length;

        return [
          table.name,
          {
            average:
              "stars" in table.columns && forgets !== "average"
                ? average
                : null,
            count: items.length,
            items: items.map(item => ({
              ...item,
              isWinner:
                forgets !== "winner" &&
                isOver &&
                most > 0 &&
                votes(item) === most,
            })),
            max: null,
            mine: null,
          },
        ];
      }),
    );

  /** What `own` and `oncePerUser` say about a new row. */
  const claim = (
    table: string,
    row: Record<string, unknown>,
    viewer: { id: number; staff: boolean },
  ) => {
    for (const { column, key } of referencesOf(tableOf(table))) {
      const parent = row[key] as AnyFeatureRow;
      if (
        column.own &&
        forgets !== "own" &&
        !viewer.staff &&
        parent.userId !== viewer.id
      ) {
        throw new FeatureError(403, "Choose one of your own.", key);
      }
      if (column.own === false && parent.userId === viewer.id) {
        throw new FeatureError(409, "Choose somebody else’s.", key);
      }
      const once = column.oncePerUser;
      const isTaken = [...rows.values()].some(other => {
        if (other.table !== table || other.userId !== viewer.id) return false;
        if (once === true || (once !== undefined && forgets === "once")) {
          return other[key] === parent.id;
        }

        return (
          typeof once === "string" &&
          rows.get(Number(other[key]))?.[once] === parent[once]
        );
      });
      if (isTaken) throw new FeatureError(409, "You’ve already done this.");
    }
  };

  /** What an action's `also` changes. */
  const spread = (row: AnyFeatureRow & { table: string }, also: object) => {
    const table = tableOf(row.table);
    const change = (id: unknown, set: object) => {
      const other = rows.get(Number(id));
      if (other) rows.set(other.id, { ...other, ...set });
    };
    const [shared] = referencesOf(table);
    for (const [name, effect] of Object.entries(also) as [string, object][]) {
      if (table.columns[name]?.kind === "ref") {
        change(row[name], effect);
        continue;
      }
      const { set, where = {} } = effect as FeatureEffect<object>;
      for (const other of rows.values()) {
        if (
          other.table === name &&
          other.id !== row.id &&
          other[shared.key] === row[shared.key] &&
          (forgets === "alsoWhere" || isSame(other, where))
        ) {
          change(other.id, set);
        }
      }
    }
  };

  const listRows = (
    table: string,
    query: URLSearchParams,
  ): (AnyFeatureRow & { table: string })[] => {
    const { columns, sorts } = tableOf(table);
    const sort = query.get("sort") ?? sorts[0];
    const page = query.get("page");
    const pages = feature.pages.filter(entry => entry.table === table);
    if (!sorts.includes(sort)) throw new FeatureError(400, "No such order.");
    if (
      page !== null &&
      page !== "main" &&
      !pages.some(({ name }) => name === page)
    ) {
      throw new FeatureError(400, "No such page.");
    }
    const by = sort.replace("-", "");
    const placeOf = (row: AnyFeatureRow & { table: string }) => {
      if (by === "createdAt") return row.id;
      const { average, count } = relations(row)[by];

      return "stars" in tableOf(by).columns ? (average ?? 0) : count;
    };

    return [...rows.values()]
      .filter(row => row.table === table)
      .filter(({ id }) => [null, String(id)].includes(query.get("id")))
      .filter(row => {
        if (page === null || forgets === "page") return true;
        const own = pages.find(({ where }) => isSame(row, where));

        return (own?.name ?? "main") === page;
      })
      .map(row => ({
        ...row,
        ...Object.fromEntries(
          Object.entries(columns)
            .filter(([, { kind }]) => kind === "image")
            .map(([key]) => [
              key,
              row[key] && forgets !== "picture"
                ? `https://cdn.test/${JSON.stringify(row[key])}.png`
                : null,
            ]),
        ),
      }))
      .toSorted((a, b) => {
        if (forgets === "sort") return a.id - b.id;

        return (placeOf(a) - placeOf(b)) * (sort.startsWith("-") ? -1 : 1);
      });
  };

  const answer = async (
    who: null | string,
    request: Request,
  ): Promise<[status: number, body?: object]> => {
    const { pathname, searchParams } = new URL(request.url);
    const [, , , , name, id, action] = pathname.split("/");
    const table = tableOf(name);
    const viewer =
      who === null
        ? null
        : { id: ids.get(who) ?? 0, name: who, staff: staff.has(who) };
    const scope = {
      belongs: new Map([
        [
          "teams.coach",
          [...rows.values()].filter(
            ({ coach, table: of }, _, all) =>
              of === "teams" &&
              (coach === viewer?.id ||
                (forgets === "coach" &&
                  all.some(team => team.coach === viewer?.id))),
          ),
        ],
      ]),
      feature,
      pg: new Map([...feature.tables.keys()].map(key => [key, {}])),
      roles: [],
      timeZone: "UTC",
      today,
      viewer,
    } as unknown as FeatureScope;
    const parse = (input: object, fields: string[], partial: boolean) =>
      parseFeatureValues(
        forgets === "closed"
          ? {
              ...table,
              columns: Object.fromEntries(
                Object.entries(table.columns).map(([key, column]) => [
                  key,
                  { ...column, closed: undefined },
                ]),
              ),
            }
          : table,
        input as Record<string, unknown>,
        { fields, partial, today },
      );

    if (request.method === "GET") {
      return [
        200,
        {
          rows: listRows(name, searchParams)
            .filter(
              ({ userId }) =>
                table.read.by === "everyone" ||
                viewer?.staff === true ||
                (viewer
                  ? userId === viewer.id
                  : forgets === "guests" && userId === null),
            )
            .map(row => ({ ...row, ...relations(row) })),
        },
      ];
    }
    if (!viewer && !(table.guests && id === undefined)) return [401];
    if (id === undefined) {
      const input = (await request.json()) as object;
      const files = Object.entries(input).filter(
        ([key]) => table.columns[key]?.kind === "image",
      );
      if (files.some(([, file]) => pictures.get(Number(file)) !== viewer?.id)) {
        throw new FeatureError(400, "Upload the picture again.");
      }
      const values = {
        ...defaultsOf(table),
        ...parse(
          {
            ...Object.fromEntries(
              Object.entries(defaultsOf(table)).filter(([key]) =>
                isCreateField(table, key, table.columns[key]),
              ),
            ),
            ...input,
          },
          createFieldsOf(table),
          false,
        ),
      };
      const row = loaded(name, values);
      for (const { column, key } of referencesOf(table)) {
        const parent = (row as Record<string, AnyFeatureRow>)[key];
        if (forgets !== "where" && !isAvailable(column, parent)) {
          throw new FeatureError(409, UNAVAILABLE, key);
        }
      }
      check(createRefusalOf(scope, name, {}, row));
      if (viewer) claim(name, row, viewer);
      count += 1;
      const created = count;
      rows.set(created, {
        ...values,
        createdAt: "",
        id: created,
        table: name,
        userId: viewer?.id ?? null,
      });

      return [201, { id: created }];
    }
    const row = rows.get(Number(id));
    if (!row || !viewer) return [404];
    const current = loaded(name, row) as AnyFeatureRow;
    const rule =
      request.method === "PATCH"
        ? table.update
        : request.method === "DELETE"
          ? table.remove
          : table.actions[action];
    check(
      refusalOf(
        scope,
        name,
        forgets === "steps" ? { by: rule.by } : rule,
        current,
      ),
    );
    const entry = rows.get(Number(row.entry));
    if (
      forgets !== "decided" &&
      rows.get(Number(entry?.show))?.open === false
    ) {
      throw new FeatureError(409, "This is already decided.");
    }
    if (request.method === "DELETE") rows.delete(row.id);
    else if (request.method === "PATCH") {
      const values = parse(
        (await request.json()) as object,
        updateFieldsOf(table, viewer.staff),
        true,
      );
      check(
        checkRefusalOf(
          scope,
          name,
          loaded(name, { ...row, ...values }) as AnyFeatureRow,
        ),
      );
      rows.set(row.id, { ...row, ...values });
    } else {
      const { also = {}, set } = table.actions[action];
      rows.set(row.id, { ...row, ...set });
      if (forgets !== "also") spread(row, also);
    }

    return [204];
  };

  const visitor = (isGuest: boolean) => {
    const name = `member-${String(ids.size + 1)}`;
    ids.set(name, ids.size + 1);

    const member = new Member(
      {
        fetch: async request => {
          const [status, body] = await answer(
            isGuest ? null : name,
            request,
          ).catch((error: unknown): [number, object] => {
            if (!(error instanceof FeatureError)) throw error;

            return [error.status, { message: error.message }];
          });

          return new Response(body ? JSON.stringify(body) : null, { status });
        },
      },
      { address: "", name, password: "" },
    );
    member.id = ids.get(name) ?? 0;

    return member;
  };
  const guest = visitor(true);
  const members: Member[] = [];

  return {
    guest: () => guest,
    settle: async () => Promise.resolve(),
    hasWritesLeft: () => true,
    notified: async (subjects: string) => {
      const table = feature.tables.get(subjects.split("/")[1]);

      return Promise.resolve(
        new Set([
          ...(table && answererOf(table) ? [ADDED_NOTIFICATION] : []),
          ...(table && statusColumnsOf(table).length > 0
            ? [STATUS_NOTIFICATION]
            : []),
        ]),
      );
    },
    join: async ({ grants }: MemberOptions = {}) => {
      const member = visitor(false);
      if (grants) staff.add(member.name);

      return Promise.resolve(member);
    },
    picture: async ({ name }: Member) => {
      const id = 1000 + (ids.get(name) ?? 0);
      pictures.set(id, ids.get(name));

      return Promise.resolve({ id, refused: null });
    },
    take: async (wanted: number) => {
      while (members.length < wanted) members.push(visitor(false));

      return Promise.resolve(members.slice(0, wanted));
    },
  } as unknown as TrialPeople;
};

const trySite = async (forgets?: Forgets, feature = shop) => {
  const findings = new TrialFindings();
  const [line] = await tryFeatures({
    features: [feature],
    findings,
    people: siteOf(feature, forgets),
    roles: [],
    timeZone: "UTC",
  });

  return { problems: findings.problems, text: line?.text };
};

describe("tryFeatures with steps, check, where and closed days", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // Which days are refused depends on the weekday it runs.
  it.each([1, 2, 3, 4, 5, 6, 7])("tries each of them on day %i", async day => {
    vi.useFakeTimers({ now: Date.UTC(2030, 0, day, 12), toFake: ["Date"] });
    const { problems, text: line } = await trySite();

    expect(problems).toEqual([]);
    expect(line?.replaceAll(/\d{4}-\d\d-\d\d/g, "…")).toBe(
      'cakes: only staff add, staff: edit and remove. orders: add, hidden from other members, pickup on Mon refused, pickup Wed … answers "No cakes on Wednesdays", also when edited, cakes with available off answers "This isn’t available right now", author: edit, cancel and remove, staff: ready and collected, no step skipped, author after ready: no cancel or remove, staff notified of new ones, author notified of changes. Guests and everybody else refused',
    );
  });

  it.each([
    [
      "where",
      /choosing cakes with available off: expected 404 or 409, got 201/,
    ],
    ["closed", /pickup on a closed day: expected 400, got 201/],
    ["steps", /staff skipping a step: expected 409, got 204/],
  ] as const)("reports a site that forgets %s", async (forgets, problem) => {
    expect((await trySite(forgets)).problems.join("\n")).toMatch(problem);
  });
});

describe("tryFeatures with pictures, stars, pages and linked changes", () => {
  it("tries each of them", async () => {
    const { problems, text: line } = await trySite(undefined, bikes);

    expect(problems).toEqual([]);
    expect(line?.split(". ")).toEqual([
      "bikes: add, photo and side uploaded, somebody else's refused, staff: edit and remove, moves to /bikes/sold once sold, sorted by -createdAt and -reviews, author notified of changes",
      "shows: only staff add, staff: edit and remove, most votes wins once open is off, and nothing changes after that",
      'entries: add, once per member, shows with open off answers "This isn’t available right now", somebody else\'s bike refused, staff: remove',
      "messages: add, guests too, hidden from other members, staff: edit and remove, staff notified of new ones",
      'offers: add, hidden from other members, bikes with status "sold" answers "This isn’t available right now", staff: accept (then bike is sold, other offers declined) and remove, author notified of changes',
      "reviews: add, once per member, stars 0 and 6 refused, average right, staff: edit and remove",
      "votes: add, one per show, another once it is removed, author: remove",
      "Guests and everybody else refused",
    ]);
  });

  it("tries actions that change what other actions need", async () => {
    const { problems, text: line } = await trySite(undefined, shelter);

    expect(problems).toEqual([]);
    expect(line).toContain(
      "approve (then animal is reserved, other applications closed), reject, reconsider, undo (then animal is available, other applications pending)",
    );
    expect(line).toContain("back (then clears news), home");
    expect(line).toContain("moves to /animals/adopted once adopted");
    expect(line).toContain(
      "staff: approve (then animal is reserved, other requests rejected), reject, reopen (then animal is available) and remove",
    );
    expect(line).toContain("listed on /animals/visits");
    expect(line).toContain(
      "likes: add, once per member, their own visit refused",
    );
    expect(line).toContain(
      'their own visit answers "Somebody else has to cheer"',
    );
  });

  it.each([
    ["also", /its bike should be sold afterwards, and is for sale/],
    ["alsoWhere", /not open should be accepted afterwards, and is declined/],
    ["average", /gives an average of null for reviews with 1 and 5/],
    ["decided", /changing votes once open is off: expected 409, got 204/],
    ["guests", /shows a guest what a guest added to messages/],
    ["once", /another entry of the same show: expected 409, got 201/],
    ["own", /somebody else's bike: expected .*, got 201/],
    ["page", /page=sold&id=\d+ shows a row that is not sold/],
    ["picture", /gives null for an uploaded photo/],
    ["sort", /sort=-createdAt&limit=100 is not in that order/],
    ["winner", /names no winner among entries once open is off/],
  ] as const)("reports a site that forgets %s", async (forgets, problem) => {
    const { problems } = await trySite(forgets, bikes);

    expect(problems.join("\n")).toMatch(problem);
  });
});

describe("tryFeatures with rules that name people", () => {
  it("tries them for another team, and a match that is over", async () => {
    const { problems, text: line } = await trySite(undefined, club);

    expect(problems).toEqual([]);
    expect(line).toContain(
      "matches: only the coach add, the coach of other teams can't add, edit or remove",
    );
    expect(line).toContain(
      'matches with kickoff in the past answers "The match has started"',
    );
    expect(line).not.toContain("They play for another team");
  });

  it("reports a coach who may change other teams", async () => {
    const { problems } = await trySite("coach", club);

    expect(problems.join("\n")).toMatch(
      /as the coach of other teams: expected 403 or 404, got 201/,
    );
  });
});
