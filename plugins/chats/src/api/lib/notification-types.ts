import { buildNotificationType } from "@vitnode/api/lib/notifications/registry";
import { and, eq, gt, inArray, isNull } from "drizzle-orm";
import { z } from "zod";

import { chats_conversations, chats_invites } from "@/database/conversations";

/**
 * Tells a member they were invited to a group. Stores ids only: the inbox
 * reads the group's name again, and the item disappears once the invitation is
 * answered, withdrawn or expired. Server-only.
 */
export const chatsInvitationNotification = buildNotificationType({
  id: "chats.group_invitation",
  version: 1,
  schema: z.object({ inviteId: z.number().int().positive() }),
  category: "chats",
  icon: "users-three",
  label: "@vitnode/chats.notifications.group_invitation.label",
  description: "@vitnode/chats.notifications.group_invitation.description",
  defaults: { email: "none", inApp: true },
  subjectType: "chats.invite",
  requiresActor: true,
  access: async ({ c, data, userIds }) => {
    if (userIds.length === 0) return [];
    const rows = await c
      .get("db")
      .select({ userId: chats_invites.inviteeId })
      .from(chats_invites)
      .innerJoin(
        chats_conversations,
        eq(chats_conversations.id, chats_invites.conversationId),
      )
      .where(
        and(
          eq(chats_invites.id, data.inviteId),
          eq(chats_invites.status, "pending"),
          gt(chats_invites.expiresAt, new Date()),
          inArray(chats_invites.inviteeId, userIds),
          isNull(chats_conversations.deletedAt),
        ),
      );

    return rows.map(row => row.userId);
  },
  present: ({ actors, t }) => ({
    target: "/chats/requests",
    title: t("@vitnode/chats.notifications.group_invitation.title", {
      actor: actors[0]?.name ?? t("@vitnode/chats.notifications.someone"),
    }),
  }),
});

/**
 * Tells a member someone wants to write to them. Never what they wrote; the
 * item disappears once the request is answered or expired. Server-only.
 */
export const chatsRequestNotification = buildNotificationType({
  id: "chats.message_request",
  version: 1,
  schema: z.object({ conversationId: z.number().int().positive() }),
  category: "chats",
  icon: "chat-circle-dots",
  label: "@vitnode/chats.notifications.message_request.label",
  description: "@vitnode/chats.notifications.message_request.description",
  defaults: { email: "none", inApp: true },
  subjectType: "chats.conversation",
  requiresActor: true,
  access: async ({ c, data, userIds }) => {
    const [row] = await c
      .get("db")
      .select({
        high: chats_conversations.directHighId,
        initiatorId: chats_conversations.initiatorId,
        low: chats_conversations.directLowId,
      })
      .from(chats_conversations)
      .where(
        and(
          eq(chats_conversations.id, data.conversationId),
          eq(chats_conversations.kind, "direct"),
          eq(chats_conversations.status, "request"),
          gt(chats_conversations.requestExpiresAt, new Date()),
          isNull(chats_conversations.closedById),
        ),
      )
      .limit(1);
    if (!row) return [];

    return userIds.filter(
      id => id !== row.initiatorId && (id === row.low || id === row.high),
    );
  },
  present: ({ actors, t }) => ({
    target: "/chats/requests",
    title: t("@vitnode/chats.notifications.message_request.title", {
      actor: actors[0]?.name ?? t("@vitnode/chats.notifications.someone"),
    }),
  }),
});
