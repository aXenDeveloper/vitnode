import { vi } from "vitest";

import type { SsoAssertion } from "@/lib/shared/sso-assertion";

/** Larger than `Number.MAX_SAFE_INTEGER`: as a number it would end in `...002`. */
export const STEAM_ID = "76561198000000001";

const NS = "http://specs.openid.net/auth/2.0";

/** The state inside the return address of a Steam authorization URL. */
export const steamStateOf = (url: string): string =>
  new URL(
    new URL(url).searchParams.get("openid.return_to") ?? "",
  ).searchParams.get("state") ?? "";

/** What Steam sends back for `returnTo`, now. `undefined` in `overrides` drops a field. */
export const steamAnswer = (
  returnTo: string,
  overrides: Record<string, string | undefined> = {},
): SsoAssertion => {
  const claimedId = `https://steamcommunity.com/openid/id/${STEAM_ID}`;
  const fields: Record<string, string | undefined> = {
    assoc_handle: "1234567890",
    claimed_id: claimedId,
    identity: claimedId,
    mode: "id_res",
    ns: NS,
    op_endpoint: "https://steamcommunity.com/openid/login",
    response_nonce: `${new Date().toISOString().slice(0, 19)}Zq+/=1`,
    return_to: returnTo,
    sig: "aB+/cd1234567890abcdefghijk=",
    signed:
      "signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle",
    ...overrides,
  };

  return Object.fromEntries(
    Object.entries(fields).flatMap(([name, value]) =>
      value === undefined ? [] : [[`openid.${name}`, value]],
    ),
  );
};

export const steamReply = (isValid: string) =>
  new Response(`ns:${NS}\nis_valid:${isValid}\n`);

/** Stands in for Steam's endpoint and records what it is asked. */
export const stubSteam = (
  answer: (init: RequestInit) => Promise<Response> | Response = () =>
    steamReply("true"),
) => {
  const fetch = vi.fn(async (_url: string, init: RequestInit) =>
    Promise.resolve(answer(init)),
  );
  vi.stubGlobal("fetch", fetch);

  return fetch;
};
