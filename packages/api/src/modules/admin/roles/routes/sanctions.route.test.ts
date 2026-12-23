import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import { describe, expect, it, vi } from "vitest";

import type { PermissionsStaffArgs } from "@/lib/permission-staff";

import { buildModule } from "@/builders";
import { core_admin_permissions } from "@/database/admins";
import { core_audit_logs } from "@/database/audit";
import { core_mfa_challenges } from "@/database/mfa";
import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
import {
  core_moderation_role_sanctions,
  core_moderation_sanctions,
} from "@/database/warnings";
import { resolvePersonalInformationFields } from "@/lib/user-personal-information";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { SESSION_AUTHORIZATION } from "@/tests/sessions";
import {
  grantStaffPermissions,
  ROOT_STAFF_PERMISSIONS,
} from "@/tests/staff-permissions";

import { assertCanChangeSanctionedMembership } from "../lib/role-sanctions";
import { deleteRoleAdminRoute } from "./delete.route";
import {
  applyRoleSanctionAdminRoute,
  listRoleSanctionsAdminRoute,
  revokeRoleSanctionAdminRoute,
} from "./sanctions.route";

const ROLE = {
  ACTOR: 2,
  CROWD: 3,
  GUEST: 4,
  /** An ordinary role one admin also holds. */
  MIXED: 5,
  ROOT: 1,
  /** Carries an admin permission entry. */
  STAFF: 6,
} as const;

const USER = { ACTOR: 1, ADMIN: 9, MEMBER: 7, ROOT: 99, SECOND: 8 } as const;

const REASON = "Raided from another site";

const roles = (...names: string[]): PermissionsStaffArgs[] =>
  names.map(name => ({
    module: "roles",
    permission: name,
    plugin: "@vitnode/core",
  }));

const users = (name: string): PermissionsStaffArgs => ({
  module: "users",
  permission: name,
  plugin: "@vitnode/core",
});

const CAN = roles("can_edit", "can_manage_sanctions");

const harness = async (
  permissions: Parameters<typeof grantStaffPermissions>[1]["permissions"] = CAN,
) => {
  const cache = createTestCache();
  for (const type of ["admin", "moderator"] as const) {
    await grantStaffPermissions(cache, {
      permissions:
        type === "admin" || !Array.isArray(permissions) ? permissions : [],
      type,
      userId: USER.ACTOR,
    });
  }
  const people = (
    [
      [USER.ACTOR, ROLE.ACTOR],
      [USER.MEMBER, ROLE.CROWD],
      [USER.SECOND, ROLE.MIXED],
      [USER.ADMIN, ROLE.MIXED],
      [USER.ROOT, ROLE.ROOT],
    ] as const
  ).map(([id, roleId]) => ({
    email: `${id}@example.com`,
    id,
    name: `user-${id}`,
    nameCode: `user-${id}`,
    roleId,
  }));
  const memory = createMemoryDb([
    [
      core_roles,
      Object.values(ROLE).map(id => ({
        default: false,
        guest: id === ROLE.GUEST,
        id,
        protected: false,
        root: id === ROLE.ROOT,
      })),
    ],
    [core_users, people],
    [
      core_users_secondary_roles,
      [
        { roleId: ROLE.CROWD, userId: USER.SECOND },
        // Root also in the crowd: a sanction leaves them out.
        { roleId: ROLE.CROWD, userId: USER.ROOT },
      ],
    ],
    [
      core_admin_permissions,
      [
        {
          id: 1,
          permissions: [users("can_delete")],
          protected: false,
          roleId: null,
          unrestricted: false,
          userId: USER.ADMIN,
        },
        {
          id: 2,
          permissions: [],
          protected: false,
          roleId: ROLE.STAFF,
          unrestricted: false,
          userId: null,
        },
      ],
    ],
    [core_mfa_challenges, []],
  ]);
  const emit = vi.fn(async (_event: { name: string }, _payload: unknown) =>
    Promise.resolve(),
  );
  const closeUsersConnections = vi.fn<(ids: readonly number[]) => void>();
  const publish = vi.fn();

  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("core", {
      authorization: SESSION_AUTHORIZATION,
      personalInformationFields: resolvePersonalInformationFields(),
    } as unknown as Context["var"]["core"]);
    c.set("admin", { user: people[0] } as unknown as Context["var"]["admin"]);
    c.set("cache", cache);
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("events", { emit } as unknown as Context["var"]["events"]);
    c.set("notifications", {
      publish,
    } as unknown as Context["var"]["notifications"]);
    c.set("realtime", {
      closeUsersConnections,
    } as unknown as Context["var"]["realtime"]);
    await next();
  });
  app.post("/membership", async c => {
    await assertCanChangeSanctionedMembership(
      c,
      await c.req.json<{
        added: number[];
        removed: number[];
        userId: number;
      }>(),
    );

    return c.body(null, 204);
  });
  app.route(
    "/",
    buildModule({
      name: "roles",
      routes: [
        listRoleSanctionsAdminRoute,
        applyRoleSanctionAdminRoute,
        revokeRoleSanctionAdminRoute,
        deleteRoleAdminRoute,
      ],
    }).hono,
  );
  app.onError((error, c) =>
    error instanceof HTTPException
      ? error.getResponse()
      : c.json({ error: String(error) }, 500),
  );

  const post = async (path: string, body: object) =>
    await app.request(path, {
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
      method: "POST",
    });

  return {
    closeUsersConnections,
    emit,
    memory,
    publish,
    apply: async (roleId: number, body: object = {}) =>
      await post(`/${roleId}/sanctions`, {
        endsAt: null,
        idempotencyKey: crypto.randomUUID(),
        reason: REASON,
        type: "suspension",
        ...body,
      }),
    change: async (body: {
      added?: number[];
      removed?: number[];
      userId: number;
    }) => (await post("/membership", body)).status,
    list: async (roleId: number) => await app.request(`/${roleId}/sanctions`),
    remove: async (roleId: number, moveTo: number) =>
      await app.request(`/${roleId}?moveToRoleId=${moveTo}`, {
        method: "DELETE",
      }),
    revoke: async (roleId: number, id: number) =>
      await post(`/${roleId}/sanctions/${id}/revoke`, { reason: "It is over" }),
    rows: () => memory.rows(core_moderation_role_sanctions),
  };
};

