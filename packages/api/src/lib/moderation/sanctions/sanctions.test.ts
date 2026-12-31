import type { Context } from "hono";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SanctionType } from "@/lib/moderation/warnings";

import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
import {
  core_moderation_role_sanctions,
  core_moderation_sanctions,
} from "@/database/warnings";
import { SANCTION_TYPES, WARNING_LIMITS } from "@/lib/moderation/warnings";
import { findActiveSuspension } from "@/lib/moderation/warnings/suspension";
import { probeDb } from "@/tests/db-probe";
import { createMemoryDb } from "@/tests/memory-db";

import type { ContentAuthorStanding } from "./policy";

import {
  disconnectRoleMembers,
  disconnectSuspendedMembers,
} from "./connections";
import { loadActiveSanctions } from "./load";
import { contentAuthorStandingOf, summarizeSanctions } from "./policy";
import {
  applySystemAccountSanction,
  applySystemRoleSanction,
  insertAccountSanction,
  insertRoleSanction,
  liftAccountSanction,
  liftRoleSanction,
  type SanctionActor,
  SanctionError,
  type SanctionErrorCode,
  SanctionRequestError,
} from "./write";

const NOW = new Date("2026-12-01T12:00:00.000Z");
const HOUR = 60 * 60_000;
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR);

const MEMBER = 7;
const ROLE = { MEMBER: 2, MUTED: 3, ROOT: 1, WATCHED: 4 } as const;

interface Seed {
  endsAt?: Date | null;
  id?: number;
  revokedAt?: Date | null;
  roleId?: number;
  startsAt?: Date;
  type: SanctionType;
}

const world = ({
  account = [],
  members = [{ id: MEMBER, roleId: ROLE.MEMBER }],
  roles = [],
  secondary = [],
}: {
  account?: Seed[];
  members?: { id: number; roleId: number }[];
  roles?: Seed[];
  secondary?: { roleId: number; userId: number }[];
} = {}) => {
  const row = (seed: Seed, index: number) => ({
    endsAt: null,
    id: index + 1,
    revokedAt: null,
    startsAt: at(-1),
    ...seed,
  });
  const memory = createMemoryDb([
    [
      core_roles,
      Object.values(ROLE).map(id => ({ id, root: id === ROLE.ROOT })),
    ],
    [core_users, members],
    [core_users_secondary_roles, secondary],
    [
      core_moderation_sanctions,
      account.map((seed, index) => ({ ...row(seed, index), userId: MEMBER })),
    ],
    [core_moderation_role_sanctions, roles.map(row)],
  ]);
  const closeUsersConnections = vi.fn<(ids: readonly number[]) => void>();
  const c = {
    get: (key: string) =>
      key === "db"
        ? memory.db
        : key === "realtime"
          ? { closeUsersConnections }
          : undefined,
  } as unknown as Context;
  const db = memory.db as unknown as Context["var"]["db"];

  return {
    c,
    closeUsersConnections,
    db,
    memory,
    impacts: async (now = NOW) =>
      summarizeSanctions(
        (await loadActiveSanctions(db, [MEMBER], now)).get(MEMBER) ?? [],
        now,
      ),
  };
};

