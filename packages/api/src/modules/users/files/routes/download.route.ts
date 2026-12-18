import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { core_files } from "@/database/files";
import { downloadFileContract } from "@/lib/api/file-contracts";
import { attachStoredFile } from "@/lib/file-download";

export const downloadUserFileRoute = buildRoute({
  route: {
    method: "get",
    description:
      "Download one of the current user's files as an attachment with its original name.",
    path: "/{id}/download",
    ...downloadFileContract,
    responses: {
      ...downloadFileContract.responses,
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) {
      throw new HTTPException(401, { message: "Unauthorized" });
    }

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
      .where(and(eq(core_files.id, fileId), eq(core_files.userId, user.id)))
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
