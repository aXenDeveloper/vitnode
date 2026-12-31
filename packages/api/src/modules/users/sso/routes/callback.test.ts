import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { EnvVariablesVitNode } from "@/middlewares/global.middleware";
import type {
  SSOApiPlugin,
  SSOAuthorizationRequest,
  SSOProviderUser,
} from "@/models/sso";

import { SteamSSOApiPlugin } from "@/adapters/sso/steam";
import { core_user_account_holds } from "@/database/account-holds";
import { core_roles } from "@/database/roles";
import { core_secrets } from "@/database/secrets";
import { core_users, core_users_sso } from "@/database/users";
import { insertAccountHold } from "@/lib/account-holds/holds";
import { pkceChallengeS256 } from "@/lib/sso-protocol";
import { PasswordModel } from "@/models/password";
import { SessionModel } from "@/models/session";
import { SessionAdminModel } from "@/models/session-admin";
import { SSOModel } from "@/models/sso";
import { SsoConnectionModel } from "@/models/sso-connection";
import { verifySsoLinkToken } from "@/models/sso-link-token";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { createMemorySsoFlowStore } from "@/tests/sso-flow-store";
import {
  STEAM_ID,
  steamAnswer,
  steamReply,
  steamStateOf,
  stubSteam,
} from "@/tests/steam";

import { ssoUserModule } from "../sso.module";

const LINK_SECRET = "link-secret";

const PROVIDER_USER: SSOProviderUser = {
  avatarUrl: "https://lh3.googleusercontent.test/a/photo.png",
  email: "Alice@Example.test",
  emailVerified: true,
  firstName: "Alice",
  id: "google-alice",
  lastName: "Smith",
  username: "Alice Smith",
};

interface Account {
  email: string;
  emailVerified: boolean;
  id: number;
  password: null | string;
}

/** Answers each `select` by the table it reads, never by call order. */
const fakeDb = (accounts: Account[]) => {
  const inserts: { table: unknown; values: unknown }[] = [];
  const updates: unknown[] = [];
  const select = () => {
    let table: unknown;
    const chain = {
      for: () => chain,
      from: (from: unknown) => {
        table = from;

        return chain;
      },
      innerJoin: () => chain,
      limit: () => chain,
      orderBy: () => chain,
      then: async (onFulfilled: (value: unknown) => unknown) =>
        await Promise.resolve(
          onFulfilled(
            table === core_secrets
              ? [{ value: LINK_SECRET }]
              : table === core_users
                ? accounts.map(({ email, id, password }) => ({
                    email,
                    id,
                    password,
                    revision: 0,
                  }))
                : [],
          ),
        ),
      where: () => chain,
    };

    return chain;
  };
  const db = {
    execute: async () => Promise.resolve(),
    insert: (table: unknown) => ({
      values: (values: unknown): object => {
        inserts.push({ table, values });

        return Object.assign(Promise.resolve(), {
          onConflictDoUpdate: vi.fn(async () => Promise.resolve()),
        });
      },
    }),
    select,
    transaction: async (run: (tx: unknown) => Promise<unknown>) =>
      await run(db),
    update: () => ({
      set: (values: unknown) => ({
        where: async () => {
          updates.push(values);
          await Promise.resolve();
        },
      }),
    }),
  };

  return { db, inserts, updates };
};

const cookieHeader = (response: Response, jar: Map<string, string>) => {
  for (const line of response.headers.getSetCookie()) {
    const [pair = ""] = line.split(";");
    const [name = "", value = ""] = pair.split("=");
    if (value === "" || /max-age=0/i.test(line)) jar.delete(name);
    else jar.set(name, value);
  }

  return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
};

