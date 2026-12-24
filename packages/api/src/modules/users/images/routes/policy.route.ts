import { buildRoute } from "@/builders";
import { resolveUserImagePolicy, zodUserImagePolicy } from "@/lib/user-images";
import { json } from "@/modules/openapi";
import { requireSignedInUser } from "@/modules/users/passkeys/lib/failure";

export const userImagePolicyRoute = buildRoute({
  route: {
    method: "get",
    description:
      "What the signed-in user may upload as an avatar and a cover, from their roles.",
    path: "/policy",
    responses: {
      200: json(zodUserImagePolicy, "Per-image allowance and size cap"),
      401: {
        description: "Not signed in",
      },
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));

    return c.json(await resolveUserImagePolicy(c, user), 200);
  },
});