describe("an admin who may sanction roles", () => {
  it("applies and lifts one for the whole role: one row, one entry, one event", async () => {
    const h = await harness();

    const response = await h.apply(ROLE.CROWD);

    expect(response.status).toBe(200);
    const body = (await response.json()) as { active: { id: number }[] };
    expect(body).toMatchObject({
      active: [
        {
          createdBy: { id: USER.ACTOR },
          endsAt: null,
          reason: REASON,
          type: "suspension",
        },
      ],
      blocked: null,
      history: [],
      memberCount: 2,
    });
    const id = body.active[0]?.id ?? 0;
    await vi.waitFor(() => {
      expect(
        h.closeUsersConnections.mock.calls.flat(2).sort((a, b) => a - b),
      ).toEqual([USER.MEMBER, USER.SECOND, USER.ROOT]);
    });

    const lifted = await h.revoke(ROLE.CROWD, id);
    expect(lifted.status).toBe(200);
    expect(await lifted.json()).toMatchObject({
      active: [],
      history: [{ id, revokeReason: "It is over" }],
    });
    const again = await h.revoke(ROLE.CROWD, id);
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: "already_revoked" });

    expect(h.rows()).toHaveLength(1);
    expect(h.memory.rows(core_moderation_sanctions)).toEqual([]);
    expect(h.publish).not.toHaveBeenCalled();
    expect(h.emit.mock.calls).toEqual([
      [
        expect.objectContaining({ name: "role.sanction.applied" }),
        {
          endsAt: null,
          roleId: ROLE.CROWD,
          sanctionId: id,
          type: "suspension",
        },
      ],
      [
        expect.objectContaining({ name: "role.sanction.revoked" }),
        {
          revokedById: USER.ACTOR,
          roleId: ROLE.CROWD,
          sanctionId: id,
          type: "suspension",
        },
      ],
    ]);
    const audit = h.memory.rows(core_audit_logs);
    expect(audit.map(row => row.action)).toEqual([
      "role.sanction_applied",
      "role.sanction_revoked",
    ]);
    expect(JSON.stringify(audit)).not.toContain(REASON);
  });

  it.each(["posting_restriction", "content_approval"])(
    "closes no connection for a %s",
    async type => {
      const h = await harness();

      expect((await h.apply(ROLE.CROWD, { type })).status).toBe(200);
      await new Promise(resolve => {
        setImmediate(resolve);
      });

      expect(h.closeUsersConnections).not.toHaveBeenCalled();
    },
  );

  it("changes nothing on a retry, and refuses the key for another role", async () => {
    const h = await harness();
    const body = { idempotencyKey: "the-same-key" };

    expect((await h.apply(ROLE.CROWD, body)).status).toBe(200);
    expect((await h.apply(ROLE.CROWD, body)).status).toBe(200);
    expect(h.rows()).toHaveLength(1);
    expect(h.emit).toHaveBeenCalledOnce();

    expect((await h.apply(ROLE.GUEST, body)).status).toBe(409);
  });

  it.each([
    ["the guest role", ROLE.GUEST, "guest_role"],
    ["a role of their own", ROLE.ACTOR, "own_role"],
  ])("cannot sanction %s, and the list says so", async (_, roleId, error) => {
    const h = await harness();

    const response = await h.apply(roleId);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error });
    expect(await (await h.list(roleId)).json()).toMatchObject({
      blocked: error,
    });
    expect(h.rows()).toEqual([]);
  });

  it("cannot sanction a root role, as root either", async () => {
    const h = await harness(ROOT_STAFF_PERMISSIONS);

    const response = await h.apply(ROLE.ROOT);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "root_role" });
  });

  it("finds a sanction only on its own role", async () => {
    const h = await harness();
    const { active } = (await (await h.apply(ROLE.CROWD)).json()) as {
      active: { id: number }[];
    };

    expect((await h.revoke(ROLE.GUEST, active[0]?.id ?? 0)).status).toBe(400);
    expect((await h.revoke(ROLE.CROWD, 999)).status).toBe(404);
    expect((await h.apply(404)).status).toBe(404);
    expect(h.rows()[0]?.revokedAt).toBeFalsy();
  });
});

