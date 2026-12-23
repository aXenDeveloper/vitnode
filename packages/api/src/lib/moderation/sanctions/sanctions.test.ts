import type { Context } from "hono";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SanctionType } from "@/lib/moderation/warnings";

import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
import {
  core_moderation_role_sanctions,
  core_moderation_sanctions,
} from "@/database/warnings";
import { SANCTION_TYPES } from "@/lib/moderation/warnings";
import { findActiveSuspension } from "@/lib/moderation/warnings/suspension";
import { createMemoryDb } from "@/tests/memory-db";

import type { ContentAuthorStanding } from "./policy";

import {
  disconnectRoleMembers,
  disconnectSuspendedMembers,
} from "./connections";
import { loadActiveSanctions } from "./load";
import { contentAuthorStandingOf, summarizeSanctions } from "./policy";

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
