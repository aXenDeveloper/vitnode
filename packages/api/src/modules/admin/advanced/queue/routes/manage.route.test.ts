import type { RouteHandler } from "@hono/zod-openapi";
import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";

import { queueManagedEvent } from "@/events/queue";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { staffPermissionArgs } from "@/lib/staff-permissions";
import { createTestCache } from "@/tests/cache";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { manageQueueTaskRoute } from "./manage.route";

const queue = coreStaffPermissions.admin.queue;

const fixture = async (
  outcome: "changed" | "duplicate" | "stale",
  canManage = true,
) => {
  const cache = createTestCache();
  const user = { id: 8, name: "Operator", roleId: 2 };
  const permissions = [staffPermissionArgs(queue.canView)];
  if (canManage) permissions.push(staffPermissionArgs(queue.canManage));
  await grantStaffPermissions(cache, { permissions, userId: user.id });

  const returning = async () => {
    if (outcome === "duplicate") {
      throw new Error("Write failed", { cause: { code: "23505" } });
    }

    return await Promise.resolve(
      outcome === "stale" ? [] : [{ id: 12, name: "reindex" }],
    );
  };
  const set = vi.fn((_values: object) => ({ where: () => ({ returning }) }));
  const audit = vi.fn(() => ({ returning: () => [{ id: 1 }] }));
  const db = { insert: () => ({ values: audit }), update: () => ({ set }) };
  const emit = vi.fn();
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("admin", { user } as unknown as Context["var"]["admin"]);
    c.set("cache", cache);
    c.set("db", db as unknown as Context["var"]["db"]);
    c.set("events", { emit } as unknown as Context["var"]["events"]);
    await next();
  });
  // The core route builder erases Hono's response type after validation.
  const { handler, route } = manageQueueTaskRoute;
  app.openapi(route, handler as unknown as RouteHandler<typeof route>);

  const submit = async (action: string, revision = "2026-01-01 10:00:00") =>
    await app.request("/manage", {
      body: JSON.stringify({ action, id: 12, revision }),
      headers: { "content-type": "application/json" },
      method: "POST",
    });

  return { audit, emit, set, submit };
};

describe("managing individual background jobs", () => {
  it.each(["retry", "cancel"])("denies %s to a viewer", async action => {
    const { emit, set, submit } = await fixture("changed", false);
    expect((await submit(action)).status).toBe(403);
    expect(set).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });

  it("rejects a missing revision before attempting an update", async () => {
    const { set, submit } = await fixture("changed");
    expect((await submit("cancel", "")).status).toBe(400);
    expect(set).not.toHaveBeenCalled();
  });

  it.each(["duplicate", "stale"] as const)(
    "reports a %s retry without recording a successful action",
    async outcome => {
      const { audit, emit, submit } = await fixture(outcome);
      const response = await submit("retry");
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error: "queue_conflict" });
      expect(audit).not.toHaveBeenCalled();
      expect(emit).not.toHaveBeenCalled();
    },
  );

  it("erases cancelled input and records the operator", async () => {
    const { audit, emit, set, submit } = await fixture("changed");
    const response = await submit("cancel");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: 12 });
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({ payload: {}, status: "cancelled" }),
    );
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "queue.cancelled",
        actorId: 8,
        targetId: "12",
      }),
    );
    expect(emit).toHaveBeenCalledWith(queueManagedEvent, {
      action: "cancel",
      adminId: 8,
      id: 12,
    });
  });

  it("preserves input and attempt history on retry", async () => {
    const { set, submit } = await fixture("changed");
    expect((await submit("retry")).status).toBe(200);
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({
        completedAt: null,
        lastError: null,
        reservedAt: null,
        status: "pending",
      }),
    );
    expect(set.mock.calls[0][0]).not.toHaveProperty("payload");
    expect(set.mock.calls[0][0]).not.toHaveProperty("attempts");
  });
});
