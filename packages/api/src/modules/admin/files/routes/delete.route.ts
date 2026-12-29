import { buildRoute } from "@/builders";
import { deleteFileContract } from "@/lib/api/file-contracts";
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

    await c.get("storage").deleteFile(fileId, {
      force: c.req.query("force") === "true",
    });

    return c.body(null, 200);
  },
});
