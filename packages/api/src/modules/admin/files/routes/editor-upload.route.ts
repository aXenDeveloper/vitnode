import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { ALL_EDITOR_UPLOAD_KINDS } from "@/lib/editor-upload-policy";
import {
  editorUploadRequest,
  editorUploadResponses,
  storeEditorUpload,
} from "@/lib/editor-uploads";

export const uploadEditorFileAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.files.canUpload,
  route: {
    method: "post",
    description:
      "Upload an image, video (MP4, WebM) or attachment (PDF, Word, PowerPoint, ZIP) dropped, pasted or picked in an AdminCP editor. Stored in core_files and owned by the signed-in admin.",
    path: "/editor",
    request: editorUploadRequest,
    responses: editorUploadResponses,
  },
  handler: async c => {
    const admin = c.get("admin");
    if (!admin) throw new HTTPException(403);

    const { contentType, file } = c.req.valid("form");
    const outcome = await storeEditorUpload(c, {
      contentType,
      session: "admin",
      file,
      kinds: ALL_EDITOR_UPLOAD_KINDS,
      userId: admin.user.id,
    });
    if (outcome.status !== 200) {
      return c.json({ error: outcome.error }, outcome.status);
    }

    return c.json(outcome.result, 200);
  },
});
