import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PermissionsStaffArgs } from "@/lib/permission-staff";

import { buildModule } from "@/builders";
import { core_admin_permissions, core_admin_sessions } from "@/database/admins";
import { core_audit_logs } from "@/database/audit";
import { core_roles } from "@/database/roles";
import { core_sessions } from "@/database/sessions";
import {
  core_users,
  core_users_role_grants,
  core_users_secondary_roles,
} from "@/database/users";
import { core_moderation_role_sanctions } from "@/database/warnings";
import { SANCTION_TYPES } from "@/lib/moderation/warnings";
import { adminSessionCacheKey, sessionCacheKey } from "@/models/session-cache";
import { createTestCache } from "@/tests/cache";
import { probeDb } from "@/tests/db-probe";
import { createMemoryDb } from "@/tests/memory-db";
import {
  grantStaffPermissions,
  ROOT_STAFF_PERMISSIONS,
} from "@/tests/staff-permissions";

import { deleteRoleAdminRoute } from "./delete.route";
import { roleDeletionImpactAdminRoute } from "./deletion-impact.route";

const MEMBER_ROLE = 3;
const DOOMED_ROLE = 5;

const CALLER = { email: "root@example.com", id: 1, roleId: MEMBER_ROLE };
const PRIMARY_HOLDER = 7;
const SECONDARY_HOLDER = 8;
const BYSTANDER = 9;

const session = (userId: number) => ({
  deviceId: userId * 10,
  token: `token-${userId}`,
  userId,
});

const userKey = (userId: number) =>
  sessionCacheKey(session(userId).token, session(userId).deviceId);

const adminKey = (userId: number) =>
  adminSessionCacheKey(session(userId).token, session(userId).deviceId);

const harness = async () => {
  const cache = createTestCache();
  await grantStaffPermissions(cache, {
    permissions: ROOT_STAFF_PERMISSIONS,
    userId: CALLER.id,
  });

  for (const userId of [PRIMARY_HOLDER, SECONDARY_HOLDER, BYSTANDER]) {
    await cache.setSystem(userKey(userId), { id: userId }, 60);
  }
  await cache.setSystem(adminKey(SECONDARY_HOLDER), { id: SECONDARY_HOLDER });

  const memory = createMemoryDb([
    [
      core_roles,
      [
        { default: true, guest: false, id: MEMBER_ROLE, root: false },
        { default: false, guest: false, id: DOOMED_ROLE, root: false },
      ],
    ],
    [
      core_users,
      [
        CALLER,
        { id: PRIMARY_HOLDER, roleId: DOOMED_ROLE },
        { id: SECONDARY_HOLDER, roleId: MEMBER_ROLE },
        { id: BYSTANDER, roleId: MEMBER_ROLE },
      ],
    ],
    [
      core_users_secondary_roles,
      [{ roleId: DOOMED_ROLE, userId: SECONDARY_HOLDER }],
    ],
    [
      core_sessions,
      [session(PRIMARY_HOLDER), session(SECONDARY_HOLDER), session(BYSTANDER)],
    ],
    [core_admin_sessions, [session(SECONDARY_HOLDER)]],
  ]);

  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("admin", { user: CALLER } as unknown as Context["var"]["admin"]);
    c.set("cache", cache);
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("events", {
      emit: vi.fn(async () => Promise.resolve()),
    } as unknown as Context["var"]["events"]);
    await next();
  });
  app.openapi(deleteRoleAdminRoute.route, deleteRoleAdminRoute.handler);

  const remove = async () =>
    await app.request(`/${DOOMED_ROLE}?moveToRoleId=${MEMBER_ROLE}`, {
      method: "DELETE",
    });

  return { cache, memory, remove };
};

describe("DELETE /admin/roles/{id} - session caches", () => {
  it("drops the cached sessions of primary and secondary holders of the deleted role", async () => {
    const h = await harness();

    const response = await h.remove();

    expect(response.status).toBe(200);
    expect(await h.cache.getSystem(userKey(PRIMARY_HOLDER))).toBeNull();
    expect(await h.cache.getSystem(userKey(SECONDARY_HOLDER))).toBeNull();
    expect(await h.cache.getSystem(adminKey(SECONDARY_HOLDER))).toBeNull();
  });

  it("keeps the cached sessions of users who never held the role", async () => {
    const h = await harness();

    await h.remove();

    expect(await h.cache.getSystem(userKey(BYSTANDER))).toEqual({
      id: BYSTANDER,
    });
  });

  it("moves primary holders to the fallback role", async () => {
    const h = await harness();

    await h.remove();

    expect(
      h.memory.rows(core_users).find(row => row.id === PRIMARY_HOLDER)?.roleId,
    ).toBe(MEMBER_ROLE);
    expect(h.memory.rows(core_roles).some(row => row.id === DOOMED_ROLE)).toBe(
      false,
    );
  });
});

