import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import { DrizzleQueryError, eq } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core/dialect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ContentDatabase } from "@/content/server/service";

import { defineContentType } from "@/content/define";
import { field } from "@/content/fields";
import { createContentModel } from "@/content/server/model";
import { contentReactionTarget } from "@/content/server/reaction-target";
import { core_queue } from "@/database/queue";
import {
  core_reactions,
  core_reactions_counts,
  core_reactions_entries,
} from "@/database/reactions";
import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
import { QueueModel } from "@/models/queue";
import { recountReputationQueueTask } from "@/modules/reactions/tasks/recount-reputation.task";
import { createTestCache } from "@/tests/cache";
import { importReplies } from "@/tests/historical-import";
import { createMemoryDb } from "@/tests/memory-db";

import type {
  HistoricalReactionResult,
  HistoricalReactions,
} from "./historical";
import type { RegisteredReactionTarget } from "./targets";

import {
  dispatchHistoricalReputationRecount,
  HISTORICAL_REACTIONS_BATCH,
  insertHistoricalReactions,
  recountHistoricalReputation,
} from "./historical";
import { addReaction, removeReaction } from "./service";
import { readReactionTimeline } from "./timeline";

const PLUGIN = "@vitnode/example";
const [AUTHOR, ANN, BOB, COLLECTOR] = [1, 2, 3, 4];
/** Items by what is stored about them. */
const ITEM = {
  DRAFT: "12",
  GUEST: "11",
  HIDDEN: "13",
  OPEN: "10",
  SCHEDULED: "14",
} as const;
const LIKE = 1;
const NOW = new Date("2026-12-10T12:00:00.000Z");
const day = (date: number) => new Date(Date.UTC(2019, 0, date, 10, 0, 0, 123));

const postContentType = defineContentType({
  id: "test.post",
  tableName: "test_posts",
  publication: true,
  visibility: true,
  reactions: true,
  fields: {
    title: field.text({ required: true, maxLength: 200 }),
    slug: field.slug({ source: "title" }),
    author: field.user(),
  },
  publicApi: {
    path: "posts",
    fields: ["id", "title", "slug"],
    people: ["author"],
  },
  search: {
    titleField: "title",
    contentFields: ["title"],
    authorField: "author",
    pathTemplate: "/posts/{slug}",
  },
});
const posts = createContentModel(postContentType);
const target = { pluginId: PLUGIN, type: posts.definition.id };

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

const member = (id: number, values: object = {}) => ({
  avatarColor: "000000",
  email: `${id}@example.com`,
  id,
  name: `Member ${id}`,
  nameCode: `member-${id}`,
  reputation: 0,
  roleId: 1,
  timeZone: null,
  ...values,
});

const entry = (values: object) => ({
  pluginId: PLUGIN,
  reactionId: LIKE,
  targetAuthorId: AUTHOR,
  targetId: ITEM.OPEN,
  targetType: target.type,
  userId: ANN,
  ...values,
});

