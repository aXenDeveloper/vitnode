import { and, eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_files } from "@/database/files";
import { deleteFileContract } from "@/lib/api/file-contracts";
import { notConfidentialFile } from "@/lib/confidential-files";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

export const deleteFileAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.files.canDelete,
  route: {
    method: "delete",
    description: "Delete an uploaded file and its record (Admin only).",
    path: "/{id}",
    ...deleteFileContract,
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const fileId = Number(id);
    if (!Number.isInteger(fileId)) {
      return c.json({ error: "File not found" }, 404);
    }

    const [file] = await c
      .get("db")
      .select({ id: core_files.id })
      .from(core_files)
      .where(and(eq(core_files.id, fileId), notConfidentialFile()))
      .limit(1);
    if (!file) return c.json({ error: "File not found" }, 404);

    await c.get("storage").deleteFile(fileId, {
      force: c.req.query("force") === "true",
    });

    return c.body(null, 200);
  },
});
