import { DrizzleQueryError, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ImportWorld } from "@/tests/historical-import";

import { CONTENT_SYSTEM_ACTOR } from "@/content/server/actor";
import {
  followContent,
  listContentFollowers,
  unfollowContent,
} from "@/content/server/follows";
import { core_users_deletions } from "@/database/account-deletions";
import { core_audit_logs } from "@/database/audit";
import { core_content_follows } from "@/database/content-follows";
import { core_roles } from "@/database/roles";
import { core_user_blocks } from "@/database/user-blocks";
import { core_user_follows } from "@/database/user-follows";
import { core_users } from "@/database/users";
import {
  followMember,
  listMemberFollows,
  recountMemberFollows,
  unfollowMember,
} from "@/lib/member-follows/follows";
import { MEMBER_FOLLOW_CONTEXT_TYPE } from "@/lib/member-follows/limits";
import { loadActiveFollows } from "@/models/notifications/follow";
import {
  createImportInstallation,
  IMPORT_BOARD,
  importBoards,
  importReplies,
  importTopics,
  MEMBER,
  mentioning,
  watchTransactions,
  withImportWorld,
} from "@/tests/historical-import";
import { failingInsert, racedInsert } from "@/tests/import-members";

import type {
  ImportedContentFollow,
  ImportedFollowResult,
  ImportedMemberFollow,
} from "./import-follow";

import {
  insertImportedContentFollow,
  insertImportedContentFollows,
  insertImportedMemberFollow,
} from "./import-follow";

const { AUTHOR, FAN, MODERATOR, NEWCOMER, WATCHER } = MEMBER;
const TOPIC = importTopics.definition.id;
const OLD = new Date("2014-06-01T12:30:00.123Z");
const NOW = new Date("2026-12-01T12:00:00.000Z");
const QUIET = { email: "none", inApp: true } as const;
const actor = CONTENT_SYSTEM_ACTOR;
const by = (userId: number) => ({ type: "api", userId }) as const;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

const tick = () => {
  vi.setSystemTime(Date.now() + 60_000);
};

type Transaction = Parameters<typeof insertImportedContentFollow>[1];

const importTopic = async (
  { topics }: ImportWorld,
  state: object = { createdAt: OLD, publishedAt: OLD },
  title = "Old topic",
) =>
  (
    await topics.createHistorical(
      {
        author: AUTHOR,
        board: IMPORT_BOARD,
        body: mentioning([]),
        title,
      },
      { actor, state: { createdAt: OLD, ...state } },
    )
  ).row.id;

const followsTopic = (
  itemId: number,
  values: Partial<ImportedContentFollow> = {},
): ImportedContentFollow => ({
  anonymous: false,
  contentTypeId: TOPIC,
  delivery: QUIET,
  followedAt: OLD,
  itemId,
  mapping: "new",
  userId: NEWCOMER,
  ...values,
});

const followsMember = (
  values: Partial<ImportedMemberFollow> = {},
): ImportedMemberFollow => ({
  anonymous: false,
  delivery: QUIET,
  followedAt: OLD,
  followerId: NEWCOMER,
  followingId: MODERATOR,
  mapping: "new",
  ...values,
});

const content = async (
  { c, db }: ImportWorld,
  input: ImportedContentFollow,
  wrap: (tx: Transaction) => Transaction = tx => tx,
): Promise<ImportedFollowResult> =>
  await db.transaction(
    async tx => await insertImportedContentFollow(c, wrap(tx), input),
  );

const member = async (
  { c, db }: ImportWorld,
  input: ImportedMemberFollow,
  wrap: (tx: Transaction) => Transaction = tx => tx,
): Promise<ImportedFollowResult> =>
  await db.transaction(
    async tx => await insertImportedMemberFollow(c, wrap(tx), input),
  );

const isOf = (userId: number) => (row: Record<string, unknown>) =>
  row.userId === userId;

/** `[followers, following]` of a member. */
const countersOf = ({ rows }: ImportWorld, id: number) => {
  const row = rows(core_users).find(user => user.id === id);

  return [row?.followersCount, row?.followingCount];
};

