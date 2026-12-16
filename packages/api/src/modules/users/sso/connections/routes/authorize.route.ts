import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import {
  SSO_CONNECTION_INTENTS,
  SSO_PROFILE_FIELDS,
} from "@/lib/shared/sso-profile";
import { assertIdentityConfirmed } from "@/models/identity-confirmation";
import { SsoConnectionModel } from "@/models/sso-connection";

import { requireSignedInUser } from "../../../passkeys/lib/failure";
import {
  SSO_CONNECTION_ERROR_RESPONSES,
  zodSsoProfileField,
  zodSsoProviderIdParam,
} from "../connections.schema";
import { ssoConnectionFailure } from "../lib/failure";

export const zodSsoAuthorizeSchema = z.object({
  fields: z.array(zodSsoProfileField).max(SSO_PROFILE_FIELDS.length).optional(),
  intent: z.enum(SSO_CONNECTION_INTENTS),
});

export const authorizeSsoConnectionRoute = buildRoute({
  route: {
    method: "post",
    description:
      "Start a provider round trip for the signed-in user - to connect a new account, to import chosen profile fields, or to sync the fields sourced from a connected account right away (no sign-out needed).",
    path: "/{providerId}/authorize",
    request: {
      params: z.object({ providerId: zodSsoProviderIdParam }),
      body: {
        required: true,
        content: { "application/json": { schema: zodSsoAuthorizeSchema } },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": { schema: z.object({ url: z.string() }) },
        },
        description: "The provider URL to send the browser to",
      },
      ...SSO_CONNECTION_ERROR_RESPONSES,
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));
    const { providerId } = c.req.valid("param");
    const { fields, intent } = c.req.valid("json");

    // Connecting adds a way to sign in. Importing and syncing do not.
    if (intent === "link") await assertIdentityConfirmed(c);

    try {
      const { url } = await new SsoConnectionModel(c).authorize({
        fields,
        intent,
        providerId,
        userId: user.id,
      });

      return c.json({ url }, 200);
    } catch (error) {
      return ssoConnectionFailure(c, error);
    }
  },
});
