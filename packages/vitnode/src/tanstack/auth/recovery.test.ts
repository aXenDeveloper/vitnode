import {
  defaultParseSearch,
  defaultStringifySearch,
} from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import {
  knownMiddlewareConfig,
  UNKNOWN_MIDDLEWARE_CONFIG,
} from "./middleware-config";
import {
  normalizePasswordResetSearch,
  passwordRecoveryAvailability,
  passwordResetMode,
} from "./recovery";

/** What the API actually puts in a recovery email: 32 random bytes, base64url. */
const TOKEN = "PSyRy0nQ0hRnfx3iCYldQ40mBLU9lqfDWtvNhrTsJI4";

describe("the reset-password search schema", () => {
  it("keeps a well-formed recovery link", () => {
    // `?userId=123` reaches `validateSearch` as a *number*: TanStack parses each
    // value with `JSON.parse`.
    expect(normalizePasswordResetSearch({ token: TOKEN, userId: 123 })).toEqual(
      { token: TOKEN, userId: 123 },
    );
  });

  it("never coerces the account id, so the URL round-trips", () => {
    // A string `'123'` would serialise back as `?userId=%22123%22`, a different
    // location than the one that arrived, which the server's canonical-href
    // check answers with a 307.
    expect(normalizePasswordResetSearch({ userId: 123 }).userId).toBe(123);
    expect(normalizePasswordResetSearch({ userId: "123" }).userId).toBe("123");
  });

  it.each([
    ["an empty token", { token: "" }],
    ["a numeric token", { token: 123 }],
    ["a boolean token", { token: true }],
    ["a listed token", { token: [TOKEN] }],
    ["a null token", { token: null }],
  ])("drops %s rather than carrying it", (_case, input) => {
    expect(normalizePasswordResetSearch(input)).not.toHaveProperty("token");
  });

  it.each([
    ["an empty account id", { userId: "" }],
    ["a boolean account id", { userId: true }],
    ["a listed account id", { userId: ["1", "2"] }],
    ["a null account id", { userId: null }],
    ["an object account id", { userId: {} }],
  ])("drops %s rather than carrying it", (_case, input) => {
    expect(normalizePasswordResetSearch(input)).not.toHaveProperty("userId");
  });

  it("answers an empty object for a bare URL, so nothing is written back", () => {
    expect(normalizePasswordResetSearch({})).toEqual({});
  });

  it("ignores parameters it does not own", () => {
    expect(
      normalizePasswordResetSearch({ returnTo: "/x", token: TOKEN, userId: 1 }),
    ).toEqual({ token: TOKEN, userId: 1 });
  });
});

describe("a recovery URL survives the router serialising it back", () => {
  it.each([
    // The ordinary link.
    `?token=${TOKEN}&userId=123`,
    // Both trip the stringifier's "does this look like JSON?" test and are
    // returned verbatim, because neither parses.
    `?token=7${TOKEN.slice(1)}&userId=1`,
    `?token=-${TOKEN.slice(1)}&userId=1`,
    // The bare request form.
    "",
  ])("rebuilds %s unchanged", search => {
    const validated = normalizePasswordResetSearch(defaultParseSearch(search));

    expect(defaultStringifySearch(validated)).toBe(search);
  });

  it("would not, if the account id were coerced to a string", () => {
    // The reason `PasswordResetSearch.userId` is `number | string`: normalising
    // to `'123'` would send every recovery link through a 307.
    expect(defaultStringifySearch({ userId: 123 })).toBe("?userId=123");
    expect(defaultStringifySearch({ userId: "123" })).toBe("?userId=%22123%22");
  });
});

describe("which recovery screen a URL asks for", () => {
  it("reads a complete link as the change-password screen, carrying it parsed", () => {
    expect(passwordResetMode({ token: TOKEN, userId: 123 })).toEqual({
      link: { token: TOKEN, userId: 123 },
      mode: "change",
    });
  });

  it("normalises a string account id into the number the API wants", () => {
    const mode = passwordResetMode({ token: TOKEN, userId: "123" });

    expect(mode.mode).toBe("change");
    expect(mode.mode === "change" && mode.link.userId).toBe(123);
  });

  it.each([
    ["nothing at all", {}],
    ["a token with no account", { token: TOKEN }],
    ["an account with no token", { userId: 123 }],
  ])("falls back to the request screen for %s", (_case, search) => {
    expect(passwordResetMode(search)).toEqual({ mode: "request" });
  });

  it.each([
    ["a zero account id", { token: TOKEN, userId: 0 }],
    ["a negative account id", { token: TOKEN, userId: -1 }],
    ["a fractional account id", { token: TOKEN, userId: 1.5 }],
    ["a token too short to be one", { token: "abc", userId: 1 }],
    ["a token with a path separator", { token: `../${TOKEN}`, userId: 1 }],
    ["an unbounded token", { token: "a".repeat(513), userId: 1 }],
  ])("falls back to the request screen for %s", (_case, search) => {
    expect(passwordResetMode(search)).toEqual({ mode: "request" });
  });
});

/**
 * The decision layer only; what the route does with each answer would need a
 * router.
 */
describe("whether this deployment has password recovery at all", () => {
  it("follows the email adapter when the configuration was read", () => {
    expect(
      passwordRecoveryAvailability({
        isEmail: true,
        isKnown: true,
        password: true,
      }),
    ).toBe("available");
    expect(
      passwordRecoveryAvailability({
        isEmail: false,
        isKnown: true,
        password: true,
      }),
    ).toBe("disabled");
  });

  it("is off when password sign-in is switched off, email or not", () => {
    expect(
      passwordRecoveryAvailability({
        isEmail: true,
        isKnown: true,
        password: false,
      }),
    ).toBe("disabled");
  });

  /**
   * The fallback config says `isEmail: false`, so reading it as a boolean would
   * make an API outage answer 404 on this route.
   */
  it('does not read an unreadable configuration as "disabled"', () => {
    expect(passwordRecoveryAvailability(UNKNOWN_MIDDLEWARE_CONFIG)).toBe(
      "unknown",
    );
    expect(passwordRecoveryAvailability(UNKNOWN_MIDDLEWARE_CONFIG)).not.toBe(
      "disabled",
    );
  });

  it("is unknown whatever the fallback happens to guess", () => {
    // An unread configuration may not answer "available", whatever the fallback
    // guesses.
    expect(
      passwordRecoveryAvailability({
        isEmail: true,
        isKnown: false,
        password: true,
      }),
    ).toBe("unknown");
  });

  it("marks a configuration the API actually answered as known", () => {
    expect(
      knownMiddlewareConfig({
        ai: { models: [] },
        isEmail: false,
        passkeys: false,
        password: true,
        sso: [],
      }).isKnown,
    ).toBe(true);
    expect(
      passwordRecoveryAvailability(
        knownMiddlewareConfig({
          ai: { models: [] },
          isEmail: false,
          passkeys: false,
          password: true,
          sso: [],
        }),
      ),
    ).toBe("disabled");
  });

  it("leaves the fallback usable as a login configuration", () => {
    expect(UNKNOWN_MIDDLEWARE_CONFIG.isEmail).toBe(false);
    expect(UNKNOWN_MIDDLEWARE_CONFIG.sso).toEqual([]);
    expect(UNKNOWN_MIDDLEWARE_CONFIG.captcha).toBeUndefined();
  });
});
