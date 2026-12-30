import { describe, expect, it } from "vitest";

import { parseSsoCallback } from "./contract";
import { sanitizeReturnTo } from "./return-to";
import {
  normalizeLoginSearch,
  normalizeSsoCallbackSearch,
} from "./route-search";

describe("normalizeLoginSearch", () => {
  it("keeps a target as it arrived, byte for byte", () => {
    // The value has to survive a round trip through the stringifier, or the
    // server's canonical-location check answers a 307.
    expect(
      normalizeLoginSearch({ returnTo: "/settings/security?tab=1" }),
    ).toEqual({ returnTo: "/settings/security?tab=1" });
  });

  it("drops a value that cannot be a target, as an absent key", () => {
    // An absent key rather than `returnTo: undefined`, so the router has nothing
    // to write back and the URL settles to a clean `/login`.
    for (const returnTo of [123, "", null, true, {}, []]) {
      expect(normalizeLoginSearch({ returnTo })).not.toHaveProperty("returnTo");
    }
  });

  it("does not reject a crafted target - it keeps it for sanitizeReturnTo", () => {
    // Rejecting would render the error boundary instead of the login form.
    const search = normalizeLoginSearch({
      returnTo: "https://evil.example.com",
    });

    expect(search.returnTo).toBe("https://evil.example.com");
    // ...and the value is refused where it is actually used.
    expect(sanitizeReturnTo(search.returnTo)).toBe("/");
  });

  it("ignores everything else in the query", () => {
    expect(
      normalizeLoginSearch({ returnTo: "/files", utm_source: "x" }),
    ).toEqual({ returnTo: "/files" });
  });

  it("answers an empty object for an empty query", () => {
    expect(normalizeLoginSearch({})).toEqual({});
  });
});

describe("normalizeSsoCallbackSearch", () => {
  it("keeps the approval half", () => {
    expect(normalizeSsoCallbackSearch({ code: "abc", state: "xyz" })).toEqual({
      code: "abc",
      state: "xyz",
    });
  });

  it("keeps the denial half", () => {
    expect(normalizeSsoCallbackSearch({ error: "access_denied" })).toEqual({
      error: "access_denied",
    });
  });

  it("keeps both when a provider sends both", () => {
    // OAuth allows it, and `parseSsoCallback` prefers the error.
    expect(
      normalizeSsoCallbackSearch({ code: "abc", error: "consent_required" }),
    ).toEqual({ code: "abc", error: "consent_required" });
  });

  it("drops an all-digit state rather than failing the route", () => {
    // `?state=48291` reaches `validateSearch` as a number. A schema that threw
    // would render the error boundary in the middle of a sign-in; dropping it
    // answers `invalid_callback`, the "try again" screen.
    expect(normalizeSsoCallbackSearch({ code: "abc", state: 48291 })).toEqual({
      code: "abc",
    });
  });

  it("hands parseSsoCallback something it can classify, whatever arrived", () => {
    const invalid = { ok: false, reason: "invalid_callback" };
    const cases: [Record<string, unknown>, object][] = [
      [{}, invalid],
      [{ error: "access_denied" }, { ok: false, reason: "access_denied" }],
      [{ code: 1, state: 2 }, invalid],
      [
        { code: "abc", state: "xyz" },
        {
          ok: true,
          params: { code: "abc", providerId: "google", state: "xyz" },
        },
      ],
      [{ code: null, error: "", state: undefined }, invalid],
    ];

    for (const [query, expected] of cases) {
      expect(
        parseSsoCallback({
          providerId: "google",
          query: normalizeSsoCallbackSearch(query),
        }),
      ).toEqual(expected);
    }
  });

  it("answers an empty object for an empty query", () => {
    expect(normalizeSsoCallbackSearch({})).toEqual({});
  });
});
