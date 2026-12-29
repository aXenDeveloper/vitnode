import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import type { SSOApiPlugin } from "@/models/sso";

import { googleIntegration } from "@/integrations/google";
import { formPost, requestSsoProviderJson } from "@/lib/sso-protocol";
import { getRedirectUri } from "@/models/sso";

import { GOOGLE_ICON } from "./icons";

/**
 * Sign in with Google: an SSO adapter for the API config's
 * `authorization.ssoAdapters`. Requests the `openid profile email` scopes and
 * redirects back to `login/sso/google` under `VITNODE_WEB_URL` - register that URL
 * as the OAuth redirect URI. Refuses (`400`) a Google account whose email is not verified. Supplies the avatar, first and last name for profile sync.
 *
 * With both credentials, plugins can also read Google Calendar availability. Scopes they
 * need are requested on every sign-in.
 * Server-only.
 *
 * @example
 * ```ts
 * import { GoogleSSOApiPlugin } from "@vitnode/api/adapters/sso/google";
 *
 * buildApiConfig({
 *   authorization: {
 *     ssoAdapters: [
 *       GoogleSSOApiPlugin({
 *         clientId: process.env.GOOGLE_CLIENT_ID,
 *         clientSecret: process.env.GOOGLE_CLIENT_SECRET,
 *       }),
 *     ],
 *   },
 *   // ...
 * });
 * ```
 */
export const GoogleSSOApiPlugin = ({
  clientId,
  clientSecret,
}: {
  /** The OAuth client ID. `undefined` still registers the button, but signing in throws until it is set. */
  clientId: string | undefined;
  /** The OAuth client secret. Needed to exchange the code; signing in throws without it. */
  clientSecret: string | undefined;
}): SSOApiPlugin => {
  const id = "google";
  const redirectUri = getRedirectUri(id);
  const tokenSchema = z.object({
    access_token: z.string(),
    expires_in: z.number().optional(),
    refresh_token: z.string().optional(),
    scope: z.string().optional(),
    token_type: z.string(),
  });
  const userSchema = z.object({
    id: z.string(),
    email: z.string(),
    name: z.string(),
    verified_email: z.boolean(),
    given_name: z.string().optional(),
    family_name: z.string().optional(),
    picture: z.string().optional(),
  });

  return {
    icon: GOOGLE_ICON,
    id,
    name: "Google",
    profileFields: ["avatar", "firstName", "lastName"],
    integration:
      clientId && clientSecret
        ? googleIntegration(clientId, clientSecret)
        : undefined,
    fetchToken: async code => {
      if (!(clientId && clientSecret)) {
        throw new Error("Missing Google client ID or secret");
      }

      return await requestSsoProviderJson({
        init: formPost({
          code,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
          client_id: clientId,
          client_secret: clientSecret,
        }),
        schema: tokenSchema,
        step: "token",
        url: "https://oauth2.googleapis.com/token",
      });
    },
    fetchUser: async ({ token_type, access_token }) => {
      const data = await requestSsoProviderJson({
        init: { headers: { Authorization: `${token_type} ${access_token}` } },
        schema: userSchema,
        step: "profile",
        url: "https://www.googleapis.com/oauth2/v1/userinfo",
      });

      if (!data.verified_email) {
        throw new HTTPException(400, {
          message: "Email not verified",
        });
      }

      return {
        avatarUrl: data.picture ?? null,
        email: data.email,
        emailVerified: true,
        firstName: data.given_name ?? null,
        id: data.id,
        lastName: data.family_name ?? null,
        username: data.name,
      };
    },
    getUrl: ({ scopes = [], state }) => {
      if (!clientId) {
        throw new Error("Missing Google client ID");
      }

      const url = new URL("https://accounts.google.com/o/oauth2/auth");
      url.searchParams.set("client_id", clientId);
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("response_type", "code");
      url.searchParams.set(
        "scope",
        ["openid", "profile", "email", ...scopes].join(" "),
      );
      if (scopes.length > 0) {
        url.searchParams.set("access_type", "offline");
        url.searchParams.set("include_granted_scopes", "true");
      }
      url.searchParams.set("state", state);

      return url.toString();
    },
  };
};