/** A member writes a topic, or a reply to `topicId`, and the app announces it. */
const publish = async (
  world: ImportWorld,
  { author = AUTHOR, topicId }: { author?: number; topicId?: number } = {},
) => {
  const options = { actor: by(author) };
  const body = mentioning([]);
  if (topicId === undefined) {
    const { row } = await world.topics.create(
      { author, board: IMPORT_BOARD, body, title: `Live topic ${Date.now()}` },
      options,
    );
    await world.announce(
      importTopics,
      await world.topics.publish(row.id, options),
    );

    return;
  }
  const { row } = await world.replies.create(
    { author, body, topic: topicId },
    options,
  );
  await world.announce(
    importReplies,
    await world.replies.publish(row.id, options),
  );
};

/** Who heard of what, sorted. */
const heard = ({ sent }: ImportWorld) =>
  sent()
    .flatMap(([type, recipients]) => recipients.map(id => `${type} ${id}`))
    .sort();

describe("an imported follow", () => {
  it("keeps its date, delivers from now on, and tells nobody", async () => {
    const { database, outside } = watchTransactions();
    const { script, spies } = createImportInstallation({ database });

    await script(async world => {
      const itemId = await importTopic(world);
      const audited = world.rows(core_audit_logs);

      await expect(content(world, followsTopic(itemId))).resolves.toEqual({
        status: "imported",
        unavailable: [],
      });
      await expect(
        content(
          world,
          followsTopic(IMPORT_BOARD, { contentTypeId: importBoards.id }),
        ),
      ).resolves.toMatchObject({ status: "imported" });
      await expect(member(world, followsMember())).resolves.toMatchObject({
        status: "imported",
      });

      const stored = {
        anonymous: false,
        deliverFrom: NOW,
        email: "none",
        followedAt: OLD,
        inApp: true,
        unfollowedAt: null,
      };
      expect(
        world.rows(core_content_follows).filter(isOf(NEWCOMER)),
      ).toMatchObject([
        { contentTypeId: TOPIC, itemId: String(itemId), ...stored },
        { contentTypeId: importBoards.id, ...stored },
      ]);
      expect(world.rows(core_user_follows).at(-1)).toMatchObject(stored);
      expect(world.rows(core_audit_logs)).toEqual(audited);
      expect(world.queued()).toEqual([]);
      expect(outside).toEqual([]);
    });
    expect(spies.events).toEqual([]);
  });

  it("is written once, and never over what a member decided here", async () => {
    await withImportWorld(async world => {
      const itemId = await importTopic(world);
      const wanted = followsTopic(itemId);
      const conflict = (reason: string) => ({ reason, status: "conflict" });
      const send = async (mapping: "new" | "replay") =>
        await content(world, { ...wanted, mapping });

      await expect(send("replay")).resolves.toEqual(conflict("missing"));
      await send("new");
      for (const mapping of ["new", "replay"] as const) {
        await expect(send(mapping)).resolves.toEqual({ status: "unchanged" });
      }

      const key = { contentTypeId: TOPIC, itemId, userId: NEWCOMER };
      await followContent(world.db, key, {
        delivery: { email: "daily", inApp: true },
      });
      const chosen = world.rows(core_content_follows);
      for (const mapping of ["new", "replay"] as const) {
        await expect(send(mapping)).resolves.toEqual(conflict("following"));
      }
      expect(world.rows(core_content_follows)).toEqual(chosen);
      // Still theirs since 2014, and still silent about what came before.
      expect(chosen.at(-1)).toMatchObject({
        deliverFrom: NOW,
        email: "daily",
        followedAt: OLD,
      });

      await unfollowContent(world.db, key);
      for (const mapping of ["new", "replay"] as const) {
        await expect(send(mapping)).resolves.toEqual(conflict("unfollowed"));
      }
    });
  });

  it("loses to a member who follows at that very moment", async () => {
    await withImportWorld(async world => {
      const itemId = await importTopic(world);
      const rival = { email: "none", followedAt: NOW, inApp: true };

      await expect(
        content(world, followsTopic(itemId), tx =>
          racedInsert(tx, core_content_follows, {
            ...rival,
            contentTypeId: TOPIC,
            itemId: String(itemId),
            userId: NEWCOMER,
          }),
        ),
      ).resolves.toEqual({ reason: "following", status: "conflict" });
    });
  });

  it("names the channels the site can't use yet, and keeps the choice", async () => {
    await withImportWorld(async world => {
      const itemId = await importTopic(world);
      const email = { email: "weekly", inApp: true } as const;
      Object.assign(world.c.get("core"), { email: undefined });

      await expect(
        content(world, followsTopic(itemId, { delivery: email })),
      ).resolves.toEqual({ status: "imported", unavailable: ["email"] });
      expect(world.rows(core_content_follows).at(-1)).toMatchObject(email);
    });
  });
});

