import { and, eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_files } from "@/database/files";
import { downloadFileContract } from "@/lib/api/file-contracts";
import { notConfidentialFile } from "@/lib/confidential-files";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { attachStoredFile } from "@/lib/file-download";

export const downloadFileAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.files.canDownload,
  route: {
    method: "get",
    description:
      "Download an uploaded file as an attachment with its original name (Admin only).",
    path: "/{id}/download",
    ...downloadFileContract,
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const fileId = Number(id);
    if (!Number.isInteger(fileId)) {
      return c.json({ error: "File not found" }, 404);
    }

    const [file] = await c
      .get("db")
      .select({
        name: core_files.name,
        key: core_files.key,
        mimeType: core_files.mimeType,
        visibility: core_files.visibility,
      })
      .from(core_files)
      .where(and(eq(core_files.id, fileId), notConfidentialFile()))
      .limit(1);

    if (!file || !c.get("core").storage?.adapter) {
      return c.json({ error: "File not found" }, 404);
    }

    return (
      (await attachStoredFile(c, file, {
        inline: c.req.valid("query").inline === "true",
      })) ?? c.json({ error: "File not found" }, 404)
    );
  },
});
