import { buildRoute } from "@/builders";
import { deleteFileContract } from "@/lib/api/file-contracts";
import { changeMedia } from "@/modules/media/change";
import { mediaActor } from "@/modules/media/list";
import { requireMedia } from "@/modules/media/rules";
import { requireSignedInUser } from "@/modules/users/passkeys/lib/failure";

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
    const user = requireSignedInUser(c.get("user"));

    const { id } = c.req.valid("param");
    const fileId = Number(id);
    if (!Number.isInteger(fileId)) {
      return c.json({ error: "File not found" }, 404);
    }

    const actor = await mediaActor(c, false);
    requireMedia(actor.policy.remove);
    if (!actor.policy.purge) {
      await changeMedia(c, actor, { action: "trash", ids: [fileId] });
      return c.body(null, 200);
    }
    await c.get("storage").deleteFile(fileId, {
      force: c.req.query("force") === "true",
      ownerId: user.id,
    });

    return c.body(null, 200);
  },
});
