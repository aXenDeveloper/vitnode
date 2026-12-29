import { z } from "zod";

import {
  bearerAuth,
  formPost,
  requestSsoProvider,
  requestSsoProviderJson,
  ssoInvalidResponse,
  ssoProviderFailure,
} from "@/lib/sso-protocol";

import {
  IntegrationAuthorizationError,
  type IntegrationOperations,
  type IntegrationProvider,
  type IntegrationToken,
} from "./provider";

/** Only definitive token failures invalidate the grant. Never echo provider error bodies. */
const checkAuthorization = async (response: Response) => {
  if (response.status === 401) throw new IntegrationAuthorizationError();
  if (response.status === 400) {
    const body: unknown = await response.json().catch(() => null);
    if (
      body &&
      typeof body === "object" &&
      "error" in body &&
      body.error === "invalid_grant"
    ) {
      throw new IntegrationAuthorizationError();
    }
  }
};

export const readResource = async <T>(
  accessToken: string,
  url: string,
  schema: z.ZodType<T>,
  body?: unknown,
): Promise<T> =>
  requestSsoProviderJson({
    init: {
      headers: {
        ...bearerAuth(accessToken),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined
        ? {}
        : { body: JSON.stringify(body), method: "POST" }),
    },
    onFailure: checkAuthorization,
    schema,
    step: "integration",
    url,
  });

/** Check plugin input before constructing any provider request. */
export const operation = <K extends keyof IntegrationOperations>(
  scope: string,
  schema: z.ZodType<IntegrationOperations[K]["input"]>,
  run: (
    accessToken: string,
    value: IntegrationOperations[K]["input"],
  ) => Promise<IntegrationOperations[K]["output"]>,
) => ({
  scopes: [scope],
  execute: async (accessToken: string, input: unknown) => {
    const parsed = schema.safeParse(input);
    if (!parsed.success) throw ssoInvalidResponse("Invalid integration input");

    return run(accessToken, parsed.data);
  },
});

interface OAuthOptions {
  authorizationUrl: string;
  authorizationParams?: Record<string, string>;
  clientId: string;
  clientSecret: string;
  identify: (accessToken: string) => Promise<string>;
  identityScope: string;
  operations: IntegrationProvider["operations"];
  revokeUrl: string;
  revokeWithClientAuth?: boolean;
  tokenUrl: string;
}

/** Authorization code flow shared by the built-in delegated API adapters. */
export const oauthProvider = ({
  authorizationUrl,
  authorizationParams,
  clientId,
  clientSecret,
  identify,
  identityScope,
  operations,
  revokeUrl,
  revokeWithClientAuth,
  tokenUrl,
}: OAuthOptions): IntegrationProvider => {
  const client = { client_id: clientId, client_secret: clientSecret };
  const supported = new Set(Object.values(operations).flatMap(op => op.scopes));
  const schema = z.object({
    access_token: z.string().min(1),
    expires_in: z.int().positive().max(2_147_483_647),
    refresh_token: z.string().min(1).optional(),
    scope: z.string().trim().min(1),
    token_type: z.string().regex(/^Bearer$/i),
  });

  const token = async (
    params: Record<string, string>,
  ): Promise<IntegrationToken> => {
    const data = await requestSsoProviderJson({
      init: formPost({ ...client, ...params }),
      onFailure: checkAuthorization,
      schema,
      step: "integration token",
      url: tokenUrl,
    });
    const scopes = [...new Set(data.scope.split(/\s+/))];
    if (!scopes.includes(identityScope))
      throw new IntegrationAuthorizationError();

    return {
      accessToken: data.access_token,
      expiresAt: Date.now() + data.expires_in * 1000,
      providerAccountId: await identify(data.access_token),
      refreshToken: data.refresh_token,
      scopes,
    };
  };

  return {
    authorize: ({ codeChallenge, redirectUri, scopes, state }) => {
      if (!scopes.length || scopes.some(scope => !supported.has(scope))) {
        throw ssoInvalidResponse("Unsupported integration scope");
      }
      const url = new URL(authorizationUrl);
      url.search = new URLSearchParams({
        ...authorizationParams,
        client_id: clientId,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
        redirect_uri: redirectUri,
        response_type: "code",
        scope: [...new Set([identityScope, ...scopes])].join(" "),
        state,
      }).toString();

      return url.toString();
    },
    exchange: async ({ code, codeVerifier, redirectUri }) =>
      token({
        code,
        code_verifier: codeVerifier,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
      }),
    operations,
    refresh: async refreshToken =>
      token({ grant_type: "refresh_token", refresh_token: refreshToken }),
    revoke: async value => {
      const response = await requestSsoProvider({
        init: formPost({
          ...(revokeWithClientAuth ? client : {}),
          token: value,
        }),
        step: "revocation",
        url: revokeUrl,
      });
      if (!response.ok) throw ssoProviderFailure("Provider revocation failed");
    },
  };
};
