import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";

import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { staffPermissionArgs } from "@/lib/staff-permissions";
import { createTestCache } from "@/tests/cache";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { queueDebugAdminRoute } from "./queue.route";

const debug = staffPermissionArgs(coreStaffPermissions.admin.debug.canView);
const queue = staffPermissionArgs(coreStaffPermissions.admin.queue.canView);

describe("queue diagnostics", () => {
  it.each([
    { grants: [debug], status: 403 },
    { grants: [queue], status: 403 },
    { grants: [queue, debug], status: 200 },
  ])("returns $status for $grants", async ({ grants, status }) => {
    const cache = createTestCache();
    const user = { id: 1, roleId: 1 };
    await grantStaffPermissions(cache, {
      permissions: grants,
      userId: user.id,
    });

    const counts = { completed: 0, failed: 0, pending: 0, processing: 0 };
    const select = vi
      .fn()
      .mockReturnValueOnce({ from: () => [counts] })
      .mockReturnValueOnce({
        from: () => ({
          where: () => ({ orderBy: () => ({ limit: () => [] }) }),
        }),
      });

    const app = new OpenAPIHono();
    app.use("*", async (c, next) => {
      c.set("admin", { user } as unknown as Context["var"]["admin"]);
      c.set("cache", cache);
      c.set("db", { select } as unknown as Context["var"]["db"]);
      await next();
    });
    app.openapi(queueDebugAdminRoute.route, queueDebugAdminRoute.handler);

    const res = await app.request("/queue");

    expect(res.status).toBe(status);
    if (status === 403) {
      expect(select).not.toHaveBeenCalled();
    } else {
      expect(await res.json()).toEqual({ active: [], counts });
    }
  });
});
