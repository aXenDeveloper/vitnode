import { Secret, TOTP } from "otpauth";

import { hashSessionToken } from "@/lib/session-token";

/** RFC 6238 as every authenticator app reads it: SHA-1, 6 digits, 30 s. */
export const TOTP_DIGITS = 6;
export const TOTP_PERIOD_SECONDS = 30;
/** Steps accepted on each side of now, for clock drift (±30 s). */
const TOTP_WINDOW = 1;
/** 160-bit secret, the size RFC 4226 recommends for SHA-1. */
const TOTP_SECRET_BYTES = 20;

export const RECOVERY_CODE_COUNT = 10;
/** 10 base32 characters = 50 bits per code. */
const RECOVERY_CODE_LENGTH = 10;
const BASE32_ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";

const totpOf = (base32Secret: string, label = "", issuer = "") =>
  new TOTP({
    algorithm: "SHA1",
    digits: TOTP_DIGITS,
    issuer,
    issuerInLabel: issuer !== "",
    label,
    period: TOTP_PERIOD_SECONDS,
    secret: Secret.fromBase32(base32Secret),
  });

/** A fresh random TOTP secret in base32 (no padding). */
export const generateTotpSecret = (): string =>
  new Secret({ size: TOTP_SECRET_BYTES }).base32;

/**
 * The `otpauth://totp/...` URI an authenticator app scans as a QR code.
 * `issuer` is the site name, `label` the member's account name.
 */
export const totpUri = ({
  issuer,
  label,
  secret,
}: {
  issuer: string;
  label: string;
  secret: string;
}): string => totpOf(secret, label, issuer).toString();

/** Spaces and dashes people type or paste between digit groups. */
export const normalizeMfaCode = (code: string): string =>
  code.replaceAll(/[\s-]/g, "").toLowerCase();

export const isTotpCodeShape = (code: string): boolean =>
  new RegExp(`^\\d{${TOTP_DIGITS}}$`).test(code);

/**
 * Checks a TOTP code against the secret, allowing one step of clock drift on
 * each side, and refuses a step at or before `lastUsedStep` so a code is never
 * accepted twice.
 *
 * @returns the accepted 30 s step (to store as the new `lastUsedStep`), or
 * `null` for a wrong, expired or replayed code.
 */
export const acceptTotpCode = ({
  code,
  lastUsedStep,
  now = Date.now(),
  secret,
}: {
  code: string;
  lastUsedStep: null | number;
  now?: number;
  secret: string;
}): null | number => {
  const token = normalizeMfaCode(code);
  if (!isTotpCodeShape(token)) return null;

  const delta = totpOf(secret).validate({
    afterCounter: lastUsedStep,
    timestamp: now,
    token,
    window: TOTP_WINDOW,
  });
  if (delta === null) return null;

  return Math.floor(now / 1000 / TOTP_PERIOD_SECONDS) + delta;
};

/** Ten single-use recovery codes, formatted `xxxxx-xxxxx`. */
export const generateRecoveryCodes = (): string[] =>
  Array.from({ length: RECOVERY_CODE_COUNT }, () => {
    const bytes = crypto.getRandomValues(new Uint8Array(RECOVERY_CODE_LENGTH));
    const chars = Array.from(bytes, byte => BASE32_ALPHABET[byte % 32]).join(
      "",
    );

    return `${chars.slice(0, 5)}-${chars.slice(5)}`;
  });

/** Whether a normalized code has the shape of a recovery code. */
export const isRecoveryCodeShape = (code: string): boolean =>
  new RegExp(`^[a-z2-7]{${RECOVERY_CODE_LENGTH}}$`).test(code);

/** SHA-256 hex of a recovery code after {@link normalizeMfaCode}. */
export const hashRecoveryCode = async (code: string): Promise<string> =>
  await hashSessionToken(normalizeMfaCode(code));
