import { z } from "@hono/zod-openapi";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import { buildRoute } from "@/api/builders";
import { json, PRIVATE, REFUSALS } from "@/api/lib/errors";
import { toScheduled } from "@/api/lib/scheduled";
import { requireViewer } from "@/api/lib/viewer";
import { zodScheduledMessage } from "@/contract/messages";
import { chats_conversations, chats_members } from "@/database/conversations";
import { chats_scheduled } from "@/database/messages";

export const listScheduledRoute = buildRoute({
  route: {
    method: "get",
    path: "/",
    description:
      "The caller's scheduled messages: waiting ones, and ones that could not be sent",
    request: {
      query: z.object({
        conversationId: z.coerce.number().int().positive().optional(),
      }),
    },
    responses: {
      ...REFUSALS,
      200: json(
        z.object({ scheduled: z.array(zodScheduledMessage) }),
        "Soonest first",
      ),
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const db = c.get("db");
    const { conversationId } = c.req.valid("query");
    const rows = await db
      .select({ scheduled: chats_scheduled })
      .from(chats_scheduled)
      .innerJoin(
        chats_conversations,
        and(
          eq(chats_conversations.id, chats_scheduled.conversationId),
          isNull(chats_conversations.deletedAt),
        ),
      )
      .innerJoin(
        chats_members,
        and(
          eq(chats_members.conversationId, chats_scheduled.conversationId),
          eq(chats_members.userId, viewer.id),
          eq(chats_members.state, "active"),
        ),
      )
      .where(
        and(
          eq(chats_scheduled.senderId, viewer.id),
          inArray(chats_scheduled.status, ["pending", "failed", "cancelled"]),
          conversationId === undefined
            ? undefined
            : eq(chats_scheduled.conversationId, conversationId),
        ),
      )
      .orderBy(asc(chats_scheduled.sendAt), asc(chats_scheduled.id))
      .limit(100);

    return c.json(
      {
        scheduled: await toScheduled(
          db,
          rows.map(row => row.scheduled),
        ),
      },
      200,
      PRIVATE,
    );
  },
});
