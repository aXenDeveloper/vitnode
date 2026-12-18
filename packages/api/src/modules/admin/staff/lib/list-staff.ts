import type { TableConfig } from "drizzle-orm/pg-core";
import type { Context } from "hono";
import type { z } from "zod";

import { withPagination } from "@/lib/with-pagination";

import type { tableByType } from "./staff-entry";

import { staffListAdminQuery, staffListAdminSchema } from "../staff.schema";
import { resolveStaffEdges } from "./resolve-staff-edges";

export const staffListRequest = { query: staffListAdminQuery };
export const staffListResponses = (description: string) => ({
  200: {
    content: { "application/json": { schema: staffListAdminSchema } },
    description,
  },
  403: { description: "Access Denied" },
});

type StaffTable = (typeof tableByType)[keyof typeof tableByType];

export const listStaff = async (
  c: Context,
  table: StaffTable,
  query: z.infer<typeof staffListAdminQuery>,
) => {
  const data = await withPagination<
    Omit<StaffTable["$inferSelect"], "permissions">,
    Pick<StaffTable["_"], keyof TableConfig>
  >({
    params: {
      query,
    },
    primaryCursor: table.id,
    query: async ({ cursorSelection, limit, offset, where, orderBy }) =>
      await c
        .get("db")
        .select({
          ...cursorSelection,
          id: table.id,
          roleId: table.roleId,
          userId: table.userId,
          createdAt: table.createdAt,
          updatedAt: table.updatedAt,
          unrestricted: table.unrestricted,
          protected: table.protected,
        })
        .from(table)
        .where(where)
        .orderBy(orderBy)
        .limit(limit)
        .offset(offset),
    table,
    orderBy: {
      column: table[query.orderBy ?? "updatedAt"],
      order: query.order ?? "desc",
    },
    c,
  });

  return {
    pageInfo: data.pageInfo,
    edges: await resolveStaffEdges(c, data.edges),
  };
};
