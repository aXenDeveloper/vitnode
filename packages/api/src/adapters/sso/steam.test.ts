import { HTTPException } from "hono/http-exception";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SsoAssertion } from "@/lib/shared/sso-assertion";

import { SSOCancelledError } from "@/models/sso";
import {
  STEAM_ID,
  steamAnswer,
  steamReply,
  steamStateOf,
  stubSteam,
} from "@/tests/steam";

import { SteamSSOApiPlugin } from "./steam";

const ENDPOINT = "https://steamcommunity.com/openid/login";
const STATE = "state-1";
const NOW = new Date("2026-12-23T12:00:00.000Z");
const MINUTE = 60_000;

const adapter = SteamSSOApiPlugin();
const urlFor = (state = STATE) =>
  adapter.getUrl({
    codeChallenge: "challenge",
    codeChallengeMethod: "S256",
    nonce: "nonce-1",
    state,
  });
const returnTo = (state = STATE) =>
  new URL(urlFor(state)).searchParams.get("openid.return_to") ?? "";
const verify = async (assertion: SsoAssertion, state = STATE) =>
  await adapter.verifyAssertion(assertion, { state });

const statusOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return error instanceof HTTPException ? error.status : error;
  }

  return "resolved";
};

const nonceAt = (offset: number) =>
  `${new Date(NOW.getTime() + offset).toISOString().slice(0, 19)}Zunique`;
const claimed = (id: string) => ({ claimed_id: id, identity: id });
const byId = (id: string) =>
  claimed(`https://steamcommunity.com/openid/id/${id}`);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.stubEnv("VITNODE_WEB_URL", "https://forum.example");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("sending the visitor to Steam", () => {
  it.each([
    ["https://forum.example", "https://forum.example/"],
    ["https://example.com/community", "https://example.com/community/"],
    ["https://example.com/community/", "https://example.com/community/"],
  ])("with %s asks to trust %s", (web, realm) => {
    vi.stubEnv("VITNODE_WEB_URL", web);
    const url = new URL(urlFor());

    expect(`${url.origin}${url.pathname}`).toBe(ENDPOINT);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      "openid.claimed_id": "http://specs.openid.net/auth/2.0/identifier_select",
      "openid.identity": "http://specs.openid.net/auth/2.0/identifier_select",
      "openid.mode": "checkid_setup",
      "openid.ns": "http://specs.openid.net/auth/2.0",
      "openid.realm": realm,
      "openid.return_to": `${realm}login/sso/steam?state=${STATE}`,
    });
    expect(steamStateOf(url.href)).toBe(STATE);
  });

  it("refuses plain HTTP in production only", () => {
    vi.stubEnv("VITNODE_WEB_URL", "http://forum.example");
    expect(() => urlFor()).not.toThrow();

    vi.stubEnv("NODE_ENV", "production");
    expect(() => urlFor()).toThrow(/HTTPS/);
  });
});

describe("an answer Steam confirms", () => {
  it("names the account by its whole SteamID64, as text, and nothing else", async () => {
    stubSteam();

    expect(await verify(steamAnswer(returnTo()))).toEqual({
      email: null,
      emailVerified: false,
      id: STEAM_ID,
    });
    expect(String(Number(STEAM_ID))).not.toBe(STEAM_ID);
  });

  it("is sent back to the pinned address once, unchanged but for the mode", async () => {
    const steam = stubSteam();
    const answer = steamAnswer(returnTo());

    await verify(answer);

    expect(steam).toHaveBeenCalledOnce();
    const [url, init] = steam.mock.calls[0] ?? [];
    expect(url).toBe(ENDPOINT);
    expect(init).toMatchObject({
      method: "POST",
      redirect: "manual",
      signal: expect.any(AbortSignal),
    });
    expect(Object.fromEntries(init?.body as URLSearchParams)).toEqual({
      ...answer,
      "openid.mode": "check_authentication",
    });
  });

  it.each([
    [
      "the documentation's http form",
      claimed(`http://steamcommunity.com/openid/id/${STEAM_ID}`),
      STEAM_ID,
    ],
    ["the first account", byId("76561197960265729"), "76561197960265729"],
    ["the last account", byId("76561202255233023"), "76561202255233023"],
  ])("may name %s", async (_, overrides, id) => {
    stubSteam();

    expect((await verify(steamAnswer(returnTo(), overrides))).id).toBe(id);
  });

  it.each([-10 * MINUTE, 5 * MINUTE])(
    "may be %i ms away from this clock",
    async offset => {
      stubSteam();
      const answer = steamAnswer(returnTo(), {
        response_nonce: nonceAt(offset),
      });

      expect(await statusOf(verify(answer))).toBe("resolved");
    },
  );
});

