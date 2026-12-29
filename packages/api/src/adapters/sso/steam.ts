import type { SsoAssertion } from "@/lib/shared/sso-assertion";
import type { SSOAssertionApiPlugin } from "@/models/sso";

import {
  SSO_PROVIDER_TIMEOUT_MS,
  ssoInvalidResponse,
  ssoProviderFailure,
} from "@/lib/sso-protocol";
import {
  getRedirectUri,
  SSO_ATTEMPT_TTL_MS,
  SSOCancelledError,
} from "@/models/sso";

import { STEAM_ICON } from "./icons";

const OPENID_NS = "http://specs.openid.net/auth/2.0";

/**
 * Steam's only OpenID endpoint, from https://steamcommunity.com/openid/. Pinned
 * for sending the visitor and for asking about the answer: an address in the
 * answer is compared with it and never called.
 */
const STEAM_OPENID_ENDPOINT = "https://steamcommunity.com/openid/login";

/**
 * Steam's documentation shows the claimed ID with `http`, and its answers use
 * `https`. Both name the same account; nothing else about the address may differ.
 */
const CLAIMED_ID = /^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/;

/**
 * SteamID64s of people: the public universe, an individual account, the desktop
 * instance, and a 32-bit account number from 1. Compared as text of one length,
 * since they are larger than the integers a JavaScript number holds exactly.
 */
const FIRST_STEAM_ID = "76561197960265729";
const LAST_STEAM_ID = "76561202255233023";

/** Fields that decide who signs in, and where. All have to be signed. */
const SIGNED_FIELDS = [
  "op_endpoint",
  "claimed_id",
  "identity",
  "return_to",
  "response_nonce",
  "assoc_handle",
] as const;

const NONCE = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)[\x21-\x7e]*$/;
const NONCE_MAX_LENGTH = 255;
/** How far Steam's clock may be ahead of this server's. */
const NONCE_MAX_SKEW_MS = 5 * 60_000;

const isSteamId = (id: string): boolean =>
  id >= FIRST_STEAM_ID && id <= LAST_STEAM_ID;

/** The SteamID64 a claimed ID names, as text, or `null`. */
const steamIdOf = (claimedId: string | undefined): null | string => {
  const id = CLAIMED_ID.exec(claimedId ?? "")?.[1];

  return id !== undefined && isSteamId(id) ? id : null;
};

const isFresh = (nonce: string | undefined, now: Date): boolean => {
  if (!nonce || nonce.length > NONCE_MAX_LENGTH) return false;
  const issuedAt = Date.parse(NONCE.exec(nonce)?.[1] ?? "");
  const age = now.getTime() - issuedAt;

  return age <= SSO_ATTEMPT_TTL_MS && age >= -NONCE_MAX_SKEW_MS;
};

/** Everything the signature covers is there, once, and it covers enough. */
const signsEnough = (assertion: SsoAssertion): boolean => {
  const signed = (assertion["openid.signed"] ?? "").split(",");

  return (
    new Set(signed).size === signed.length &&
    signed.every(field => Object.hasOwn(assertion, `openid.${field}`)) &&
    SIGNED_FIELDS.every(
      field => signed.includes(field) && assertion[`openid.${field}`] !== "",
    )
  );
};

/**
 * Checks everything about the answer that this server can tell by itself
 * (OpenID 2.0 §11.1-11.3) and returns the SteamID64 it claims. Whether Steam
 * signed it is for {@link confirmWithSteam}.
 *
 * An answer counts once without keeping its `response_nonce`: `return_to` is
 * signed and has to carry this attempt's state, which core deletes from the
 * database in one statement before it calls the adapter, whichever instance
 * runs. Steam in turn confirms one answer only once (§11.4.2.1).
 *
 * @throws `HTTPException(400)`.
 */
const assertSteamAssertion = (
  assertion: SsoAssertion,
  { now, returnTo }: { now: Date; returnTo: string },
): string => {
  const claimedId = assertion["openid.claimed_id"];
  const steamId = steamIdOf(claimedId);
  if (
    steamId === null ||
    assertion["openid.ns"] !== OPENID_NS ||
    assertion["openid.mode"] !== "id_res" ||
    assertion["openid.op_endpoint"] !== STEAM_OPENID_ENDPOINT ||
    assertion["openid.return_to"] !== returnTo ||
    assertion["openid.identity"] !== claimedId ||
    !assertion["openid.sig"] ||
    !signsEnough(assertion) ||
    !isFresh(assertion["openid.response_nonce"], now)
  ) {
    throw ssoInvalidResponse("Invalid Steam response");
  }

  return steamId;
};

/** Steam answers with two short lines. */
const MAX_RESPONSE_BYTES = 4096;

const readBounded = async (response: Response): Promise<string> => {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  for (;;) {
    // One stream: each part comes after the one before.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new Error("Response too large");
    }
    text += decoder.decode(value, { stream: true });
  }
};