describe("what a follower hears", () => {
  const importThree = async (world: ImportWorld, topicId: number) => {
    await content(world, followsTopic(topicId));
    await content(
      world,
      followsTopic(IMPORT_BOARD, {
        contentTypeId: importBoards.id,
        userId: MODERATOR,
      }),
    );
    await member(
      world,
      followsMember({ followerId: MODERATOR, followingId: FAN }),
    );
  };
  /** What the three follows are for, beside those of the seed. */
  const IMPORTED = [
    `test.board_topic ${MODERATOR}`,
    `test.topic_reply ${NEWCOMER}`,
  ];

  it.each([
    ["nothing that still waited when they were imported", true],
    ["all of it, if only the old date counted", false],
  ])("is %s", async (_label, floor) => {
    await withImportWorld(async world => {
      const topicId = await importTopic(world);
      await publish(world, { author: FAN });
      await publish(world, { author: FAN, topicId });
      // The worker was down: nobody has been picked yet.
      expect(world.sent()).toEqual([]);
      tick();
      await importThree(world, topicId);
      if (!floor) {
        await world.db.update(core_content_follows).set({ deliverFrom: null });
        await world.db.update(core_user_follows).set({ deliverFrom: null });
      }

      await world.drain();
      const early = heard(world);
      expect(early.filter(entry => IMPORTED.includes(entry))).toEqual(
        floor ? [] : IMPORTED,
      );
      if (!floor) return;

      tick();
      await publish(world, { author: FAN });
      await publish(world, { author: FAN, topicId });
      await world.drain();
      const later = heard(world);
      for (const entry of early) later.splice(later.indexOf(entry), 1);
      expect(later).toEqual(expect.arrayContaining(IMPORTED));
    });
  });

  it("still comes from an ordinary follow beside an imported one", async () => {
    await withImportWorld(async world => {
      // FAN follows the author since 2010, as in the seed.
      await publish(world);
      tick();
      await content(
        world,
        followsTopic(IMPORT_BOARD, {
          contentTypeId: importBoards.id,
          userId: FAN,
        }),
      );

      await world.drain();

      expect(heard(world)).toContain(`test.member_topic ${FAN}`);
      expect(heard(world)).not.toContain(`test.board_topic ${FAN}`);
    });
  });

  it("is decided by the later date for digests and emails too", async () => {
    await withImportWorld(async world => {
      const itemId = await importTopic(world);
      await content(world, followsTopic(itemId));
      await member(world, followsMember());
      const contexts = [
        { contentTypeId: TOPIC, itemId: String(itemId) },
        {
          contentTypeId: MEMBER_FOLLOW_CONTEXT_TYPE,
          itemId: String(MODERATOR),
        },
        {
          contentTypeId: MEMBER_FOLLOW_CONTEXT_TYPE,
          itemId: String(AUTHOR),
        },
      ];

      const follow = await loadActiveFollows(world.db, {
        contexts,
        userIds: [NEWCOMER, FAN],
      });

      expect(
        contexts.map(context => follow(NEWCOMER, context)?.followedAt),
      ).toEqual([NOW, NOW, undefined]);
      // An ordinary follow delivers from its own date.
      expect(follow(FAN, contexts[2])?.followedAt).toEqual(
        new Date("2010-01-01T00:00:00.000Z"),
      );
    });
  });

  it("starts anew when a member follows again by themselves", async () => {
    await withImportWorld(async world => {
      const itemId = await importTopic(world);
      const key = { contentTypeId: TOPIC, itemId, userId: NEWCOMER };
      await content(world, followsTopic(itemId));
      await unfollowContent(world.db, key);
      tick();
      const again = new Date();
      await followContent(world.db, key);

      const context = { contentTypeId: TOPIC, itemId: String(itemId) };
      const follow = await loadActiveFollows(world.db, {
        contexts: [context],
        userIds: [NEWCOMER],
      });

      expect(follow(NEWCOMER, context)?.followedAt).toEqual(again);
    });
  });
});