const NOW = new Date("2026-12-01T12:00:00.000Z");
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

const ROLE = {
  DEFAULT: 3,
  DOOMED: 5,
  /** Below `DOOMED`, so it is locked first. */
  EARLY: 4,
  ROOT: 1,
  SPARE: 7,
  TARGET: 6,
} as const;
const ACTOR = 1;

const can = (module: string, ...names: string[]): PermissionsStaffArgs[] =>
  names.map(permission => ({ module, permission, plugin: "@vitnode/core" }));

const DELETE = can("roles", "can_delete");
const DELETE_AND_SANCTION = [
  ...DELETE,
  ...can("roles", "can_edit", "can_manage_sanctions"),
];

type RoleSanction = Partial<typeof core_moderation_role_sanctions.$inferSelect>;

interface World {
  /** Staff through an entry of their own. */
  admins?: { permissions: PermissionsStaffArgs[]; userId: number }[];
  /** Running temporary primary roles. */
  grants?: { previousRoleId: number; roleId: number; userId: number }[];
  permissions?: PermissionsStaffArgs[];
  /** Everyone's primary role. The admin has the default one unless listed. */
  primary: Record<number, number>;
  sanctions?: RoleSanction[];
  secondary?: [userId: number, roleId: number][];
}

const moving = async ({
  admins = [],
  grants = [],
  permissions = DELETE,
  primary,
  sanctions = [],
  secondary = [],
}: World) => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  const cache = createTestCache();
  for (const type of ["admin", "moderator"] as const) {
    await grantStaffPermissions(cache, {
      permissions: type === "admin" ? permissions : [],
      type,
      userId: ACTOR,
    });
  }
  const people = Object.entries({ [ACTOR]: ROLE.DEFAULT, ...primary }).map(
    ([id, roleId]) => ({ id: Number(id), name: `user-${id}`, roleId }),
  );
  const memory = createMemoryDb([
    [
      core_roles,
      Object.values(ROLE).map(id => ({
        default: id === ROLE.DEFAULT,
        guest: false,
        id,
        protected: false,
        root: id === ROLE.ROOT,
      })),
    ],
    [core_users, people],
    [
      core_users_secondary_roles,
      secondary.map(([userId, roleId]) => ({ roleId, userId })),
    ],
    [
      core_users_role_grants,
      grants.map((grant, index) => ({
        endedAt: null,
        id: index + 1,
        slot: "primary",
        ...grant,
      })),
    ],
    [
      core_moderation_role_sanctions,
      sanctions.map((sanction, index) => ({
        endsAt: null,
        id: index + 1,
        revokedAt: null,
        roleId: ROLE.TARGET,
        startsAt: at(-60),
        type: "suspension",
        ...sanction,
      })),
    ],
    [
      core_admin_permissions,
      admins.map((entry, index) => ({
        id: index + 1,
        protected: false,
        roleId: null,
        unrestricted: false,
        ...entry,
      })),
    ],
    [core_audit_logs, []],
  ]);
  const probe = probeDb(memory.db);
  const effectsInTransaction: boolean[] = [];
  const emit = vi.fn(async () => {
    effectsInTransaction.push(probe.inTransaction());

    return await Promise.resolve();
  });
  const closeUsersConnections = vi.fn((_ids: readonly number[]) => {
    effectsInTransaction.push(probe.inTransaction());
  });

  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("admin", {
      user: people.find(({ id }) => id === ACTOR),
    } as unknown as Context["var"]["admin"]);
    c.set("cache", cache);
    c.set("db", probe.db as unknown as Context["var"]["db"]);
    c.set("events", { emit } as unknown as Context["var"]["events"]);
    c.set("realtime", {
      closeUsersConnections,
    } as unknown as Context["var"]["realtime"]);
    await next();
  });
  app.route(
    "/",
    buildModule({
      name: "roles",
      routes: [deleteRoleAdminRoute, roleDeletionImpactAdminRoute],
    }).hono,
  );
  app.onError((error, c) =>
    error instanceof HTTPException
      ? error.getResponse()
      : c.json({ error: String(error) }, 500),
  );
  const query = (moveTo: null | number) =>
    moveTo === null ? "" : `?moveToRoleId=${moveTo}`;

  return {
    closeUsersConnections,
    effectsInTransaction,
    emit,
    impact: async (moveTo: null | number = ROLE.TARGET) =>
      await app.request(`/${ROLE.DOOMED}/deletion-impact${query(moveTo)}`),
    /** Another admin gives the member this primary role. */
    join: async (userId: number, roleId: number = ROLE.DOOMED) => {
      await memory.db
        .update(core_users)
        .set({ roleId })
        .where(eq(core_users.id, userId));
    },
    memory,
    primaryOf: (userId: number) =>
      memory.rows(core_users).find(({ id }) => id === userId)?.roleId,
    probe,
    remove: async (moveTo: null | number = ROLE.TARGET) =>
      await app.request(`/${ROLE.DOOMED}${query(moveTo)}`, {
        method: "DELETE",
      }),
    sanction: async (roleId: number) => {
      await memory.db.insert(core_moderation_role_sanctions).values({
        endsAt: null,
        roleId,
        startsAt: at(-1),
        type: "content_approval",
      });
    },
    state: () =>
      [
        core_users,
        core_users_secondary_roles,
        core_roles,
        core_moderation_role_sanctions,
        core_audit_logs,
      ].map(table => memory.rows(table)),
  };
};