const harness = ({
  accounts = [],
  database,
  emailAdapter = true,
  linked = new Map<
    string,
    { email: string; emailVerified: boolean; userId: number }
  >(),
  storesAccounts = false,
  user = PROVIDER_USER,
}: {
  accounts?: Account[];
  /** Instead of the scripted one, for queries that depend on their `where`. */
  database?: ReturnType<typeof createMemoryDb>["db"];
  emailAdapter?: boolean;
  linked?: Map<
    string,
    { email: string; emailVerified: boolean; userId: number }
  >;
  /** Finds and creates accounts in `database` instead of `linked` and a stub. */
  storesAccounts?: boolean;
  user?: SSOProviderUser;
} = {}) => {
  const requests: SSOAuthorizationRequest[] = [];
  const adapter = (
    id: string,
  ): SSOApiPlugin & {
    fetchToken: ReturnType<typeof vi.fn>;
    fetchUser: ReturnType<typeof vi.fn>;
  } => ({
    fetchToken: vi.fn(async () =>
      Promise.resolve({ access_token: "token", token_type: "Bearer" }),
    ),
    fetchUser: vi.fn(async () => Promise.resolve(user)),
    getUrl: request => {
      requests.push(request);

      return `https://${id}.example/oauth?state=${request.state}`;
    },
    id,
    name: id === "google" ? "Google" : "Discord",
    profileFields: ["avatar", "firstName", "lastName"],
  });
  const google = adapter("google");
  const discord = adapter("discord");
  const flow = createMemorySsoFlowStore();
  const { db, inserts, updates } = fakeDb(accounts);
  const send = vi.fn(async (_args: unknown) => Promise.resolve());
  let nextUserId = 100;

  vi.spyOn(SSOModel.prototype, "flowStore", "get").mockReturnValue(flow.store);
  vi.spyOn(SSOModel.prototype, "findLinkedUser").mockImplementation(
    async (providerId, accountId) =>
      Promise.resolve(linked.get(`${providerId}:${accountId}`) ?? null),
  );
  const createAccount = vi
    .spyOn(SSOModel.prototype, "createAccount")
    .mockImplementation(async ({ inTransaction }) => {
      const id = nextUserId++;
      await inTransaction?.(db as unknown as Context["var"]["db"], { id });

      return id;
    });
  if (storesAccounts) {
    vi.mocked(SSOModel.prototype.findLinkedUser).mockRestore();
    createAccount.mockRestore();
  }
  const createSession = vi
    .spyOn(SessionModel.prototype, "createSessionByUserId")
    .mockResolvedValue({ token: "session-token" });
  const createAdminSession = vi
    .spyOn(SessionAdminModel.prototype, "createSessionByUserId")
    .mockResolvedValue({ token: "admin-token" });
  const afterSignIn = vi
    .spyOn(SsoConnectionModel.prototype, "afterSignIn")
    .mockResolvedValue(undefined);

  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("core", {
      authorization: {
        adminCookieExpires: 1000 * 60 * 60 * 24,
        adminCookieName: "vitnode_auth_admin",
        cookieDomain: undefined,
        cookie_expires: 1000 * 60 * 60 * 24 * 90,
        cookieName: "vitnode_auth",
        cookieSecure: true,
        deviceCookieExpires: 1000 * 60 * 60 * 24 * 365,
        deviceCookieName: "vitnode_device",
        passkeys: { enabled: false, problems: [] },
        password: { enabled: true },
        ssoAdapters: [google, discord, SteamSSOApiPlugin()],
      },
      email: emailAdapter ? { adapter: {} } : undefined,
    } as unknown as EnvVariablesVitNode["core"]);
    c.set("user", null as Context["var"]["user"]);
    c.set("cache", createTestCache());
    c.set("db", (database ?? db) as unknown as Context["var"]["db"]);
    c.set("email", { send } as unknown as Context["var"]["email"]);
    c.set("i18n", {
      resolveLocale: () => "en",
    } as unknown as Context["var"]["i18n"]);
    c.set("ipAddress", "203.0.113.7");
    c.set("events", {
      emit: vi.fn(async () => Promise.resolve()),
    } as unknown as Context["var"]["events"]);
    await next();
  });
  app.route("/", ssoUserModule.hono);

  const jar = new Map<string, string>();
  const request = async (path: string, init: RequestInit = {}) => {
    const response = await app.request(path, {
      ...init,
      headers: { ...init.headers, cookie: cookieHeader(new Response(), jar) },
    });
    cookieHeader(response, jar);

    return response;
  };

  const start = async (providerId = "google") => {
    const response = await request(`/${providerId}`, { method: "POST" });
    const { url } = (await response.json()) as { url: string };

    return new URL(url).searchParams.get("state") ?? "";
  };

  const callback = async (
    state: string,
    { extra = "", providerId = "google" } = {},
  ) =>
    await request(
      `/${providerId}/callback?code=provider-code&state=${state}${extra}`,
    );

  const postJson = async (path: string, body: unknown) =>
    await request(path, {
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
      method: "POST",
    });

  /** The confirmation link inside the last email. */
  const lastLink = () => {
    const args = send.mock.lastCall?.[0] as {
      content: (props: unknown) => { props: { actionUrl: string } };
      to: string;
    };

    return new URL(args.content({}).props.actionUrl);
  };
  const lastToken = () => lastLink().searchParams.get("confirm") ?? "";

  const startSteam = async () => {
    const response = await request("/steam", { method: "POST" });
    const { url } = (await response.json()) as { url: string };

    return {
      answer: steamAnswer(
        new URL(url).searchParams.get("openid.return_to") ?? "",
      ),
      state: steamStateOf(url),
    };
  };
  const finishSteam = async (body: object, providerId = "steam") =>
    await postJson(`/${providerId}/callback`, body);

  return {
    afterSignIn,
    callback,
    createAccount,
    createAdminSession,
    createSession,
    discord,
    finishSteam,
    flow,
    google,
    inserts,
    jar,
    lastLink,
    lastToken,
    postJson,
    request,
    requests,
    send,
    signIn: async (extra = "") => await callback(await start(), { extra }),
    signInWithSteam: async () => {
      const { answer, state } = await startSteam();

      return await finishSteam({ assertion: answer, state });
    },
    start,
    startSteam,
    updates,
  };
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const RETURNING = new Map([
  [
    "google:google-alice",
    { email: "alice@example.test", emailVerified: true, userId: 7 },
  ],
]);

