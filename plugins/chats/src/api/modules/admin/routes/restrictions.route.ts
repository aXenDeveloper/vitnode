import { z } from "@hono/zod-openapi";
import {
  withPagination,
  zodPaginationPageInfo,
  zodPaginationQuery,
} from "@vitnode/api/lib/with-pagination";
import { and, eq, gt, isNull } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { json, PRIVATE, REFUSALS, refuse } from "@/api/lib/errors";
import { zodIdParam } from "@/api/lib/params";
import { loadPeople } from "@/api/lib/people";
import {
  silenceMember,
  toRestriction,
  unsilenceMember,
} from "@/api/lib/restrictions";
import { zodRestriction, zodSilenceInput } from "@/contract/admin";
import { zodPeople } from "@/contract/messages";
import { chats_restrictions } from "@/database/conversations";
import { staffPermissions } from "@/staff-permissions";

export const listRestrictionsAdminRoute = buildRoute({
  adminStaffPermission: staffPermissions.admin.restrictions.canView,
  route: {
    method: "get",
    path: "/restrictions",
    description: "Silences in the global chat, newest first (Admin only)",
    request: {
      query: zodPaginationQuery.safeExtend({
        active: z.enum(["true", "false"]).optional(),
      }),
    },
    responses: {
      ...REFUSALS,
      200: json(
        z.object({
          edges: z.array(zodRestriction),
          pageInfo: zodPaginationPageInfo,
          people: zodPeople,
        }),
        "A page of silences with the members they name",
      ),
    },
  },
  handler: async c => {
    const { active, ...query } = c.req.valid("query");
    const page = await withPagination({
      c,
      orderBy: { column: chats_restrictions.createdAt, order: "desc" },
      params: { query },
      primaryCursor: chats_restrictions.id,
      query: async ({ cursorSelection, limit, offset, orderBy, where }) =>
        await c
          .get("db")
          .select({
            ...cursorSelection,
            actorId: chats_restrictions.actorId,
            createdAt: chats_restrictions.createdAt,
            expiresAt: chats_restrictions.expiresAt,
            id: chats_restrictions.id,
            reason: chats_restrictions.reason,
            revokedAt: chats_restrictions.revokedAt,
            userId: chats_restrictions.userId,
          })
          .from(chats_restrictions)
          .where(where)
          .orderBy(orderBy)
          .limit(limit)
          .offset(offset),
      table: chats_restrictions,
      where:
        active === "true"
          ? and(
              isNull(chats_restrictions.revokedAt),
              gt(chats_restrictions.expiresAt, new Date()),
            )
          : undefined,
    });

    return c.json(
      {
        edges: page.edges.map(toRestriction),
        pageInfo: page.pageInfo,
        people: await loadPeople(
          c,
          page.edges.flatMap(row => [row.userId, row.actorId]),
        ),
      },
      200,
      PRIVATE,
    );
  },
});

export const createRestrictionAdminRoute = buildRoute({
  adminStaffPermission: staffPermissions.admin.restrictions.canManage,
  route: {
    method: "post",
    path: "/restrictions",
    description: "Silence a member in the global chat (Admin only)",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: zodSilenceInput } },
      },
    },
    responses: { ...REFUSALS, 201: json(zodRestriction, "Silenced") },
  },
  handler: async c => {
    const admin = c.get("admin");
    if (!admin) throw new HTTPException(403);
    const row = await silenceMember(
      c,
      { actorId: admin.user.id, area: "admin" },
      c.req.valid("json"),
    );

    return c.json(toRestriction(row), 201, PRIVATE);
  },
});

export const deleteRestrictionAdminRoute = buildRoute({
  adminStaffPermission: staffPermissions.admin.restrictions.canManage,
  route: {
    method: "delete",
    path: "/restrictions/{id}",
    description: "End a silence early (Admin only)",
    request: { params: zodIdParam },
    responses: { ...REFUSALS, 204: { description: "Ended" } },
  },
  handler: async c => {
    const [row] = await c
      .get("db")
      .select({ userId: chats_restrictions.userId })
      .from(chats_restrictions)
      .where(
        and(
          eq(chats_restrictions.id, c.req.valid("param").id),
          isNull(chats_restrictions.revokedAt),
          gt(chats_restrictions.expiresAt, new Date()),
        ),
      )
      .limit(1);
    if (!row) return refuse("not_found");
    await unsilenceMember(c, "admin", row.userId);

    return c.body(null, 204);
  },
});
