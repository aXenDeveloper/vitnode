import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/api/builders";
import { loadAccess } from "@/api/lib/access";
import { json, PRIVATE, REFUSALS } from "@/api/lib/errors";
import { loadActivity } from "@/api/lib/inbox-activity";
import { zodIdParam } from "@/api/lib/params";
import { publishConversation } from "@/api/lib/publish";
import { acknowledge } from "@/api/lib/receipts";
import { toSummaries } from "@/api/lib/serialize";
import { requireViewer } from "@/api/lib/viewer";
import { zodConversationSummary } from "@/contract/conversations";
import { NOTIFICATION_MODES, TRANSLATION_MODES } from "@/contract/values";
import { chats_members } from "@/database/conversations";

const zodStateChange = z.strictObject({
  isArchived: z.boolean().optional(),
  isMarkedUnread: z.boolean().optional(),
  isPinned: z.boolean().optional(),
  mutedUntil: z.iso.datetime({ offset: true }).nullable().optional(),
  notificationOverride: z.enum(NOTIFICATION_MODES).nullable().optional(),
  translationOverride: z.enum(TRANSLATION_MODES).nullable().optional(),
});

const dateIf = (
  value: boolean | undefined,
  current: Date | null,
): Date | null | undefined => {
  if (value === undefined) return undefined;

  return value ? (current ?? new Date()) : null;
};

export const conversationStateRoute = buildRoute({
  route: {
    method: "patch",
    path: "/{id}/state",
    description:
      "Pin, archive, mute or mark a conversation unread, for the caller only",
    request: {
      params: zodIdParam,
      body: {
        required: true,
        content: { "application/json": { schema: zodStateChange } },
      },
    },
    responses: {
      ...REFUSALS,
      200: json(zodConversationSummary, "The conversation's inbox row"),
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const db = c.get("db");
    const conversationId = c.req.valid("param").id;
    const change = c.req.valid("json");
    const { conversation, member } = await loadAccess(c, db, {
      conversationId,
      viewer,
    });
    const set = {
      archivedAt: dateIf(change.isArchived, member.archivedAt),
      markedUnread: change.isMarkedUnread,
      mutedUntil: change.mutedUntil
        ? new Date(change.mutedUntil)
        : (change.mutedUntil as null | undefined),
      notificationMode: change.notificationOverride,
      pinnedAt: dateIf(change.isPinned, member.pinnedAt),
      translationMode: change.translationOverride,
    };
    let row = member;
    if (Object.values(set).some(value => value !== undefined)) {
      [row] = await db
        .update(chats_members)
        .set(set)
        .where(eq(chats_members.id, member.id))
        .returning();
      publishConversation(c, [viewer.id], conversationId);
    }
    const { conversations } = await toSummaries(c, db, viewer, [
      { conversation, member: row },
    ]);

    return c.json(conversations[0], 200, PRIVATE);
  },
});

const zodPosition = z.number().int().min(0).max(2_147_483_647);

export const readConversationRoute = buildRoute({
  // Sent just by looking, like marking a notification read.
  allowWhenReadOnly: true,
  route: {
    method: "post",
    path: "/{id}/read",
    description:
      "How far the caller has received and read. Only moves forward, and never past what they can see",
    request: {
      params: zodIdParam,
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              deliveredSequence: zodPosition.optional(),
              readSequence: zodPosition.optional(),
            }),
          },
        },
      },
    },
    responses: {
      ...REFUSALS,
      200: json(
        z.object({
          lastReadSequence: z.number().int(),
          unreadCount: z.number().int(),
        }),
        "The position after it and what is left unread",
      ),
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const db = c.get("db");
    const access = await loadAccess(c, db, {
      conversationId: c.req.valid("param").id,
      viewer,
    });
    const lastReadSequence = await acknowledge(
      c,
      db,
      access,
      c.req.valid("json"),
    );
    const activity = await loadActivity(db, viewer.id, [access.member.id]);

    return c.json(
      {
        lastReadSequence,
        unreadCount: activity.get(access.member.id)?.unread ?? 0,
      },
      200,
      PRIVATE,
    );
  },
});