describe("signing in through an SSO provider", () => {
  it("still signs a returning member in with a public session only", async () => {
    const h = harness({ linked: RETURNING });

    const response = await h.signIn();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: 7 });
    expect(h.createSession).toHaveBeenCalledWith(7);
    expect(h.createAdminSession).not.toHaveBeenCalled();
    expect(response.headers.getSetCookie().join(";")).not.toContain(
      "vitnode_auth_admin",
    );
  });

  it("hands the normalized provider profile to the sign-in sync", async () => {
    const h = harness({ linked: RETURNING });

    await h.signIn();

    expect(h.afterSignIn).toHaveBeenCalledWith({
      identity: {
        email: "alice@example.test",
        id: "google-alice",
        profile: {
          avatarUrl: "https://lh3.googleusercontent.test/a/photo.png",
          firstName: "Alice",
          lastName: "Smith",
        },
        username: "Alice Smith",
      },
      providerId: "google",
      userId: 7,
    });
  });

  it("still confirms an unverified account whose email the provider vouches for", async () => {
    const h = harness({
      accounts: [
        {
          email: "alice@example.test",
          emailVerified: false,
          id: 7,
          password: null,
        },
      ],
      linked: new Map([
        [
          "google:google-alice",
          { email: "alice@example.test", emailVerified: false, userId: 7 },
        ],
      ]),
    });

    await h.signIn();

    expect(h.updates).toEqual([{ emailVerified: true }]);
  });

  it("signs a returning member in by their provider id when the email is missing or unverified", async () => {
    for (const user of [
      { ...PROVIDER_USER, email: null, firstName: null, lastName: null },
      { ...PROVIDER_USER, emailVerified: false },
    ]) {
      const h = harness({
        linked: new Map([
          [
            "google:google-alice",
            { email: "alice@example.test", emailVerified: false, userId: 7 },
          ],
        ]),
        user,
      });

      const response = await h.signIn();

      expect(response.status).toBe(200);
      expect(h.createSession).toHaveBeenCalledWith(7);
      // Nothing the provider could not vouch for confirms the stored address.
      expect(h.updates).toEqual([]);
      expect(h.afterSignIn).toHaveBeenCalledWith(
        expect.objectContaining({
          identity: expect.objectContaining({ email: null }),
        }),
      );
      vi.restoreAllMocks();
    }
  });

  it("signs up a new member with the verified email the provider shared", async () => {
    const h = harness();

    const response = await h.signIn();

    expect(response.status).toBe(200);
    expect(h.createAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "alice@example.test",
        name: "Alice Smith",
      }),
    );
    expect(h.inserts.filter(({ table }) => table === core_users_sso)).toEqual([
      {
        table: core_users_sso,
        values: {
          providerAccountId: "google-alice",
          providerEmail: "alice@example.test",
          providerId: "google",
          providerUsername: "Alice Smith",
          userId: 100,
        },
      },
    ]);
    expect(h.createSession).toHaveBeenCalledWith(100);
  });

  it("asks for the existing account's password when the verified email is taken", async () => {
    const h = harness({
      accounts: [
        {
          email: "alice@example.test",
          emailVerified: true,
          id: 7,
          password: "hash",
        },
      ],
    });

    const response = await h.signIn();
    const body = (await response.json()) as {
      email: string;
      hasPassword: boolean;
      linkToken: string;
    };

    expect(response.status).toBe(409);
    expect(body).toMatchObject({
      email: "alice@example.test",
      hasPassword: true,
    });
    expect(
      verifySsoLinkToken({
        providerId: "google",
        secret: LINK_SECRET,
        token: body.linkToken,
      }),
    ).toMatchObject({ providerAccountId: "google-alice", userId: 7 });
    expect(h.createAccount).not.toHaveBeenCalled();
    expect(h.createSession).not.toHaveBeenCalled();
  });

  it("retries a taken name with a short suffix instead of failing the sign-up", async () => {
    const h = harness();
    h.createAccount
      .mockRejectedValueOnce(
        new HTTPException(409, { message: "Name already exists" }),
      )
      .mockResolvedValueOnce(100);

    const response = await h.signIn();

    expect(response.status).toBe(200);
    expect(h.createAccount.mock.calls[1]?.[0].name).toMatch(
      /^Alice Smith \d{4}$/,
    );
  });
});

