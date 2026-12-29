import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { core_users } from "@vitnode/api/database/users";
import { bindApiPlugin } from "@vitnode/api/lib/bind-api-plugin";
import { checkStaffPermission } from "@vitnode/api/lib/check-staff-permission";
import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";
import { and, desc, eq, lt } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { changeTicket, createTicket, inbox, thread } from "../contract";
import { messages, tickets } from "../database/tickets";
import { manifest } from "../manifest.gen";
import { allowedDepartments, canChange, firstResponseDue } from "../policy";
import { roleSettings } from "../role-settings";

const { buildRoute, buildModule } = bindApiPlugin(manifest);
const json = <T extends z.ZodType>(schema: T) => ({
  content: { "application/json": { schema } },
  description: "Support",
});
const saved = json(z.object({ id: z.number() }));

async function actor(c: Context) {
  c.header("Cache-Control", "private, no-store");
  const user = c.get("user");
  if (!user) throw new HTTPException(401);
  const staff = await checkStaffPermission(c, {
    type: "moderator",
    plugin: manifest.id,
    module: "tickets",
    permission: "can_handle",
  });

  return { id: user.id, staff };
}

async function departments(c: Context, id: number) {
  const [member] = await c
    .get("db")
    .select({ verified: core_users.emailVerified })
    .from(core_users)
    .where(eq(core_users.id, id))
    .limit(1);
  if (!member) throw new HTTPException(401);
  const create = await getRoleSetting(c, roleSettings.tickets.create);
  const billing = await getRoleSetting(c, roleSettings.tickets.billing);

  return allowedDepartments(member.verified, create, billing);
}

const list = buildRoute({
  route: {
    method: "get",
    path: "/",
    description: "List your own tickets or open the staff queue.",
    request: {
      query: z.object({
        staff: z.literal("true").optional(),
        before: z
          .string()
          .regex(/^[1-9][0-9]{0,8}$/)
          .optional(),
      }),
    },
    responses: { 200: json(inbox) },
  },
  handler: async c => {
    const member = await actor(c);
    const { staff, before } = c.req.valid("query");
    if (staff && !member.staff) throw new HTTPException(403);
    const rows = await c
      .get("db")
      .select()
      .from(tickets)
      .where(
        and(
          staff ? undefined : eq(tickets.ownerId, member.id),
          before ? lt(tickets.id, Number(before)) : undefined,
        ),
      )
      .orderBy(desc(tickets.id))
      .limit(50);

    return c.json({
      staff: member.staff,
      departments: await departments(c, member.id),
      tickets: rows.map(row => ({
        id: row.id,
        ...(staff ? { version: row.version } : {}),
        status: row.status,
        subject: row.subject,
        department: row.department,
        priority: row.priority,
        assigned: row.assigneeId !== null,
        mine: member.id === row.assigneeId,
        updatedAt: row.updatedAt.toISOString(),
        overdue:
          !row.firstReplyAt &&
          row.status !== "closed" &&
          firstResponseDue(row.createdAt, row.priority) < Date.now(),
      })),
    });
  },
});

const show = buildRoute({
  route: {
    method: "get",
    path: "/thread",
    description:
      "Read a support conversation. Only the staff view can include notes.",
    request: {
      query: z.object({
        id: z.string().regex(/^[1-9][0-9]{0,8}$/),
        staff: z.literal("true").optional(),
      }),
    },
    responses: { 200: json(thread) },
  },
  handler: async c => {
    const member = await actor(c);
    const { id, staff } = c.req.valid("query");
    if (staff && !member.staff) throw new HTTPException(403);
    const db = c.get("db");
    const [row] = await db
      .select()
      .from(tickets)
      .where(
        and(
          eq(tickets.id, Number(id)),
          staff ? undefined : eq(tickets.ownerId, member.id),
        ),
      )
      .limit(1);
    if (!row) throw new HTTPException(404);
    const replies = await db
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.ticketId, row.id),
          staff ? undefined : eq(messages.internal, false),
        ),
      )
      .orderBy(desc(messages.id))
      .limit(200);

    return c.json({
      id: row.id,
      version: row.version,
      messages: replies
        .reverse()
        .map(
          ({ id: messageId, body, internal, staff: byStaff, createdAt }) => ({
            id: messageId,
            body,
            internal,
            staff: byStaff,
            createdAt: createdAt.toISOString(),
          }),
        ),
    });
  },
});

const create = buildRoute({
  rateLimit: "contentWrite",
  route: {
    method: "post",
    path: "/",
    description: "Open a support ticket in an allowed department.",
    request: { body: { ...json(createTicket), required: true } },
    responses: { 200: saved },
  },
  handler: async c => {
    const member = await actor(c);
    const input = c.req.valid("json");
    if (!(await departments(c, member.id)).includes(input.department))
      throw new HTTPException(403);
    const id = await c.get("db").transaction(async tx => {
      const [row] = await tx
        .insert(tickets)
        .values({
          ownerId: member.id,
          subject: input.subject,
          department: input.department,
        })
        .returning({ id: tickets.id });
      if (!row) throw new HTTPException(500);
      await tx
        .insert(messages)
        .values({ ticketId: row.id, authorId: member.id, body: input.body });

      return row.id;
    });

    return c.json({ id });
  },
});

const update = buildRoute({
  rateLimit: "contentWrite",
  route: {
    method: "post",
    path: "/change",
    description:
      "Reply, add a staff note, claim, prioritize, close or reopen a ticket.",
    request: {
      body: {
        ...json(changeTicket.extend({ staff: z.boolean() })),
        required: true,
      },
    },
    responses: { 200: saved },
  },
  handler: async c => {
    const member = await actor(c);
    const { id, version, action, staff } = c.req.valid("json");
    if (staff && !member.staff) throw new HTTPException(403);
    await c.get("db").transaction(async tx => {
      const [row] = await tx
        .select()
        .from(tickets)
        .where(
          and(
            eq(tickets.id, id),
            staff ? undefined : eq(tickets.ownerId, member.id),
          ),
        )
        .limit(1)
        .for("update");
      if (!row) throw new HTTPException(404);
      if (row.version !== version) throw new HTTPException(409);
      if (!canChange(staff, row.status === "closed", action.type))
        throw new HTTPException(403);
      const now = new Date();
      const patch: Partial<typeof tickets.$inferInsert> = {
        version: version + 1,
        updatedAt: now,
      };
      if (action.type === "reply" || action.type === "note") {
        await tx.insert(messages).values({
          ticketId: id,
          authorId: member.id,
          staff,
          internal: action.type === "note",
          body: action.body,
        });
        if (action.type === "reply") {
          patch.status = staff ? "customer" : "staff";
          if (staff && !row.firstReplyAt) patch.firstReplyAt = now;
        }
      }
      if (action.type === "claim") {
        if (row.assigneeId !== null && row.assigneeId !== member.id)
          throw new HTTPException(409);
        patch.assigneeId = row.assigneeId === member.id ? null : member.id;
      }
      if (action.type === "priority") patch.priority = action.value;
      if (action.type === "close") patch.status = "closed";
      if (action.type === "reopen") patch.status = "staff";
      await tx.update(tickets).set(patch).where(eq(tickets.id, id));
    });

    return c.json({ id });
  },
});

export const ticketsModule = buildModule({
  name: "tickets",
  routes: [list, show, create, update],
});
