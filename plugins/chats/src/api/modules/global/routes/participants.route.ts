import { z } from "@hono/zod-openapi";
import { UserPresenceModel } from "@vitnode/api/models/user-presence";
import { and, desc, eq, gt, isNotNull, isNull, max } from "drizzle-orm";

import { buildRoute } from "@/api/builders";
import {
  ensureGlobalConversation,
  loadAccess,
  visibleMessages,
} from "@/api/lib/access";
import { json, PRIVATE, REFUSALS } from "@/api/lib/errors";
import { loadPeople } from "@/api/lib/people";
import { requireViewer } from "@/api/lib/viewer";
import { zodPeople } from "@/contract/messages";
import { chats_messages } from "@/database/messages";

const RECENT_DAYS = 7;
const MAX_PARTICIPANTS = 50;

export const globalParticipantsRoute = buildRoute({
  route: {
    method: "get",
    path: "/participants",
    description:
      "Who wrote in the global chat lately. Says who is online only where they let others see it, and never who reads",
    responses: {
      ...REFUSALS,
      200: json(
        z.object({
          onlineIds: z.array(z.number().int()),
          people: zodPeople,
          total: z.number().int(),
        }),
        "Latest posters first",
      ),
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const db = c.get("db");
    const { id } = await ensureGlobalConversation(db);
    await loadAccess(c, db, { conversationId: id, viewer });
    const rows = await db
      .select({ userId: chats_messages.senderId })
      .from(chats_messages)
      .where(
        and(
          eq(chats_messages.conversationId, id),
          isNotNull(chats_messages.senderId),
          isNull(chats_messages.deletedAt),
          gt(
            chats_messages.createdAt,
            new Date(Date.now() - RECENT_DAYS * 24 * 60 * 60 * 1000),
          ),
          visibleMessages(db, viewer.id),
        ),
      )
      .groupBy(chats_messages.senderId)
      .orderBy(desc(max(chats_messages.sequence)))
      .limit(MAX_PARTICIPANTS);
    const userIds = rows.flatMap(row => row.userId ?? []);
    const [people, presence] = await Promise.all([
      loadPeople(c, userIds),
      new UserPresenceModel(c).getMany({ userIds }),
    ]);

    return c.json(
      {
        // Even staff who may see hidden members do not get them listed here.
        onlineIds: userIds.filter(userId => {
          const state = presence.get(userId);

          return state?.status === "online" && !state.isHidden;
        }),
        people,
        total: userIds.length,
      },
      200,
      PRIVATE,
    );
  },
});
