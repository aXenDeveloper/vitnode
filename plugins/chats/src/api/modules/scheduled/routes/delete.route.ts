import { and, eq, ne } from "drizzle-orm";

import { buildRoute } from "@/api/builders";
import { REFUSALS, refuse } from "@/api/lib/errors";
import { holdScheduledFiles } from "@/api/lib/files";
import { queueFileDrop } from "@/api/lib/files-cleanup";
import { zodIdParam } from "@/api/lib/params";
import { publishConversation } from "@/api/lib/publish";
import { requireViewer } from "@/api/lib/viewer";
import { chats_files, chats_scheduled } from "@/database/messages";

export const deleteScheduledRoute = buildRoute({
  route: {
    method: "delete",
    path: "/{id}",
    description:
      "Cancel a scheduled message, or clear one that was not sent. `conflict` when it already went out",
    request: { params: zodIdParam },
    responses: { ...REFUSALS, 204: { description: "Gone" } },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const { id } = c.req.valid("param");
    const own = and(
      eq(chats_scheduled.id, id),
      eq(chats_scheduled.senderId, viewer.id),
    );
    const conversationId = await c.get("db").transaction(async tx => {
      await holdScheduledFiles(
        tx,
        and(
          eq(chats_files.scheduledId, id),
          eq(chats_files.uploaderId, viewer.id),
        ),
      );
      const [held] = await tx
        .select({ status: chats_scheduled.status })
        .from(chats_scheduled)
        .where(own)
        .for("update");
      if (!held) return refuse("not_found");
      if (held.status === "sent") return refuse("conflict");
      const files = await tx
        .delete(chats_files)
        .where(eq(chats_files.scheduledId, id))
        .returning({ fileId: chats_files.fileId });
      const [row] = await tx
        .delete(chats_scheduled)
        .where(and(own, ne(chats_scheduled.status, "sent")))
        .returning({ conversationId: chats_scheduled.conversationId });
      await queueFileDrop(
        c,
        tx,
        files.map(file => file.fileId),
      );

      return row.conversationId;
    });
    publishConversation(c, [viewer.id], conversationId);

    return c.body(null, 204);
  },
});