afterEach(() => {
  vi.useRealTimers();
});

type Moving = Awaited<ReturnType<typeof moving>>;

const expectNothingHappened = (h: Moving, before: unknown) => {
  expect(h.state()).toEqual(before);
  expect(h.emit).not.toHaveBeenCalled();
  expect(h.closeUsersConnections).not.toHaveBeenCalled();
};

const CROWD = { 7: ROLE.DOOMED, 8: ROLE.DOOMED };
/** Members of another role, who may join. */
const OTHERS = { 20: ROLE.SPARE, 21: ROLE.SPARE, 22: ROLE.SPARE };

describe("moving members into a sanctioned role", () => {
  it.each(SANCTION_TYPES)(
    "needs can_manage_sanctions for a %s, and moves nobody without it",
    async type => {
      const h = await moving({ primary: CROWD, sanctions: [{ type }] });
      const before = h.state();

      const impact = await h.impact();
      expect(await impact.json()).toEqual({
        allowed: false,
        ended: [],
        gained: [type],
        gainedCount: 2,
      });
      expect((await h.remove()).status).toBe(403);

      expectNothingHappened(h, before);
      // Refused before anybody is locked.
      expect(h.probe.counts.transactions).toBe(0);
    },
  );

  it.each(SANCTION_TYPES)(
    "moves everybody with it into a role with a %s",
    async type => {
      const h = await moving({
        permissions: DELETE_AND_SANCTION,
        primary: CROWD,
        sanctions: [{ type }],
      });

      expect(await (await h.impact()).json()).toMatchObject({ allowed: true });
      expect((await h.remove()).status).toBe(200);

      expect([h.primaryOf(7), h.primaryOf(8)]).toEqual([
        ROLE.TARGET,
        ROLE.TARGET,
      ]);
      expect(h.memory.rows(core_audit_logs)).toEqual([
        expect.objectContaining({
          action: "role.deleted",
          metadata: { movedMembers: 2, movedToRoleId: ROLE.TARGET },
        }),
      ]);
      expect(h.emit).toHaveBeenCalledOnce();
      expect(h.closeUsersConnections.mock.calls).toEqual(
        type === "suspension" ? [[[7, 8]]] : [],
      );
      expect(h.effectsInTransaction).not.toContain(true);
    },
  );

  it.each<[string, World, { count?: number; status: number }]>([
    [
      "has expired",
      { primary: CROWD, sanctions: [{ endsAt: NOW }] },
      { status: 200 },
    ],
    [
      "was lifted",
      { primary: CROWD, sanctions: [{ revokedAt: at(-1) }] },
      { status: 200 },
    ],
    [
      "has not started",
      { primary: CROWD, sanctions: [{ startsAt: at(1) }] },
      { status: 200 },
    ],
    [
      "reaches somebody who holds the target already",
      {
        primary: { 7: ROLE.DOOMED },
        sanctions: [{}],
        secondary: [[7, ROLE.TARGET]],
      },
      { status: 200 },
    ],
    [
      "reaches one of them already and is new to the other",
      { primary: CROWD, sanctions: [{}], secondary: [[7, ROLE.TARGET]] },
      { count: 1, status: 403 },
    ],
    [
      "reaches nobody, as only those with a primary role move",
      {
        primary: { 7: ROLE.SPARE, 8: ROLE.DOOMED },
        sanctions: [{}],
        secondary: [
          [7, ROLE.DOOMED],
          [8, ROLE.TARGET],
        ],
      },
      { status: 200 },
    ],
    [
      "would reach the admin themselves",
      {
        permissions: DELETE_AND_SANCTION,
        primary: { ...CROWD, [ACTOR]: ROLE.DOOMED },
        sanctions: [{}],
      },
      { count: 3, status: 403 },
    ],
    [
      "reaches the admin already",
      {
        primary: { [ACTOR]: ROLE.DOOMED },
        sanctions: [{}],
        secondary: [[ACTOR, ROLE.TARGET]],
      },
      { status: 200 },
    ],
    [
      "never reaches the admin, who is root",
      {
        permissions: DELETE_AND_SANCTION,
        primary: { ...CROWD, [ACTOR]: ROLE.DOOMED },
        sanctions: [{}],
        secondary: [[ACTOR, ROLE.ROOT]],
      },
      { count: 2, status: 200 },
    ],
    [
      "would reach a colleague the admin may not edit",
      {
        admins: [{ permissions: [], userId: 8 }],
        permissions: DELETE_AND_SANCTION,
        primary: CROWD,
        sanctions: [{}],
      },
      { count: 2, status: 403 },
    ],
    [
      "would reach a colleague with more permissions",
      {
        admins: [{ permissions: can("users", "can_delete"), userId: 8 }],
        permissions: [
          ...DELETE_AND_SANCTION,
          ...can("users", "can_edit_admin"),
        ],
        primary: CROWD,
        sanctions: [{}],
      },
      { count: 2, status: 403 },
    ],
    [
      "would reach a colleague with no more than the admin has",
      {
        admins: [{ permissions: can("users", "can_delete"), userId: 8 }],
        permissions: [
          ...DELETE_AND_SANCTION,
          ...can("users", "can_edit_admin", "can_delete"),
        ],
        primary: CROWD,
        sanctions: [{}],
      },
      { count: 2, status: 200 },
    ],
    [
      "reaches a colleague already",
      {
        admins: [{ permissions: [], userId: 8 }],
        permissions: DELETE_AND_SANCTION,
        primary: CROWD,
        sanctions: [{}],
        secondary: [[8, ROLE.TARGET]],
      },
      { count: 1, status: 200 },
    ],
  ])(
    "when it %s, the preview and the delete agree",
    async (_, world, { count = 0, status }) => {
      const h = await moving(world);
      const before = h.state();

      expect(await (await h.impact()).json()).toMatchObject({
        allowed: status === 200,
        gainedCount: count,
      });
      expect(h.state()).toEqual(before);
      expect((await h.remove()).status).toBe(status);

      if (status !== 200) {
        expectNothingHappened(h, before);

        return;
      }
      for (const [userId, roleId] of Object.entries(world.primary)) {
        expect(h.primaryOf(Number(userId))).toBe(
          roleId === ROLE.DOOMED ? ROLE.TARGET : roleId,
        );
      }
      // Nobody holds the target twice.
      expect(
        h.memory
          .rows(core_users_secondary_roles)
          .filter(({ roleId }) => roleId === ROLE.TARGET),
      ).toEqual([]);
    },
  );

  it.each<[string, World, number]>([
    [
      "the default role comes back instead of the deleted one",
      {
        grants: [
          { previousRoleId: ROLE.DOOMED, roleId: ROLE.SPARE, userId: 7 },
        ],
        primary: { 7: ROLE.SPARE },
        sanctions: [{ roleId: ROLE.DEFAULT }],
      },
      403,
    ],
    [
      "a clean default role comes back",
      {
        grants: [
          { previousRoleId: ROLE.DOOMED, roleId: ROLE.SPARE, userId: 7 },
        ],
        primary: { 7: ROLE.SPARE },
      },
      200,
    ],
    [
      "the admin's own sanctioned role would never come back",
      {
        grants: [
          {
            previousRoleId: ROLE.SPARE,
            roleId: ROLE.DOOMED,
            userId: ACTOR,
          },
        ],
        permissions: DELETE_AND_SANCTION,
        primary: { [ACTOR]: ROLE.DOOMED },
        sanctions: [{ roleId: ROLE.SPARE }],
      },
      403,
    ],
  ])("under a temporary role: %s", async (_, world, status) => {
    const h = await moving(world);

    expect(await (await h.impact()).json()).toMatchObject({
      allowed: status === 200,
    });
    expect((await h.remove()).status).toBe(status);
  });

  it("previews only for those who may delete the role", async () => {
    const h = await moving({
      permissions: can("roles", "can_view", "can_edit", "can_manage_sanctions"),
      primary: CROWD,
    });

    expect((await h.impact()).status).toBe(403);
  });

  it("previews what ends with the role, and gains nothing without a target", async () => {
    const h = await moving({
      primary: CROWD,
      sanctions: [
        { roleId: ROLE.DOOMED, type: "content_approval" },
        { roleId: ROLE.TARGET },
      ],
    });

    expect(await (await h.impact(null)).json()).toEqual({
      allowed: false,
      ended: ["content_approval"],
      gained: [],
      gainedCount: 0,
    });
  });

  it("takes everything back when the transaction fails at its end", async () => {
    const h = await moving({
      permissions: DELETE_AND_SANCTION,
      primary: CROWD,
      sanctions: [{}],
      secondary: [[7, ROLE.TARGET]],
    });
    const before = h.state();
    const { transaction } = h.probe.db;
    vi.spyOn(h.probe.db, "transaction").mockImplementationOnce(
      async run =>
        await transaction(async tx => {
          await run(tx);
          throw new Error("connection lost");
        }),
    );

    expect((await h.remove()).status).toBe(500);
    expectNothingHappened(h, before);
  });

  it("asks everything on the connection of its transaction", async () => {
    const h = await moving({
      // A colleague gets the sanction of one role and loses that of the other.
      admins: [{ permissions: [], userId: 8 }],
      permissions: [...DELETE_AND_SANCTION, ...can("users", "can_edit_admin")],
      primary: CROWD,
      sanctions: [{}, { roleId: ROLE.DOOMED }],
    });

    expect((await h.remove()).status).toBe(200);
    expect(h.probe.counts.outside).toBe(0);
  });

  it("asks as many questions for 400 members as for 2", async () => {
    const run = async (members: number) => {
      const ids = Array.from({ length: members }, (_, index) => index + 10);
      const h = await moving({
        admins: [{ permissions: [], userId: 10 }],
        permissions: [
          ...DELETE_AND_SANCTION,
          ...can("users", "can_edit_admin"),
        ],
        primary: Object.fromEntries(ids.map(id => [id, ROLE.DOOMED])),
        sanctions: [{}],
        secondary: ids
          .filter(id => id % 2 === 1)
          .map(id => [id, ROLE.TARGET] as [number, number]),
      });
      expect((await h.remove()).status).toBe(200);
      expect(ids.every(id => h.primaryOf(id) === ROLE.TARGET)).toBe(true);

      return h.probe.counts.queries;
    };

    expect(await run(400)).toBe(await run(2));
  });
});