describe("the state of a sign-in round trip", () => {
  it("rejects a callback without the browser's binding cookie", async () => {
    const h = harness({ linked: RETURNING });
    const state = await h.start();
    h.jar.clear();

    const response = await h.callback(state);

    expect(response.status).toBe(400);
    expect(h.google.fetchToken).not.toHaveBeenCalled();
    expect(h.createSession).not.toHaveBeenCalled();
  });

  it("rejects a state started in another browser", async () => {
    const h = harness({ linked: RETURNING });
    const state = await h.start();
    h.jar.set(
      "vitnode_auth--sso-binding",
      "another-browser-binding-secret-0123456789abcdefgh",
    );

    expect((await h.callback(state)).status).toBe(400);
    expect(h.google.fetchToken).not.toHaveBeenCalled();
  });

  it("works once", async () => {
    const h = harness({ linked: RETURNING });
    const state = await h.start();

    expect((await h.callback(state)).status).toBe(200);
    expect((await h.callback(state)).status).toBe(400);
    expect(h.google.fetchToken).toHaveBeenCalledTimes(1);
  });

  it("belongs to the provider it was started for", async () => {
    const h = harness({ linked: RETURNING });
    const state = await h.start("google");

    const response = await h.callback(state, { providerId: "discord" });

    expect(response.status).toBe(400);
    expect(h.discord.fetchToken).not.toHaveBeenCalled();
    // Spent anyway: a state cannot be retried against the right provider.
    expect((await h.callback(state)).status).toBe(400);
  });

  it("expires after ten minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const h = harness({ linked: RETURNING });
    const state = await h.start();

    vi.setSystemTime(Date.now() + 10 * 60_000 + 1);

    expect((await h.callback(state)).status).toBe(400);
  });

  it("is a server-side record: the state and verifier never sit in a cookie", async () => {
    const h = harness({ linked: RETURNING });
    const state = await h.start();
    const [attempt] = h.flow.attempts();

    expect(h.flow.attempts()).toHaveLength(1);
    expect(attempt?.stateHash).not.toBe(state);
    expect([...h.jar.values()].join(";")).not.toContain(state);
    expect([...h.jar.values()].join(";")).not.toContain(
      attempt?.codeVerifier ?? "-",
    );
  });

  it("hands the adapter the PKCE verifier behind its challenge, the nonce and the extra callback fields", async () => {
    const h = harness({ linked: RETURNING });
    const user = JSON.stringify({ name: { firstName: "Alice" } });

    await h.signIn(`&user=${encodeURIComponent(user)}`);

    const [request] = h.requests;
    const [code, context] = h.google.fetchToken.mock.calls[0] ?? [];
    expect(code).toBe("provider-code");
    expect(context).toEqual({
      codeVerifier: expect.any(String),
      nonce: request?.nonce,
      params: { user },
    });
    expect(request?.codeChallengeMethod).toBe("S256");
    expect(pkceChallengeS256(String(context?.codeVerifier))).toBe(
      request?.codeChallenge,
    );
    expect(h.google.fetchUser.mock.calls[0]?.[1]).toEqual(context);
  });
});

describe("a new identity without a trustworthy email", () => {
  const NO_EMAIL = { ...PROVIDER_USER, email: null };

  it("waits server-side for a confirmed address instead of creating or linking anything", async () => {
    for (const user of [NO_EMAIL, { ...PROVIDER_USER, emailVerified: false }]) {
      const h = harness({
        // An account with the provider's unverified address must not matter.
        accounts: [
          {
            email: "alice@example.test",
            emailVerified: true,
            id: 7,
            password: "hash",
          },
        ],
        user,
      });

      const response = await h.signIn();

      expect(response.status).toBe(202);
      expect(await response.json()).toEqual({
        email: user.email ?? null,
        emailRequired: true,
      });
      expect(h.flow.pending()).toEqual([
        expect.objectContaining({
          email: null,
          providerAccountId: "google-alice",
          providerId: "google",
        }),
      ]);
      expect(h.jar.get("vitnode_auth--sso-pending")).toMatch(/^[\w-]{43}$/);
      expect(h.createAccount).not.toHaveBeenCalled();
      expect(h.inserts.filter(({ table }) => table === core_users_sso)).toEqual(
        [],
      );
      expect(h.createSession).not.toHaveBeenCalled();
      vi.restoreAllMocks();
    }
  });

  it("refuses when this install cannot send a confirmation email", async () => {
    const h = harness({ emailAdapter: false, user: NO_EMAIL });

    const response = await h.signIn();

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: "email_unavailable" });
    expect(h.flow.pending()).toEqual([]);
  });
});

