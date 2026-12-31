import { asc, desc, eq, inArray } from "drizzle-orm";
import z from "zod";

import { buildRoute } from "@/builders";
import { core_queue } from "@/database/queue";
import { assertStaffPermission } from "@/lib/check-staff-permission";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { staffPermissionArgs } from "@/lib/staff-permissions";
import { json } from "@/modules/openapi";

import { activeQueueCounts, countWhere } from "../../status-counts";

const QUEUE_STATUSES = [
  "pending",
  "processing",
  "completed",
  "failed",
  "cancelled",
] as const;

export const queueDebugAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.debug.canView,
  route: {
    method: "get",
    description:
      "Currently active (pending/processing) queue tasks and per-status counts.",
    path: "/queue",
    responses: {
      403: { description: "Requires debug and queue view permissions" },
      200: json(
        z.object({
          counts: z.object({
            pending: z.number(),
            processing: z.number(),
            cancelled: z.number(),
            completed: z.number(),
            failed: z.number(),
          }),
          active: z.array(
            z.object({
              id: z.number(),
              name: z.string(),
              pluginId: z.string(),
              queue: z.string(),
              status: z.enum(QUEUE_STATUSES),
              attempts: z.number(),
              maxAttempts: z.number(),
              availableAt: z.date(),
              createdAt: z.date(),
            }),
          ),
        }),
        "Queue status",
      ),
    },
  },
  handler: async c => {
    await assertStaffPermission(c, {
      ...staffPermissionArgs(coreStaffPermissions.admin.queue.canView),
      type: "admin",
    });

    const db = c.get("db");

    const [[counts], active] = await Promise.all([
      db
        .select({
          ...activeQueueCounts,
          cancelled: countWhere(eq(core_queue.status, "cancelled")),
          completed: countWhere(eq(core_queue.status, "completed")),
          failed: countWhere(eq(core_queue.status, "failed")),
        })
        .from(core_queue),
      db
        .select({
          id: core_queue.id,
          name: core_queue.name,
          pluginId: core_queue.pluginId,
          queue: core_queue.queue,
          status: core_queue.status,
          attempts: core_queue.attempts,
          maxAttempts: core_queue.maxAttempts,
          availableAt: core_queue.availableAt,
          createdAt: core_queue.createdAt,
        })
        .from(core_queue)
        .where(inArray(core_queue.status, ["pending", "processing"]))
        .orderBy(desc(core_queue.priority), asc(core_queue.availableAt))
        .limit(50),
    ]);

    return c.json({ counts, active }, 200);
  },
});
