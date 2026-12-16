import type { Context } from "hono";

import { OpenAPIHono, z } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";

import { core_admin_permissions } from "@/database/admins";
import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";

import type { AdminAccessPolicy } from "./admin-access";

import {
  describeAdminAccess,
  holdsRootRole,
  routeAdminAccess,
} from "./admin-access";
import { coreStaffPermissions } from "./core-staff-permissions";
import { buildRoute } from "./route";

const ROOT_ROLE = 1;
const MEMBER_ROLE = 3;

const ok = {
  200: {
    content: { "application/json": { schema: z.object({ ok: z.boolean() }) } },
    description: "OK",
  },
};

const users = [
  { id: 1, roleId: ROOT_ROLE },
  { id: 2, roleId: MEMBER_ROLE },
  { id: 3, roleId: MEMBER_ROLE },
  { id: 4, roleId: MEMBER_ROLE },
];

/** Mounts one route behind a fake AdminCP session for `adminId` (or none). */
const mount = (
  options: { adminAccess: AdminAccessPolicy; body?: boolean },
  handler = vi.fn((c: Context) => c.json({ ok: true }, 200)),
) => {
  const route = buildRoute({
    adminAccess: options.adminAccess,
    pluginId: "@vitnode/core",
    route: {
      method: "post",
      path: "/thing",
      request: options.body
        ? {
            body: {
              content: {
                "application/json": { schema: z.object({ id: z.number() }) },
              },
              required: true,
            },
          }
        : undefined,
      responses: ok,
    },
    handler,
  });
  const memory = createMemoryDb([
    [core_users, users],
    [core_users_secondary_roles, [{ roleId: ROOT_ROLE, userId: 3 }]],
    [
      core_roles,
      [
        { id: ROOT_ROLE, root: true },
        { id: MEMBER_ROLE, root: false },
      ],
    ],
    [
      core_admin_permissions,
      [
        {
          id: 9,
          permissions: [],
          protected: false,
          roleId: null,
          unrestricted: true,
          userId: 4,
        },
      ],
    ],
  ]);
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    const adminId = c.req.header("x-admin");
    c.set(
      "admin",
      adminId
        ? ({
            user: users.find(user => user.id === Number(adminId)),
          } as Context["var"]["admin"])
        : null,
    );
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("cache", createTestCache());
    await next();
  });
  app.openapi(route.route, route.handler as never);

  const call = async (adminId?: number, body?: unknown) =>
    await app.request("/thing", {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        "content-type": "application/json",
        ...(adminId === undefined ? {} : { "x-admin": String(adminId) }),
      },
      method: "POST",
    });

  return { call, handler, route };
};

describe("buildRoute with adminAccess", () => {
  it.each([
    [
      "both policies",
      {
        adminAccess: { kind: "root" },
        adminStaffPermission: coreStaffPermissions.admin.users.canView,
      },
    ],
    ["an unknown kind", { adminAccess: { kind: "everyone" } }],
    [
      "a session without a reason",
      { adminAccess: { kind: "session", reason: "  " } },
    ],
    [
      "a multi-line reason",
      { adminAccess: { kind: "session", reason: "a\nb" } },
    ],
    [
      "a custom without authorize",
      { adminAccess: { id: "x.y", kind: "custom" } },
    ],
    [
      "a custom with a bad id",
      {
        adminAccess: {
          authorize: () => true,
          id: "Has Spaces",
          kind: "custom",
        },
      },
    ],
  ])("refuses %s at build time", (_, options) => {
    expect(() =>
      buildRoute({
        ...(options as object),
        handler: c => c.json({ ok: true }, 200),
        pluginId: "@vitnode/core",
        route: { method: "get", path: "/x", responses: ok },
      } as never),
    ).toThrow(/AdminCP policy|adminAccess/);
  });

  it("records the policy as data, never the function", () => {
    const { route } = mount({
      adminAccess: {
        authorize: () => true,
        id: "things.update",
        kind: "custom",
      },
    });
    const metadata = routeAdminAccess(route);

    expect(metadata).toEqual({
      id: "things.update",
      kind: "custom",
      version: 1,
    });
    expect(JSON.stringify(metadata)).not.toContain("authorize");
    expect(metadata && describeAdminAccess(metadata)).toBe(
      "custom things.update",
    );
  });
});

describe("enforcement", () => {
  const policies: [string, AdminAccessPolicy][] = [
    ["root", { kind: "root" }],
    ["session", { kind: "session", reason: "Read your own things" }],
    ["custom", { authorize: () => true, id: "things.any", kind: "custom" }],
  ];

  it.each(policies)(
    "refuses a request without an AdminCP session under %s",
    async (_, adminAccess) => {
      const h = mount({ adminAccess });

      expect((await h.call()).status).toBe(403);
      expect(h.handler).not.toHaveBeenCalled();
    },
  );

  it("lets a zero-permission administrator through a session route", async () => {
    const h = mount({
      adminAccess: { kind: "session", reason: "Read your own things" },
    });

    expect((await h.call(2)).status).toBe(200);
  });

  it.each([
    ["a primary root role", 1, 200],
    ["a secondary root role", 3, 200],
    ["an unrestricted staff entry and no root role", 4, 403],
    ["no root role", 2, 403],
  ])("decides root for %s", async (_, adminId, status) => {
    const h = mount({ adminAccess: { kind: "root" } });

    expect((await h.call(adminId)).status).toBe(status);
    expect(h.handler).toHaveBeenCalledTimes(status === 200 ? 1 : 0);
  });

  it.each([
    ["false", () => false],
    ["undefined", () => undefined as unknown as boolean],
    ["a truthy non-boolean", () => 1 as unknown as boolean],
  ])(
    "never runs the handler when authorize returns %s",
    async (_, authorize) => {
      const h = mount({
        adminAccess: { authorize, id: "things.deny", kind: "custom" },
      });

      expect((await h.call(2)).status).toBe(403);
      expect(h.handler).not.toHaveBeenCalled();
    },
  );

  it("never runs the handler when authorize throws, and keeps its status", async () => {
    const { HTTPException } = await import("hono/http-exception");
    const h = mount({
      adminAccess: {
        authorize: () => {
          throw new HTTPException(404, { message: "Not found" });
        },
        id: "things.hidden",
        kind: "custom",
      },
    });

    expect((await h.call(2)).status).toBe(404);
    expect(h.handler).not.toHaveBeenCalled();
  });

  it("decides after validation, so authorize reads the validated body", async () => {
    const authorize = vi.fn(
      (c: Context) => (c.req.valid("json" as never) as { id: number }).id === 7,
    );
    const h = mount({
      adminAccess: { authorize, id: "things.own", kind: "custom" },
      body: true,
    });

    expect((await h.call(2, { id: "not a number" })).status).toBe(400);
    expect(authorize).not.toHaveBeenCalled();
    expect((await h.call(2, { id: 8 })).status).toBe(403);
    expect((await h.call(2, { id: 7 })).status).toBe(200);
    expect(h.handler).toHaveBeenCalledOnce();
  });
});

describe("holdsRootRole", () => {
  it("is false for a user who does not exist", async () => {
    const memory = createMemoryDb([
      [core_users, []],
      [core_users_secondary_roles, []],
      [core_roles, []],
    ]);
    const c = {
      get: (key: string) => (key === "db" ? memory.db : undefined),
    } as unknown as Context;

    expect(await holdsRootRole(c, 99)).toBe(false);
  });
});