describe("an anonymous follow", () => {
  it("is counted for everybody and listed to its maker only", async () => {
    await withImportWorld(async world => {
      const itemId = await importTopic(world);
      await content(world, followsTopic(itemId, { anonymous: true }));
      await member(world, followsMember({ anonymous: true }));
      const own = { anonymous: true, followedAt: OLD };

      for (const viewer of [WATCHER, MODERATOR, NEWCOMER]) {
        const lists = [
          await listContentFollowers(world.db, {
            contentTypeId: TOPIC,
            itemId,
            userId: viewer,
          }),
          await listMemberFollows(world.db, {
            direction: "followers",
            userId: MODERATOR,
            viewerId: viewer,
          }),
          await listMemberFollows(world.db, {
            direction: "following",
            userId: NEWCOMER,
            viewerId: viewer,
          }),
        ];

        for (const { anonymousCount, rows } of lists) {
          expect([viewer, anonymousCount, rows]).toEqual(
            viewer === NEWCOMER
              ? [viewer, 0, [expect.objectContaining(own)]]
              : [viewer, 1, []],
          );
        }
      }
    });
  });
});

describe("a follow that is refused", () => {
  it.each<[string, Partial<ImportedContentFollow>, string, string]>([
    [
      "to come",
      { followedAt: new Date(NOW.getTime() + 1) },
      "invalid",
      "followedAt",
    ],
    ["without a date", { followedAt: undefined }, "invalid", "followedAt"],
    ["without a mapping", { mapping: undefined }, "invalid", "mapping"],
    [
      "without a word on who sees it",
      { anonymous: undefined },
      "invalid",
      "anonymous",
    ],
    [
      "with push",
      { delivery: { ...QUIET, push: true } as never },
      "not_allowed",
      "delivery.push",
    ],
    ["of no id of it", { itemId: "abc" }, "invalid", "itemId"],
    ["of a missing topic", { itemId: 999 }, "target_unknown", "itemId"],
    [
      "of a missing board",
      { contentTypeId: importBoards.id, itemId: 999 },
      "target_unknown",
      "itemId",
    ],
    [
      "of a type without follows",
      { contentTypeId: importReplies.definition.id },
      "target_unsupported",
      "contentTypeId",
    ],
    ["by nobody", { userId: 999 }, "member_unknown", "userId"],
    [
      "by email to an unconfirmed address",
      { delivery: { email: "daily", inApp: true }, userId: WATCHER },
      "email_unconfirmed",
      "delivery.email",
    ],
    [
      "by an account that is being deleted",
      { userId: MODERATOR },
      "member_unavailable",
      "userId",
    ],
  ])("is one %s", async (_label, wrong, code, field) => {
    await withImportWorld(async world => {
      const itemId = await importTopic(world);
      await world.db.update(core_users).set({ emailVerified: true });
      await world.db
        .update(core_users)
        .set({ emailVerified: false })
        .where(eq(core_users.id, WATCHER));
      await world.db.insert(core_users_deletions).values({
        erasedUserId: MODERATOR,
        scheduledAt: NOW,
        source: "user",
        status: "pending",
        userId: MODERATOR,
      });
      const before = world.rows(core_content_follows);

      await world.db.transaction(async tx => {
        await expect(
          insertImportedContentFollow(world.c, tx, {
            ...followsTopic(itemId),
            ...wrong,
          }),
        ).rejects.toMatchObject({ code, field });
        await expect(
          insertImportedContentFollows(world.c, tx, [
            { ...followsTopic(itemId), ...wrong },
          ]),
        ).rejects.toMatchObject({ code, field });
        expect(world.rows(core_content_follows)).toEqual(before);
        await expect(
          insertImportedContentFollow(world.c, tx, followsTopic(itemId)),
        ).resolves.toMatchObject({ status: "imported" });
      });
    });
  });

  it.each<[string, object]>([
    ["a draft", { publishedAt: null }],
    ["a hidden topic", { hidden: { at: OLD, by: null }, publishedAt: OLD }],
  ])("is one of %s", async (_label, state) => {
    await withImportWorld(async world => {
      const itemId = await importTopic(world, state);

      await expect(content(world, followsTopic(itemId))).rejects.toMatchObject({
        code: "target_unreadable",
      });
    });
  });

  it("comes without a transaction, or fails in the database without names", async () => {
    await withImportWorld(async world => {
      const itemId = await importTopic(world);

      await expect(
        insertImportedContentFollow(world.c, world.db, followsTopic(itemId)),
      ).rejects.toMatchObject({ code: "transaction_required" });
      const error: unknown = await content(world, followsTopic(itemId), tx =>
        failingInsert(
          tx,
          core_content_follows,
          new DrizzleQueryError(
            "insert",
            ["member-4242"],
            Object.assign(new Error("deadlock detected"), { code: "40P01" }),
          ),
        ),
      ).catch((reason: unknown) => reason);
      expect(error).toMatchObject({ code: "40P01" });
      expect(String(error)).not.toContain("4242");
    });
  });
});

