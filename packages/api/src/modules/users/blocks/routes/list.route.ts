import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_files } from "@/database/files";
import { core_user_blocks } from "@/database/user-blocks";
import { core_users } from "@/database/users";
import { storageUrlOf } from "@/lib/storage-url";
import {
  withPagination,
  zodPaginationPageInfo,
  zodPaginationQuery,
} from "@/lib/with-pagination";
import { requireSignedInUser } from "@/modules/users/passkeys/lib/failure";

import { userBlocksResponseHeaders, zodUserBlockLevel } from "../blocks.schema";

export const listUserBlocksRoute = buildRoute({
  route: {
    method: "get",
    description:
      "The members the signed-in member ignores or blocks, newest first.",
    path: "/",
    request: { query: zodPaginationQuery },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              edges: z.array(
                z.object({
                  createdAt: z.date(),
                  level: zodUserBlockLevel,
                  user: z.object({
                    avatarColor: z.string(),
                    avatarUrl: z.string().nullable(),
                    id: z.number().int(),
                    name: z.string(),
                    nameCode: z.string(),
                  }),
                }),
              ),
              pageInfo: zodPaginationPageInfo,
            }),
          },
        },
        description: "A page of the member's ignored and blocked members",
      },
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));
    const query = c.req.valid("query");

    const data = await withPagination({
      c,
      params: { query },
      table: core_user_blocks,
      // Unique within one member's rows, which is all the filter keeps.
      primaryCursor: core_user_blocks.blockedUserId,
      where: eq(core_user_blocks.userId, user.id),
      orderBy: { column: core_user_blocks.createdAt, order: "desc" },
      query: async ({ cursorSelection, limit, offset, orderBy, where }) =>
        await c
          .get("db")
          .select({
            ...cursorSelection,
            avatarColor: core_users.avatarColor,
            avatarKey: core_files.key,
            // The page cursor is built from this column.
            blockedUserId: core_user_blocks.blockedUserId,
            createdAt: core_user_blocks.createdAt,
            id: core_users.id,
            level: core_user_blocks.level,
            name: core_users.name,
            nameCode: core_users.nameCode,
          })
          .from(core_user_blocks)
          .innerJoin(
            core_users,
            eq(core_users.id, core_user_blocks.blockedUserId),
          )
          .leftJoin(core_files, eq(core_files.id, core_users.avatarId))
          .where(where)
          .orderBy(orderBy)
          .limit(limit)
          .offset(offset),
    });

    return c.json(
      {
        edges: data.edges.map(row => ({
          createdAt: row.createdAt,
          level: row.level,
          user: {
            avatarColor: row.avatarColor,
            avatarUrl: storageUrlOf(c, row.avatarKey),
            id: row.id,
            name: row.name,
            nameCode: row.nameCode,
          },
        })),
        pageInfo: data.pageInfo,
      },
      200,
      userBlocksResponseHeaders,
    );
  },
});
