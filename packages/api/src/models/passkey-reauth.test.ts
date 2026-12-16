import type { Context } from "hono";

import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createMemoryPasskeyStore } from "@/tests/passkey-store";
import { SESSION_AUTHORIZATION } from "@/tests/sessions";
import { createSoftwareAuthenticator } from "@/tests/webauthn";

import { PasskeyError, PasskeyModel } from "./passkey";

const ORIGIN = "https://community.example.com";
const RP_ID = "example.com";
const ADMIN_ID = 7;
const OTHER_ID = 8;
const SESSION_ID = 41;
const COOKIE = `${SESSION_AUTHORIZATION.cookieName}_passkey_admin_reauth`;

type Authenticator = ReturnType<typeof createSoftwareAuthenticator>;

const setup = () => {
  const store = createMemoryPasskeyStore();
  vi.spyOn(PasskeyModel.prototype, "store", "get").mockReturnValue(store.store);

  const enroll = async (userId: number) => {
    const authenticator = createSoftwareAuthenticator({
      origin: ORIGIN,
      rpId: RP_ID,
    });
    await store.store.createPasskey({
      aaguid: null,
      backedUp: true,
      counter: 0,
      credentialId: authenticator.credentialId,
      deviceType: "multiDevice",
      name: "Laptop",
      publicKey: authenticator.publicKey,
      transports: [],
      userId,
      webauthnUserId: `handle-${userId}`,
    });

    return authenticator;
  };

  const app = new Hono();
  let outcome: unknown;
  app.post("/:step", async c => {
    c.set("core", {
      authorization: {
        ...SESSION_AUTHORIZATION,
        passkeys: {
          enabled: true,
          origins: [ORIGIN],
          rpId: RP_ID,
          rpName: "Test",
        },
      },
    } as unknown as Context["var"]["core"]);
    c.set("events", { emit: vi.fn() } as unknown as Context["var"]["events"]);
    const model = new PasskeyModel(c);
    const body = await c.req.json<{
      adminSessionId: number;
      response?: unknown;
      userId: number;
    }>();
    try {
      outcome =
        c.req.param("step") === "options"
          ? await model.reauthenticationOptions(body)
          : (await model.verifyReauthentication(
              body.response as Parameters<
                PasskeyModel["verifyReauthentication"]
              >[0],
              body,
            ),
            "verified");
    } catch (error) {
      outcome = error instanceof PasskeyError ? error.code : error;
    }

    return c.body(null, 204);
  });

  const call = async (step: string, body: object, cookie?: string) => {
    const response = await app.request(`/${step}`, {
      body: JSON.stringify(body),
      headers: {
        "content-type": "application/json",
        ...(cookie ? { cookie } : {}),
      },
      method: "POST",
    });
    const setCookie = response.headers
      .getSetCookie()
      .find(value => value.startsWith(`${COOKIE}=`));

    return { cookie: setCookie?.split(";")[0], outcome };
  };

  /** Options for one session, then an assertion, possibly on another binding. */
  const ceremony = async (
    authenticator: Authenticator,
    {
      optionsFor = { adminSessionId: SESSION_ID, userId: ADMIN_ID },
      overrides,
      verifyAs = { adminSessionId: SESSION_ID, userId: ADMIN_ID },
    }: {
      optionsFor?: { adminSessionId: number; userId: number };
      overrides?: Parameters<Authenticator["getAssertion"]>[0]["overrides"];
      verifyAs?: { adminSessionId: number; userId: number };
    } = {},
  ) => {
    const options = await call("options", optionsFor);
    const { challenge } = options.outcome as { challenge: string };
    const response = authenticator.getAssertion({ challenge, overrides });
    const verified = await call(
      "verify",
      { ...verifyAs, response },
      options.cookie,
    );

    return { cookie: options.cookie, response, verified: verified.outcome };
  };

  return { call, ceremony, enroll, store };
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("AdminCP passkey confirmation", () => {
  it("offers only the administrator's own credentials, with user verification", async () => {
    const h = setup();
    const own = await h.enroll(ADMIN_ID);
    await h.enroll(OTHER_ID);

    const { outcome } = await h.call("options", {
      adminSessionId: SESSION_ID,
      userId: ADMIN_ID,
    });

    expect(outcome).toMatchObject({
      allowCredentials: [expect.objectContaining({ id: own.credentialId })],
      userVerification: "required",
    });
    expect(
      (outcome as { allowCredentials: unknown[] }).allowCredentials,
    ).toHaveLength(1);
  });

  it("verifies an assertion answering this session's challenge", async () => {
    const h = setup();

    expect((await h.ceremony(await h.enroll(ADMIN_ID))).verified).toBe(
      "verified",
    );
  });

  it("refuses a challenge issued to another session", async () => {
    const h = setup();
    const authenticator = await h.enroll(ADMIN_ID);

    const { verified } = await h.ceremony(authenticator, {
      verifyAs: { adminSessionId: SESSION_ID + 1, userId: ADMIN_ID },
    });

    expect(verified).toBe("invalid_challenge");
  });

  it("refuses another account's passkey", async () => {
    const h = setup();
    await h.enroll(ADMIN_ID);
    const intruder = await h.enroll(OTHER_ID);

    expect((await h.ceremony(intruder)).verified).toBe("verification_failed");
  });

  it("refuses an assertion without user verification", async () => {
    const h = setup();
    const authenticator = await h.enroll(ADMIN_ID);

    const { verified } = await h.ceremony(authenticator, {
      overrides: { userVerified: false },
    });

    expect(verified).toBe("verification_failed");
  });

  it("refuses the wrong origin", async () => {
    const h = setup();
    const authenticator = await h.enroll(ADMIN_ID);

    const { verified } = await h.ceremony(authenticator, {
      overrides: { origin: "https://evil.example.net" },
    });

    expect(verified).toBe("verification_failed");
  });

  it("uses a challenge once", async () => {
    const h = setup();
    const authenticator = await h.enroll(ADMIN_ID);
    const first = await h.ceremony(authenticator);
    expect(first.verified).toBe("verified");

    const replay = await h.call(
      "verify",
      {
        adminSessionId: SESSION_ID,
        response: first.response,
        userId: ADMIN_ID,
      },
      first.cookie,
    );

    expect(replay.outcome).toBe("invalid_challenge");
  });

  it("lets a challenge expire after two minutes", async () => {
    vi.useFakeTimers({
      now: new Date("2026-12-16T12:00:00Z"),
      toFake: ["Date"],
    });
    const h = setup();
    const authenticator = await h.enroll(ADMIN_ID);
    const options = await h.call("options", {
      adminSessionId: SESSION_ID,
      userId: ADMIN_ID,
    });
    const { challenge } = options.outcome as { challenge: string };

    vi.setSystemTime(new Date("2026-12-16T12:02:00Z"));
    const verified = await h.call(
      "verify",
      {
        adminSessionId: SESSION_ID,
        response: authenticator.getAssertion({ challenge }),
        userId: ADMIN_ID,
      },
      options.cookie,
    );

    expect(verified.outcome).toBe("invalid_challenge");
  });

  it("is not answered by a sign-in challenge", async () => {
    const h = setup();
    const authenticator = await h.enroll(ADMIN_ID);
    const options = await h.call("options", {
      adminSessionId: SESSION_ID,
      userId: ADMIN_ID,
    });
    const { challenge } = options.outcome as { challenge: string };

    // The same token under the sign-in cookie is not read at all.
    const verified = await h.call(
      "verify",
      {
        adminSessionId: SESSION_ID,
        response: authenticator.getAssertion({ challenge }),
        userId: ADMIN_ID,
      },
      options.cookie?.replace("_admin_reauth=", "_admin_sign_in="),
    );

    expect(verified.outcome).toBe("invalid_challenge");
  });
});