/** Key-value form (§4.1.1): `key:value` lines. `null` when a line isn't one, or a key repeats. */
const parseKeyValues = (text: string): Map<string, string> | null => {
  const values = new Map<string, string>();
  for (const line of text.replace(/\n$/, "").split("\n")) {
    const colon = line.indexOf(":");
    const key = line.slice(0, colon);
    if (colon < 1 || values.has(key)) return null;
    values.set(key, line.slice(colon + 1));
  }

  return values;
};

/**
 * Asks Steam whether it signed the answer (`check_authentication`, §11.4.2):
 * the same fields, another mode. One request, without following a redirect or
 * trying again - Steam confirms an answer once.
 *
 * @returns `false` when Steam says no.
 * @throws `HTTPException(502)` when Steam can't be asked or its reply is not a
 * clear yes or no. The message never repeats the reply.
 */
const confirmWithSteam = async (assertion: SsoAssertion): Promise<boolean> => {
  let text: string;
  try {
    const response = await fetch(STEAM_OPENID_ENDPOINT, {
      body: new URLSearchParams({
        ...assertion,
        "openid.mode": "check_authentication",
      }),
      headers: { Accept: "text/plain" },
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(SSO_PROVIDER_TIMEOUT_MS),
    });
    if (response.status !== 200) throw new Error("Unexpected status");
    text = await readBounded(response);
  } catch {
    throw ssoProviderFailure("Steam verification request failed");
  }

  const reply = parseKeyValues(text);
  const isValid = reply?.get("is_valid");
  if (
    reply?.get("ns") !== OPENID_NS ||
    (isValid !== "true" && isValid !== "false")
  ) {
    throw ssoProviderFailure("Invalid Steam verification response");
  }

  return isValid === "true";
};

const PROVIDER_ID = "steam";
/** "Whoever signs in": Steam picks the account. */
const IDENTIFIER_SELECT = `${OPENID_NS}/identifier_select`;

/**
 * Where Steam sends the visitor back to, and the part of the site it asks them
 * to trust: everything under `VITNODE_WEB_URL`, a path in it included.
 *
 * @throws In production, when `VITNODE_WEB_URL` is not HTTPS: the answer in the
 * address would sign in whoever reads it on the way.
 */
const returnAddress = (state: string): { realm: string; returnTo: string } => {
  const callback = new URL(getRedirectUri(PROVIDER_ID));
  if (process.env.NODE_ENV === "production" && callback.protocol !== "https:") {
    throw new Error("Steam sign-in needs an HTTPS VITNODE_WEB_URL");
  }
  const realm = new URL("../../", callback).toString();
  callback.searchParams.set("state", state);

  return { realm, returnTo: callback.toString() };
};

/**
 * Sign in with Steam: an SSO adapter for the API config's
 * `authorization.ssoAdapters`. Steam speaks OpenID 2.0 in the browser, so there
 * is no app to register and no key or secret to set. It sends the visitor back
 * to `login/sso/steam` under `VITNODE_WEB_URL`, which has to be HTTPS in
 * production.
 *
 * Steam says which account it is and nothing else. A new member confirms an
 * email address first, and a returning one signs in by their SteamID64, stored
 * as text in `core_users_sso.providerAccountId`. No profile data is read.
 *
 * Server-only.
 *
 * @example
 * ```ts
 * import { SteamSSOApiPlugin } from "@vitnode/api/adapters/sso/steam";
 *
 * buildApiConfig({
 *   authorization: {
 *     ssoAdapters: [SteamSSOApiPlugin()],
 *   },
 *   // ...
 * });
 * ```
 */
export const SteamSSOApiPlugin = (): SSOAssertionApiPlugin => ({
  brandColor: "#171a21",
  icon: STEAM_ICON,
  id: PROVIDER_ID,
  name: "Steam",
  profileFields: [],
  getUrl: ({ state }) => {
    const { realm, returnTo } = returnAddress(state);
    const url = new URL(STEAM_OPENID_ENDPOINT);
    url.search = new URLSearchParams({
      "openid.claimed_id": IDENTIFIER_SELECT,
      "openid.identity": IDENTIFIER_SELECT,
      "openid.mode": "checkid_setup",
      "openid.ns": OPENID_NS,
      "openid.realm": realm,
      "openid.return_to": returnTo,
    }).toString();

    return url.toString();
  },
  verifyAssertion: async (assertion, { state }) => {
    if (
      assertion["openid.ns"] === OPENID_NS &&
      assertion["openid.mode"] === "cancel"
    ) {
      throw new SSOCancelledError();
    }

    const steamId = assertSteamAssertion(assertion, {
      now: new Date(),
      returnTo: returnAddress(state).returnTo,
    });
    if (!(await confirmWithSteam(assertion))) {
      throw ssoInvalidResponse("Steam rejected the response");
    }

    return { email: null, emailVerified: false, id: steamId };
  },
});
