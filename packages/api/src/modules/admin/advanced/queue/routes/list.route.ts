import { inArray, sql } from "drizzle-orm";
import z from "zod";

import { buildRoute } from "@/builders";
import { core_queue } from "@/database/queue";
import { cacheStore } from "@/lib/cache";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  withPagination,
  zodPaginationPageInfo,
  zodPaginationQuery,
} from "@/lib/with-pagination";
import { json } from "@/modules/openapi";
import {
  normalizeProgress,
  queueProgressKey,
} from "@/modules/queue/lib/progress";

const QUEUE_STATUSES = [
  "pending",
  "processing",
  "completed",
  "failed",
  "cancelled",
] as const;

export const getQueueTasksRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.queue.canView,
  route: {
    method: "get",
    description: "Get Admin Queue Tasks",
    path: "/",
    request: {
      query: zodPaginationQuery.extend({
        order: z.enum(["asc", "desc"]).optional(),
        orderBy: z.enum(["createdAt", "availableAt", "status"]).optional(),
        search: z.string().max(200).optional(),
        status: z.string().optional(),
      }),
    },
    responses: {
      200: json(
        z.object({
          edges: z.array(
            z.object({
              id: z.number(),
              pluginId: z.string(),
              name: z.string(),
              queue: z.string(),
              status: z.enum(QUEUE_STATUSES),
              revision: z.string(),
              progress: z.number().nullable(),
              priority: z.number(),
              attempts: z.number(),
              maxAttempts: z.number(),
              availableAt: z.date(),
              reservedAt: z.date().nullable(),
              lastError: z.string().nullable(),
              createdAt: z.date(),
              completedAt: z.date().nullable(),
            }),
          ),
          pageInfo: zodPaginationPageInfo,
        }),
        "List of queue tasks",
      ),
    },
  },
  handler: async c => {
    const query = c.req.valid("query");
    const statuses = (query.status?.split(",") ?? []).filter(
      (status): status is (typeof QUEUE_STATUSES)[number] =>
        (QUEUE_STATUSES as readonly string[]).includes(status),
    );

    const data = await withPagination({
      params: { query },
      c,
      search: [core_queue.pluginId, core_queue.name, core_queue.queue],
      primaryCursor: core_queue.id,
      where: statuses.length ? inArray(core_queue.status, statuses) : undefined,
      // Named columns, never `payload`: for `send-email` it holds the rendered
      // message, live password reset links included.
      query: async ({ cursorSelection, limit, offset, where, orderBy }) =>
        await c
          .get("db")
          .select({
            ...cursorSelection,
            id: core_queue.id,
            pluginId: core_queue.pluginId,
            name: core_queue.name,
            queue: core_queue.queue,
            status: core_queue.status,
            revision: sql<string>`${core_queue.updatedAt}::text`,
            priority: core_queue.priority,
            attempts: core_queue.attempts,
            maxAttempts: core_queue.maxAttempts,
            availableAt: core_queue.availableAt,
            reservedAt: core_queue.reservedAt,
            lastError: core_queue.lastError,
            createdAt: core_queue.createdAt,
            completedAt: core_queue.completedAt,
          })
          .from(core_queue)
          .where(where)
          .orderBy(orderBy)
          .limit(limit)
          .offset(offset),
      table: core_queue,
      orderBy: {
        column: query.orderBy
          ? core_queue[query.orderBy]
          : core_queue.createdAt,
        order: query.order ?? "desc",
      },
    });

    const keys = data.edges.flatMap(row =>
      row.status === "processing" && row.reservedAt
        ? [queueProgressKey(row.id, row.reservedAt)]
        : [],
    );
    const values = keys.length
      ? await cacheStore(c).getSystemMany<number>(keys)
      : [];
    let index = 0;
    const edges = data.edges.map(row => ({
      ...row,
      progress:
        row.status === "processing" && row.reservedAt
          ? normalizeProgress(values[index++])
          : null,
    }));

    return c.json({ ...data, edges });
  },
});
