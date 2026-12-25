import type { ModerationReportTargetDefinition } from "@vitnode/api/lib/moderation/targets";
import type { Context } from "hono";

import { core_moderation_reports } from "@vitnode/api/database/moderation";
import { core_users } from "@vitnode/api/database/users";
import { defineReportTarget } from "@vitnode/api/lib/moderation/targets";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { ConversationKind } from "@/contract/values";

import { chatsMessageDeletedEvent } from "@/api/event-definitions";
import { chats_conversations } from "@/database/conversations";
import { chats_files, chats_messages } from "@/database/messages";
import { manifest } from "@/manifest.gen";

import type { Db } from "./viewer";

import { loadAccess, visibleMessages } from "./access";
import { cancelAiRuns } from "./ai/invalidate";
import { deliverChange } from "./deliver";
import { eraseMessages } from "./erase-messages";

const parseId = (value: string): null | string =>
  /^[1-9]\d{0,9}$/.test(value) && Number(value) <= 2_147_483_647 ? value : null;

/** A member's message that still says something, in one of `kinds`. */
const findMessage = async (
  db: Db,
  targetId: string,
  kinds: readonly ConversationKind[],
) => {
  const [row] = await db
    .select({
      body: chats_messages.body,
      conversationId: chats_messages.conversationId,
      createdAt: chats_messages.createdAt,
      editedAt: chats_messages.editedAt,
      id: chats_messages.id,
      senderId: chats_messages.senderId,
      senderName: core_users.name,
      version: chats_messages.version,
    })
    .from(chats_messages)
    .innerJoin(
      chats_conversations,
      eq(chats_conversations.id, chats_messages.conversationId),
    )
    .innerJoin(core_users, eq(core_users.id, chats_messages.senderId))
    .where(
      and(
        eq(chats_messages.id, Number(targetId)),
        inArray(chats_conversations.kind, [...kinds]),
        isNull(chats_messages.deletedAt),
        isNull(chats_messages.system),
        isNull(chats_conversations.deletedAt),
      ),
    )
    .limit(1);

  return row ?? null;
};

/** Whether the reporter can read the message right now, in the conversation and for them. */
const canReporterRead = async (
  c: Context,
  message: { conversationId: number; id: number; senderId: null | number },
): Promise<boolean> => {
  const user = c.get("user");
  if (!user || user.id === message.senderId) return false;
  const viewer = { id: user.id, roleId: user.roleId };
  const db = c.get("db");
  try {
    await loadAccess(c, db, {
      conversationId: message.conversationId,
      viewer,
    });
  } catch (error) {
    if (error instanceof HTTPException && error.status === 404) return false;
    throw error;
  }
  const [visible] = await db
    .select({ id: chats_messages.id })
    .from(chats_messages)
    .where(
      and(eq(chats_messages.id, message.id), visibleMessages(db, viewer.id)),
    )
    .limit(1);

  return visible !== undefined;
};

const isReported = async (
  db: Db,
  type: string,
  targetId: string,
): Promise<boolean> => {
  const [report] = await db
    .select({ id: core_moderation_reports.id })
    .from(core_moderation_reports)
    .where(
      and(
        eq(core_moderation_reports.pluginId, manifest.id),
        eq(core_moderation_reports.targetType, type),
        eq(core_moderation_reports.targetId, targetId),
      ),
    )
    .limit(1);

  return report !== undefined;
};

const targetFor = (
  type: string,
  kinds: readonly ConversationKind[],
): Pick<
  ModerationReportTargetDefinition,
  "capture" | "current" | "parseId" | "resolveAuthors"
> => ({
  capture: async (c, { locale, targetId }) => {
    const db = c.get("db");
    const message = await findMessage(db, targetId, kinds);
    if (!message || message.senderId === null) return null;
    if (!(await canReporterRead(c, message))) return null;
    const files = await db
      .select({
        id: chats_files.id,
        mimeType: chats_files.mimeType,
        name: chats_files.name,
        size: chats_files.size,
      })
      .from(chats_files)
      .where(eq(chats_files.messageId, message.id))
      .orderBy(asc(chats_files.position));

    return {
      authors: [{ id: message.senderId, name: message.senderName }],
      fields: [
        { kind: "richText", label: null, name: "message", value: message.body },
        ...(files.length > 0
          ? [
              {
                kind: "file" as const,
                label: null,
                name: "files",
                // Names only. A report never opens the files themselves.
                value: files.map(file => ({ ...file, url: null })),
              },
            ]
          : []),
      ],
      locale: { fallback: false, requested: locale, served: null },
      scope: null,
      source: {
        publishedAt: message.createdAt.toISOString(),
        updatedAt: message.editedAt?.toISOString() ?? null,
        version: message.version,
      },
      title: null,
      url: null,
    };
  },
  current: async (c, { targetId }) =>
    (await findMessage(c.get("db"), targetId, kinds))
      ? { hidden: false, url: null }
      : null,
  parseId,
  resolveAuthors: async (c, { targetId }) => {
    const db = c.get("db");
    // Staff may only ask who wrote a private message that somebody reported.
    if (!kinds.includes("global") && !(await isReported(db, type, targetId))) {
      return null;
    }
    const message = await findMessage(db, targetId, kinds);

    return message?.senderId
      ? { authorIds: [message.senderId], title: null }
      : null;
  },
});

/**
 * A message in a direct or group chat. Only someone who can read it can report
 * it, and the report holds that one message as it was: its text and the names
 * of its files. Nothing around it is copied, no link is given and no staff
 * permission opens the conversation, so there is no action to remove it
 * either; staff act on the account instead. Server-only.
 */
export const chatsMessageReportTarget = defineReportTarget({
  ...targetFor("chats.message", ["direct", "group"]),
  label: `${manifest.id}.report_target.private`,
  permissionModule: "messages",
  type: "chats.message",
});

/**
 * A message in the site's global chat. Moderators who may remove messages there
 * can do it from the report; removing is final, so there is no way back from
 * it. Server-only.
 */
export const chatsGlobalMessageReportTarget = defineReportTarget({
  ...targetFor("chats.global_message", ["global"]),
  actions: {
    hide: {
      available: () => true,
      permission: "can_remove",
      run: async (c, { actorUserId, targetId, tx }) => {
        const message = await findMessage(tx, targetId, ["global"]);
        if (!message) return null;
        const { conversationId, id } = message;
        const ids = await eraseMessages(c, tx, {
          actorId: actorUserId,
          conversationId,
          messageIds: [id],
        });
        if (ids.length > 0) {
          await c.get("audit").record(
            {
              action: "message.removed",
              area: "moderator",
              pluginId: manifest.id,
              target: { id, type: "message" },
            },
            { tx },
          );
        }

        return {
          changed: ids.length > 0,
          effects: async () => {
            if (ids.length === 0) return;
            cancelAiRuns(conversationId, ids);
            await deliverChange(c, {
              actorId: actorUserId,
              conversationId,
              isNew: false,
            });
            await c.get("events").emit(chatsMessageDeletedEvent, {
              actorId: actorUserId,
              conversationId,
              messageId: id,
            });
          },
        };
      },
    },
  },
  label: `${manifest.id}.report_target.global`,
  permissionModule: "global",
  type: "chats.global_message",
});
