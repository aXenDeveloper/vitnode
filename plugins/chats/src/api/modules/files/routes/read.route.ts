import { z } from "@hono/zod-openapi";
import { core_files } from "@vitnode/api/database/files";
import { attachStoredFile } from "@vitnode/api/lib/file-download";
import { and, eq, isNull } from "drizzle-orm";

import { buildRoute } from "@/api/builders";
import { loadAccess, visibleMessages } from "@/api/lib/access";
import { REFUSALS, refuse } from "@/api/lib/errors";
import { requireViewer } from "@/api/lib/viewer";
import { chats_files, chats_messages } from "@/database/messages";

export const readFileRoute = buildRoute({
  route: {
    method: "get",
    path: "/{id}",
    description:
      "One attachment's bytes, for a member who can read the message it is in",
    request: {
      params: z.object({ id: z.coerce.number().int().positive() }),
      query: z.object({ download: z.literal("1").optional() }),
    },
    responses: {
      ...REFUSALS,
      200: {
        content: {
          "application/octet-stream": {
            schema: z.string().openapi({ format: "binary", type: "string" }),
          },
        },
        description: "The file",
      },
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const db = c.get("db");
    const [found] = await db
      .select({
        conversationId: chats_files.conversationId,
        kind: chats_files.kind,
        messageId: chats_files.messageId,
        mimeType: chats_files.mimeType,
        name: chats_files.name,
        storageKey: core_files.key,
        uploaderId: chats_files.uploaderId,
        visibility: core_files.visibility,
      })
      .from(chats_files)
      .innerJoin(core_files, eq(core_files.id, chats_files.fileId))
      .where(eq(chats_files.id, c.req.valid("param").id))
      .limit(1);
    if (!found) return refuse("not_found");

    await loadAccess(c, db, { conversationId: found.conversationId, viewer });
    if (found.messageId === null) {
      if (found.uploaderId !== viewer.id) return refuse("not_found");
    } else {
      const [message] = await db
        .select({ id: chats_messages.id })
        .from(chats_messages)
        .where(
          and(
            eq(chats_messages.id, found.messageId),
            isNull(chats_messages.deletedAt),
            visibleMessages(db, viewer.id),
          ),
        )
        .limit(1);
      if (!message) return refuse("not_found");
    }

    const isInline =
      found.kind === "image" && c.req.valid("query").download !== "1";

    return (
      (await attachStoredFile(
        c,
        {
          key: found.storageKey,
          mimeType: found.mimeType,
          name: found.name,
          visibility: found.visibility,
        },
        { inline: isInline },
      )) ?? refuse("not_found")
    );
  },
});
