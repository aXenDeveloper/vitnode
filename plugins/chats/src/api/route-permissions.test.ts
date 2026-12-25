import { OpenAPIHono } from "@hono/zod-openapi";
import { findAdminRoutesWithoutStaffPermission } from "@vitnode/api/lib/route";
import { writeStaffPermissions } from "@vitnode/api/lib/staff-permission-cache";
import { describe, expect, it } from "vitest";

import type { WorldOptions } from "@/tests/world";

import { chatsApiPlugin } from "@/config.api";
import { zodChatsSettings } from "@/contract/settings";
import { chats_restrictions } from "@/database/conversations";
import { chats_messages } from "@/database/messages";
import { manifest } from "@/manifest.gen";
import { createWorld, doc, VIEWER } from "@/tests/world";

const { hono } = chatsApiPlugin();

interface Caller {
  admin?: string[];
  isSignedOut?: boolean;
  moderator?: string[];
}

/** Calls a route as the viewer with these staff permissions (`module.permission`). */
const call = async (
  method: string,
  path: string,
  { admin, isSignedOut, moderator }: Caller,
  { body, ...options }: { body?: unknown } & WorldOptions = {},
) => {
  const world = createWorld({
    kind: "global",
    settings: { globalEnabled: true },
    ...options,
  });
  for (const [type, granted] of [
    ["admin", admin],
    ["moderator", moderator],
  ] as const) {
    await writeStaffPermissions(
      world.c,
      { type, userId: VIEWER.id },
      {
        permissions: (granted ?? []).map(key => {
          const [module, permission] = key.split(".");

          return { module, permission, plugin: manifest.id };
        }),
        root: false,
        staff: granted !== undefined,
      },
    );
  }
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    for (const [key, value] of Object.entries(world.variables)) {
      c.set(key as never, value as never);
    }
    c.set("admin" as never, (admin ? { user: VIEWER } : null) as never);
    if (isSignedOut) c.set("user" as never, null as never);
    await next();
  });
  app.route("/", hono);
  const response = await app.request(path, {
    ...(body !== undefined && {
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" },
    }),
    method,
  });

  return {
    response,
    // Opening the global chat gives everyone their own place in it.
    writes: world.writes.filter(write => write.table !== "chats_members"),
  };
};

const REMOVAL = { reason: "Spam", scope: "all" };
const SILENCE = { minutes: 60, reason: "Spam", userId: 2 };
const SETTINGS = { ...zodChatsSettings.parse({}), revision: 3 };
const SILENCED: WorldOptions = {
  tables: [
    [
      chats_restrictions,
      [
        {
          actorId: 1,
          createdAt: new Date(),
          expiresAt: new Date(Date.now() + 60_000),
          id: 3,
          reason: "Spam",
          revokedAt: null,
          userId: 2,
        },
      ],
    ],
  ],
};
const MESSAGE: WorldOptions = {
  tables: [
    [
      chats_messages,
      [
        {
          body: doc("Hi"),
          deletedAt: null,
          id: 60,
          senderId: 2,
          sequence: 7,
          system: null,
        },
      ],
    ],
  ],
};

describe("staff routes", () => {
  it("all of the AdminCP's name a permission", () => {
    expect(findAdminRoutesWithoutStaffPermission(hono)).toEqual([]);
  });

  it.each<
    [
      string,
      string,
      { needs: Caller; withOnly: Caller },
      { body?: unknown } & WorldOptions,
      number,
    ]
  >([
    [
      "GET",
      "/admin/settings",
      {
        needs: { admin: ["settings.can_view"] },
        withOnly: { admin: ["restrictions.can_view"] },
      },
      {},
      200,
    ],
    [
      "PUT",
      "/admin/settings",
      {
        needs: { admin: ["settings.can_view", "settings.can_edit"] },
        withOnly: { admin: ["settings.can_view"] },
      },
      { body: SETTINGS },
      200,
    ],
    [
      "GET",
      "/admin/restrictions",
      {
        needs: { admin: ["restrictions.can_view"] },
        withOnly: { admin: ["settings.can_view"] },
      },
      {
        tables: [
          [
            chats_restrictions,
            fields => (fields && "count" in fields ? [{ count: 0 }] : []),
          ],
        ],
      },
      200,
    ],
    [
      "POST",
      "/admin/restrictions",
      {
        needs: { admin: ["restrictions.can_view", "restrictions.can_manage"] },
        withOnly: { admin: ["restrictions.can_view"] },
      },
      { body: SILENCE, ...SILENCED },
      201,
    ],
    [
      "DELETE",
      "/admin/restrictions/3",
      {
        needs: { admin: ["restrictions.can_view", "restrictions.can_manage"] },
        withOnly: { admin: ["restrictions.can_view"] },
      },
      SILENCED,
      204,
    ],
    [
      "POST",
      "/global/silences",
      {
        needs: { moderator: ["global.can_silence"] },
        withOnly: { moderator: ["global.can_remove"] },
      },
      { body: SILENCE, ...SILENCED },
      201,
    ],
    [
      "DELETE",
      "/global/silences/2",
      {
        needs: { moderator: ["global.can_silence"] },
        withOnly: { moderator: ["global.can_remove"] },
      },
      SILENCED,
      204,
    ],
    [
      "DELETE",
      "/messages/5/60",
      {
        needs: { moderator: ["global.can_remove"] },
        withOnly: { moderator: ["global.can_silence"] },
      },
      { ...MESSAGE, body: REMOVAL },
      204,
    ],
    [
      "PUT",
      "/messages/5/60/pin",
      {
        needs: { moderator: ["global.can_pin"] },
        withOnly: { moderator: ["global.can_remove"] },
      },
      MESSAGE,
      204,
    ],
  ])("%s %s", async (method, path, { needs, withOnly }, options, status) => {
    const refused = await call(method, path, withOnly, options);

    expect(refused.response.status).toBe(403);
    expect(refused.writes).toEqual([]);
    expect((await call(method, path, {}, options)).response.status).toBe(403);
    expect((await call(method, path, needs, options)).response.status).toBe(
      status,
    );
  });

  it.each(["direct", "group"] as const)(
    "give no power over a message in a %s chat",
    async kind => {
      const all = {
        admin: ["restrictions.can_manage", "settings.can_edit"],
        moderator: [
          "global.can_pin",
          "global.can_remove",
          "global.can_silence",
        ],
      };
      const removed = await call("DELETE", "/messages/5/60", all, {
        body: REMOVAL,
        kind,
        ...MESSAGE,
      });
      const read = await call("GET", "/messages/5", all, {
        kind,
        members: [2, 3],
      });

      expect(removed.response.status).toBe(403);
      expect(removed.writes).toEqual([]);
      expect(read.response.status).toBe(404);
    },
  );
});

describe("member routes", () => {
  const routes = hono.routes.filter(
    ({ method, path }) => method !== "ALL" && !path.startsWith("/admin/"),
  );

  it("all refuse a visitor who is not signed in", async () => {
    expect(routes.length).toBeGreaterThan(40);
    for (const { method, path } of routes) {
      const { response, writes } = await call(
        method,
        path.replaceAll(/:\w+/gu, "5"),
        { isSignedOut: true },
      );

      // 400: the input is read first, and there is none here.
      expect([400, 401, 403], `${method} ${path}`).toContain(response.status);
      expect(writes).toEqual([]);
    }
  });
});