describe("staff behind a role", () => {
  it.each<[string, number, PermissionsStaffArgs[], number]>([
    ["a staff role without can_edit_admin", ROLE.STAFF, CAN, 403],
    [
      "a staff role with it",
      ROLE.STAFF,
      [...CAN, ...roles("can_edit_admin")],
      200,
    ],
    ["an ordinary role an admin holds", ROLE.MIXED, CAN, 403],
    [
      "one whose admin has more than they do",
      ROLE.MIXED,
      [...CAN, users("can_edit_admin")],
      403,
    ],
    [
      "one whose admin has no more than they do",
      ROLE.MIXED,
      [...CAN, users("can_edit_admin"), users("can_delete")],
      200,
    ],
  ])("%s: %i, %o answers %i", async (_, roleId, permissions, status) => {
    const h = await harness(permissions);

    expect((await h.apply(roleId)).status).toBe(status);
    expect(h.rows()).toHaveLength(status === 200 ? 1 : 0);
  });
});

it.each([
  ["can_manage_sanctions", roles("can_view", "can_edit"), [403, 403, 403]],
  ["can_edit", roles("can_view", "can_manage_sanctions"), [200, 403, 403]],
])("needs %s", async (_, permissions, statuses) => {
  const h = await harness(permissions);

  const responses = [
    await h.list(ROLE.CROWD),
    await h.apply(ROLE.CROWD),
    await h.revoke(ROLE.CROWD, 1),
  ];

  expect(responses.map(({ status }) => status)).toEqual(statuses);
  expect(h.rows()).toEqual([]);
});

const sanctioned = async (
  permissions: Parameters<typeof harness>[0],
  roleId: number,
) => {
  const h = await harness(permissions);
  await h.memory.db.insert(core_moderation_role_sanctions).values({
    endsAt: null,
    id: 5,
    roleId,
    startsAt: new Date(0),
    type: "suspension",
  });

  return h;
};

describe("deleting a sanctioned role", () => {
  it("needs what lifting the sanction would", async () => {
    const h = await sanctioned(roles("can_delete", "can_edit"), ROLE.CROWD);

    expect((await h.remove(ROLE.CROWD, ROLE.ACTOR)).status).toBe(403);
    expect(h.memory.rows(core_roles)).toHaveLength(6);
  });

  it("leaves what it ended in the log", async () => {
    const h = await sanctioned([...CAN, ...roles("can_delete")], ROLE.CROWD);

    expect((await h.remove(ROLE.CROWD, ROLE.ACTOR)).status).toBe(200);
    expect(h.memory.rows(core_audit_logs)).toEqual([
      expect.objectContaining({
        action: "role.deleted",
        metadata: expect.objectContaining({
          endedSanctions: [{ id: 5, type: "suspension" }],
        }),
      }),
    ]);
  });

  it("disconnects the members it moves into a suspended role", async () => {
    const h = await sanctioned(
      [...CAN, ...roles("can_delete")],
      ROLE.GUEST + 100,
    );
    await h.memory.db
      .insert(core_roles)
      .values({ id: ROLE.GUEST + 100, root: false });

    expect((await h.remove(ROLE.CROWD, ROLE.GUEST + 100)).status).toBe(200);
    expect(h.closeUsersConnections.mock.calls).toEqual([[[USER.MEMBER]]]);
  });
});

describe("changing who holds a sanctioned role", () => {
  it.each<
    [
      string,
      PermissionsStaffArgs[],
      Parameters<Awaited<ReturnType<typeof harness>>["change"]>[0],
      number,
    ]
  >([
    [
      "giving it needs can_manage_sanctions",
      roles("can_edit"),
      { added: [ROLE.CROWD], userId: USER.ADMIN },
      403,
    ],
    [
      "and is allowed with it",
      CAN,
      { added: [ROLE.CROWD], userId: USER.ADMIN },
      204,
    ],
    [
      "taking it away needs nothing more",
      roles("can_edit"),
      { removed: [ROLE.CROWD], userId: USER.MEMBER },
      204,
    ],
    [
      "nobody takes it away from themselves",
      CAN,
      { removed: [ROLE.CROWD], userId: USER.ACTOR },
      403,
    ],
    [
      "an ordinary role is not looked at",
      roles("can_edit"),
      { added: [ROLE.MIXED], userId: USER.ACTOR },
      204,
    ],
  ])("%s", async (_, permissions, body, status) => {
    const h = await sanctioned(permissions, ROLE.CROWD);

    expect(await h.change(body)).toBe(status);
  });
});