describe("confirming an email for a provider that shared none", () => {
  const pendingHarness = async (accounts: Account[] = []) => {
    const h = harness({ accounts, user: { ...PROVIDER_USER, email: null } });
    expect((await h.signIn()).status).toBe(202);

    return h;
  };

  it("emails a confirmation link for this provider to the typed address", async () => {
    const h = await pendingHarness();

    const response = await h.postJson("/pending/google/email", {
      email: "Alice@Mail.test",
    });

    expect(response.status).toBe(201);
    expect(h.send).toHaveBeenCalledWith(
      expect.objectContaining({ locale: "en", to: "alice@mail.test" }),
    );
    const link = h.lastLink();
    expect(`${link.origin}${link.pathname}`).toBe(
      "http://localhost:3000/login/sso/google",
    );
    expect(h.lastToken()).toMatch(/^[\w-]{43}$/);
    expect(await response.text()).toBe("");
    // Only a hash of the link's token is kept.
    expect(JSON.stringify(h.flow.pending())).not.toContain(h.lastToken());
  });

  it("needs the pending sign-in of this browser and this provider", async () => {
    const h = await pendingHarness();

    const otherProvider = await h.postJson("/pending/discord/email", {
      email: "alice@mail.test",
    });
    h.jar.delete("vitnode_auth--sso-pending");
    const noCookie = await h.postJson("/pending/google/email", {
      email: "alice@mail.test",
    });

    expect(otherProvider.status).toBe(400);
    expect(noCookie.status).toBe(400);
    expect(await noCookie.json()).toEqual({ error: "invalid_pending" });
    expect(h.send).not.toHaveBeenCalled();
  });

  it("creates a verified account with the confirmed address, once", async () => {
    const h = await pendingHarness();
    await h.postJson("/pending/google/email", { email: "alice@mail.test" });
    const token = h.lastToken();

    const response = await h.postJson("/pending/google/confirm", { token });

    expect(response.status).toBe(200);
    expect(h.createAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "alice@mail.test",
        name: "Alice Smith",
      }),
    );
    expect(h.inserts.filter(({ table }) => table === core_users_sso)).toEqual([
      expect.objectContaining({
        values: expect.objectContaining({
          providerAccountId: "google-alice",
          providerEmail: null,
        }),
      }),
    ]);
    expect(h.createSession).toHaveBeenCalledWith(100);
    expect(h.flow.pending()).toEqual([]);
    const replay = await h.postJson("/pending/google/confirm", { token });
    expect(replay.status).toBe(400);
  });

  it("works only in the browser that started the sign-in", async () => {
    const h = await pendingHarness();
    await h.postJson("/pending/google/email", { email: "alice@mail.test" });
    h.jar.delete("vitnode_auth--sso-pending");

    const response = await h.postJson("/pending/google/confirm", {
      token: h.lastToken(),
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_pending" });
    expect(h.createAccount).not.toHaveBeenCalled();
    expect(h.createSession).not.toHaveBeenCalled();
  });

  it("asks for the existing account's password when the confirmed address has one", async () => {
    const h = await pendingHarness([
      {
        email: "alice@mail.test",
        emailVerified: true,
        id: 7,
        password: "hash",
      },
    ]);
    await h.postJson("/pending/google/email", { email: "alice@mail.test" });

    const response = await h.postJson("/pending/google/confirm", {
      token: h.lastToken(),
    });
    const body = (await response.json()) as { linkToken: string };

    expect(response.status).toBe(409);
    expect(
      verifySsoLinkToken({
        providerId: "google",
        secret: LINK_SECRET,
        token: body.linkToken,
      }),
    ).toEqual({
      email: "alice@mail.test",
      providerAccountId: "google-alice",
      providerEmail: null,
      providerId: "google",
      userId: 7,
    });
    expect(h.createAccount).not.toHaveBeenCalled();
    expect(h.createSession).not.toHaveBeenCalled();
  });

  it("refuses a made-up token, and keeps the sign-in waiting for the real link", async () => {
    const h = await pendingHarness();
    await h.postJson("/pending/google/email", { email: "alice@mail.test" });

    const forged = await h.postJson("/pending/google/confirm", {
      token: "a".repeat(43),
    });

    expect(forged.status).toBe(400);
    expect(await forged.json()).toEqual({ error: "invalid_link" });
    expect(
      (await h.postJson("/pending/google/confirm", { token: h.lastToken() }))
        .status,
    ).toBe(200);
  });

  it("lets the link expire after thirty minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const h = await pendingHarness();
    await h.postJson("/pending/google/email", { email: "alice@mail.test" });

    vi.setSystemTime(Date.now() + 30 * 60_000 + 1);
    const late = await h.postJson("/pending/google/confirm", {
      token: h.lastToken(),
    });

    expect(late.status).toBe(400);
    expect(h.createAccount).not.toHaveBeenCalled();
  });

  it("spaces out new links and replaces the previous one", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const h = await pendingHarness();
    await h.postJson("/pending/google/email", { email: "alice@mail.test" });
    const first = h.lastToken();

    const tooSoon = await h.postJson("/pending/google/email", {
      email: "alice@mail.test",
    });
    expect(tooSoon.status).toBe(429);
    expect(await tooSoon.json()).toEqual({ error: "too_many_emails" });

    vi.setSystemTime(Date.now() + 30_000);
    expect(
      (await h.postJson("/pending/google/email", { email: "alice@mail.test" }))
        .status,
    ).toBe(201);

    const stale = await h.postJson("/pending/google/confirm", { token: first });
    expect(await stale.json()).toEqual({ error: "invalid_link" });
    expect(
      (await h.postJson("/pending/google/confirm", { token: h.lastToken() }))
        .status,
    ).toBe(200);
  });
});

