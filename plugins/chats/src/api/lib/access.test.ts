import { core_role_settings } from "@vitnode/api/database/role-settings";
import { core_user_follows } from "@vitnode/api/database/user-follows";
import { core_users } from "@vitnode/api/database/users";
import { describe, expect, it } from "vitest";

import type { ChatsPreferences } from "@/contract/settings";

import {
  chats_conversations,
  chats_restrictions,
} from "@/database/conversations";
import {
  createWorld,
  refusalOf,
  VIEWER,
  type WorldOptions,
} from "@/tests/world";

import {
  assertCanWrite,
  findWriteBlock,
  hiddenAuthors,
  loadStandings,
} from "./access";
import { loadContactDecisions } from "./contact";
import { loadGlobalReaders } from "./live/readers";
import { loadRelations } from "./relations";
import { loadChatsSettings } from "./settings";

const BLOCKED_BY_PEER = [{ level: "block", other: 1, owner: 2 }] as const;

const writeRefusal = async (options: WorldOptions) => {
  const world = createWorld(options);

  return await refusalOf(async () => {
    await assertCanWrite(world.c, world.db, await world.access());
  });
};

describe("loadAccess", () => {
  it("answers someone who is not in it exactly like a conversation that does not exist", async () => {
    const outsider = await refusalOf(
      createWorld({ kind: "group", members: [2, 3] }).access,
    );
    const unknown = await refusalOf(
      createWorld({ tables: [[chats_conversations, []]] }).access,
    );

    expect(outsider).toEqual({ code: "not_found", status: 404 });
    expect(unknown).toEqual(outsider);
  });

  it.each([
    ["the site turned it off", { settings: { globalEnabled: false } }],
    [
      "their role cannot read it",
      {
        roles: { viewer: { "global.read": false } },
        settings: { globalEnabled: true },
      },
    ],
  ])(
    "has no global chat when %s, even for a member of it",
    async (_, options) => {
      const world = createWorld({ kind: "global", ...options });

      expect(await refusalOf(world.access)).toEqual({
        code: "not_found",
        status: 404,
      });
      expect(world.writes).toEqual([]);
    },
  );

  it("gives staff no way around a missing membership", async () => {
    const world = createWorld({ members: [2, 3] });
    world.c.set("admin", { user: VIEWER } as never);

    expect((await refusalOf(world.access))?.code).toBe("not_found");
  });
});

describe("assertCanWrite", () => {
  it("answers every private reason of the other side with the same refusal", async () => {
    const refusals = await Promise.all(
      [
        { blocks: [...BLOCKED_BY_PEER] },
        { blocks: [{ level: "block" as const, other: 2, owner: 1 }] },
        { preferences: { 2: { allowDirect: false } } },
        { held: [2] },
        { roles: { peer: { "access.use": false } } },
        { users: [1] },
        { conversation: { directHighId: null } },
      ].map(writeRefusal),
    );

    for (const refusal of refusals) {
      expect(refusal).toEqual({ code: "unavailable", status: 403 });
    }
  });

  it.each<[string, WorldOptions, null | string]>([
    ["nothing is in the way", {}, null],
    [
      "the other one may not post, but can still be written to",
      { sanctions: { 2: "posting_restriction" } },
      null,
    ],
    ["they are suspended", { sanctions: { 1: "suspension" } }, "restricted"],
    ["their account is on hold", { held: [1] }, "restricted"],
    [
      "they turned private messages off",
      { preferences: { 1: { allowDirect: false } } },
      "direct_off",
    ],
    [
      "their role lost chats",
      { roles: { viewer: { "access.use": false } } },
      "not_allowed",
    ],
    [
      "the site turned direct messages off",
      { settings: { directEnabled: false } },
      "not_allowed",
    ],
    [
      "the site turned groups off",
      { kind: "group", settings: { groupsEnabled: false } },
      "not_allowed",
    ],
    [
      "their posts need approval, which private chats do not ask for",
      { sanctions: { 1: "content_approval" } },
      null,
    ],
    [
      "their posts need approval in the global chat",
      {
        kind: "global",
        sanctions: { 1: "content_approval" },
        settings: { globalEnabled: true },
      },
      "restricted",
    ],
    [
      "they declined the request",
      { conversation: { initiatorId: 2, status: "declined" } },
      "read_only",
    ],
  ])("when %s", async (_, options, code) => {
    expect((await writeRefusal(options))?.code ?? null).toBe(code);
  });

  it("tells a silenced member until when", async () => {
    const until = new Date(Date.now() + 60_000);

    expect(
      await writeRefusal({
        kind: "global",
        settings: { globalEnabled: true },
        tables: [[chats_restrictions, [{ expiresAt: until }]]],
      }),
    ).toEqual({
      code: "silenced",
      retryAt: until.toISOString(),
      status: 403,
    });
  });

  it("shows the sender of a declined request a pending one", async () => {
    const world = createWorld({
      conversation: {
        initiatorId: VIEWER.id,
        requestExpiresAt: new Date(Date.now() + 60_000),
        status: "declined",
      },
    });

    expect(await findWriteBlock(world.c, world.db, await world.access())).toBe(
      "request_pending",
    );
  });
});

