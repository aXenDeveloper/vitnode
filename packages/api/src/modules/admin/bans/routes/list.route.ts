import { z } from "@hono/zod-openapi";
import { inArray } from "drizzle-orm";

import type { BanKind } from "@/lib/moderation/bans";

import { buildRoute } from "@/builders";
import { core_moderation_bans } from "@/database/bans";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { BAN_KINDS } from "@/lib/moderation/bans";
import { loadPublicPeople } from "@/lib/public-people";
import {
  withPagination,
  zodPaginationPageInfo,
  zodPaginationQuery,
} from "@/lib/with-pagination";

import { banSchema } from "../bans.schema";

export const listBansAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.bans.canView,
  route: {
    method: "get",
    path: "/",
    description:
      "List the ban list: IP addresses and ranges, email addresses and email domains, newest first (Admin only)",
    request: {
      query: zodPaginationQuery.extend({
        order: z.enum(["asc", "desc"]).optional(),
        orderBy: z.enum(["createdAt", "hits", "expiresAt"]).optional(),
        search: z.string().max(320).optional(),
        /** Comma-separated: `ip`, `email`, `email_domain`. */
        kind: z.string().max(64).optional(),
      }),
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              edges: z.array(banSchema),
              pageInfo: zodPaginationPageInfo,
            }),
          },
        },
        description: "One page of the ban list",
      },
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const query = c.req.valid("query");
    const table = core_moderation_bans;
    const kinds = (query.kind?.split(",") ?? []).filter(
      (kind): kind is BanKind =>
        (BAN_KINDS as readonly string[]).includes(kind),
    );
    const data = await withPagination({
      params: { query },
      search: [table.value],
      where: kinds.length > 0 ? inArray(table.kind, kinds) : undefined,
      primaryCursor: table.id,
      query: async ({ cursorSelection, limit, offset, where, orderBy }) =>
        await c
          .get("db")
          .select({
            ...cursorSelection,
            id: table.id,
            kind: table.kind,
            value: table.value,
            scope: table.scope,
            reason: table.reason,
            sanctionId: table.sanctionId,
            hits: table.hits,
            lastHitAt: table.lastHitAt,
            expiresAt: table.expiresAt,
            createdAt: table.createdAt,
            createdById: table.createdById,
          })
          .from(table)
          .where(where)
          .orderBy(orderBy)
          .limit(limit)
          .offset(offset),
      table,
      orderBy: {
        column: query.orderBy ? table[query.orderBy] : table.createdAt,
        order: query.order ?? "desc",
      },
      c,
    });

    const people = await loadPublicPeople(
      c,
      data.edges.map(edge => edge.createdById),
    );
    const now = Date.now();

    return c.json(
      {
        pageInfo: data.pageInfo,
        edges: data.edges.map(({ createdById, ...ban }) => ({
          id: ban.id,
          kind: ban.kind,
          value: ban.value,
          scope: ban.scope,
          reason: ban.reason,
          sanctionId: ban.sanctionId,
          hits: ban.hits,
          lastHitAt: ban.lastHitAt,
          expiresAt: ban.expiresAt,
          active: !ban.expiresAt || ban.expiresAt.getTime() > now,
          createdAt: ban.createdAt,
          createdBy:
            createdById === null ? null : (people.get(createdById) ?? null),
        })),
      },
      200,
    );
  },
});