/**
 * What another admin does between the checks and the transaction. See `probeDb`
 * for what this can and cannot show about row locks.
 */
describe("a role that changes while it is being deleted", () => {
  it("decides on the sanctions of the transaction, not on those checked first", async () => {
    const h = await moving({ primary: CROWD });
    const gate = h.probe.hold();
    const response = h.remove();
    await gate.reached;

    await h.sanction(ROLE.TARGET);
    const before = h.state();
    gate.release();

    expect((await response).status).toBe(403);
    expectNothingHappened(h, before);
  });

  it("does not end a sanction the admin may not lift", async () => {
    const h = await moving({ primary: CROWD });
    const gate = h.probe.hold();
    const response = h.remove();
    await gate.reached;

    await h.sanction(ROLE.DOOMED);
    const before = h.state();
    gate.release();

    expect((await response).status).toBe(403);
    expectNothingHappened(h, before);
  });

  it("starts over with a member who joined, and moves them too", async () => {
    const h = await moving({ primary: { ...CROWD, ...OTHERS } });
    const gate = h.probe.hold();
    const response = h.remove();
    await gate.reached;

    await h.join(20);
    gate.release();

    expect((await response).status).toBe(200);
    expect(h.probe.counts.transactions).toBe(2);
    expect([7, 8, 20].map(h.primaryOf)).toEqual([
      ROLE.TARGET,
      ROLE.TARGET,
      ROLE.TARGET,
    ]);
    expect(h.memory.rows(core_audit_logs)).toEqual([
      expect.objectContaining({
        metadata: expect.objectContaining({ movedMembers: 3 }),
      }),
    ]);
  });

  it("checks the one who joined as well", async () => {
    const h = await moving({
      primary: { 7: ROLE.DOOMED, ...OTHERS },
      sanctions: [{}],
      secondary: [[7, ROLE.TARGET]],
    });
    const gate = h.probe.hold();
    const response = h.remove();
    await gate.reached;

    await h.join(20);
    const before = h.state();
    gate.release();

    expect((await response).status).toBe(403);
    expectNothingHappened(h, before);
  });

  it("counts the target as new to a member who lost it meanwhile", async () => {
    const h = await moving({
      primary: { 7: ROLE.DOOMED },
      sanctions: [{}],
      secondary: [[7, ROLE.TARGET]],
    });
    const gate = h.probe.hold();
    const response = h.remove();
    await gate.reached;

    await h.memory.db.delete(core_users_secondary_roles);
    const before = h.state();
    gate.release();

    expect((await response).status).toBe(403);
    expectNothingHappened(h, before);
  });

  it("gives up after three attempts and moves nobody", async () => {
    const h = await moving({ primary: { ...CROWD, ...OTHERS } });
    const gates = [h.probe.hold(), h.probe.hold(), h.probe.hold()];
    const response = h.remove();
    for (const [index, gate] of gates.entries()) {
      await gate.reached;
      await h.join(20 + index);
      gate.release();
    }

    const refused = await response;
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ error: "members_changed" });
    expect(h.probe.counts.transactions).toBe(3);
    expect([7, 8, 20, 21, 22].map(h.primaryOf)).toEqual(
      Array.from({ length: 5 }, () => ROLE.DOOMED),
    );
    expect(h.memory.rows(core_audit_logs)).toEqual([]);
    expect(h.emit).not.toHaveBeenCalled();
  });

  it("asks for a target once an empty role has its first member", async () => {
    const h = await moving({ primary: OTHERS });
    const gate = h.probe.hold();
    const response = h.remove(null);
    await gate.reached;

    await h.join(20);
    gate.release();

    expect((await response).status).toBe(400);
    expect(h.primaryOf(20)).toBe(ROLE.DOOMED);
  });

  it("leaves alone a member who left", async () => {
    const h = await moving({ primary: CROWD });
    const gate = h.probe.hold();
    const response = h.remove();
    await gate.reached;

    await h.join(7, ROLE.SPARE);
    gate.release();

    expect((await response).status).toBe(200);
    expect([h.primaryOf(7), h.primaryOf(8)]).toEqual([ROLE.SPARE, ROLE.TARGET]);
  });

  it.each([
    ["the role is gone", ROLE.DOOMED, 404],
    ["the target is gone", ROLE.TARGET, 400],
  ])("answers when %s", async (_, gone, status) => {
    const h = await moving({ primary: CROWD });
    const gate = h.probe.hold();
    const response = h.remove();
    await gate.reached;

    await h.memory.db.delete(core_roles).where(eq(core_roles.id, gone));
    const before = h.state();
    gate.release();

    expect((await response).status).toBe(status);
    expectNothingHappened(h, before);
  });

  it.each([
    [
      "a lower id",
      ROLE.EARLY,
      [
        ["core_users", "update"],
        ["core_roles", "key share"],
        ["core_roles", "update"],
      ],
    ],
    [
      "a higher id",
      ROLE.TARGET,
      [
        ["core_users", "update"],
        ["core_roles", "update"],
        ["core_roles", "key share"],
      ],
    ],
  ])(
    "locks the members, then both roles by id, with a target of %s",
    async (_, target, locks) => {
      const h = await moving({ primary: CROWD });

      expect((await h.remove(target)).status).toBe(200);
      expect(h.probe.locks).toEqual(locks);
    },
  );
});
