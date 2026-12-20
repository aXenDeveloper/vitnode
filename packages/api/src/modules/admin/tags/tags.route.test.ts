import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";

import type { PermissionsStaffArgs } from "@/lib/permission-staff";

import { core_audit_logs } from "@/database/audit";
import {
  core_content_tags,
  core_tag_aliases,
  core_tags,
} from "@/database/tags";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { tagsAdminModule } from "./tags.module";

const ADMIN = { id: 1, roleId: 1 };

const tags = (...permissions: string[]): PermissionsStaffArgs[] =>
  permissions.map(permission => ({
    module: "tags",
    permission,
    plugin: "@vitnode/core",
  }));

const appWith = async (permissions: PermissionsStaffArgs[]) => {
  const cache = createTestCache();
  await grantStaffPermissions(cache, { permissions, userId: ADMIN.id });
  const memory = createMemoryDb([
    [
      core_tags,
      [
        {
          id: 1,
          key: "espresso",
          label: "Espresso",
          slug: "espresso",
          status: "active",
        },
        {
          id: 2,
          key: "pourover",
          label: "Pourover",
          slug: "pourover",
          status: "active",
        },
        {
          id: 3,
          key: "pour-over",
          label: "Pour-over",
          slug: "pour-over",
          status: "active",
        },
      ],
    ],
    [core_tag_aliases, []],
    [core_content_tags, []],
    [core_audit_logs, []],
  ]);
  const dispatch = vi.fn(async () => await Promise.resolve({ id: 1 }));
  const emit = vi.fn(async () => await Promise.resolve());

  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("admin", { user: ADMIN } as unknown as Context["var"]["admin"]);
    c.set("cache", cache);
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("events", { emit } as unknown as Context["var"]["events"]);
    c.set("queue", { dispatch } as unknown as Context["var"]["queue"]);
    await next();
  });
  for (const route of tagsAdminModule.routes) {
    app.openapi(route.route, route.handler);
  }

  return { app, dispatch, emit, memory };
};

const send = async (
  app: OpenAPIHono,
  method: string,
  path: string,
  body?: object,
) =>
  await app.request(path, {
    method,
    ...(body
      ? {
          body: JSON.stringify(body),
          headers: { "Content-Type": "application/json" },
        }
      : {}),
  });

describe.each([
  ["GET", "/", undefined, "can_view"],
  ["POST", "/create", { label: "Decaf" }, "can_create"],
  ["PATCH", "/1", { label: "Espresso shots" }, "can_edit"],
  ["POST", "/1/archive", { archived: true }, "can_archive"],
  ["GET", "/2/merge-preview?targetId=3", undefined, "can_merge"],
  ["POST", "/2/merge", { targetId: 3 }, "can_merge"],
] as const)("%s %s", (method, path, body, permission) => {
  it("is refused without its permission", async () => {
    const { app } = await appWith(tags("can_view"));
    if (permission === "can_view") {
      const { app: none } = await appWith([]);
      expect((await send(none, method, path, body)).status).toBe(403);

      return;
    }

    expect((await send(app, method, path, body)).status).toBe(403);
  });

  it("is allowed with it", async () => {
    const { app } = await appWith(tags("can_view", permission));

    expect((await send(app, method, path, body)).status).toBeLessThan(300);
  });
});

describe("tag administration", () => {
  it("reuses a normalized variant instead of creating a duplicate", async () => {
    const { app, emit, memory } = await appWith(tags("can_view", "can_create"));

    const response = await send(app, "POST", "/create", {
      label: " ESPRESSO ",
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      created: false,
      tag: { id: 1 },
    });
    expect(memory.rows(core_tags)).toHaveLength(3);
    expect(emit).not.toHaveBeenCalled();
  });

  it("merges in the background and refuses a merge into itself", async () => {
    const { app, dispatch, memory } = await appWith(
      tags("can_view", "can_merge"),
    );

    expect((await send(app, "POST", "/2/merge", { targetId: 2 })).status).toBe(
      409,
    );
    expect((await send(app, "POST", "/2/merge", { targetId: 3 })).status).toBe(
      202,
    );
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(memory.rows(core_tags).find(row => row.id === 2)).toMatchObject({
      mergedIntoId: 3,
      status: "merged",
    });
    expect((await send(app, "POST", "/2/merge", { targetId: 1 })).status).toBe(
      409,
    );
  });

  it("answers a rename to another tag's label with 409", async () => {
    const { app } = await appWith(tags("can_view", "can_edit"));

    const response = await send(app, "PATCH", "/2", { label: "pour-over" });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "TAG_DUPLICATE" });
  });
});
