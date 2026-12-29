import { describe, expect, it, vi } from "vitest";

import { parseSsoCallback } from "../auth/contract";
import { normalizeSsoCallbackSearch } from "../auth/route-search";
import { runSsoAssertion } from "./sso-assertion";

type Context = Parameters<typeof runSsoAssertion>[0];

const ANSWER =
  "openid.ns=http%3A%2F%2Fspecs.openid.net%2Fauth%2F2.0&openid.mode=id_res&openid.assoc_handle=12345678901234567890&openid.sig=a%2Bb%2Fc%3D";

const get = async (
  path: string,
  { handlerType = "router", method = "GET" } = {},
) => {
  const page = new Response("page", {
    headers: { "referrer-policy": "strict-origin-when-cross-origin" },
  });
  const next = vi.fn(async () => Promise.resolve({ response: page }));
  const result = await runSsoAssertion({
    handlerType: handlerType as Context["handlerType"],
    next: next as unknown as Context["next"],
    request: new Request(`https://forum.example${path}`, { method }),
  });

  return { next, page, redirect: result instanceof Response ? result : null };
};

const targetOf = (redirect: null | Response) =>
  new URL(redirect?.headers.get("location") ?? "", "https://forum.example");

describe("an OpenID 2.0 answer in the callback's address", () => {
  it.each(["/login/sso/steam", "/pl/login/sso/steam"])(
    "at %s reaches the page with every value as Steam sent it",
    async path => {
      const { next, redirect } = await get(`${path}?state=s-1&${ANSWER}`);
      const target = targetOf(redirect);

      expect(next).not.toHaveBeenCalled();
      expect(redirect?.status).toBe(303);
      expect(redirect?.headers.get("cache-control")).toBe("no-store");
      expect(redirect?.headers.get("referrer-policy")).toBe("no-referrer");
      expect(target.pathname).toBe(path);
      expect([...target.searchParams.keys()].sort()).toEqual([
        "openid",
        "state",
      ]);
      expect(
        parseSsoCallback({
          providerId: "steam",
          query: normalizeSsoCallbackSearch(
            Object.fromEntries(target.searchParams),
          ),
        }),
      ).toEqual({
        ok: true,
        params: {
          assertion: {
            "openid.assoc_handle": "12345678901234567890",
            "openid.mode": "id_res",
            "openid.ns": "http://specs.openid.net/auth/2.0",
            "openid.sig": "a+b/c=",
          },
          providerId: "steam",
          state: "s-1",
        },
      });
    },
  );

  it.each([
    ["a field that repeats", `state=s&${ANSWER}&openid.sig=x`],
    ["two states", `state=s&state=t&${ANSWER}`],
    ["no state", ANSWER],
    ["a code beside it", `state=s&code=c&${ANSWER}`],
    ["an error beside it", `state=s&error=access_denied&${ANSWER}`],
    ["a value that is too long", `state=s&openid.sig=${"a".repeat(3000)}`],
  ])("is dropped with %s", async (_, query) => {
    const { redirect } = await get(`/login/sso/steam?${query}`);

    expect(targetOf(redirect).search).toBe("?error=invalid_response");
  });
});

it("lets a code through untouched, and keeps its address out of referrers", async () => {
  const { next, page, redirect } = await get(
    "/login/sso/google?code=c-1&state=s-1",
  );

  expect(redirect).toBeNull();
  expect(next).toHaveBeenCalledOnce();
  expect(page.headers.get("referrer-policy")).toBe("strict-origin");
});

it.each([
  ["another page", `/login?${ANSWER}`, {}],
  ["a POST", `/login/sso/steam?${ANSWER}`, { method: "POST" }],
  [
    "a server function",
    `/login/sso/steam?${ANSWER}`,
    { handlerType: "serverFn" },
  ],
])("leaves %s alone", async (_, path, options) => {
  const { next, page, redirect } = await get(path, options);

  expect(redirect).toBeNull();
  expect(next).toHaveBeenCalledOnce();
  expect(page.headers.get("referrer-policy")).toBe(
    "strict-origin-when-cross-origin",
  );
});
