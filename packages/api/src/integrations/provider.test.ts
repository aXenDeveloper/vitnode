import { afterEach, describe, expect, it, vi } from "vitest";

import { DiscordSSOApiPlugin } from "@/adapters/sso/discord";
import { GoogleSSOApiPlugin } from "@/adapters/sso/google";

import { IntegrationAuthorizationError } from "./provider";

const credentials = { clientId: "client", clientSecret: "secret" };
const discord = DiscordSSOApiPlugin(credentials);
const google = GoogleSSOApiPlugin(credentials);
const redirectUri = "https://example.test/callback";
const request = {
  codeChallenge: "challenge",
  codeChallengeMethod: "S256",
  nonce: "nonce",
  redirectUri,
  state: "state",
} as const;
const exchange = {
  code: "authorization-code",
  codeVerifier: "verifier",
  redirectUri,
};
const calendar = "https://www.googleapis.com/auth/calendar.freebusy";

const responses = (...queue: Response[]) => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  for (const response of queue) fetch.mockResolvedValueOnce(response);
  vi.stubGlobal("fetch", fetch);

  return fetch;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("delegated authorization", () => {
  it.each([
    {
      adapter: google,
      identity: "openid",
      integrationScope: calendar,
      login: "openid profile email",
    },
    {
      adapter: discord,
      identity: "identify",
      integrationScope: "guilds",
      login: "identify email",
    },
  ])(
    "keeps $identity login scopes separate, binding state, PKCE and the callback",
    ({ adapter, identity, integrationScope, login }) => {
      const { integration } = adapter;
      if (!integration) throw new Error("Missing integration");
      expect(new URL(adapter.getUrl(request)).searchParams.get("scope")).toBe(
        login,
      );
      const url = new URL(
        integration.authorize({ ...request, scopes: [integrationScope] }),
      );
      expect(Object.fromEntries(url.searchParams)).toMatchObject({
        code_challenge: "challenge",
        code_challenge_method: "S256",
        redirect_uri: redirectUri,
        scope: `${identity} ${integrationScope}`,
        state: "state",
      });
      expect(() =>
        integration.authorize({ ...request, scopes: ["guilds email"] }),
      ).toThrow();
    },
  );

  it("uses the provider's actual scopes and stable account ID on exchange", async () => {
    const fetch = responses(
      Response.json({
        access_token: "access",
        token_type: "Bearer",
        expires_in: 3600,
        refresh_token: "refresh",
        scope: "identify guilds",
      }),
      Response.json({ id: "123", email: "private@example.test" }),
    );
    expect(await discord.integration?.exchange(exchange)).toEqual({
      accessToken: "access",
      expiresAt: expect.any(Number),
      providerAccountId: "123",
      refreshToken: "refresh",
      scopes: ["identify", "guilds"],
    });
    const body = fetch.mock.calls[0]?.[1]?.body;
    expect(body instanceof URLSearchParams && body.get("code_verifier")).toBe(
      "verifier",
    );
    expect(fetch.mock.calls[1]?.[1]).toMatchObject({
      headers: { Authorization: "Bearer access" },
      redirect: "manual",
    });
  });

  it("rechecks subject and scopes after refresh, even without a new refresh token", async () => {
    responses(
      Response.json({
        access_token: "next",
        token_type: "Bearer",
        expires_in: 600,
        scope: "openid",
      }),
      Response.json({ sub: "stable-id" }),
    );
    expect(await google.integration?.refresh("refresh")).toMatchObject({
      accessToken: "next",
      providerAccountId: "stable-id",
      scopes: ["openid"],
    });
  });

  it("fails closed if the provider does not report any scopes", async () => {
    const fetch = responses(
      Response.json({
        access_token: "next",
        token_type: "Bearer",
        expires_in: 600,
      }),
    );
    await expect(google.integration?.exchange(exchange)).rejects.toMatchObject({
      status: 502,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("distinguishes revoked credentials from temporary provider failures", async () => {
    responses(
      Response.json({ error: "invalid_grant" }, { status: 400 }),
      new Response("sensitive", { status: 401 }),
      new Response("sensitive", { status: 503 }),
    );
    await expect(
      discord.integration?.refresh("revoked"),
    ).rejects.toBeInstanceOf(IntegrationAuthorizationError);
    await expect(
      discord.integration?.operations.listGuilds.execute("expired", {}),
    ).rejects.toBeInstanceOf(IntegrationAuthorizationError);
    await expect(discord.integration?.refresh("valid")).rejects.toMatchObject({
      status: 502,
      message: "Provider integration token request failed",
    });
  });

  it("posts credentials in the body and rejects redirects on revocation", async () => {
    const fetch = responses(
      new Response(null, { status: 204 }),
      Response.redirect("https://example.test"),
    );
    await google.integration?.revoke("refresh-token");
    expect(fetch.mock.calls[0]?.[0]).toBe(
      "https://oauth2.googleapis.com/revoke",
    );
    const body = fetch.mock.calls[0]?.[1]?.body;
    expect(body instanceof URLSearchParams && body.toString()).toBe(
      "token=refresh-token",
    );
    await expect(
      discord.integration?.revoke("refresh-token"),
    ).rejects.toMatchObject({ status: 502 });
    expect(fetch.mock.calls[1]?.[1]).toMatchObject({
      method: "POST",
      redirect: "manual",
    });
  });
});

describe("provider operations", () => {
  it("validates Discord paths and returns only guild identities and the member's role IDs", async () => {
    const fetch = responses(
      Response.json([{ id: "123", name: "Team", permissions: "8" }]),
      Response.json({ roles: ["12"], user: { username: "secret" } }),
    );
    const operations = discord.integration?.operations;
    await expect(
      operations?.getGuildMember.execute("access", { guildId: "../other" }),
    ).rejects.toMatchObject({ status: 400 });
    expect(fetch).not.toHaveBeenCalled();
    expect(await operations?.listGuilds.execute("access", {})).toEqual([
      { id: "123", name: "Team" },
    ]);
    expect(
      await operations?.getGuildMember.execute("access", { guildId: "123" }),
    ).toEqual({ roles: ["12"] });
    expect(fetch.mock.calls[1]?.[0]).toBe(
      "https://discord.com/api/v10/users/@me/guilds/123/member",
    );
  });

  it("only requests primary calendar availability and never treats embedded errors as free time", async () => {
    const timeMin = "2026-01-01T10:00:00Z";
    const timeMax = "2026-01-01T11:00:00Z";
    const busy = [{ start: timeMin, end: timeMax }];
    const fetch = responses(
      Response.json({ calendars: { primary: { busy } } }),
      Response.json({
        calendars: { primary: { busy: [], errors: [{ reason: "forbidden" }] } },
      }),
    );
    const freeBusy = google.integration?.operations.freeBusy;
    await expect(
      freeBusy?.execute("access", { timeMin, timeMax, items: [] }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      freeBusy?.execute("access", { timeMin: timeMax, timeMax: timeMin }),
    ).rejects.toMatchObject({ status: 400 });
    expect(fetch).not.toHaveBeenCalled();
    expect(await freeBusy?.execute("access", { timeMin, timeMax })).toEqual(
      busy,
    );
    const body = fetch.mock.calls[0]?.[1]?.body;
    expect(typeof body === "string" && JSON.parse(body)).toEqual({
      timeMin,
      timeMax,
      items: [{ id: "primary" }],
    });
    await expect(
      freeBusy?.execute("access", { timeMin, timeMax }),
    ).rejects.toMatchObject({ status: 502 });
  });
});