describe("signing in to an account on hold through a provider", () => {
  const setup = (linked: typeof RETURNING | undefined) => {
    const { db, rows } = createMemoryDb([
      [
        core_users,
        [
          {
            authRevision: 0,
            email: "alice@example.test",
            emailVerified: true,
            id: 7,
            password: "stored",
          },
        ],
      ],
      [core_secrets, []],
      [
        core_users_sso,
        [
          {
            providerAccountId: PROVIDER_USER.id,
            providerId: "google",
            userId: 7,
          },
        ],
      ],
    ]);
    const h = harness({ database: db, linked });

    return {
      ...h,
      identities: () => rows(core_users_sso),
      placeHold: async () => {
        await db.transaction(async tx =>
          insertAccountHold(tx as Context["var"]["db"], {
            actor: { type: "system" },
            reason: "security",
            userId: 7,
          }),
        );
      },
      releaseHolds: async () => {
        await db
          .update(core_user_account_holds)
          .set({ releasedAt: new Date() });
      },
    };
  };

  it("names the hold to the connected member and keeps the connection", async () => {
    const h = setup(RETURNING);
    const identities = h.identities();
    const state = await h.start();
    await h.placeHold();

    const response = await h.callback(state);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "account_on_hold" });
    expect(h.createSession).not.toHaveBeenCalled();
    expect(h.afterSignIn).not.toHaveBeenCalled();
    expect(h.identities()).toEqual(identities);

    await h.releaseHolds();
    expect((await h.signIn()).status).toBe(200);
  });

  it("offers no link, and does not say why, when only the address matches", async () => {
    const h = setup(undefined);
    await h.placeHold();

    const response = await h.signIn();

    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain("hold");
  });

  it.each([
    ["a connected account", RETURNING],
    ["a matching address", undefined],
  ])(
    "refuses a round trip for %s that began before a hold that is over",
    async (_, linked) => {
      vi.useFakeTimers({ toFake: ["Date"] });
      const h = setup(linked);
      const state = await h.start();
      vi.setSystemTime(Date.now() + 1000);
      await h.placeHold();
      vi.setSystemTime(Date.now() + 1000);
      await h.releaseHolds();
      vi.setSystemTime(Date.now() + 1000);

      const response = await h.callback(state);

      expect(response.status).toBe(403);
      expect(await response.text()).not.toContain("hold");
      expect(h.createSession).not.toHaveBeenCalled();
    },
  );

  it("refuses a link offer minted before a hold that is over", async () => {
    const h = setup(undefined);
    const offer = await h.signIn();
    expect(offer.status).toBe(409);
    const { linkToken } = (await offer.json()) as { linkToken: string };
    vi.spyOn(PasswordModel.prototype, "verifyPassword").mockResolvedValue(true);
    await h.placeHold();
    await h.releaseHolds();

    const response = await h.postJson("/google/link", {
      password: "Test123!",
      token: linkToken,
    });

    expect(response.status).toBe(403);
    expect(h.createSession).not.toHaveBeenCalled();
  });
});