describe("hiddenAuthors", () => {
  it.each([
    ["direct", []],
    ["group", [2]],
    ["global", [2]],
  ] as const)("of a blocked pair in a %s chat are %o", async (kind, hidden) => {
    const world = createWorld({
      blocks: [...BLOCKED_BY_PEER, { level: "ignore", other: 3, owner: 1 }],
      kind,
      members: [1, 2, 3],
      settings: { globalEnabled: true },
    });

    expect([...hiddenAuthors(await world.access())]).toEqual(hidden);
  });
});

describe("loadRelations", () => {
  it("merges blocks of both directions and keeps ignores apart", async () => {
    const { db } = createWorld({
      blocks: [
        { level: "block", other: 2, owner: 1 },
        { level: "block", other: 1, owner: 3 },
        { level: "ignore", other: 4, owner: 1 },
        { level: "ignore", other: 1, owner: 5 },
      ],
    });

    expect(await loadRelations(db, VIEWER.id)).toEqual({
      blocked: new Set([2, 3]),
      ignored: new Set([4]),
      ignoredBy: new Set([5]),
    });
  });
});

describe("loadStandings", () => {
  it("reads sanctions, holds and missing accounts", async () => {
    const { c, db } = createWorld({
      held: [4],
      sanctions: {
        2: "suspension",
        3: "content_approval",
        4: "suspension",
        6: "posting_restriction",
      },
      users: [1, 2, 3, 4, 6],
    });

    expect(await loadStandings(c, db, [1, 2, 3, 4, 5, 6])).toEqual(
      new Map([
        [1, "allowed"],
        [2, "suspended"],
        [3, "approval"],
        [4, "gone"],
        [5, "gone"],
        [6, "refused"],
      ]),
    );
  });
});

describe("loadContactDecisions", () => {
  const decide = async (
    peer: Partial<ChatsPreferences>,
    {
      follows = [],
      ...options
    }: { follows?: [number, number][] } & WorldOptions = {},
  ) => {
    const world = createWorld({
      preferences: { 2: peer },
      tables: [
        [
          core_user_follows,
          follows.map(([follower, following]) => ({ follower, following })),
        ],
        [
          core_users,
          fields =>
            fields && "primary" in fields
              ? [{ primary: VIEWER.roleId, secondary: 30 }]
              : [
                  { id: 1, roleId: 20 },
                  { id: 2, roleId: 21 },
                ],
        ],
      ],
      ...options,
    });
    const decisions = await loadContactDecisions(
      world.c,
      world.db,
      {
        relations: await loadRelations(world.db, VIEWER.id),
        settings: await loadChatsSettings(world.db),
        viewer: VIEWER,
      },
      [VIEWER.id, 2],
    );

    // Never a decision about themselves.
    expect([...decisions.keys()]).toEqual([2]);

    return decisions.get(2);
  };

  it.each<[string, Partial<ChatsPreferences>, [number, number][], string]>([
    ["anyone", {}, [], "direct"],
    ["someone they follow", { audience: "following" }, [[2, 1]], "direct"],
    ["a mere follower", { audience: "following" }, [[1, 2]], "request"],
    ["a one-sided follow", { audience: "mutual" }, [[2, 1]], "request"],
    [
      "a mutual follow",
      { audience: "mutual" },
      [
        [2, 1],
        [1, 2],
      ],
      "direct",
    ],
    [
      "a chosen role, held as a secondary one",
      { audience: "roles", audienceRoleIds: [30] },
      [],
      "direct",
    ],
    [
      "another role",
      { audience: "roles", audienceRoleIds: [31] },
      [],
      "request",
    ],
    [
      "a stranger who may not ask",
      { allowRequests: false, audience: "following" },
      [],
      "unavailable",
    ],
    [
      "nobody",
      { audience: "nobody" },
      [
        [2, 1],
        [1, 2],
      ],
      "unavailable",
    ],
  ])("lets %s in as they chose", async (_, peer, follows, decision) => {
    expect(await decide(peer, { follows })).toBe(decision);
  });

  it("starts from the site's default for members who chose nothing", async () => {
    expect(
      await decide({}, { settings: { defaultAudience: "following" } }),
    ).toBe("request");
  });

  it("lets a block win over the audience", async () => {
    expect(await decide({}, { blocks: [...BLOCKED_BY_PEER] })).toBe(
      "unavailable",
    );
  });
});

describe("loadGlobalReaders", () => {
  it("keeps who may read, posting or not, and drops held and suspended accounts", async () => {
    const world = createWorld({
      held: [3],
      kind: "global",
      preferences: { 2: { shareTyping: false } },
      sanctions: { 2: "posting_restriction", 5: "suspension" },
      settings: { globalEnabled: true },
      users: [1, 2, 3, 5],
    });

    expect(await loadGlobalReaders(world.c, [1, 2, 3, 4, 5])).toEqual(
      new Map([
        [1, { sharesTyping: true }],
        [2, { sharesTyping: false }],
      ]),
    );
  });

  it.each([
    ["the chat is off", {}],
    [
      "no role of theirs reads it",
      {
        settings: { globalEnabled: true },
        tables: [
          [
            core_role_settings,
            [20, 21].map(roleId => ({
              key: "global.read",
              roleId,
              value: false,
            })),
          ],
        ],
      } satisfies WorldOptions,
    ],
  ])("is empty when %s", async (_, options) => {
    const world = createWorld({ kind: "global", ...options });

    expect((await loadGlobalReaders(world.c, [1, 2])).size).toBe(0);
  });
});