const STANDING: Record<SanctionType, ContentAuthorStanding> = {
  content_approval: "approval",
  posting_restriction: "refused",
  suspension: "refused",
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe.each(SANCTION_TYPES)("a %s", type => {
  it.each([
    ["account", { account: [{ type }] }, null],
    [
      "role",
      {
        members: [{ id: MEMBER, roleId: ROLE.MUTED }],
        roles: [{ roleId: ROLE.MUTED, type }],
      },
      ROLE.MUTED,
    ],
    [
      "role",
      {
        roles: [{ roleId: ROLE.MUTED, type }],
        secondary: [{ roleId: ROLE.MUTED, userId: MEMBER }],
      },
      ROLE.MUTED,
    ],
  ])(
    "means the same from the %s, and says where it came from",
    async (scope, seeds, roleId) => {
      const impacts = await world(seeds).impacts();

      expect(impacts).toEqual([
        {
          endsAt: null,
          sources: [expect.objectContaining({ id: 1, roleId, scope, type })],
          type,
        },
      ]);
      expect(contentAuthorStandingOf(impacts)).toBe(STANDING[type]);
    },
  );
});

describe("sanctions put together", () => {
  it("lets the strongest count and brings the weaker one back when it ends", async () => {
    const h = world({
      account: [{ type: "content_approval" }],
      roles: [
        { endsAt: at(1), roleId: ROLE.MUTED, type: "posting_restriction" },
      ],
      secondary: [{ roleId: ROLE.MUTED, userId: MEMBER }],
    });

    const impacts = await h.impacts();
    expect(impacts.map(({ type }) => type)).toEqual([
      "posting_restriction",
      "content_approval",
    ]);
    expect(contentAuthorStandingOf(impacts)).toBe("refused");
    expect(contentAuthorStandingOf(await h.impacts(at(1)))).toBe("approval");
  });

  it.each([
    ["the latest end", [at(2), at(5), at(3)], at(5)],
    ["no end while one has none", [at(2), null], null],
  ])("within a type shows %s", async (_, ends, endsAt) => {
    const [first, ...rest] = ends;
    const impacts = await world({
      account: [{ endsAt: first, type: "suspension" }],
      roles: rest.map(end => ({
        endsAt: end,
        roleId: ROLE.MUTED,
        type: "suspension" as const,
      })),
      secondary: [{ roleId: ROLE.MUTED, userId: MEMBER }],
    }).impacts();

    expect(impacts).toHaveLength(1);
    expect(impacts[0]?.endsAt).toEqual(endsAt);
    expect(impacts[0]?.sources).toHaveLength(ends.length);
  });

  it.each<[string, Omit<Seed, "type">, boolean]>([
    ["starts this very moment", { startsAt: NOW }, true],
    ["starts later", { startsAt: new Date(NOW.getTime() + 1) }, false],
    ["ends in a moment", { endsAt: new Date(NOW.getTime() + 1) }, true],
    ["ends this very moment", { endsAt: NOW }, false],
    ["was lifted", { revokedAt: at(-1) }, false],
  ])("counts one that %s: %o", async (_, seed, active) => {
    const sanction = { ...seed, type: "suspension" as const };
    const [own, inherited] = await Promise.all([
      world({ account: [sanction] }).impacts(),
      world({
        roles: [{ ...sanction, roleId: ROLE.MEMBER }],
      }).impacts(),
    ]);

    expect([own.length, inherited.length]).toEqual(active ? [1, 1] : [0, 0]);
  });

  it("does not reach a root member through any other role, only on the account", async () => {
    const roles = [{ roleId: ROLE.MUTED, type: "suspension" as const }];
    const asSecondary = world({
      members: [{ id: MEMBER, roleId: ROLE.MUTED }],
      roles,
      secondary: [{ roleId: ROLE.ROOT, userId: MEMBER }],
    });
    const asPrimary = world({
      account: [{ type: "suspension" }],
      members: [{ id: MEMBER, roleId: ROLE.ROOT }],
      roles,
      secondary: [{ roleId: ROLE.MUTED, userId: MEMBER }],
    });

    expect(await asSecondary.impacts()).toEqual([]);
    expect((await asPrimary.impacts())[0]?.sources).toEqual([
      expect.objectContaining({ scope: "account" }),
    ]);
  });

  it("keeps the ids of the two scopes apart", async () => {
    const h = world({
      account: [{ id: 5, type: "suspension" }],
      roles: [
        { id: 5, roleId: ROLE.MUTED, type: "suspension" },
        { id: 6, roleId: ROLE.MUTED, type: "content_approval" },
      ],
      secondary: [{ roleId: ROLE.MUTED, userId: MEMBER }],
    });

    expect(await findActiveSuspension(h.c, MEMBER)).toEqual({
      endsAt: null,
      roleSanctionIds: [5],
      sanctionIds: [5],
    });
  });
});

it("reads a list of members in as many queries as one member", async () => {
  const members = Array.from({ length: 200 }, (_, index) => ({
    id: index + 1,
    roleId: ROLE.MUTED,
  }));
  const h = world({
    members,
    roles: [
      { roleId: ROLE.MUTED, type: "suspension" },
      { roleId: ROLE.WATCHED, type: "content_approval" },
    ],
    secondary: members.map(({ id }) => ({ roleId: ROLE.WATCHED, userId: id })),
  });
  const queries = [
    vi.spyOn(h.memory.db, "select"),
    vi.spyOn(h.memory.db, "selectDistinct"),
  ];
  const count = async (ids: number[]) => {
    for (const query of queries) query.mockClear();
    const found = await loadActiveSanctions(h.db, ids);

    return {
      found: found.size,
      queries: queries.reduce((sum, { mock }) => sum + mock.calls.length, 0),
    };
  };

  expect(await count([MEMBER])).toEqual({ found: 1, queries: 3 });
  expect(await count(members.map(({ id }) => id))).toEqual({
    found: 200,
    queries: 3,
  });
});

describe("closing connections", () => {
  it("closes every member of a suspended role 500 at a time and writes to none", async () => {
    const members = Array.from({ length: 1200 }, (_, index) => ({
      id: index + 1,
      roleId: index < 1100 ? ROLE.MUTED : ROLE.MEMBER,
    }));
    const h = world({
      members,
      roles: [{ roleId: ROLE.MUTED, type: "suspension" }],
      secondary: [{ roleId: ROLE.MUTED, userId: 1150 }],
    });
    const before = h.memory.rows(core_users);

    disconnectRoleMembers(h.c, ROLE.MUTED);
    await vi.waitFor(() => {
      expect(h.closeUsersConnections).toHaveBeenCalledTimes(4);
    });

    const pages = h.closeUsersConnections.mock.calls.map(([ids]) => [...ids]);
    expect(pages.map(page => page.length)).toEqual([500, 500, 100, 1]);
    expect(pages.flat()).toEqual([
      ...Array.from({ length: 1100 }, (_, index) => index + 1),
      1150,
    ]);
    expect(h.memory.rows(core_users)).toEqual(before);
    expect(h.memory.rows(core_moderation_sanctions)).toEqual([]);
  });

  it("closes only those a role change left suspended", async () => {
    const h = world({
      members: [
        { id: MEMBER, roleId: ROLE.MUTED },
        { id: 8, roleId: ROLE.WATCHED },
        { id: 9, roleId: ROLE.MEMBER },
      ],
      roles: [
        { roleId: ROLE.MUTED, type: "suspension" },
        { roleId: ROLE.WATCHED, type: "posting_restriction" },
      ],
    });

    await disconnectSuspendedMembers(h.c, [MEMBER, 8, 9]);

    expect(h.closeUsersConnections.mock.calls).toEqual([[[MEMBER]]]);
  });
});

const KEY = "ips4:member-1042:mod-queue";
const SYSTEM = { type: "system" } as const;
const STAFF = { type: "staff", userId: 90 } as const;
const OTHER_STAFF = { type: "staff", userId: 91 } as const;
const LIFTED_BY = 90;

interface Request {
  endsAt?: Date | null;
  reason?: null | string;
  startsAt?: Date;
  type?: SanctionType;
}

type Db = Parameters<typeof applySystemAccountSanction>[0];
type Refused = [string, number, SanctionErrorCode][];

/** The same operations on an account and on a role `MEMBER` holds. */
const SCOPES = {
  account: {
    apply: async (
      tx: Db,
      { target = MEMBER, ...request }: Request & { target?: number },
      requestKey = KEY,
    ) =>
      await applySystemAccountSanction(tx, {
        endsAt: null,
        requestKey,
        type: "content_approval",
        userId: target,
        ...request,
      }),
    insert: async (tx: Db, actor: SanctionActor, idempotencyKey?: string) =>
      await insertAccountSanction(tx, {
        actor,
        endsAt: null,
        idempotencyKey,
        type: "content_approval",
        userId: MEMBER,
      }),
    lift: async (tx: Db, id: number) =>
      await liftAccountSanction(tx, {
        id,
        reason: "Imported by mistake",
        revokedById: LIFTED_BY,
        userId: MEMBER,
      }),
    otherTarget: 8,
    refused: [
      ["a member who is not there", 404, "not_found"],
      ["a root member", 9, "root_user"],
    ] as Refused,
    table: core_moderation_sanctions,
  },
  role: {
    apply: async (
      tx: Db,
      { target = ROLE.MUTED, ...request }: Request & { target?: number },
      requestKey = KEY,
    ) =>
      await applySystemRoleSanction(tx, {
        endsAt: null,
        requestKey,
        roleId: target,
        type: "content_approval",
        ...request,
      }),
    insert: async (tx: Db, actor: SanctionActor, idempotencyKey?: string) =>
      await insertRoleSanction(tx, {
        actor,
        endsAt: null,
        idempotencyKey,
        roleId: ROLE.MUTED,
        type: "content_approval",
      }),
    lift: async (tx: Db, id: number) =>
      await liftRoleSanction(tx, {
        id,
        reason: "Imported by mistake",
        revokedById: LIFTED_BY,
        roleId: ROLE.MUTED,
      }),
    otherTarget: ROLE.WATCHED,
    refused: [
      ["a role that is not there", 404, "not_found"],
      ["the root role", ROLE.ROOT, "root_role"],
    ] as Refused,
    table: core_moderation_role_sanctions,
  },
} as const;

const requestWorld = () =>
  world({
    members: [
      { id: MEMBER, roleId: ROLE.MUTED },
      { id: 8, roleId: ROLE.MEMBER },
      { id: 9, roleId: ROLE.ROOT },
      { id: STAFF.userId, roleId: ROLE.MEMBER },
      { id: OTHER_STAFF.userId, roleId: ROLE.MEMBER },
    ],
  });

const failureOf = async (run: () => Promise<unknown>): Promise<unknown> => {
  try {
    await run();
  } catch (error) {
    return error;
  }
  throw new Error("Expected a refusal.");
};

describe.each(["account", "role"] as const)(
  "a sanction the system applies, on the %s",
  scope => {
    const { apply, insert, lift, otherTarget, refused, table } = SCOPES[scope];

    it("is written once, and lifting that one ends all of it", async () => {
      const h = requestWorld();

      const first = await h.db.transaction(async tx => await apply(tx, {}));
      const written = h.memory.rows(table);
      vi.setSystemTime(at(3));
      const second = await h.db.transaction(async tx => await apply(tx, {}));

      expect(first).toMatchObject({
        duplicate: false,
        row: {
          createdAt: NOW,
          createdById: null,
          idempotencyKey: null,
          startsAt: NOW,
          systemRequestKey: KEY,
        },
      });
      expect(second).toEqual({ duplicate: true, row: first.row });
      expect(h.memory.rows(table)).toEqual(written);
      expect(written).toHaveLength(1);
      expect(await h.impacts(at(3))).toHaveLength(1);

      await h.db.transaction(async tx => await lift(tx, first.row.id));
      expect(await h.impacts(at(3))).toEqual([]);
    });

    it("stays lifted, and stays over, when the operation runs again", async () => {
      const h = requestWorld();
      const temporary = { endsAt: at(1) };
      const lifted = await apply(h.db, {});
      await lift(h.db, lifted.row.id);
      const expired = await apply(h.db, temporary, "ips4:member-1042:ban");
      vi.setSystemTime(at(2));
      const before = h.memory.rows(table);

      expect(await apply(h.db, {})).toMatchObject({
        duplicate: true,
        row: { id: lifted.row.id, revokedById: LIFTED_BY },
      });
      expect(
        await apply(h.db, temporary, "ips4:member-1042:ban"),
      ).toMatchObject({
        duplicate: true,
        row: { endsAt: at(1), id: expired.row.id },
      });

      expect(h.memory.rows(table)).toEqual(before);
      expect(await h.impacts(at(2))).toEqual([]);
      // A new operation may not end in the past.
      expect(
        await failureOf(async () => await apply(h.db, temporary, "ips4:new")),
      ).toMatchObject({ code: "invalid_end" });
    });

    it.each<[string, Request, Request]>([
      [
        "a reason with spaces around it",
        { reason: "Spam" },
        { reason: "  Spam " },
      ],
      ["an empty reason for none", {}, { reason: "   " }],
      ["the moment the first one started", {}, { startsAt: NOW }],
      [
        "the same dates as other objects",
        { endsAt: at(9), startsAt: at(-9) },
        { endsAt: at(9), startsAt: at(-9) },
      ],
    ])("knows a repeat by %s", async (_, first, again) => {
      const h = requestWorld();
      await apply(h.db, first);
      vi.setSystemTime(at(1));

      expect(await apply(h.db, again)).toMatchObject({ duplicate: true });
      expect(h.memory.rows(table)).toHaveLength(1);
    });

    it.each<[string, Request & { target?: number }]>([
      ["target", { target: otherTarget }],
      ["type", { type: "suspension" }],
      ["end", { endsAt: at(6) }],
      ["missing end", { endsAt: null }],
      ["start", { startsAt: at(-1) }],
      ["missing start", { startsAt: undefined }],
      ["reason", { reason: "Something else" }],
      ["missing reason", { reason: null }],
    ])(
      "refuses the key with another %s, and the transaction goes on",
      async (_, change) => {
        const h = requestWorld();
        const original = { endsAt: at(5), reason: "Spam", startsAt: at(-2) };
        const { row } = await apply(h.db, original);

        await h.db.transaction(async tx => {
          const error = await failureOf(
            async () => await apply(tx, { ...original, ...change }),
          );
          expect(error).toBeInstanceOf(SanctionRequestError);
          expect(error).toMatchObject({ code: "conflict", sanctionId: row.id });

          await apply(tx, original, "ips4:member-1042:next");
        });

        expect(h.memory.rows(table)).toEqual([
          row,
          expect.objectContaining({
            systemRequestKey: "ips4:member-1042:next",
          }),
        ]);
      },
    );

    it.each([
      ["nothing", ""],
      ["no source", "member-1042"],
      ["an empty source", ":member-1042"],
      ["an empty operation", "ips4:"],
      ["a space", "ips4:member 1042"],
      [
        "too much",
        `ips4:${"x".repeat(WARNING_LIMITS.systemRequestKeyMaxLength - 4)}`,
      ],
    ])("refuses a key with %s", async (_, requestKey) => {
      const h = requestWorld();

      for (const run of [
        async () => await apply(h.db, {}, requestKey),
        async () => await insert(h.db, SYSTEM, requestKey),
      ]) {
        expect(await failureOf(run)).toMatchObject({ code: "invalid_key" });
      }
      expect(h.memory.rows(table)).toEqual([]);
    });

    it("takes the longest key the column holds", async () => {
      const h = requestWorld();
      const key = `ips4:${"x".repeat(WARNING_LIMITS.systemRequestKeyMaxLength - 5)}`;

      expect(await apply(h.db, {}, key)).toMatchObject({ duplicate: false });
    });

    it.each(refused)("refuses %s", async (_, target, code) => {
      const h = requestWorld();

      const error = await failureOf(async () => await apply(h.db, { target }));

      expect(error).toBeInstanceOf(SanctionError);
      expect(error).toMatchObject({ code });
      expect(h.memory.rows(table)).toEqual([]);
    });

    // Neither sees the other's row in its first read, as when the second one
    // waits for the unique index of Postgres. `memory-db` keeps that index too.
    it.each([
      ["the same operation, and both get one row", undefined, "duplicate"],
      ["another target, and the second is refused", otherTarget, "conflict"],
    ])("settles two at once with %s", async (_, target, second) => {
      const h = requestWorld();
      const probe = probeDb(h.memory.db);
      const db = probe.db as unknown as typeof h.db;
      const gates = [probe.hold(), probe.hold()];
      const results = Promise.allSettled([
        db.transaction(async tx => await apply(tx, {})),
        db.transaction(async tx => await apply(tx, { target })),
      ]);
      await Promise.all(gates.map(async ({ reached }) => await reached));
      for (const gate of gates) gate.release();

      const [first, other] = await results;
      expect(probe.counts.inserts).toBe(2);
      expect(first).toMatchObject({ value: { duplicate: false } });
      const { row } = (
        first as PromiseFulfilledResult<Awaited<ReturnType<typeof apply>>>
      ).value;
      expect(other).toMatchObject(
        second === "duplicate"
          ? { value: { duplicate: true, row } }
          : { reason: { code: "conflict", sanctionId: row.id } },
      );
      expect(h.memory.rows(table)).toEqual([row]);
    });

    it("may be there many times without a key", async () => {
      const h = requestWorld();

      await insert(h.db, SYSTEM);
      await insert(h.db, SYSTEM);

      expect(
        h.memory
          .rows(table)
          .map(({ idempotencyKey, systemRequestKey }) => [
            idempotencyKey,
            systemRequestKey,
          ]),
      ).toEqual([
        [null, null],
        [null, null],
      ]);
    });

    it("is found again by callers that only want the row", async () => {
      const h = requestWorld();

      const first = await insert(h.db, SYSTEM, KEY);
      const { duplicate, row } = await apply(h.db, {});

      expect(first).toMatchObject({
        idempotencyKey: null,
        systemRequestKey: KEY,
      });
      expect(await insert(h.db, SYSTEM, KEY)).toEqual(first);
      expect([duplicate, row]).toEqual([true, first]);
    });

    it("shares no key with staff, who still can't reuse their own", async () => {
      const h = requestWorld();
      await insert(h.db, STAFF, KEY);
      await insert(h.db, OTHER_STAFF, KEY);
      expect(await apply(h.db, {})).toMatchObject({ duplicate: false });

      expect(
        await failureOf(async () => await insert(h.db, STAFF, KEY)),
      ).toMatchObject({ code: "23505" });
      expect(
        h.memory
          .rows(table)
          .map(row => [
            row.createdById,
            row.idempotencyKey,
            row.systemRequestKey,
          ]),
      ).toEqual([
        [STAFF.userId, KEY, null],
        [OTHER_STAFF.userId, KEY, null],
        [null, null, KEY],
      ]);
    });

    it("is not mistaken for that of an admin whose account is gone", async () => {
      const h = requestWorld();
      const theirs = await insert(h.db, STAFF, KEY);
      await h.db.update(table).set({ createdById: null });

      const { duplicate, row } = await apply(h.db, {});

      expect(duplicate).toBe(false);
      expect(row.id).not.toBe(theirs.id);
    });
  },
);

it("keeps the keys of accounts and roles apart", async () => {
  const h = requestWorld();

  const account = await SCOPES.account.apply(h.db, {});
  const role = await SCOPES.role.apply(h.db, {});

  expect([account.duplicate, role.duplicate]).toEqual([false, false]);
});

it("tells apart where a sanction of the system came from", async () => {
  const h = requestWorld();
  const request = {
    endsAt: null,
    requestKey: KEY,
    type: "suspension" as const,
    userId: MEMBER,
  };
  await applySystemAccountSanction(h.db, request);

  expect(
    await failureOf(
      async () =>
        await applySystemAccountSanction(h.db, {
          ...request,
          source: "threshold",
        }),
    ),
  ).toMatchObject({ code: "conflict" });
});