const setUp = ({
  entries = [],
  members = [],
  reputation,
}: {
  entries?: object[];
  members?: object[];
  reputation?: false;
} = {}) => {
  const old = {
    createdAt: day(1),
    publishedAt: day(1),
    status: "published",
    updatedAt: day(1),
  };
  const post = (id: string, values: object = {}) => ({
    author: AUTHOR,
    id: Number(id),
    slug: `post-${id}`,
    title: `Post ${id}`,
    ...old,
    ...values,
  });
  const memory = createMemoryDb([
    [
      core_roles,
      [
        { allowReact: true, id: 1, maxReactionsPerItem: 1 },
        { allowReact: true, id: 2, maxReactionsPerItem: null },
      ],
    ],
    [
      core_users,
      [...[AUTHOR, ANN, BOB, COLLECTOR].map(id => member(id)), ...members],
    ],
    [core_users_secondary_roles, [{ roleId: 2, userId: COLLECTOR }]],
    [
      core_reactions,
      (
        [
          ["like", 1, true],
          ["love", 5, true],
          ["retired", 9, false],
          ["dislike", -1, true],
        ] as const
      ).map(([code, points, enabled], index) => ({
        allRoles: true,
        code,
        enabled,
        icon: "emoji:x",
        id: index + 1,
        kind: "emoji",
        points,
        position: index,
      })),
    ],
    [core_reactions_entries, entries],
    [
      posts.table,
      [
        post(ITEM.OPEN),
        post(ITEM.GUEST, { author: null }),
        post(ITEM.DRAFT, { publishedAt: null, status: "draft" }),
        post(ITEM.HIDDEN, { hiddenAt: day(3) }),
        post(ITEM.SCHEDULED, { publishedAt: new Date("2027-01-01T00:00:00Z") }),
      ],
    ],
  ]);
  const statements: string[] = [];
  const dialect = new PgDialect();
  const watch = (session: object): Context["var"]["db"] =>
    new Proxy(session, {
      get: (from, key) => {
        const value: unknown = Reflect.get(from, key);
        if (typeof value !== "function") return value;
        if (key === "transaction") {
          return async (run: (tx: unknown) => Promise<unknown>) =>
            await Reflect.apply(value, from, [
              async (tx: object) => await run(watch(tx)),
            ]);
        }

        return (...args: unknown[]): unknown => {
          statements.push(String(key));
          const { params, sql } =
            key === "execute"
              ? dialect.sqlToQuery(args[0] as SQL)
              : { params: [], sql: "" };
          if (!sql.startsWith("UPDATE"))
            return Reflect.apply(value, from, args);

          // `UPDATE ... FROM (VALUES ...)` of the recount: ids and totals.
          return (async () => {
            for (let index = 0; index < params.length; index += 2) {
              await (from as Context["var"]["db"])
                .update(core_users)
                .set({ reputation: params[index + 1] as number })
                .where(eq(core_users.id, params[index] as number));
            }
          })();
        };
      },
    }) as Context["var"]["db"];
  const db = watch(memory.db);

  const definition = {
    ...contentReactionTarget(posts, PLUGIN),
    // Access and preview have tests of their own.
    access: async (_c: Context, { ids }: { ids: string[] }) =>
      await Promise.resolve(
        new Map(ids.map(id => [id, { authorId: AUTHOR, canRead: true }])),
      ),
    preview: async (_c: Context, { ids }: { ids: string[] }) =>
      await Promise.resolve(
        new Map(ids.map(id => [id, { label: "Post", title: id, url: "/" }])),
      ),
    ...(reputation === false ? { reputation } : {}),
  };
  const registered: RegisteredReactionTarget = { definition, pluginId: PLUGIN };
  const emit = vi.fn(async () => await Promise.resolve({ failures: [] }));
  const publish = vi.fn();
  const values: Record<string, unknown> = {
    cache: createTestCache(),
    core: {
      queue: [{ ...recountReputationQueueTask, module: "reactions" }],
      reactions: {
        targets: [
          registered,
          {
            definition: { parseId: (id: string) => id, type: "test.custom" },
            pluginId: PLUGIN,
          },
        ],
      },
    },
    db,
    events: { emit },
    notifications: { publish },
  };
  const c = {
    env: {},
    get: (key: string) => values[key],
    req: { method: "POST" },
  } as unknown as Context;
  values.queue = new QueueModel(c as never);

  const send = async (reactions: HistoricalReactions["reactions"]) =>
    await db.transaction(
      async tx => await insertHistoricalReactions(c, tx, { reactions, target }),
    );

  return {
    as: (userId: number) => {
      values.user = { id: userId, roleId: 1, timeZone: null };
    },
    c,
    counts: () =>
      Object.fromEntries(
        memory
          .rows(core_reactions_counts)
          .map(({ count, reactionId, targetId }) => [
            `${targetId}:${reactionId}`,
            count,
          ]),
      ),
    db,
    emit,
    memory,
    publish,
    registered,
    reputation: () =>
      memory.rows(core_users).find(({ id }) => id === AUTHOR)?.reputation,
    send,
    /** The import with its recount after the commit. */
    sendAndRecount: async (reactions: HistoricalReactions["reactions"]) => {
      const result = await send(reactions);
      await recountHistoricalReputation(c, result.reputationUserIds);

      return result;
    },
    statements,
  };
};

const gave = (
  userId: number,
  reaction: string,
  createdAt: Date,
  targetId: string = ITEM.OPEN,
) => ({ createdAt, reaction, targetId, userId });

const short = (result: HistoricalReactionResult): string =>
  "reason" in result
    ? `${result.status} ${result.reason}`
    : "of" in result
      ? `${result.status} ${result.of}`
      : result.status;

