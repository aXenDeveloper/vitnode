import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { PasskeyModel } from "@/models/passkey";
import { json } from "@/modules/openapi";

import { passkeyFailure, requireSignedInUser } from "../lib/failure";
import { PASSKEY_ERROR_RESPONSES, zodPasskeySchema } from "../passkeys.schema";

export const listPasskeysRoute = buildRoute({
  route: {
    method: "get",
    description: "List the signed-in user's passkeys.",
    path: "/",
    responses: {
      200: json(
        z.object({
          passkeys: z.array(zodPasskeySchema),
        }),
        "The current user's passkeys",
      ),
      ...PASSKEY_ERROR_RESPONSES,
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));

    try {
      const passkeys = await new PasskeyModel(c).listPasskeys(user.id);

      return c.json({ passkeys }, 200);
    } catch (error) {
      return passkeyFailure(c, error);
    }
  },
});
