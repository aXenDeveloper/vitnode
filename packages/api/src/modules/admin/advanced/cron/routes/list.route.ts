import { getColumns } from "drizzle-orm";
import z from "zod";

import { buildRoute } from "@/builders";
import { core_cron } from "@/database/cron";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  withPagination,
  zodPaginationPageInfo,
  zodPaginationQuery,
} from "@/lib/with-pagination";

export const getCronsRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.cron.canView,
  route: {
    method: "get",
    description: "Get Admin Cron Logs",
    path: "/",
    request: {
      query: zodPaginationQuery.extend({
        order: z.enum(["asc", "desc"]).optional(),
        orderBy: z.enum(["createdAt", "lastRun", "nextRun"]).optional(),
        search: z.string().optional(),
      }),
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              edges: z.array(
                z.object({
                  id: z.number(),
                  createdAt: z.date(),
                  name: z.string(),
                  description: z.string().nullable(),
                  pluginId: z.string(),
                  module: z.string(),
                  lastRun: z.date().nullable(),
                  nextRun: z.date().nullable(),
                  overdue: z.boolean(),
                  schedule: z.string(),
                }),
              ),
              pageInfo: zodPaginationPageInfo,
            }),
          },
        },
        description: "List of cron jobs",
      },
    },
  },
  handler: async c => {
    const query = c.req.valid("query");
    const [data, { isCronJobOverdue }] = await Promise.all([
      withPagination({
        params: {
          query,
        },
        c,
        primaryCursor: core_cron.id,
        search: [
          core_cron.name,
          core_cron.description,
          core_cron.pluginId,
          core_cron.module,
        ],
        query: async ({ cursorSelection, limit, offset, where, orderBy }) =>
          await c
            .get("db")
            .select({ ...getColumns(core_cron), ...cursorSelection })
            .from(core_cron)
            .where(where)
            .orderBy(orderBy)
            .limit(limit)
            .offset(offset),
        table: core_cron,
        orderBy: {
          column: query.orderBy ? core_cron[query.orderBy] : core_cron.lastRun,
          order: query.order ?? "desc",
        },
      }),
      import("@/lib/api/cron-health"),
    ]);
    const now = new Date();

    return c.json({
      ...data,
      edges: data.edges.map(edge => ({
        ...edge,
        overdue: isCronJobOverdue(edge, now),
      })),
    });
  },
});