describe("a batch of old reactions", () => {
  const MIXED = [
    [gave(ANN, "like", day(5)), "inserted"],
    [gave(BOB, "love", day(6)), "inserted"],
    [gave(AUTHOR, "like", day(6)), "inserted"],
    [gave(ANN, "love", day(6), ITEM.GUEST), "inserted"],
    [gave(ANN, "like", day(5), ITEM.HIDDEN), "inserted"],
    [gave(ANN, "like", day(5), ITEM.DRAFT), "refused target_unpublished"],
    [gave(ANN, "like", day(5), ITEM.SCHEDULED), "refused target_unpublished"],
    [gave(ANN, "like", day(5), "99"), "refused target_missing"],
    [gave(77, "like", day(5)), "refused member_unknown"],
    [gave(ANN, "retired", day(5)), "refused reaction_disabled"],
    [gave(ANN, "unheard-of", day(5)), "refused reaction_unknown"],
    [gave(BOB, "like", NOW, ITEM.HIDDEN), "refused current_day"],
    [gave(BOB, "love", day(9)), "duplicate 1"],
    [gave(COLLECTOR, "like", day(3)), "inserted"],
    [gave(COLLECTOR, "dislike", day(4)), "inserted"],
  ] as const;
  const batch = MIXED.map(([reaction]) => reaction);

  it("answers each one, and gives the points to whoever wrote the item", async () => {
    const world = setUp();

    const { reputationUserIds, results } = await world.sendAndRecount(batch);

    expect(results.map(short)).toEqual(MIXED.map(([, answer]) => answer));
    expect(reputationUserIds).toEqual([AUTHOR]);
    expect(world.counts()).toEqual({
      "10:1": 3,
      "10:2": 1,
      "10:4": 1,
      "11:2": 1,
      "13:1": 1,
    });
    // Ann, Bob, the hidden item and both of the collector's, not their own.
    expect(world.reputation()).toBe(1 + 5 + 1 + 1 - 1);
    expect(
      world.memory
        .rows(core_reactions_entries)
        .filter(({ targetAuthorId }) => targetAuthorId === null)
        .map(({ targetId, userId }) => [userId, targetId]),
    ).toEqual([
      [ANN, ITEM.GUEST],
      [AUTHOR, ITEM.OPEN],
    ]);
    expect(
      world.memory.rows(core_reactions_entries).map(row => row.createdAt),
    ).toContainEqual(day(5));
    expect(world.emit).not.toHaveBeenCalled();
    expect(world.publish).not.toHaveBeenCalled();
  });

  it("adds nothing when it is sent again, in any order", async () => {
    const world = setUp();
    await world.sendAndRecount(batch);
    const stored = world.memory.rows(core_reactions_entries);
    const [counts, reputation] = [world.counts(), world.reputation()];

    for (const again of [batch, batch.toReversed()]) {
      const { reputationUserIds, results } = await world.sendAndRecount(again);

      expect(results.map(({ status }) => status)).not.toContain("inserted");
      // A recount that never ran is repaired by the repeat.
      expect(reputationUserIds).toEqual([AUTHOR]);
    }
    await recountHistoricalReputation(world.c, [AUTHOR, ANN, BOB]);

    expect(world.memory.rows(core_reactions_entries)).toEqual(stored);
    expect([world.counts(), world.reputation()]).toEqual([counts, reputation]);
  });

  it("goes away with the caller's transaction, its recount included", async () => {
    const world = setUp();

    await expect(
      world.db.transaction(async tx => {
        const { reputationUserIds } = await insertHistoricalReactions(
          world.c,
          tx,
          { reactions: [gave(ANN, "like", day(5))], target },
        );
        await dispatchHistoricalReputationRecount(world.c, reputationUserIds, {
          tx,
        });
        expect(world.memory.rows(core_queue)).toHaveLength(1);
        throw new Error("the host failed");
      }),
    ).rejects.toThrow("the host failed");

    for (const table of [
      core_reactions_entries,
      core_reactions_counts,
      core_queue,
    ]) {
      expect(world.memory.rows(table)).toEqual([]);
    }
  });

  it("is stored once by two importers at the same time", async () => {
    const world = setUp();

    const [first, second] = await Promise.all([
      world.send([gave(ANN, "like", day(5))]),
      world.send([gave(ANN, "like", day(5))]),
    ]);

    expect([...first.results, ...second.results].map(short)).toEqual([
      "inserted",
      "known",
    ]);
    expect(second.reputationUserIds).toEqual([AUTHOR]);
    expect(world.counts()).toEqual({ "10:1": 1 });
  });

  it("takes as many statements for 500 reactions as for one", async () => {
    const voters = Array.from({ length: HISTORICAL_REACTIONS_BATCH }, (_, i) =>
      member(100 + i),
    );
    const one = setUp();
    await one.send([gave(ANN, "like", day(5))]);
    const many = setUp({ members: voters });

    await many.send(voters.map(({ id }) => gave(id, "like", day(5))));

    expect(many.counts()).toEqual({ "10:1": HISTORICAL_REACTIONS_BATCH });
    expect(many.statements).toHaveLength(one.statements.length);
  });

  it("gives no points for a target without reputation", async () => {
    const world = setUp({ reputation: false });

    await expect(
      world.send([gave(ANN, "like", day(5))]),
    ).resolves.toMatchObject({ reputationUserIds: [] });
  });
});

