import type { RequestServerOptions } from "@tanstack/react-start";

import {
  encodeSsoAssertion,
  hasSsoAssertion,
  readSsoAssertion,
  SSO_ASSERTION_PARAM,
} from "@vitnode/api/lib/shared/sso-assertion";

import { SSO_CALLBACK_PATH } from "./sso-form-post";

type SsoAssertionContext = Pick<
  RequestServerOptions<unknown, unknown>,
  "handlerType" | "next" | "request"
>;

/** The callback page's address for an OpenID 2.0 answer, or for one that can't be one. */
const callbackSearch = (params: URLSearchParams): URLSearchParams => {
  const states = params.getAll("state");
  const assertion = readSsoAssertion(params);
  // One attempt, one kind of answer: a code or an error beside it is neither.
  if (
    !assertion ||
    states.length !== 1 ||
    params.has("code") ||
    params.has("error")
  ) {
    return new URLSearchParams({ error: "invalid_response" });
  }

  return new URLSearchParams({
    [SSO_ASSERTION_PARAM]: encodeSsoAssertion(assertion),
    state: states[0],
  });
};

/**
 * Hands an OpenID 2.0 provider's answer (Steam's) to the SSO callback page as
 * one parameter. The router reads a query its own way - a value of digits
 * becomes a number, a repeated one a list - and a provider only confirms the
 * exact strings it signed, so they are read here, from the request itself.
 *
 * Nothing is trusted here. The page's address holds a one-time answer, code or
 * state whatever the provider, so the page never sends it on as a referrer.
 */
export const runSsoAssertion = async ({
  handlerType,
  next,
  request,
}: SsoAssertionContext) => {
  const url = new URL(request.url);
  if (
    handlerType !== "router" ||
    request.method !== "GET" ||
    !SSO_CALLBACK_PATH.test(url.pathname)
  ) {
    return await next();
  }

  if (hasSsoAssertion(url.searchParams)) {
    return new Response(null, {
      headers: {
        "Cache-Control": "no-store",
        Location: `${url.pathname}?${callbackSearch(url.searchParams).toString()}`,
        "Referrer-Policy": "no-referrer",
      },
      status: 303,
    });
  }

  const result = await next();
  result.response.headers.set("Referrer-Policy", "strict-origin");

  return result;
};
