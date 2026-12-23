import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import { expect, it, vi } from "vitest";

import type { PermissionsStaffArgs } from "@/lib/permission-staff";
import type { RoleGrantSlot } from "@/lib/shared/role-automation";

import { buildModule } from "@/builders";
import { core_roles } from "@/database/roles";
import {
  core_users,
  core_users_role_grants,
  core_users_secondary_roles,
} from "@/database/users";
import { core_moderation_role_sanctions } from "@/database/warnings";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { endRoleGrantAdminRoute } from "./actions.route";
import { createRoleGrantAdminRoute } from "./create.route";

const ROLE = { CLEAN: 1, SANCTIONED: 2, VIP: 3 } as const;
const USER = { ACTOR: 1, MEMBER: 7 } as const;
const GRANT_ID = 5;

const permission = (module: string, name: string): PermissionsStaffArgs => ({
  module,
  permission: name,
  plugin: "@vitnode/core",
});

const WITHOUT = [
  permission("roles", "can_view"),
  permission("roles", "can_edit"),
  permission("roles", "can_manage_temporary_roles"),
  // Staff need it to edit an admin, themselves included.
  permission("users", "can_edit_admin"),
];
const WITH = [...WITHOUT, permission("roles", "can_manage_sanctions")];

interface World {
  /** The temporary role the member already has, running unless `ended`. */
  grant?: { ended?: boolean; previousRoleId: number; roleId: number };
  permissions: PermissionsStaffArgs[];
  primary: number;
  secondary?: number[];
  userId: number;
}

