import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";

import type { EnvVariablesVitNode } from "@/middlewares/global.middleware";

import { writeAuditLog } from "@/lib/audit/write";
import { createTestCache } from "@/tests/cache";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { assertCanEditAdminTarget } from "../lib/assert-edit-user-permission";
import { inspectMergeMember } from "../lib/merge-preview";
import { previewAccountMergeAdminRoute } from "./merge-preview.route";

vi.mock("@/lib/audit/write", () => ({ writeAuditLog: vi.fn() }));
vi.mock("../lib/assert-edit-user-permission", () => ({
  assertCanEditAdminTarget: vi.fn(),
}));
vi.mock("../lib/merge-preview", async importOriginal => ({
  ...(await importOriginal<typeof import("../lib/merge-preview")>()),
  inspectMergeMember: vi.fn(),
}));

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
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("cache", cache);
    c.set("admin", {
      user: { id: 1, roleId: 2 },
    } as unknown as Context["var"]["admin"]);
    c.set("core", {
      authorization: { password: { enabled: true } },
      personalData: [
        {
          pluginId: "test",
          previewMerge: async () => ({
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
  return await app.request(`/${id}/merge-preview`, {
    body: JSON.stringify({ targetId }),
    headers: { "content-type": "application/json" },
    method: "POST",
  });
};

describe("account merge preview", () => {
  it("denies admins without the preview permission", async () => {
    vi.clearAllMocks();
    expect((await request(2, 3, false)).status).toBe(403);
    expect(inspectMergeMember).not.toHaveBeenCalled();
  });

  it.each([
    [1, 2],
    [2, 1],
    [2, 2],
    [2, 0],
  ])("rejects %i into %i without reading records", async (id, targetId) => {
    vi.clearAllMocks();
    expect((await request(id, targetId)).status).toBe(400);
    expect(inspectMergeMember).not.toHaveBeenCalled();
    expect(writeAuditLog).not.toHaveBeenCalled();
  });

  it("checks both accounts, strips plugin payloads and audits direction", async () => {
    vi.clearAllMocks();
    vi.mocked(inspectMergeMember).mockImplementation(async (_, id) => ({
      id,
      name: "Member",
      files: 1,
      reactions: 0,
      followers: 0,
      following: 0,
      connections: 0,
      staff: false,
      held: false,
      pendingDeletion: false,
      payments: false,
      sanctions: false,
      verified: true,
    }));
    const response = await request(2, 3);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(vi.mocked(assertCanEditAdminTarget).mock.calls.map(call => call[1]))
      .toEqual([2, 3]);
    const body = await response.json();
    expect(body).toMatchObject({
      source: { id: 2 },
      target: { id: 3 },
      previewOnly: true,
      reports: [{ pluginId: "test", records: 5, conflicts: 1 }],
    });
    expect(JSON.stringify(body)).not.toContain("privateData");
    expect(writeAuditLog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: "user.merge_previewed",
        target: { type: "user", id: 2 },
        metadata: { targetUserId: 3 },
      }),
    );
  });
});