describe("a member with another choice", () => {
  const LIVE = new Date("2026-12-09T08:00:00.000Z");

  // The second one's roles would allow both.
  it.each([ANN, COLLECTOR])(
    "keeps what they chose here later (member %i)",
    async userId => {
      const world = setUp({
        entries: [entry({ createdAt: LIVE, id: 500, userId })],
      });
      const before = world.memory.rows(core_reactions_entries);
      const stored = { createdAt: LIVE, reaction: "like" };

      const { results } = await world.sendAndRecount([
        gave(userId, "love", day(5)),
        gave(userId, "like", day(5)),
      ]);

      expect(results).toEqual([
        { reason: "newer_choice", status: "conflict", stored },
        { reason: "other_date", status: "conflict", stored },
      ]);
      expect(world.memory.rows(core_reactions_entries)).toEqual(before);
    },
  );

  it.each([
    ["in order", false],
    ["turned round", true],
  ])("gets the latest one within their limit, sent %s", async (_l, turned) => {
    const world = setUp();
    const pair = [gave(BOB, "like", day(5)), gave(BOB, "love", day(7))];
    const run = async () => {
      const { results } = await world.sendAndRecount(
        turned ? pair.toReversed() : pair,
      );

      return (turned ? results.toReversed() : results).map(short);
    };

    expect(await run()).toEqual(["conflict item_limit", "inserted"]);
    expect(await run()).toEqual(["conflict item_limit", "known"]);
    // Changed in the source after the import: what is stored stays.
    const { results } = await world.send([gave(BOB, "dislike", day(8))]);
    expect(results.map(short)).toEqual(["conflict item_limit"]);
    expect(world.reputation()).toBe(5);
  });
});

describe("live reactions beside an import", () => {
  it("count once, before the recount and after it", async () => {
    const world = setUp();
    const { reputationUserIds } = await world.send([gave(ANN, "like", day(5))]);
    world.as(BOB);

    const summary = await addReaction(world.c as never, world.registered, {
      code: "love",
      id: ITEM.OPEN,
    });
    expect(summary.total).toBe(2);
    expect(world.reputation()).toBe(5);

    await recountHistoricalReputation(world.c, reputationUserIds);
    expect(world.reputation()).toBe(6);
    await removeReaction(world.c as never, world.registered, {
      id: ITEM.OPEN,
    });
    await recountHistoricalReputation(world.c, reputationUserIds);
    expect(world.reputation()).toBe(1);

    // The points of a reaction are what the catalog says today.
    await world.db
      .update(core_reactions)
      .set({ points: 3 })
      .where(eq(core_reactions.id, LIKE));
    await recountHistoricalReputation(world.c, reputationUserIds);
    expect(world.reputation()).toBe(3);
  });

  // Midnight there, which is still yesterday or already tomorrow in UTC.
  it.each([
    ["Pacific/Kiritimati", "2026-12-10T10:00:00.000Z"],
    ["America/Los_Angeles", "2026-12-10T08:00:00.000Z"],
    [null, "2026-12-10T00:00:00.000Z"],
  ])("keep the present day of a member in %s", async (timeZone, midnight) => {
    const world = setUp({ members: [member(8, { timeZone })] });
    const start = new Date(midnight);

    const { results } = await world.send([
      gave(8, "like", start),
      gave(8, "like", new Date(start.getTime() - 1), ITEM.HIDDEN),
    ]);

    expect(results.map(short)).toEqual(["refused current_day", "inserted"]);
  });
});