describe("an address stored under another spelling of the mailbox", () => {
  const TYPED = "alicesmith@gmail.com";
  const STORED = "alice.smith@gmail.com";
  const PASSWORD = "Test123!";
  const MEMBER_ROLE = 2;

  const setup = async (emails: string[], address = TYPED, viaLink = false) => {
    const password = await new PasswordModel().encryptPassword(PASSWORD);
    const { db, rows } = createMemoryDb([
      [core_roles, [{ default: true, id: MEMBER_ROLE, root: false }]],
      [
        core_users,
        emails.map((email, index) => ({
          authRevision: 0,
          email,
          emailVerified: true,
          id: 7 + index,
          name: `Member ${index}`,
          nameCode: `member-${index}`,
          password,
          roleId: MEMBER_ROLE,
        })),
      ],
      [core_users_sso, []],
      [core_secrets, []],
    ]);
    const h = harness({
      database: db,
      storesAccounts: true,
      user: { ...PROVIDER_USER, email: viaLink ? null : address },
    });

    return {
      ...h,
      /** Up to the answer that knows the address, whoever vouches for it. */
      arrive: async () => {
        const response = await h.signIn();
        if (!viaLink) return response;
        expect(response.status).toBe(202);
        const sent = await h.postJson("/pending/google/email", {
          email: address,
        });
        expect(sent.status).toBe(201);

        return await h.postJson("/pending/google/confirm", {
          token: h.lastToken(),
        });
      },
      connections: () =>
        rows(core_users_sso).map(({ providerAccountId, userId }) => [
          userId,
          providerAccountId,
        ]),
      db,
      hold: async (userId: number) => {
        await db.transaction(async tx =>
          insertAccountHold(tx as Context["var"]["db"], {
            actor: { type: "system" },
            reason: "security",
            userId,
          }),
        );
      },
      link: async (offer: Response, password: string) =>
        await h.postJson("/google/link", {
          password,
          token: ((await offer.json()) as { linkToken: string }).linkToken,
        }),
      members: () => rows(core_users).map(({ email }) => email),
    };
  };

  describe.each([
    ["the provider's email", false],
    ["an emailed link", true],
  ])("confirmed through %s", (_, viaLink) => {
    it("connects the account only with its password", async () => {
      const h = await setup([STORED], TYPED, viaLink);
      const offer = await h.arrive();
      expect(offer.status).toBe(409);
      expect(await offer.clone().json()).toMatchObject({ email: STORED });
      expect(h.connections()).toEqual([]);

      const wrong = await h.link(offer.clone(), "Wrong123!");
      expect([wrong.status, h.connections()]).toEqual([403, []]);
      expect(h.createSession).not.toHaveBeenCalled();

      const right = await h.link(offer, PASSWORD);
      expect([right.status, h.connections()]).toEqual([
        201,
        [[7, "google-alice"]],
      ]);
      expect(h.createSession).toHaveBeenCalledExactlyOnceWith(7);
      expect(h.members()).toEqual([STORED]);
    });

    it("offers nothing when it could be one of several accounts", async () => {
      const h = await setup([STORED, "a.licesmith@gmail.com"], TYPED, viaLink);

      const response = await h.arrive();

      expect(response.status).toBe(409);
      expect(await response.text()).not.toContain("linkToken");
      expect([h.connections(), h.members().length]).toEqual([[], 2]);
      expect(h.createSession).not.toHaveBeenCalled();
    });

    it("signs up somebody else where a dot makes another mailbox", async () => {
      const h = await setup(["j.an@outlook.com"], "jan@outlook.com", viaLink);

      expect((await h.arrive()).status).toBe(200);
      expect(h.members()).toEqual(["j.an@outlook.com", "jan@outlook.com"]);
      expect(h.connections()).toEqual([[8, "google-alice"]]);
    });
  });

  it("says nothing about an account on hold", async () => {
    const h = await setup([STORED]);
    await h.hold(7);

    const response = await h.arrive();

    expect(response.status).toBe(403);
    expect(await response.text()).toBe("");
    expect([h.connections(), h.members()]).toEqual([[], [STORED]]);
  });

  it("answers a request for a link as always, and sends none to an account on hold", async () => {
    const h = await setup([STORED], TYPED, true);
    await h.hold(7);
    await h.signIn();

    const response = await h.postJson("/pending/google/email", {
      email: TYPED,
    });

    expect([response.status, await response.text()]).toEqual([201, ""]);
    expect(h.send).not.toHaveBeenCalled();
  });

  it("refuses a link opened after the account was put on hold", async () => {
    const h = await setup([STORED], TYPED, true);
    await h.signIn();
    await h.postJson("/pending/google/email", { email: TYPED });
    await h.hold(7);

    const response = await h.postJson("/pending/google/confirm", {
      token: h.lastToken(),
    });

    expect([response.status, await response.text()]).toEqual([403, ""]);
    expect([h.connections(), h.members()]).toEqual([[], [STORED]]);
  });

  it("drops an offer once the account has another mailbox", async () => {
    const h = await setup([STORED]);
    const offer = await h.arrive();
    await h.db.update(core_users).set({ email: "alice@example.test" });

    expect((await h.link(offer, PASSWORD)).status).toBe(403);
    expect(h.connections()).toEqual([]);
  });
});

describe("two first sign-ins of one visitor at once", () => {
  const setup = () => {
    const { db, rows } = createMemoryDb([
      [core_roles, [{ default: true, id: 2, root: false }]],
      [
        core_users,
        [{ email: "first@example.test", id: 1, name: "First", nameCode: "1" }],
      ],
      [core_users_sso, []],
      [core_secrets, []],
    ]);
    const h = harness({ database: db, storesAccounts: true });
    const { createAccount } = SSOModel.prototype;
    const signUp = vi.spyOn(SSOModel.prototype, "createAccount");

    return { ...h, createAccount, db, rows, signUp };
  };

  it("end in one account, which both are signed in to", async () => {
    const h = setup();
    const states = [await h.start(), await h.start()];

    const responses = await Promise.all(
      states.map(async state => await h.callback(state)),
    );

    expect(responses.map(({ status }) => status)).toEqual([200, 200]);
    // Neither saw the other's account before it tried.
    expect(h.signUp).toHaveBeenCalledTimes(2);
    const [, member, ...others] = h.rows(core_users);
    expect(others).toEqual([]);
    expect(h.createSession.mock.calls).toEqual([[member.id], [member.id]]);
    expect(h.rows(core_users_sso)).toHaveLength(1);
  });

  it("stop at an address that somebody else took meanwhile", async () => {
    const h = setup();
    h.signUp.mockImplementationOnce(async function (this: SSOModel, account) {
      await h.db.insert(core_users).values({
        avatarColor: "000000",
        email: "alice@example.test",
        name: "Somebody",
        nameCode: "somebody",
        roleId: 2,
      });

      return await h.createAccount.call(this, account);
    });

    const response = await h.signIn();

    expect(response.status).toBe(409);
    expect(await response.text()).not.toContain("linkToken");
    expect(h.rows(core_users_sso)).toEqual([]);
    expect(h.createSession).not.toHaveBeenCalled();
  });
});

