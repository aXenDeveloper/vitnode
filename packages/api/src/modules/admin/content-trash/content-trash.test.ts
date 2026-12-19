import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";

import type { PermissionsStaffArgs } from "@/lib/permission-staff";

import { defineContentType } from "@/content/define";
import { field } from "@/content/fields";
import { createContentModel } from "@/content/server/model";
import { core_content_trash } from "@/database/content-trash";
import { core_users } from "@/database/users";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { listContentTrashAdminRoute } from "./routes/list.route";
import { purgeContentTrashAdminRoute } from "./routes/purge.route";
import { restoreContentTrashAdminRoute } from "./routes/restore.route";

const ADMIN = { id: 1, roleId: 1 };
const PLUGIN = "@vitnode/test";

const notes = defineContentType({
  id: "test.note",
  tableName: "test_trash_notes",
  publication: true,
  audit: false,
  trash: true,
  fields: { title: field.text({ required: true }) },
  admin: { titleField: "title" },
});
const model = createContentModel(notes);
const OPERATION = "00000000-0000-4000-8000-000000000001";

const bin = (permission: string): PermissionsStaffArgs => ({
  module: "content_recycle_bin",
  permission,
  plugin: "@vitnode/core",
});
const viewNotes: PermissionsStaffArgs = {
  module: notes.permissionModule,
  permission: "can_view",
  plugin: PLUGIN,
};

const appWith = async (permissions: PermissionsStaffArgs[]) => {
  const cache = createTestCache();
  await grantStaffPermissions(cache, { permissions, userId: ADMIN.id });
  const trashedAt = new Date("2026-12-01T00:00:00.000Z");
  const memory = createMemoryDb([
    [
      model.table,
      [
        {
          id: 1,
          publishedAt: trashedAt,
          status: "published",
          title: "Shopping list",
          trashedAt,
          trashedBy: null,
          trashExpiresAt: new Date("2026-12-31T00:00:00.000Z"),
          trashOperationId: OPERATION,
        },
      ],
    ],
    [
      core_content_trash,
      [
        {
          containerDefinitionId: null,
          containerId: null,
          contentTypeId: notes.id,
          expiresAt: new Date("2026-12-31T00:00:00.000Z"),
          id: 1,
          itemId: "1",
          operationId: OPERATION,
          parentContentTypeId: null,
          parentItemId: null,
          pluginId: PLUGIN,
          priorState: { closed: false, hidden: false, status: "published" },
          purgeAttempts: 0,
          purgeError: null,
          purgeFailedAt: null,
          purgeStartedAt: null,
          reason: null,
          title: "Shopping list",
          trashedAt,
          trashedBy: null,
        },
      ],
    ],
    [core_users, []],
  ]);

  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("admin", { user: ADMIN } as unknown as Context["var"]["admin"]);
    c.set("cache", cache);
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("core", {
      contentModels: [{ model, pluginId: PLUGIN }],
    } as unknown as Context["var"]["core"]);
    c.set("events", {
      emit: async () =>
        await Promise.resolve({ delivered: 0, eventId: "e", failures: [] }),
    } as unknown as Context["var"]["events"]);
    c.set("log", {
      debug: async () => await Promise.resolve(),
      error: async () => await Promise.resolve(),
    } as unknown as Context["var"]["log"]);
    await next();
  });
  for (const { handler, route } of [
    listContentTrashAdminRoute,
    restoreContentTrashAdminRoute,
    purgeContentTrashAdminRoute,
  ]) {
    app.openapi(route, handler);
  }

  return { app, memory };
};

const post = async (app: OpenAPIHono, path: string, body: object) =>
  await app.request(path, {
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
    method: "POST",
  });

describe("the AdminCP Recycle Bin routes", () => {
  it.each([
    ["GET /", "GET", "/", undefined, [] as PermissionsStaffArgs[]],
    ["POST /restore", "POST", "/restore", { ids: [1] }, [bin("can_view")]],
    [
      "POST /purge",
      "POST",
      "/purge",
      { items: [{ expectedDescendants: 0, id: 1 }] },
      [bin("can_view"), bin("can_restore"), viewNotes],
    ],
  ])(
    "refuses %s without its own permission",
    async (_label, method, path, body, permissions) => {
      const { app } = await appWith(permissions);
      const response =
        method === "GET"
          ? await app.request(path)
          : await post(app, path, body ?? {});

      expect(response.status).toBe(403);
    },
  );

  it("lists only content types the admin may view", async () => {
    const hidden = await appWith([bin("can_view")]);
    const shown = await appWith([bin("can_view"), viewNotes]);

    expect((await (await hidden.app.request("/")).json()).edges).toEqual([]);
    expect((await (await shown.app.request("/")).json()).edges).toEqual([
      expect.objectContaining({
        contentTypeId: notes.id,
        title: "Shopping list",
      }),
    ]);
  });

  it("reports an entry of a type the admin may not view as not found, and leaves it", async () => {
    const { app, memory } = await appWith([
      bin("can_view"),
      bin("can_restore"),
    ]);

    const response = await post(app, "/restore", { ids: [1, 404] });

    expect(await response.json()).toEqual({
      results: [
        { code: "CONTENT_TRASH_NOT_FOUND", id: 1, ok: false },
        { code: "CONTENT_TRASH_NOT_FOUND", id: 404, ok: false },
      ],
    });
    expect(memory.rows(core_content_trash)).toHaveLength(1);
    expect(memory.rows(model.table)[0]?.trashedAt).toBeInstanceOf(Date);
  });

  it("restores an entry the admin may view", async () => {
    const { app, memory } = await appWith([
      bin("can_view"),
      bin("can_restore"),
      viewNotes,
    ]);

    const response = await post(app, "/restore", { ids: [1] });

    expect(await response.json()).toEqual({
      results: [{ code: null, id: 1, ok: true }],
    });
    expect(memory.rows(core_content_trash)).toHaveLength(0);
    expect(memory.rows(model.table)[0]?.trashedAt).toBeNull();
  });
});
