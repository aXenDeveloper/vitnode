import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { invitation_links as links } from "@/database/invitations";
import { staffPermissions } from "@/staff-permissions";

import { buildModule, buildRoute } from "./builders";
import {
  invitationCreatedEvent,
  invitationRevokedEvent,
} from "./event-definitions";
import {
  bindAddress,
  digestToken,
  invitationInput,
  issueToken,
  statusOf,
} from "./policy";
import { requireEligibleRole, selectableRoles } from "./roles";

const permission = staffPermissions.admin.invitations.canManage;
const headers = { "Cache-Control": "private, no-store" };
const PAGE = 25;
const listResponse = z.object({
  emailEnabled: z.boolean(),
  items: z.array(
    z.object({
      id: z.number(),
      roleId: z.number().nullable(),
      targeted: z.boolean(),
      uses: z.number(),
      maxUses: z.number(),
      expiresAt: z.string(),
      status: z.enum(["open", "full", "expired", "revoked"]),
    }),
  ),
  roles: z.array(
    z.object({
      id: z.number(),
      names: z.array(z.object({ languageCode: z.string(), name: z.string() })),
    }),
  ),
  next: z.number().nullable(),
});

const list = (roleIds: readonly number[]) =>
  buildRoute({
    adminStaffPermission: permission,
    route: {
      method: "get",
      path: "/links",
      request: {
        query: z.object({
          before: z.coerce.number().int().positive().max(2147483647).optional(),
        }),
      },
      responses: {
        200: {
          content: { "application/json": { schema: listResponse } },
          description: "Newest first, without address or link secrets",
        },
      },
    },
    handler: async c => {
      const { before } = c.req.valid("query");
      const [rows, roles] = await Promise.all([
        c
          .get("db")
          .select({
            id: links.id,
            roleId: links.roleId,
            targeted: sql<boolean>`${links.emailHash} is not null`,
            maxUses: links.maxUses,
            uses: links.uses,
            expiresAt: links.expiresAt,
            revokedAt: links.revokedAt,
          })
          .from(links)
          .where(before ? lt(links.id, before) : undefined)
          .orderBy(desc(links.id))
          .limit(PAGE + 1),
        selectableRoles(c, roleIds),
      ]);
      const now = new Date();
      const items = rows.slice(0, PAGE).map(row => ({
        id: row.id,
        roleId: row.roleId,
        targeted: row.targeted,
        uses: row.uses,
        maxUses: row.maxUses,
        expiresAt: row.expiresAt.toISOString(),
        status: statusOf(row, now),
      }));
      return c.json(
        {
          items,
          roles,
          emailEnabled: Boolean(c.get("core").email?.adapter),
          next: rows.length > PAGE ? (items.at(-1)?.id ?? null) : null,
        },
        200,
        headers,
      );
    },
  });

const revokeLink = async (c: Context, id: number) => {
  const admin = c.get("admin")?.user;
  if (!admin) throw new HTTPException(403);
  const change = await c.get("db").transaction(async tx => {
    const [link] = await tx
      .update(links)
      .set({ revokedAt: new Date() })
      .where(and(eq(links.id, id), isNull(links.revokedAt)))
      .returning({ roleId: links.roleId });
    if (!link) return null;
    await c.get("audit").record(
      {
        area: "admin",
        action: "invitation.revoked",
        target: { id, type: "invitation" },
      },
      { tx },
    );
    return link;
  });
  if (change)
    await c.get("events").emit(invitationRevokedEvent, {
      actorId: admin.id,
      invitationId: id,
      roleId: change.roleId,
    });
};

const create = (roleIds: readonly number[]) =>
  buildRoute({
    adminStaffPermission: permission,
    route: {
      method: "post",
      path: "/links",
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: invitationInput } },
        },
      },
      responses: {
        201: {
          content: {
            "application/json": {
              schema: z.object({
                id: z.number(),
                token: z.string().nullable(),
              }),
            },
          },
          description: "New shared secret or a targeted email",
        },
        403: { description: "Role or email unavailable" },
        503: { description: "Email could not be submitted. Link revoked." },
      },
    },
    handler: async c => {
      const admin = c.get("admin")?.user;
      const { email, days, maxUses, roleId } = c.req.valid("json");
      if (!admin || (email && !c.get("core").email?.adapter))
        throw new HTTPException(403);
      const token = issueToken();
      const expiresAt = new Date(Date.now() + days * 86400000);
      const id = await c.get("db").transaction(async tx => {
        if (roleId !== null) await requireEligibleRole(tx, roleId, roleIds);
        const [created] = await tx
          .insert(links)
          .values({
            roleId,
            maxUses,
            expiresAt,
            tokenHash: digestToken(token),
            emailHash: email ? bindAddress(token, email) : null,
          })
          .returning({ id: links.id });
        if (!created) throw new HTTPException(500);
        await c.get("audit").record(
          {
            area: "admin",
            action: "invitation.created",
            target: { type: "invitation", id: created.id },
            metadata: { roleId, maxUses, days, targeted: Boolean(email) },
          },
          { tx },
        );
        return created.id;
      });
      await c.get("events").emit(invitationCreatedEvent, {
        actorId: admin.id,
        invitationId: id,
        roleId,
      });
      if (email) {
        try {
          const { sendInvitation } = await import("./send");
          await sendInvitation(c, email, token, expiresAt);
        } catch {
          await revokeLink(c, id);
          throw new HTTPException(503);
        }
      }
      return c.json({ id, token: email ? null : token }, 201, headers);
    },
  });

const revoke = buildRoute({
  adminStaffPermission: permission,
  route: {
    method: "delete",
    path: "/links/{id}",
    request: {
      params: z.object({
        id: z.coerce.number().int().positive().max(2147483647),
      }),
    },
    responses: {
      200: {
        description: "No further uses",
        content: {
          "application/json": { schema: z.object({ revoked: z.boolean() }) },
        },
      },
    },
  },
  handler: async c => {
    await revokeLink(c, c.req.valid("param").id);
    return c.json({ revoked: true }, 200, headers);
  },
});

/** The admin module additionally requires an AdminCP session for every request. */
export const adminModule = (ids: readonly number[]) =>
  buildModule({ name: "admin", routes: [list(ids), create(ids), revoke] });
