import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { deleteFileContract } from "@/lib/api/file-contracts";

export const deleteUserFileRoute = buildRoute({
  route: {
    method: "delete",
    description: "Delete one of the current user's files.",
    path: "/{id}",
    ...deleteFileContract,
    responses: {
      ...deleteFileContract.responses,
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

    await c.get("storage").deleteFile(fileId, {
      force: c.req.query("force") === "true",
      ownerId: user.id,
    });

    return c.body(null, 200);
  },
});
