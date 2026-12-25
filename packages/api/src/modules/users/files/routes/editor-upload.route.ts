import { buildRoute } from "@/builders";
import { resolveEditorUploadPolicy } from "@/lib/editor-upload-policy";
import {
  editorUploadRequest,
  editorUploadResponses,
  storeEditorUpload,
} from "@/lib/editor-uploads";
import { requireSignedInUser } from "@/modules/users/passkeys/lib/failure";

export const uploadEditorFileRoute = buildRoute({
  route: {
    method: "post",
    description:
      "Upload an image, video or attachment dropped, pasted or picked in an editor. Whether and which kinds the user may upload, and how much one post and all their files may take, comes from their roles. Stored in core_files and owned by the signed-in user.",
    path: "/editor",
    request: editorUploadRequest,
    responses: {
      ...editorUploadResponses,
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));

    const { contentType, file } = c.req.valid("form");
    const outcome = await storeEditorUpload(c, {
      contentType,
      session: "member",
      file,
      kinds: (await resolveEditorUploadPolicy(c)).kinds,
      userId: user.id,
    });
    if (outcome.status !== 200) {
      return c.json(
        { code: outcome.code, error: outcome.error, limit: outcome.limit },
        outcome.status,
      );
    }

    return c.json(outcome.result, 200);
  },
});
