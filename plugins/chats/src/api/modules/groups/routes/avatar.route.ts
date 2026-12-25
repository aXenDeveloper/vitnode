import { z } from "@hono/zod-openapi";
import { core_files } from "@vitnode/api/database/files";
import { attachStoredFile } from "@vitnode/api/lib/file-download";
import { and, eq, exists, gt, isNull, or } from "drizzle-orm";

import type { Actor } from "@/api/lib/viewer";

import { buildRoute } from "@/api/builders";
import {
  json,
  PRIVATE,
  REFUSALS,
  refuse,
  zodChatsError,
} from "@/api/lib/errors";
import { storeGroupAvatar } from "@/api/lib/files";
import { dropUnusedFiles, queueFileDrop } from "@/api/lib/files-cleanup";
import {
  announceGroup,
  assertGroupRole,
  assertMayAct,
  loadGroup,
  touchGroup,
} from "@/api/lib/groups";
import { zodIdParam } from "@/api/lib/params";
import { readConversation } from "@/api/lib/serialize";
import { requireViewer } from "@/api/lib/viewer";
import { zodConversation } from "@/contract/conversations";
import {
  chats_conversations,
  chats_invites,
  chats_members,
} from "@/database/conversations";

type RouteContext = Parameters<typeof loadGroup>[0];

const assertManager = async (
  c: RouteContext,
  viewer: Actor,
  conversationId: number,
) => {
  const access = await loadGroup(c, c.get("db"), { conversationId, viewer });
  assertGroupRole(access, ["owner", "admin"]);
};

const setAvatar = async (
  c: RouteContext,
  {
    conversationId,
    fileId,
    viewer,
  }: { conversationId: number; fileId: null | number; viewer: Actor },
) => {
  const row = await c.get("db").transaction(async tx => {
    await assertMayAct(tx, viewer);
    const access = await loadGroup(c, tx, {
      conversationId,
      lock: true,
      viewer,
    });
    assertGroupRole(access, ["owner", "admin"]);
    const previous = access.conversation.avatarFileId;
    if (previous === fileId) return null;
    const message = await touchGroup(
      tx,
      conversationId,
      { avatarFileId: fileId },
      {
        actorId: viewer.id,
        targetId: null,
        type: "group_updated",
        value: null,
      },
    );
    await queueFileDrop(c, tx, [previous]);

    return message;
  });
  if (row) await announceGroup(c, { conversationId, row });
};

export const putAvatarRoute = buildRoute({
  route: {
    method: "put",
    path: "/{id}/avatar",
    description: "Set a group's picture, as its owner or an admin",
    request: {
      params: zodIdParam,
      body: {
        required: true,
        content: {
          "multipart/form-data": {
            schema: z.object({
              file: z
                .instanceof(File)
                .openapi({ format: "binary", type: "string" }),
            }),
          },
        },
      },
    },
    responses: {
      ...REFUSALS,
      200: json(zodConversation, "The group now"),
      413: json(zodChatsError, "Over the size limit"),
      415: json(zodChatsError, "Not an image"),
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const conversationId = c.req.valid("param").id;
    await assertManager(c, viewer, conversationId);
    const fileId = await storeGroupAvatar(c, viewer, c.req.valid("form").file);
    try {
      await setAvatar(c, { conversationId, fileId, viewer });
    } catch (error) {
      await dropUnusedFiles(c, [fileId]);
      throw error;
    }

    return c.json(
      await readConversation(c, viewer, conversationId),
      200,
      PRIVATE,
    );
  },
});

export const deleteAvatarRoute = buildRoute({
  route: {
    method: "delete",
    path: "/{id}/avatar",
    description: "Remove a group's picture, as its owner or an admin",
    request: { params: zodIdParam },
    responses: { ...REFUSALS, 200: json(zodConversation, "The group now") },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const conversationId = c.req.valid("param").id;
    await setAvatar(c, { conversationId, fileId: null, viewer });

    return c.json(
      await readConversation(c, viewer, conversationId),
      200,
      PRIVATE,
    );
  },
});

export const readAvatarRoute = buildRoute({
  route: {
    method: "get",
    path: "/{id}/avatar",
    description:
      "A group's picture, for its members and whoever has an open invitation",
    request: { params: zodIdParam },
    responses: {
      ...REFUSALS,
      200: {
        content: {
          "application/octet-stream": {
            schema: z.string().openapi({ format: "binary", type: "string" }),
          },
        },
        description: "The picture",
      },
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const db = c.get("db");
    const [file] = await db
      .select({
        key: core_files.key,
        mimeType: core_files.mimeType,
        name: core_files.name,
        visibility: core_files.visibility,
      })
      .from(chats_conversations)
      .innerJoin(
        core_files,
        eq(core_files.id, chats_conversations.avatarFileId),
      )
      .where(
        and(
          eq(chats_conversations.id, c.req.valid("param").id),
          eq(chats_conversations.kind, "group"),
          isNull(chats_conversations.deletedAt),
          or(
            exists(
              db
                .select({ id: chats_members.id })
                .from(chats_members)
                .where(
                  and(
                    eq(chats_members.conversationId, chats_conversations.id),
                    eq(chats_members.userId, viewer.id),
                    eq(chats_members.state, "active"),
                  ),
                ),
            ),
            exists(
              db
                .select({ id: chats_invites.id })
                .from(chats_invites)
                .where(
                  and(
                    eq(chats_invites.conversationId, chats_conversations.id),
                    eq(chats_invites.inviteeId, viewer.id),
                    eq(chats_invites.status, "pending"),
                    gt(chats_invites.expiresAt, new Date()),
                  ),
                ),
            ),
          ),
        ),
      )
      .limit(1);
    if (!file) return refuse("not_found");

    return (
      (await attachStoredFile(c, file, { inline: true })) ?? refuse("not_found")
    );
  },
});
