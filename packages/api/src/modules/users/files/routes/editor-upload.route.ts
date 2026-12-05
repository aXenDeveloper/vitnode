import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { resolveEditorUploadKinds } from "@/lib/editor-upload-policy";
import {
  editorUploadRequest,
  editorUploadResponses,
  storeEditorUpload,
} from "@/lib/editor-uploads";

export const uploadEditorFileRoute = buildRoute({
  route: {
    method: "post",
    description:
      "Upload an image, video or attachment dropped, pasted or picked in an editor. Which kinds the user may upload comes from their roles. Stored in core_files and owned by the signed-in user.",
    path: "/editor",
    request: editorUploadRequest,
    responses: {
      ...editorUploadResponses,
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) {
      throw new HTTPException(401, { message: "Unauthorized" });
    }

    const { contentType, file } = c.req.valid("form");
    const outcome = await storeEditorUpload(c, {
      contentType,
      session: "member",
      file,
      kinds: await resolveEditorUploadKinds(c),
      userId: user.id,
    });
    if (outcome.status !== 200) {
      return c.json({ error: outcome.error }, outcome.status);
    }

    return c.json(outcome.result, 200);
  },
});