const harness = async ({
  grant,
  permissions,
  primary,
  secondary = [],
  userId,
}: World) => {
  const cache = createTestCache();
  await grantStaffPermissions(cache, { permissions, userId: USER.ACTOR });

  const people = Object.values(USER).map(id => ({
    id,
    name: `user-${id}`,
    roleId: id === userId ? primary : ROLE.CLEAN,
  }));
  const memory = createMemoryDb([
    [
      core_roles,
      Object.values(ROLE).map(id => ({
        default: id === ROLE.CLEAN,
        guest: false,
        id,
        root: false,
      })),
    ],
    [core_users, people],
    [core_users_secondary_roles, secondary.map(roleId => ({ roleId, userId }))],
    [
      core_users_role_grants,
      grant
        ? [
            {
              endedAt: grant.ended ? new Date(0) : null,
              expiresAt: new Date(Date.now() + 1000 * 60 * 60),
              id: GRANT_ID,
              previousRoleId: grant.previousRoleId,
              roleId: grant.roleId,
              slot: "primary",
              userId,
            },
          ]
        : [],
    ],
    [
      core_moderation_role_sanctions,
      [
        {
          endsAt: null,
          id: 1,
          revokedAt: null,
          roleId: ROLE.SANCTIONED,
          startsAt: new Date(0),
          type: "suspension",
        },
      ],
    ],
  ]);

  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("admin", { user: people[0] } as unknown as Context["var"]["admin"]);
    c.set("cache", cache);
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("events", { emit: vi.fn() } as unknown as Context["var"]["events"]);
    c.set("notifications", {
      publish: vi.fn(),
    } as unknown as Context["var"]["notifications"]);
    c.set("realtime", {
      closeUsersConnections: vi.fn(),
    } as unknown as Context["var"]["realtime"]);
    await next();
  });
  app.route(
    "/",
    buildModule({
      name: "role-grants",
      routes: [createRoleGrantAdminRoute, endRoleGrantAdminRoute],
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
    end: async (body: { keep?: boolean } = {}) =>
      await post(`/${GRANT_ID}/end`, body),
    /** Gives the member the clean VIP role for a week. */
    give: async (body: { replacePrimary?: boolean; slot: RoleGrantSlot }) =>
      await post("/", { days: 7, roleId: ROLE.VIP, userId, ...body }),
    state: () => ({
      grants: memory.rows(core_users_role_grants),
      primary: memory.rows(core_users).find(row => row.id === userId)?.roleId,
      secondary: memory
        .rows(core_users_secondary_roles)
        .map(({ roleId }) => roleId),
    }),
  };
};

type Harness = Awaited<ReturnType<typeof harness>>;

/** A temporary VIP role that gives the sanctioned one back when it ends. */
const RESTORES_SANCTIONED: World = {
  grant: { previousRoleId: ROLE.SANCTIONED, roleId: ROLE.VIP },
  permissions: WITHOUT,
  primary: ROLE.VIP,
  userId: USER.MEMBER,
};

it.each<
  [
    string,
    {
      act: (h: Harness) => Promise<Response>;
      /** The primary role after a change that went through. */
      primary?: number;
      status: number;
      world: World;
    },
  ]
>([
  [
    "nobody swaps their own sanctioned primary role for a temporary one",
    {
      act: async h => await h.give({ slot: "primary" }),
      status: 403,
      world: {
        permissions: WITH,
        primary: ROLE.SANCTIONED,
        userId: USER.ACTOR,
      },
    },
  ],
  [
    "nobody replaces their own sanctioned temporary role",
    {
      act: async h => await h.give({ replacePrimary: true, slot: "primary" }),
      status: 403,
      world: {
        grant: { previousRoleId: ROLE.CLEAN, roleId: ROLE.SANCTIONED },
        permissions: WITH,
        primary: ROLE.SANCTIONED,
        userId: USER.ACTOR,
      },
    },
  ],
  [
    "a secondary role leaves their own sanctioned primary role in place",
    {
      act: async h => await h.give({ slot: "secondary" }),
      primary: ROLE.SANCTIONED,
      status: 201,
      world: {
        permissions: WITHOUT,
        primary: ROLE.SANCTIONED,
        userId: USER.ACTOR,
      },
    },
  ],
  [
    "replacing another member's sanctioned primary role needs nothing more",
    {
      act: async h => await h.give({ slot: "primary" }),
      primary: ROLE.VIP,
      status: 201,
      world: {
        permissions: WITHOUT,
        primary: ROLE.SANCTIONED,
        userId: USER.MEMBER,
      },
    },
  ],
  [
    "giving a sanctioned role back needs can_manage_sanctions",
    {
      act: async h => await h.end(),
      status: 403,
      world: RESTORES_SANCTIONED,
    },
  ],
  [
    "and is allowed with it",
    {
      act: async h => await h.end(),
      primary: ROLE.SANCTIONED,
      status: 200,
      world: { ...RESTORES_SANCTIONED, permissions: WITH },
    },
  ],
  [
    "giving a clean role back needs nothing more",
    {
      act: async h => await h.end(),
      primary: ROLE.CLEAN,
      status: 200,
      world: {
        ...RESTORES_SANCTIONED,
        grant: { previousRoleId: ROLE.CLEAN, roleId: ROLE.VIP },
      },
    },
  ],
  [
    "nor does one the member already holds as a secondary role",
    {
      act: async h => await h.end(),
      primary: ROLE.SANCTIONED,
      status: 200,
      world: { ...RESTORES_SANCTIONED, secondary: [ROLE.SANCTIONED] },
    },
  ],
  [
    "nor an end that restores nothing, the primary role having changed",
    {
      act: async h => await h.end(),
      primary: ROLE.CLEAN,
      status: 200,
      world: { ...RESTORES_SANCTIONED, primary: ROLE.CLEAN },
    },
  ],
  [
    "nor keeping the temporary role for good",
    {
      act: async h => await h.end({ keep: true }),
      primary: ROLE.VIP,
      status: 200,
      world: RESTORES_SANCTIONED,
    },
  ],
  [
    "an ended grant is a conflict, not a refusal",
    {
      act: async h => await h.end(),
      status: 409,
      world: {
        ...RESTORES_SANCTIONED,
        grant: {
          ended: true,
          previousRoleId: ROLE.SANCTIONED,
          roleId: ROLE.VIP,
        },
      },
    },
  ],
])("%s", async (_, { act, primary, status, world }) => {
  const h = await harness(world);
  const before = h.state();

  const response = await act(h);

  expect(response.status, await response.text()).toBe(status);
  if (primary === undefined) expect(h.state()).toEqual(before);
  else expect(h.state().primary).toBe(primary);
});
