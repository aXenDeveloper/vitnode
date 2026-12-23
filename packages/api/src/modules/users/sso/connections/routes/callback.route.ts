import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { zodSsoAssertion } from "@/lib/shared/sso-assertion";
import { SSO_CONNECTION_INTENTS } from "@/lib/shared/sso-profile";
import { SsoConnectionModel } from "@/models/sso-connection";

import { requireSignedInUser } from "../../../passkeys/lib/failure";
import {
  SSO_CONNECTION_ERROR_RESPONSES,
  zodSsoFieldOutcomes,
  zodSsoProviderIdParam,
} from "../connections.schema";
import { ssoConnectionFailure } from "../lib/failure";

const state = z.string().min(16).max(256);

/** A code or a signed answer, never both: the connected adapter takes one kind. */
export const zodSsoConnectionCallbackSchema = z.union([
  z.strictObject({
    code: z.string().min(1).max(4096),
    state,
    user: z.string().max(2048).optional(),
  }),
  z.strictObject({ assertion: zodSsoAssertion, state }),
]);

export const ssoConnectionCallbackRoute = buildRoute({
  route: {
    method: "post",
    description:
      "Finish a provider round trip started from settings - connect, import or sync. The state must belong to the signed-in user, this provider and this intent, and works once.",
    path: "/{providerId}/callback",
    request: {
      params: z.object({ providerId: zodSsoProviderIdParam }),
      body: {
        required: true,
        content: {
          "application/json": { schema: zodSsoConnectionCallbackSchema },
        },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              intent: z.enum(SSO_CONNECTION_INTENTS),
              providerId: z.string(),
              results: zodSsoFieldOutcomes.optional(),
            }),
          },
        },
        description:
          "The account was connected, or its profile is ready to review",
      },
      ...SSO_CONNECTION_ERROR_RESPONSES,
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));
    const { providerId } = c.req.valid("param");
    const body = c.req.valid("json");

    try {
      return c.json(
        await new SsoConnectionModel(c).callback({
          ...("assertion" in body
            ? { assertion: body.assertion }
            : {
                code: body.code,
                params: body.user === undefined ? {} : { user: body.user },
              }),
          providerId,
          state: body.state,
          user,
        }),
        200,
      );
    } catch (error) {
      return ssoConnectionFailure(c, error);
    }
  },
});
