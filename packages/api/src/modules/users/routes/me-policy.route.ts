import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import {
  resolvePersonalInfoPolicy,
  zodPersonalInfoPolicy,
} from "@/lib/personal-info-policy";
import { BROWSE_ANONYMOUSLY_POLICIES } from "@/lib/user-presence";
import { resolveBrowseAnonymouslyPolicies } from "@/models/user-presence";
import { json } from "@/modules/openapi";
import { requireSignedInUser } from "@/modules/users/passkeys/lib/failure";

export const mePolicyRoute = buildRoute({
  route: {
    method: "get",
    description:
      "What the signed-in user may change on their own account, from their roles.",
    path: "/me/policy",
    responses: {
      200: json(
        zodPersonalInfoPolicy.extend({
          browseAnonymously: z.enum(BROWSE_ANONYMOUSLY_POLICIES),
        }),
        "Account allowances",
      ),
      401: {
        description: "Not signed in",
      },
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));

    const [personalInfo, browseAnonymously] = await Promise.all([
      resolvePersonalInfoPolicy(c, user),
      resolveBrowseAnonymouslyPolicies(c, [user]),
    ]);

    return c.json(
      {
        ...personalInfo,
        browseAnonymously: browseAnonymously.get(user.id) ?? "allowed",
      },
      200,
    );
  },
});
