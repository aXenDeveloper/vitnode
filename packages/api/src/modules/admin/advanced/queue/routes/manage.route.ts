import { and, eq, ne, or, sql } from "drizzle-orm";
import z from "zod";

import { buildRoute } from "@/builders";
import { core_queue } from "@/database/queue";
import { queueManagedEvent } from "@/events/queue";
import { writeAuditLogBestEffort } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json, jsonBody } from "@/modules/openapi";

const request = z.object({
  action: z.enum(["cancel", "retry"]),
  id: z.number().int().positive(),
  revision: z.string().min(1).max(64),
});

export const isQueueConflict = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  if ("code" in error && error.code === "23505") return true;

  return (
    "cause" in error && error.cause !== error && isQueueConflict(error.cause)
  );
};

export const manageQueueTaskRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.queue.canManage,
  route: {
    method: "post",
    path: "/manage",
    description: "Retry a failed job or cancel an unclaimed job",
    request: { body: jsonBody(request) },
    responses: {
      200: json(z.object({ id: z.number() }), "Job updated"),
      409: json(
        z.object({ error: z.string() }),
        "State or deduplication conflict",
      ),
    },
  },
  handler: async c => {
    const { action, id, revision } = c.req.valid("json");
    const retry = action === "retry";
    const now = new Date();
    // The state and revision are part of the UPDATE itself. A concurrent
    // worker claim wins over cancellation, even after the dialog is open.
    const [changed] = await c
      .get("db")
      .update(core_queue)
      .set(
        retry
          ? {
              availableAt: now,
              completedAt: null,
              lastError: null,
              maxAttempts: sql`greatest(${core_queue.maxAttempts}, ${core_queue.attempts} + 1)`,
              reservedAt: null,
              status: "pending",
            }
          : {
              completedAt: now,
              lastError: null,
              payload: {},
              reservedAt: null,
              status: "cancelled",
            },
      )
      .where(
        and(
          eq(core_queue.id, id),
          retry
            ? undefined
            : or(
                ne(core_queue.pluginId, "@vitnode/core"),
                ne(core_queue.name, "storage-recovery"),
              ),
          eq(core_queue.status, retry ? "failed" : "pending"),
          sql`${core_queue.updatedAt}::text = ${revision}`,
        ),
      )
      .returning({ id: core_queue.id, name: core_queue.name })
      .catch((error: unknown) => {
        // The partial unique index guards against another active copy.
        if (isQueueConflict(error)) return [];
        throw error;
      });

    if (!changed) return c.json({ error: "queue_conflict" }, 409);

    await writeAuditLogBestEffort(c, {
      action: retry ? "queue.retried" : "queue.cancelled",
      metadata: { id },
      target: { id: String(id), label: changed.name, type: "settings" },
    });
    await c.get("events").emit(queueManagedEvent, {
      action,
      adminId: c.get("admin")?.user.id ?? null,
      id,
    });

    return c.json({ id }, 200);
  },
});
