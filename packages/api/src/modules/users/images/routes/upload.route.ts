import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { uploadManualUserImage } from "@/lib/manual-user-image";
import { resolveUserImagePolicy, zodUserImageKind } from "@/lib/user-images";
import { fileBody, json } from "@/modules/openapi";
import { requireSignedInUser } from "@/modules/users/passkeys/lib/failure";

export const uploadUserImageRoute = buildRoute({
  route: {
    method: "post",
    description:
      "Upload the signed-in user's avatar or cover. Replaces the previous image.",
    path: "/{kind}",
    request: {
      params: z.object({
        kind: zodUserImageKind.openapi({ example: "avatar" }),
      }),
      body: fileBody,
    },
    responses: {
      200: json(
        z.object({ url: z.string() }),
        "Image stored and attached to the user",
      ),
      400: json(
        z.object({ error: z.string() }),
        "The file failed the role's rules for this image",
      ),
      401: {
        description: "Not signed in",
      },
      403: json(
        z.object({ error: z.string() }),
        "The user's roles do not allow this image",
      ),
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));

    const { kind } = c.req.valid("param");
    const { file } = c.req.valid("form");

    const policy = await resolveUserImagePolicy(c, user);
    if (!policy[kind].allowed) {
      return c.json(
        { error: `Your role does not allow uploading a ${kind}.` },
        403,
      );
    }

    return await uploadManualUserImage(c, {
      file,
      kind,
      maxBytes: policy[kind].maxBytes,
      userId: user.id,
    });
  },
});
