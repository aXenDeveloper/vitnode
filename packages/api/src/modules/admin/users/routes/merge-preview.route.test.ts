import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";

import type { EnvVariablesVitNode } from "@/middlewares/global.middleware";

import { core_audit_logs } from "@/database/audit";
import { core_files } from "@/database/files";
import { core_users } from "@/database/users";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { previewAccountMergeAdminRoute } from "./merge-preview.route";

const member = (id: number) => ({
  id,
  name: `Member ${id}`,
  emailVerified: true,
  followersCount: 0,
  followingCount: 0,
  roleId: 3,
});

const request = async (id: number, targetId: number, allowed = true) => {
  const cache = createTestCache();
  await grantStaffPermissions(cache, {
    permissions: allowed
      ? [
          {
            module: "users",
            permission: "can_preview_merge",
            plugin: "@vitnode/core",
          },
        ]
      : [],
    userId: 1,
  });
  const memory = createMemoryDb([
    [core_users, [member(2), member(3)]],
    [core_files, [{ id: 8, userId: 2 }]],
  ]);
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("cache", cache);
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("admin", {
      user: { id: 1, name: "Staff member", roleId: 2 },
    } as unknown as Context["var"]["admin"]);
    c.set("core", {
      authorization: { password: { enabled: true } },
      personalData: [
        {
          pluginId: "test",
          previewMerge: async () =>
            await Promise.resolve({
              conflicts: 1,
              records: 5,
              privateData: "do not return",
            }),
        },
      ],
    } as unknown as EnvVariablesVitNode["core"]);
    await next();
  });
  app.openapi(
    previewAccountMergeAdminRoute.route,
    previewAccountMergeAdminRoute.handler,
  );
  const response = await app.request(`/${id}/merge-preview`, {
    body: JSON.stringify({ targetId }),
    headers: { "content-type": "application/json" },
    method: "POST",
  });
  return {
    response,
    audit: memory.rows(core_audit_logs),
    files: memory.rows(core_files),
  };
};

describe("account merge preview", () => {
  it("denies admins without the preview permission", async () => {
    const { response, audit } = await request(2, 3, false);
    expect(response.status).toBe(403);
    expect(audit).toHaveLength(0);
  });

  it.each([
    [1, 2],
    [2, 1],
    [2, 2],
    [2, 0],
  ])("rejects %i into %i without recording a preview", async (id, targetId) => {
    const { response, audit } = await request(id, targetId);
    expect(response.status).toBe(400);
    expect(audit).toHaveLength(0);
  });

  it("keeps ownership, limits plugin payloads and audits IDs", async () => {
    const { response, audit, files } = await request(2, 3);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const body = await response.json();
    expect(body).toMatchObject({
      source: { id: 2, files: 1 },
      target: { id: 3, files: 0 },
      previewOnly: true,
      reports: [{ pluginId: "test", records: 5, conflicts: 1 }],
    });
    expect(JSON.stringify(body)).not.toContain("privateData");
    expect(files).toEqual([{ id: 8, userId: 2 }]);
    expect(audit).toMatchObject([
      {
        action: "user.merge_previewed",
        targetId: "2",
        metadata: { targetUserId: 3 },
      },
    ]);
  });
});
