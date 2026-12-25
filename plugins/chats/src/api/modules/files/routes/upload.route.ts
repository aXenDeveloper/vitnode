import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/api/builders";
import { assertCanWrite, loadAccess } from "@/api/lib/access";
import { json, PRIVATE, REFUSALS, zodChatsError } from "@/api/lib/errors";
import { storeChatFile, toChatFile } from "@/api/lib/files";
import { requireViewer } from "@/api/lib/viewer";
import { zodChatFile } from "@/contract/messages";

export const uploadFileRoute = buildRoute({
  route: {
    method: "post",
    path: "/{conversationId}",
    description:
      "Upload one private file to attach to a message in this conversation",
    request: {
      params: z.object({ conversationId: z.coerce.number().int().positive() }),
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
      201: json(
        zodChatFile,
        "Stored; only the uploader can open it until it is sent",
      ),
      413: json(zodChatsError, "Too large for the member's role"),
      415: json(zodChatsError, "Not a type the site accepts"),
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const access = await loadAccess(c, c.get("db"), {
      conversationId: c.req.valid("param").conversationId,
      viewer,
    });
    await assertCanWrite(c, c.get("db"), access);
    const row = await storeChatFile(c, access, c.req.valid("form").file);

    return c.json(toChatFile(row), 201, PRIVATE);
  },
});