describe("a batch that is refused as a whole", () => {
  const like = gave(ANN, "like", day(5));

  it.each<[string, object, string, null | string]>([
    [
      "points",
      { reactions: [{ ...like, points: 5 }] },
      "not_allowed",
      "reactions.0.points",
    ],
    [
      "an author",
      { reactions: [like, { ...like, authorId: 5 }] },
      "not_allowed",
      "reactions.1.authorId",
    ],
    [
      "no real date",
      { reactions: [{ ...like, createdAt: new Date("x") }] },
      "invalid",
      "reactions.0.createdAt",
    ],
    [
      "a date to come",
      { reactions: [{ ...like, createdAt: new Date(NOW.getTime() + 1) }] },
      "invalid",
      "reactions.0.createdAt",
    ],
    [
      "an id of another kind",
      { reactions: [{ ...like, targetId: "abc" }] },
      "invalid",
      "reactions.0.targetId",
    ],
    [
      "501 reactions",
      {
        reactions: Array.from(
          { length: HISTORICAL_REACTIONS_BATCH + 1 },
          () => like,
        ),
      },
      "invalid",
      "reactions",
    ],
    [
      "a type nobody registers",
      { target: { pluginId: PLUGIN, type: "test.none" } },
      "target_unknown",
      "target",
    ],
    [
      "a type that can't tell its authors",
      { target: { pluginId: PLUGIN, type: "test.custom" } },
      "target_unsupported",
      "target.type",
    ],
  ])("has %s", async (_label, wrong, code, wrongField) => {
    const world = setUp();

    await world.db.transaction(async tx => {
      await expect(
        insertHistoricalReactions(world.c, tx, {
          reactions: [like],
          target,
          ...wrong,
        }),
      ).rejects.toMatchObject({ code, field: wrongField });
      await expect(
        insertHistoricalReactions(world.c, tx, { reactions: [like], target }),
      ).resolves.toMatchObject({ results: [{ status: "inserted" }] });
    });
  });

  it("comes without a transaction", async () => {
    const world = setUp();

    await expect(
      insertHistoricalReactions(
        world.c,
        world.db as unknown as ContentDatabase,
        { reactions: [like], target },
      ),
    ).rejects.toMatchObject({ code: "transaction_required" });
  });

  it("met a database error, which keeps its code and names nobody", async () => {
    const world = setUp();
    world.registered.definition.historical = async () =>
      await Promise.reject(
        new DrizzleQueryError(
          "select",
          [ANN, "4242"],
          Object.assign(new Error("deadlock detected"), { code: "40P01" }),
        ),
      );

    const error: unknown = await world
      .send([like])
      .catch((reason: unknown) => reason);

    expect(error).toMatchObject({ code: "40P01" });
    expect(String(error)).not.toContain("4242");
  });
});

it("knows a deleted reply's placeholder and a hidden guest's reply", async () => {
  const base = {
    body: { content: [], type: "doc" },
    createdAt: day(1),
    publishedAt: day(1),
    status: "published",
    topic: 1,
    updatedAt: day(1),
  };
  const { db } = createMemoryDb([
    [
      importReplies.table,
      [
        { ...base, author: ANN, deletedAt: day(2), id: 1, slug: "a" },
        { ...base, author: null, hiddenAt: day(2), id: 2, slug: "b" },
      ],
    ],
  ]);
  const { historical } = contentReactionTarget(importReplies, PLUGIN);

  const found = await historical?.({} as Context, db as never, {
    ids: ["1", "2", "3", "x"],
  });

  expect(Object.fromEntries(found ?? [])).toEqual({
    1: { authorId: ANN, state: "deleted" },
    2: { authorId: null, state: "available" },
  });
});

it("leaves the recount to the app, quietly and after its own work", async () => {
  const world = setUp();
  const queued = () => world.memory.rows(core_queue);

  await expect(
    dispatchHistoricalReputationRecount(world.c, []),
  ).resolves.toEqual([]);
  expect(queued()).toEqual([]);

  await dispatchHistoricalReputationRecount(world.c, [3, 1, 3]);
  expect(queued()).toMatchObject([
    { payload: { quiet: true, userIds: [3, 1] }, priority: -10 },
  ]);
  await expect(
    dispatchHistoricalReputationRecount(
      world.c,
      Array.from({ length: 5001 }, (_, index) => index + 1),
    ),
  ).resolves.toHaveLength(2);
});

it("shows a member's reactions by date, page by page, although ids disagree", async () => {
  const world = setUp({
    entries: [
      entry({ createdAt: day(20), id: 1 }),
      entry({ createdAt: day(3), id: 2, targetId: ITEM.GUEST }),
      entry({ createdAt: day(5), id: 3, targetId: ITEM.HIDDEN }),
      entry({ createdAt: day(5), id: 4, targetId: ITEM.DRAFT }),
    ],
  });
  const seen: number[] = [];
  let before: null | number = null;
  for (let page = 0; page < 4; page++) {
    const { items } = await readReactionTimeline(world.c, {
      before,
      first: 1,
      userId: ANN,
    });
    before = items[0].entryId;
    seen.push(before);
  }

  expect(seen).toEqual([1, 4, 3, 2]);
});
