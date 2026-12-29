import { z } from "zod";

/**
 * What an OpenID 2.0 provider sends back in the browser's address: its signed
 * `openid.*` parameters, as the exact strings it sent. Untrusted until the
 * adapter has verified them. Browser-safe.
 */
export type SsoAssertion = Readonly<Record<string, string>>;

/** The one parameter the callback page carries an {@link SsoAssertion} in. */
export const SSO_ASSERTION_PARAM = "openid";

const FIELD = /^openid\.[A-Za-z0-9_.-]{1,64}$/;
const MAX_FIELDS = 32;
const MAX_VALUE_LENGTH = 2048;
const MAX_TOTAL_LENGTH = 8192;

const isWithinLimits = (assertion: SsoAssertion): boolean => {
  const entries = Object.entries(assertion);

  return (
    entries.length > 0 &&
    entries.length <= MAX_FIELDS &&
    entries.reduce((sum, [key, value]) => sum + key.length + value.length, 0) <=
      MAX_TOTAL_LENGTH
  );
};

export const zodSsoAssertion = z
  .record(z.string().regex(FIELD), z.string().max(MAX_VALUE_LENGTH))
  .refine(isWithinLimits, { message: "Too many or too long fields" });

/** Whether an address carries an OpenID 2.0 answer. */
export const hasSsoAssertion = (params: URLSearchParams): boolean =>
  [...params.keys()].some(key => key.startsWith("openid."));

/**
 * The `openid.*` parameters of an address, or `null` when one repeats, has an
 * unexpected name or is too long. Read them from the raw query: a router may
 * turn a digits-only value into a number, or keep one of two that repeat.
 */
export const readSsoAssertion = (
  params: URLSearchParams,
): null | SsoAssertion => {
  const fields = [...params].filter(([key]) => key.startsWith("openid."));
  const assertion = Object.fromEntries(fields);
  if (Object.keys(assertion).length !== fields.length) return null;
  const parsed = zodSsoAssertion.safeParse(assertion);

  return parsed.success ? parsed.data : null;
};

/** The value of {@link SSO_ASSERTION_PARAM}. */
export const encodeSsoAssertion = (assertion: SsoAssertion): string =>
  new URLSearchParams(assertion).toString();

/** Reads {@link encodeSsoAssertion} back, checking it all again. */
export const decodeSsoAssertion = (value: string): null | SsoAssertion =>
  readSsoAssertion(new URLSearchParams(value));
