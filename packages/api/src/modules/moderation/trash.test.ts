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

import { listTrashModerationRoute } from "./routes/list-trash.route";
import { purgeTrashModerationRoute } from "./routes/purge-trash.route";
import { restoreTrashModerationRoute } from "./routes/restore-trash.route";

const MODERATOR = { id: 1, roleId: 1 };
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

const grant = (permission: string): PermissionsStaffArgs => ({
  module: notes.permissionModule,
  permission,
  plugin: PLUGIN,
});
const RESTORE = grant("can_restore_trashed");
const PURGE = grant("can_purge_trashed");

const appWith = async (permissions: PermissionsStaffArgs[]) => {
  const cache = createTestCache();
  await grantStaffPermissions(cache, {
    permissions,
    type: "moderator",
    userId: MODERATOR.id,
  });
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
    c.set("user", MODERATOR as unknown as Context["var"]["user"]);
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
    listTrashModerationRoute,
    restoreTrashModerationRoute,
    purgeTrashModerationRoute,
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

describe("the ModCP Recycle Bin routes", () => {
  it.each([
    ["GET /trash", "GET", "/trash", undefined, [] as PermissionsStaffArgs[]],
    ["POST /trash/restore", "POST", "/trash/restore", { ids: [1] }, [PURGE]],
    [
      "POST /trash/purge",
      "POST",
      "/trash/purge",
      { items: [{ expectedDescendants: 0, id: 1 }] },
      [RESTORE],
    ],
  ])(
    "refuses %s without its own grant",
    async (_label, method, path, body, permissions) => {
      const { app } = await appWith(permissions);
      const response =
        method === "GET"
          ? await app.request(path)
          : await post(app, path, body ?? {});

      expect(response.status).toBe(403);
    },
  );

  it("lists an entry with the actions the moderator's grants allow", async () => {
    const { app } = await appWith([RESTORE]);

    expect((await (await app.request("/trash")).json()).edges).toEqual([
      expect.objectContaining({
        canPurge: false,
        canRestore: true,
        contentTypeId: notes.id,
        title: "Shopping list",
      }),
    ]);
  });

  it("restores with the restore grant, without disclosing unknown ids", async () => {
    const { app, memory } = await appWith([RESTORE]);

    const response = await post(app, "/trash/restore", { ids: [1, 404] });

    expect(await response.json()).toEqual({
      results: [
        { code: null, id: 1, ok: true },
        { code: "CONTENT_TRASH_NOT_FOUND", id: 404, ok: false },
      ],
    });
    expect(memory.rows(core_content_trash)).toHaveLength(0);
    expect(memory.rows(model.table)[0]?.trashedAt).toBeNull();
  });
});