describe("signing in with a signed answer (Steam)", () => {
  const LINKED = new Map([
    [
      `steam:${STEAM_ID}`,
      { email: "alice@example.test", emailVerified: false, userId: 7 },
    ],
  ]);

  it("signs the connected member in without touching their account", async () => {
    stubSteam();
    const h = harness({ linked: LINKED });

    const response = await h.signInWithSteam();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: 7 });
    expect(h.createSession).toHaveBeenCalledWith(7);
    expect(h.createAccount).not.toHaveBeenCalled();
    expect(h.updates).toEqual([]);
    expect(h.afterSignIn).toHaveBeenCalledWith(
      expect.objectContaining({
        identity: {
          email: null,
          id: STEAM_ID,
          profile: { avatarUrl: null, firstName: null, lastName: null },
          username: null,
        },
      }),
    );
  });

  it("asks a new person for an email and creates nobody yet", async () => {
    stubSteam();
    const h = harness();

    const response = await h.signInWithSteam();

    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ email: null, emailRequired: true });
    expect(h.createAccount).not.toHaveBeenCalled();

    await h.postJson("/pending/steam/email", { email: "new@example.test" });
    const confirmed = await h.postJson("/pending/steam/confirm", {
      token: h.lastToken(),
    });

    expect(confirmed.status).toBe(200);
    expect(h.inserts.filter(({ table }) => table === core_users_sso)).toEqual([
      expect.objectContaining({
        values: {
          providerAccountId: STEAM_ID,
          providerEmail: null,
          providerId: "steam",
          providerUsername: null,
          userId: 100,
        },
      }),
    ]);
  });

  it("says so when this site cannot send the email", async () => {
    stubSteam();
    const h = harness({ emailAdapter: false });

    const response = await h.signInWithSteam();

    expect(response.status).toBe(422);
    expect(h.createAccount).not.toHaveBeenCalled();
  });

  it("ends the attempt when the visitor cancels", async () => {
    const steam = stubSteam();
    const h = harness({ linked: LINKED });
    const { answer, state } = await h.startSteam();
    const cancel = {
      "openid.mode": "cancel",
      "openid.ns": "http://specs.openid.net/auth/2.0",
    };

    const response = await h.finishSteam({ assertion: cancel, state });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "access_denied" });
    expect((await h.finishSteam({ assertion: answer, state })).status).toBe(
      400,
    );
    expect(steam).not.toHaveBeenCalled();
    expect(h.createSession).not.toHaveBeenCalled();
  });

  it("counts one of two answers that arrive together", async () => {
    const steam = stubSteam();
    const h = harness({ linked: LINKED });
    const { answer, state } = await h.startSteam();

    const responses = await Promise.all(
      [0, 1].map(async () => h.finishSteam({ assertion: answer, state })),
    );

    expect(responses.map(({ status }) => status).sort((a, b) => a - b)).toEqual(
      [200, 400],
    );
    expect(steam).toHaveBeenCalledOnce();
    expect(h.createSession).toHaveBeenCalledOnce();
  });

  it("belongs to the browser that set off, for ten minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const steam = stubSteam();
    const h = harness({ linked: LINKED });
    const elsewhere = await h.startSteam();
    h.jar.clear();
    expect(
      (
        await h.finishSteam({
          assertion: elsewhere.answer,
          state: elsewhere.state,
        })
      ).status,
    ).toBe(400);

    const late = await h.startSteam();
    vi.setSystemTime(Date.now() + 10 * 60_000 + 1);
    expect(
      (await h.finishSteam({ assertion: late.answer, state: late.state }))
        .status,
    ).toBe(400);
    expect(steam).not.toHaveBeenCalled();
  });

  it.each([
    ["says no", 400, () => steamReply("false")],
    ["is down", 502, () => new Response(null, { status: 500 })],
  ])("starts no session when Steam %s", async (_, status, reply) => {
    stubSteam(reply);
    const h = harness({ linked: LINKED });

    expect((await h.signInWithSteam()).status).toBe(status);
    expect(h.createSession).not.toHaveBeenCalled();
    expect(h.afterSignIn).not.toHaveBeenCalled();
  });

  it("takes only the kind of answer the provider's adapter gives", async () => {
    const steam = stubSteam();
    const h = harness({
      linked: new Map([...LINKED, ...RETURNING]),
    });
    const google = await h.start("google");
    const { answer, state } = await h.startSteam();

    expect(
      (await h.finishSteam({ assertion: answer, state: google }, "google"))
        .status,
    ).toBe(400);
    expect((await h.callback(state, { providerId: "steam" })).status).toBe(400);
    expect(h.google.fetchToken).not.toHaveBeenCalled();
    expect(steam).not.toHaveBeenCalled();
    expect(h.createSession).not.toHaveBeenCalled();
  });

  it.each<[string, (answer: object, state: string) => object]>([
    [
      "a code beside it",
      (assertion, state) => ({ assertion, code: "c", state }),
    ],
    ["no state", assertion => ({ assertion })],
    [
      "a foreign field",
      (assertion, state) => ({
        assertion: { ...assertion, other: "x" },
        state,
      }),
    ],
  ])("refuses a body with %s before the attempt is used", async (_, bodyOf) => {
    stubSteam();
    const h = harness({ linked: LINKED });
    const { answer, state } = await h.startSteam();

    expect((await h.finishSteam(bodyOf(answer, state))).status).toBe(400);
    expect((await h.finishSteam({ assertion: answer, state })).status).toBe(
      200,
    );
  });
});
