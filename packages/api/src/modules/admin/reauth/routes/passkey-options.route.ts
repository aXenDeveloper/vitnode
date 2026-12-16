import { buildRoute } from "@/builders";
import { AdminReauthModel } from "@/models/admin-reauth";
import { PasskeyError } from "@/models/passkey";
import { passkeyFailure } from "@/modules/users/passkeys/lib/failure";
import {
  PASSKEY_ERROR_RESPONSES,
  zodPasskeyAuthenticationOptionsSchema,
} from "@/modules/users/passkeys/passkeys.schema";

import { noStore, REAUTH_ERROR_RESPONSES, throttledResponse } from "../lib";

export const reauthPasskeyOptionsAdminRoute = buildRoute({
  adminAccess: {
    kind: "session",
    reason: "An administrator confirms their own identity on their own session",
  },
  route: {
    method: "post",
    description:
      "Start confirming the identity of the signed-in administrator with one of their passkeys. Sets a short-lived HttpOnly challenge cookie bound to this AdminCP session, usable once within two minutes.",
    path: "/passkey/options",
    responses: {
      200: {
        content: {
          "application/json": {
            schema: zodPasskeyAuthenticationOptionsSchema,
          },
        },
        description: "WebAuthn authentication options",
      },
      ...PASSKEY_ERROR_RESPONSES,
      429: REAUTH_ERROR_RESPONSES[429],
    },
  },
  handler: async c => {
    noStore(c);

    try {
      return c.json(await new AdminReauthModel(c).passkeyOptions(), 200);
    } catch (error) {
      if (error instanceof PasskeyError) return passkeyFailure(c, error);

      return throttledResponse(c, error);
    }
  },
});
