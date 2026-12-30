import { z } from "@hono/zod-openapi";
import { and, eq, isNull } from "drizzle-orm";

import { buildRoute } from "@/api/builders";
import { REFUSALS, refuse } from "@/api/lib/errors";
import { dropUnusedFiles } from "@/api/lib/files-cleanup";
import { requireViewer } from "@/api/lib/viewer";
import { chats_files } from "@/database/messages";

export const deleteFileRoute = buildRoute({
  route: {
    method: "delete",
    path: "/{id}",
    description: "Throw away an uploaded file that was not sent yet",
    request: {
      params: z.object({ id: z.coerce.number().int().positive() }),
    },
    responses: { ...REFUSALS, 204: { description: "Gone" } },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const [row] = await c
      .get("db")
      .delete(chats_files)
      .where(
        and(
          eq(chats_files.id, c.req.valid("param").id),
          eq(chats_files.uploaderId, viewer.id),
          isNull(chats_files.messageId),
          isNull(chats_files.scheduledId),
        ),
      )
      .returning({ fileId: chats_files.fileId });
    if (!row) return refuse("not_found");
    if (row.fileId !== null) await dropUnusedFiles(c, [row.fileId]);

    return c.body(null, 204);
  },
});