describe("a follow of a member", () => {
  it("counts once for both, and not at all when it isn't kept", async () => {
    await withImportWorld(async world => {
      const counters = () => [
        countersOf(world, NEWCOMER),
        countersOf(world, MODERATOR),
      ];
      const counted = [
        [0, 1],
        [1, 0],
      ];

      await member(world, followsMember());
      expect(counters()).toEqual(counted);
      await member(world, followsMember());
      await member(world, followsMember({ followedAt: NOW }));
      expect(counters()).toEqual(counted);
      await expect(
        world.db.transaction(async tx => {
          await insertImportedMemberFollow(
            world.c,
            tx,
            followsMember({ followingId: WATCHER }),
          );
          throw new Error("the host failed");
        }),
      ).rejects.toThrow("the host failed");
      expect(counters()).toEqual(counted);
      expect(countersOf(world, WATCHER)).toEqual([0, 0]);

      // A wrong count is repaired once.
      await world.db.update(core_users).set({ followersCount: 9 });
      const recount = async () =>
        await world.db.transaction(
          async tx => await recountMemberFollows(tx, [NEWCOMER, MODERATOR]),
        );
      expect([await recount(), await recount()]).toEqual([2, 0]);
      expect(counters()).toEqual(counted);

      // The way back is the ordinary one.
      await unfollowMember(world.db, {
        followerId: NEWCOMER,
        followingId: MODERATOR,
      });
      expect(counters()).toEqual([
        [0, 0],
        [0, 0],
      ]);
      await expect(member(world, followsMember())).resolves.toEqual({
        reason: "unfollowed",
        status: "conflict",
      });
    });
  });

  it("stops at the limit of the follower's roles, and the transaction goes on", async () => {
    await withImportWorld(async world => {
      await world.db.update(core_roles).set({ maxFollowing: 1 });
      await member(world, followsMember());

      await world.db.transaction(async tx => {
        await expect(
          insertImportedMemberFollow(
            world.c,
            tx,
            followsMember({ followingId: AUTHOR }),
          ),
        ).rejects.toMatchObject({ code: "follow_limit", field: "followerId" });
        await insertImportedMemberFollow(
          world.c,
          tx,
          followsMember({ followerId: WATCHER, followingId: AUTHOR }),
        );
      });

      expect(countersOf(world, NEWCOMER)).toEqual([0, 1]);
      expect(countersOf(world, WATCHER)).toEqual([0, 1]);
      expect(
        world
          .rows(core_user_follows)
          .filter(({ followingId }) => followingId === AUTHOR)
          .map(({ followerId }) => followerId),
      ).toEqual([FAN, WATCHER]);
    });
  });

  it.each<
    [string, "block" | "ignore", "follower" | "following", null | string]
  >([
    ["the follower blocked", "block", "follower", "blocked"],
    ["the follower ignores", "ignore", "follower", "blocked"],
    ["who blocked the follower", "block", "following", "blocked"],
    ["who only ignores the follower", "ignore", "following", null],
  ])("of a member %s", async (_label, level, side, code) => {
    await withImportWorld(async world => {
      const pair = [NEWCOMER, MODERATOR];
      if (side === "following") pair.reverse();
      await world.db
        .insert(core_user_blocks)
        .values({ blockedUserId: pair[1], level, userId: pair[0] });

      const result = member(world, followsMember());

      await (code === null
        ? expect(result).resolves.toMatchObject({ status: "imported" })
        : expect(result).rejects.toMatchObject({ code, field: "followingId" }));
    });
  });

  it.each<[string, Partial<ImportedMemberFollow>, string]>([
    ["themselves", { followingId: NEWCOMER }, "self_follow"],
    ["nobody", { followingId: 999 }, "member_unknown"],
    ["one who takes no followers", { followingId: WATCHER }, "followers_off"],
    ["one who is being deleted", { followingId: AUTHOR }, "member_unavailable"],
  ])("is refused for %s", async (_label, wrong, code) => {
    await withImportWorld(async world => {
      await world.db
        .update(core_users)
        .set({ allowFollowers: false })
        .where(eq(core_users.id, WATCHER));
      await world.db.insert(core_users_deletions).values({
        erasedUserId: AUTHOR,
        scheduledAt: NOW,
        source: "user",
        status: "pending",
        userId: AUTHOR,
      });

      await expect(member(world, followsMember(wrong))).rejects.toMatchObject({
        code,
        field: "followingId",
      });
      expect(countersOf(world, NEWCOMER)).toEqual([0, 0]);
    });
  });
});