describe("an answer refused without asking Steam", () => {
  const without = (field: string) => ({
    signed:
      "op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle"
        .split(",")
        .filter(name => name !== field)
        .join(","),
  });

  it.each<[string, Record<string, string | undefined>]>([
    ["another namespace", { ns: "http://openid.net/signon/1.1" }],
    ["another mode", { mode: "setup_needed" }],
    ["another endpoint", { op_endpoint: "https://evil.example/openid/login" }],
    ["another site's return address", { return_to: "https://evil.example/" }],
    ["no return address", { return_to: undefined }],
    [
      "two accounts",
      { identity: "https://steamcommunity.com/openid/id/76561198000000002" },
    ],
    ["another host", claimed(`https://evil.example/openid/id/${STEAM_ID}`)],
    [
      "a host that only starts like Steam's",
      claimed(`https://steamcommunity.com.evil.example/openid/id/${STEAM_ID}`),
    ],
    [
      "something after the id",
      claimed(`https://steamcommunity.com/openid/id/${STEAM_ID}/`),
    ],
    ["a short id", byId("7656119800000000")],
    ["an id below the range", byId("76561197960265728")],
    ["an id above the range", byId("76561202255233024")],
    ["no signature", { sig: undefined }],
    ["an empty signature", { sig: "" }],
    ["no list of signed fields", { signed: undefined }],
    ["a signed field that is missing", { assoc_handle: undefined }],
    ["a field signed twice", { signed: `${without("").signed},claimed_id` }],
    ["a nonce without a time", { response_nonce: "unique" }],
    [
      "a nonce with an impossible time",
      { response_nonce: "2026-13-40T99:00:00Zx" },
    ],
    [
      "a nonce that is too long",
      { response_nonce: nonceAt(0) + "x".repeat(255) },
    ],
    ["an old nonce", { response_nonce: nonceAt(-10 * MINUTE - 1000) }],
    ["a nonce from the future", { response_nonce: nonceAt(5 * MINUTE + 1000) }],
    ...[
      "op_endpoint",
      "claimed_id",
      "identity",
      "return_to",
      "response_nonce",
      "assoc_handle",
    ].map((field): [string, Record<string, string>] => [
      `an unsigned ${field}`,
      without(field),
    ]),
  ])("with %s", async (_, overrides) => {
    const steam = stubSteam();

    expect(await statusOf(verify(steamAnswer(returnTo(), overrides)))).toBe(
      400,
    );
    expect(steam).not.toHaveBeenCalled();
  });

  it("for another attempt", async () => {
    const steam = stubSteam();

    expect(
      await statusOf(verify(steamAnswer(returnTo("state-2")), "state-1")),
    ).toBe(400);
    expect(steam).not.toHaveBeenCalled();
  });

  it("when the visitor cancelled", async () => {
    const steam = stubSteam();

    await expect(
      verify({
        "openid.mode": "cancel",
        "openid.ns": "http://specs.openid.net/auth/2.0",
      }),
    ).rejects.toBeInstanceOf(SSOCancelledError);
    expect(steam).not.toHaveBeenCalled();
  });
});

describe("what Steam replies", () => {
  it("counts a no as a no", async () => {
    stubSteam(() => steamReply("false"));

    expect(await statusOf(verify(steamAnswer(returnTo())))).toBe(400);
  });

  it.each<[string, () => Response]>([
    ["an error", () => new Response("down", { status: 503 })],
    [
      "a redirect",
      () =>
        new Response(null, {
          headers: { location: "https://evil.example" },
          status: 302,
        }),
    ],
    ["nothing", () => new Response("")],
    ["a page", () => new Response("<html>is_valid:true</html>")],
    ["another namespace", () => new Response("ns:other\nis_valid:true\n")],
    ["neither yes nor no", () => steamReply("TRUE")],
    ["yes and no", () => steamReply("true\nis_valid:false")],
    [
      "too much",
      () =>
        new Response(
          `ns:http://specs.openid.net/auth/2.0\nis_valid:true\nx:${"x".repeat(5000)}\n`,
        ),
    ],
  ])("treats %s as an outage, without trying again", async (_, reply) => {
    const steam = stubSteam(reply);

    expect(await statusOf(verify(steamAnswer(returnTo())))).toBe(502);
    expect(steam).toHaveBeenCalledOnce();
  });

  it("gives up when Steam is too slow", async () => {
    const timeout = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValue(AbortSignal.abort());
    stubSteam(init => {
      init.signal?.throwIfAborted();

      return steamReply("true");
    });

    expect(await statusOf(verify(steamAnswer(returnTo())))).toBe(502);
    expect(timeout).toHaveBeenCalledWith(10_000);
    timeout.mockRestore();
  });
});
