import type { Table } from "drizzle-orm";
import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";

import { core_audit_logs } from "@/database/audit";
import { core_languages_words } from "@/database/languages";
import { core_roles } from "@/database/roles";
import { core_users } from "@/database/users";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import {
  grantStaffPermissions,
  ROOT_STAFF_PERMISSIONS,
} from "@/tests/staff-permissions";

import { createRoleAdminRoute } from "./create.route";

const CALLER = { id: 1, name: "Root", roleId: 3 };

type MemoryDb = ReturnType<typeof createMemoryDb>["db"];

/** The memory db, with every insert into `failing` inside a transaction failing. */
const failingDb = (db: MemoryDb, failing: Table): MemoryDb => ({
  ...db,
  transaction: async run =>
    await db.transaction(async tx => {
      const inner = tx as MemoryDb;

      return await run({
        ...inner,
        insert: (table: Table) => {
          if (table === failing) throw new Error("write failed");

          return inner.insert(table);
        },
      });
    }),
});

const harness = async ({
  failing,
  permissions = ROOT_STAFF_PERMISSIONS,
}: {
  failing?: Table;
  permissions?: Parameters<typeof grantStaffPermissions>[1]["permissions"];
} = {}) => {
  const cache = createTestCache();
  await grantStaffPermissions(cache, {
    permissions,
    userId: CALLER.id,
  });
  const memory = createMemoryDb([
    [core_roles, []],
    [core_users, [CALLER]],
    [core_languages_words, []],
  ]);
  const db = failing ? failingDb(memory.db, failing) : memory.db;
  const emit = vi.fn(async () => Promise.resolve());

  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("admin", { user: CALLER } as unknown as Context["var"]["admin"]);
    c.set("cache", cache);
    c.set("db", db as unknown as Context["var"]["db"]);
    c.set("events", { emit } as unknown as Context["var"]["events"]);
    await next();
  });
  app.openapi(createRoleAdminRoute.route, createRoleAdminRoute.handler);

  const create = async (settings: object = {}) =>
    await app.request("/create", {
      body: JSON.stringify({
        color: "#0a0",
        name: [{ languageCode: "en", value: "Editors" }],
        ...settings,
      }),
      headers: { "content-type": "application/json" },
      method: "POST",
    });

  return { create, emit, memory };
};

describe("POST /admin/roles/create - audit", () => {
  it("records role.created with the new role's values", async () => {
    const h = await harness();

    const res = await h.create();
    const { id } = (await res.json()) as { id: number };

    expect(res.status).toBe(201);
    expect(h.memory.rows(core_audit_logs)).toEqual([
      expect.objectContaining({
        action: "role.created",
        actorId: CALLER.id,
        actorType: "staff",
        area: "admin",
        changes: expect.objectContaining({
          color: { from: null, to: "#0a0" },
          name: { from: null, to: "Editors" },
        }),
        targetId: String(id),
        targetLabel: "Editors",
        targetType: "role",
      }),
    ]);
  });

  it.each([
    ["audit entry", core_audit_logs],
    ["names", core_languages_words],
  ])("creates no role when its %s cannot be written", async (_, failing) => {
    const h = await harness({ failing });

    const res = await h.create();

    expect(res.status).toBe(500);
    expect(h.memory.rows(core_roles)).toEqual([]);
    expect(h.memory.rows(core_audit_logs)).toEqual([]);
    expect(h.emit).not.toHaveBeenCalled();
  });
});

describe("POST /admin/roles/create", () => {
  it("stores the form's settings, and nothing that makes a role special", async () => {
    const h = await harness();
    const settings = {
      allowDeleteOwnContent: true,
      allowUploadFiles: false,
      bypassWordFilter: true,
      editOwnContentMinutes: 30,
      requireMfa: true,
    };

    const res = await h.create({
      ...settings,
      allowReact: false,
      default: true,
      id: 77,
      root: true,
    });
    const { id } = (await res.json()) as { id: number };

    expect(res.status).toBe(201);
    expect(id).not.toBe(77);
    expect(h.memory.rows(core_roles)).toEqual([
      expect.objectContaining({
        ...settings,
        allowReact: true,
        default: false,
        id,
        root: false,
        totalMaxStorage: null,
      }),
    ]);
    expect(h.memory.rows(core_languages_words)).toEqual([
      expect.objectContaining({
        itemId: id,
        languageCode: "en",
        value: "Editors",
      }),
    ]);
    expect(h.emit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ name: "role.created" }),
      { roleId: id },
    );
  });

  it("refuses staff without the permission", async () => {
    const h = await harness({ permissions: [] });

    expect((await h.create()).status).toBe(403);
    expect(h.memory.rows(core_roles)).toEqual([]);
  });
});