it("doesn't touch ordinary follows", async () => {
  await withImportWorld(async world => {
    const topicId = await importTopic(world);
    await followContent(world.db, {
      contentTypeId: TOPIC,
      itemId: topicId,
      userId: NEWCOMER,
    });
    await followMember(
      world.db,
      { followerId: NEWCOMER, followingId: FAN },
      { maxFollowing: null },
    );
    tick();
    await publish(world, { author: FAN, topicId });
    await publish(world, { author: FAN });
    await world.drain();

    expect(heard(world)).toEqual(
      expect.arrayContaining([
        `test.member_topic ${NEWCOMER}`,
        `test.topic_reply ${NEWCOMER}`,
      ]),
    );
    expect(
      world.rows(core_content_follows).map(({ deliverFrom }) => deliverFrom),
    ).toEqual(expect.not.arrayContaining([expect.any(Date)]));
  });
});

describe("insertImportedContentFollows", () => {
  it("keeps the input order across types, conflicts and replays", async () => {
    await withImportWorld(async world => {
      const itemId = await importTopic(world);
      const topic = followsTopic(itemId);
      const board = followsTopic(IMPORT_BOARD, {
        contentTypeId: importBoards.id,
      });
      const missing = followsTopic(itemId, {
        mapping: "replay",
        userId: WATCHER,
      });
      const run = async (rows: ImportedContentFollow[]) =>
        await world.db.transaction(
          async tx => await insertImportedContentFollows(world.c, tx, rows),
        );

      await expect(run([topic, missing, board])).resolves.toMatchObject([
        { status: "imported", unavailable: [] },
        { reason: "missing", status: "conflict" },
        { status: "imported" },
      ]);
      tick();
      await expect(
        run([{ ...board, anonymous: true }, topic]),
      ).resolves.toEqual([
        { reason: "following", status: "conflict" },
        { status: "unchanged" },
      ]);
      expect(
        world.rows(core_content_follows).filter(isOf(NEWCOMER)),
      ).toMatchObject([
        { deliverFrom: NOW, followedAt: OLD },
        { deliverFrom: NOW, followedAt: OLD },
      ]);
      expect(world.queued()).toEqual([]);
    });
  });

  it("checks the entire batch before inserting any row", async () => {
    await withImportWorld(async world => {
      const itemId = await importTopic(world);
      const first = followsTopic(itemId);
      const hidden = await importTopic(
        world,
        { hidden: { at: OLD, by: null }, publishedAt: OLD },
        "Hidden topic",
      );
      await world.db.transaction(async tx => {
        const run = async (last: ImportedContentFollow) =>
          await insertImportedContentFollows(world.c, tx, [first, last]);

        await expect(run(followsTopic(hidden))).rejects.toMatchObject({
          code: "target_unreadable",
        });
        await expect(
          run({ ...first, itemId: String(itemId) }),
        ).rejects.toMatchObject({ code: "invalid" });
        await expect(run({ ...first, userId: 999 })).rejects.toMatchObject({
          code: "member_unknown",
        });
        await expect(
          insertImportedContentFollows(world.c, tx, []),
        ).resolves.toEqual([]);
      });
      expect(world.rows(core_content_follows).filter(isOf(NEWCOMER))).toEqual(
        [],
      );
    });
  });
});
