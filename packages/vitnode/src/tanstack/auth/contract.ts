import type {
  PasskeyErrorCode,
  zodPasskeyAuthenticationOptionsSchema,
  zodPasskeyAuthenticationResponseSchema,
} from "@vitnode/api/modules/users/passkeys/passkeys.schema";

import { isTermsAcceptanceRequiredError } from "@vitnode/api/lib/legal";
import { acceptsNewPassword } from "@vitnode/api/lib/password-policy";
import {
  decodeSsoAssertion,
  zodSsoAssertion,
} from "@vitnode/api/lib/shared/sso-assertion";
import { z } from "zod";

import type {
  AccountDeletionHold,
} from "@/views/auth/sign-in/deletion-hold/schema";

import { RATE_LIMIT_STATUS } from "@/lib/fetcher/rate-limit";
import {
  RECOVERY_TOKEN_MAX_LENGTH,
  RECOVERY_TOKEN_MIN_LENGTH,
  RECOVERY_TOKEN_PATTERN,
} from "@/views/auth/password-reset/recovery-link";
import { isAccountOnHoldBody } from "@/views/auth/sign-in/account-hold/schema";
import {
  accountDeletionHoldOf,
} from "@/views/auth/sign-in/deletion-hold/schema";
import { signUpConflictReason } from "@/views/auth/sign-up/form/schema";

import type { MfaRequired } from "./mfa-contract";

import { mfaRequiredOf } from "./mfa-contract";

export const providerIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/);

export const signInInputSchema = z.object({
  email: z.email().toLowerCase(),
  isAdmin: z.boolean().optional(),
  password: z.string().min(1).max(1024),
});

export type SignInInput = z.infer<typeof signInInputSchema>;

/** Which session to end. Mirrors the API's sign-out body. */
export const signOutInputSchema = z.object({
  isAdmin: z.boolean().optional(),
});

export type SignOutInput = z.infer<typeof signOutInputSchema>;

/** Which provider to start a sign-in with. */
export const ssoStartInputSchema = z.object({
  providerId: providerIdSchema,
});

export type SsoStartInput = z.infer<typeof ssoStartInputSchema>;

const ssoCallbackAttempt = {
  providerId: providerIdSchema,
  state: z.string().min(1).max(2048),
};

/** A code or a signed answer, whichever the provider sends. */
export const ssoCallbackInputSchema = z.union([
  z.object({
    ...ssoCallbackAttempt,
    code: z.string().min(1).max(2048),
    /** The profile a `form_post` provider (Apple) sent on a first authorization. */
    user: z.string().max(2048).optional(),
  }),
  z.object({ ...ssoCallbackAttempt, assertion: zodSsoAssertion }),
]);

export type SsoCallbackInput = z.infer<typeof ssoCallbackInputSchema>;

export interface AccountDeletionHeld {
  hold: AccountDeletionHold;
  ok: false;
  reason: "account_deletion_pending";
}

/** The visitor proved the account is theirs, and staff put it on hold. */
export interface AccountOnHold {
  ok: false;
  reason: "account_on_hold";
}

export type SignInResult =
  | AccountDeletionHeld
  | AccountOnHold
  | MfaRequired
  | {
      ok: false;
      reason: "access_denied" | "email_not_verified" | "server_error";
    }
  | { ok: true };

export const cancelDeletionSignInInputSchema = z.object({
  token: z.string().min(16).max(2048),
});

export type CancelDeletionSignInInput = z.infer<
  typeof cancelDeletionSignInInputSchema
>;

export type CancelDeletionSignInResult =
  | { ok: false; reason: "invalid_hold" | "server_error" }
  | { ok: true };

export const cancelDeletionSignInResultFromStatus = (
  status: number,
): CancelDeletionSignInResult => {
  if (status === 201) return { ok: true };
  if (status === 400) return { ok: false, reason: "invalid_hold" };

  return { ok: false, reason: "server_error" };
};

const accountDeletionHeldOf = (body: unknown): AccountDeletionHeld | null => {
  const hold = accountDeletionHoldOf(body);

  return hold ? { hold, ok: false, reason: "account_deletion_pending" } : null;
};

/** Either way a proven member is kept out: staff's hold, or their own deletion. */
const heldSignInOf = (
  body: unknown,
): AccountDeletionHeld | AccountOnHold | null =>
  isAccountOnHoldBody(body)
    ? { ok: false, reason: "account_on_hold" }
    : accountDeletionHeldOf(body);

export type PasskeySignInOptions = z.infer<
  typeof zodPasskeyAuthenticationOptionsSchema
>;

export type PasskeySignInOptionsBody =
  | PasskeySignInOptions
  | { error: PasskeyErrorCode };

export interface PasskeySignInInput {
  response: z.input<typeof zodPasskeyAuthenticationResponseSchema>;
}

export type PasskeySignInStartResult =
  | { ok: false; reason: "server_error" | "unavailable" }
  | { ok: true; options: PasskeySignInOptions };

export type PasskeySignInResult =
  | AccountDeletionHeld
  | AccountOnHold
  | MfaRequired
  | {
      ok: false;
      reason:
        | "access_denied"
        | "email_not_verified"
        | "expired"
        | "server_error";
    }
  | { ok: true };

export type AdminPasskeySignInResult =
  | MfaRequired
  | {
      ok: false;
      reason: "access_denied" | "expired" | "not_staff" | "server_error";
    }
  | { ok: true };

export type SignOutResult =
  | { ok: false; reason: "server_error" }
  | { ok: true };

export type SsoStartResult =
  | { ok: false; reason: "server_error" | "unknown_provider" }
  | { ok: true; url: string };

export const ssoLinkOfferSchema = z.object({
  email: z.string().min(3).max(320),
  hasPassword: z.boolean(),
  linkToken: z.string().min(16).max(2048),
});

export type SsoLinkOffer = z.infer<typeof ssoLinkOfferSchema>;

export type CompleteSsoResult =
  | AccountDeletionHeld
  | AccountOnHold
  | MfaRequired
  | { email: null | string; ok: false; reason: "email_required" }
  | { offer?: SsoLinkOffer; ok: false; reason: "email_exists" }
  | {
      ok: false;
      reason:
        | "access_denied"
        | "email_unavailable"
        | "invalid_state"
        | "provider_error"
        | "server_error"
        | "unknown_provider";
    }
  | { ok: true };

const accessDeniedSchema = z.object({ error: z.literal("access_denied") });

const emailRequiredSchema = z.object({
  email: z.string().max(320).nullable(),
  emailRequired: z.literal(true),
});

export const ssoLinkInputSchema = z.object({
  password: z.string().min(1).max(1024),
  providerId: providerIdSchema,
  token: z.string().min(16).max(2048),
});

export type SsoLinkInput = z.infer<typeof ssoLinkInputSchema>;

export type SsoLinkResult =
  | AccountDeletionHeld
  | AccountOnHold
  | MfaRequired
  | {
      ok: false;
      reason:
        | "access_denied"
        | "already_linked"
        | "invalid_token"
        | "server_error"
        | "unknown_provider";
    }
  | { ok: true };

export {
  isUsableSessionStatus,
  SESSION_UNAVAILABLE,
  signOutResultFromStatus,
} from "./session-operations";
export { shouldRefreshSessionAfterSignUp } from "./sign-up-session";

const emailNotVerifiedBodySchema = z.object({
  error: z.literal("email_not_verified"),
});

export const isEmailNotVerifiedBody = (body: unknown): boolean =>
  emailNotVerifiedBodySchema.safeParse(body).success;

const bannedBodySchema = z.object({ error: z.literal("banned") });

/** The ban list's answer: `403 { error: "banned" }`, saying nothing about the rule. */
export const isBannedBody = (body: unknown): boolean =>
  bannedBodySchema.safeParse(body).success;

export const signInResultFromStatus = (
  status: number,
  body?: unknown,
): SignInResult => {
  if (status === 201) return { ok: true };
  const mfa = mfaRequiredOf(status, body);
  if (mfa) return mfa;
  if (status === 403) {
    const held = heldSignInOf(body);
    if (held) return held;

    return isEmailNotVerifiedBody(body)
      ? { ok: false, reason: "email_not_verified" }
      : { ok: false, reason: "access_denied" };
  }

  return { ok: false, reason: "server_error" };
};

export const passkeySignInStartResultFromStatus = (
  status: number,
  body?: PasskeySignInOptionsBody,
): PasskeySignInStartResult => {
  if (status === 404) return { ok: false, reason: "unavailable" };
  if (status !== 200 || !body || !("challenge" in body)) {
    return { ok: false, reason: "server_error" };
  }

  return { ok: true, options: body };
};

type PasskeyCeremonyResult =
  | { ok: false; reason: "access_denied" | "expired" | "server_error" }
  | { ok: true };

const passkeyCeremonyResultFromStatus = (
  status: number,
): PasskeyCeremonyResult => {
  if (status === 201) return { ok: true };
  if (status === 400) return { ok: false, reason: "expired" };
  if (status === 403) return { ok: false, reason: "access_denied" };

  return { ok: false, reason: "server_error" };
};

export const passkeySignInResultFromStatus = (
  status: number,
  body?: unknown,
): PasskeySignInResult => {
  const mfa = mfaRequiredOf(status, body);
  if (mfa) return mfa;
  if (status !== 403) return passkeyCeremonyResultFromStatus(status);

  const held = heldSignInOf(body);
  if (held) return held;

  return isEmailNotVerifiedBody(body)
    ? { ok: false, reason: "email_not_verified" }
    : passkeyCeremonyResultFromStatus(status);
};

const notStaffBodySchema = z.object({ error: z.literal("not_staff") });

export const adminPasskeySignInResultFromStatus = (
  status: number,
  body?: unknown,
): AdminPasskeySignInResult => {
  const mfa = mfaRequiredOf(status, body);
  if (mfa) return mfa;
  if (status === 403 && notStaffBodySchema.safeParse(body).success) {
    return { ok: false, reason: "not_staff" };
  }

  return passkeyCeremonyResultFromStatus(status);
};

export const isProviderRedirectUrl = (value: unknown): value is string => {
  if (typeof value !== "string") return false;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  return url.protocol === "http:" || url.protocol === "https:";
};

/**
 * The provider's authorization URL, or why there is none. `404` is the API's
 * answer for a provider this install does not have configured.
 */
export const ssoStartResultFromStatus = (
  status: number,
  url: unknown,
): SsoStartResult => {
  if (status === 404) return { ok: false, reason: "unknown_provider" };
  if (status !== 200 || !isProviderRedirectUrl(url)) {
    return { ok: false, reason: "server_error" };
  }

  return { ok: true, url };
};

export const completeSsoResultFromStatus = (
  status: number,
  body?: unknown,
): CompleteSsoResult => {
  if (status === 200) return { ok: true };
  const mfa = mfaRequiredOf(status, body);
  if (mfa) return mfa;
  if (status === 202) {
    const parsed = emailRequiredSchema.safeParse(body);

    return {
      email: parsed.success ? parsed.data.email : null,
      ok: false,
      reason: "email_required",
    };
  }
  if (status === 400) {
    return {
      ok: false,
      reason: accessDeniedSchema.safeParse(body).success
        ? "access_denied"
        : "invalid_state",
    };
  }
  if (status === 502) return { ok: false, reason: "provider_error" };
  if (status === 403) {
    return heldSignInOf(body) ?? { ok: false, reason: "server_error" };
  }
  if (status === 404) return { ok: false, reason: "unknown_provider" };
  if (status === 422) return { ok: false, reason: "email_unavailable" };
  if (status === 409) {
    const offer = ssoLinkOfferSchema.safeParse(body);

    return offer.success
      ? { offer: offer.data, ok: false, reason: "email_exists" }
      : { ok: false, reason: "email_exists" };
  }

  return { ok: false, reason: "server_error" };
};

export const ssoLinkResultFromStatus = (
  status: number,
  body?: unknown,
): SsoLinkResult => {
  if (status === 201) return { ok: true };
  const mfa = mfaRequiredOf(status, body);
  if (mfa) return mfa;
  if (status === 400) return { ok: false, reason: "invalid_token" };
  if (status === 403) {
    return heldSignInOf(body) ?? { ok: false, reason: "access_denied" };
  }
  if (status === 404) return { ok: false, reason: "unknown_provider" };
  if (status === 409) return { ok: false, reason: "already_linked" };

  return { ok: false, reason: "server_error" };
};

export type ParsedSsoCallback =
  | {
      ok: false;
      reason: "access_denied" | "invalid_callback" | "provider_error";
    }
  | { ok: true; params: SsoCallbackInput };

const ssoCallbackQuerySchema = z.object({
  code: z.string().optional(),
  error: z.string().optional(),
  openid: z.string().optional(),
  state: z.string().optional(),
  user: z.string().optional(),
});

/** `URLSearchParams` and a plain search object, as one shape to validate. */
const asQueryRecord = (query: unknown): unknown =>
  query instanceof URLSearchParams ? Object.fromEntries(query) : query;

export const parseSsoCallback = ({
  providerId,
  query,
}: {
  providerId: unknown;
  query: unknown;
}): ParsedSsoCallback => {
  const parsedQuery = ssoCallbackQuerySchema.safeParse(asQueryRecord(query));
  const { code, error, openid, state, user } = parsedQuery.success
    ? parsedQuery.data
    : {};

  if (error !== undefined && error !== "") {
    return {
      ok: false,
      reason: error === "access_denied" ? "access_denied" : "provider_error",
    };
  }

  // Both kinds at once is neither.
  if (code && openid) return { ok: false, reason: "invalid_callback" };

  const params = ssoCallbackInputSchema.safeParse({
    ...(openid
      ? { assertion: decodeSsoAssertion(openid) }
      : { code, ...(user ? { user } : {}) }),
    providerId,
    state,
  });
  if (!params.success) return { ok: false, reason: "invalid_callback" };

  return { ok: true, params: params.data };
};

const captchaTokenSchema = z.string().max(8192).default("");

export const signUpInputSchema = z.object({
  captchaToken: captchaTokenSchema,
  email: z.email().toLowerCase(),
  name: z
    .string()
    .min(3)
    .max(32)
    .regex(/^(?!.* {2})[\p{L}\p{N}._@ -]*$/u),
  language: z.string().max(32).optional(),
  newsletter: z.boolean().optional(),
  password: z.string().refine(acceptsNewPassword),
  /**
   * The exact Terms of Service version and language the visitor agreed to,
   * recorded in the same transaction as the account. Absent while no Terms
   * are in effect.
   */
  terms: z
    .object({
      accepted: z.literal(true),
      languageCode: z.string().min(1).max(20),
      version: z.number().int().min(1),
    })
    .optional(),
});

export type SignUpInput = z.infer<typeof signUpInputSchema>;

const signUpSuccessSchema = z.object({
  email: z.string(),
  emailVerified: z.boolean(),
});

/**
 * What a reset request accepts. One address and the captcha the route requires.
 */
export const passwordResetRequestInputSchema = z.object({
  captchaToken: captchaTokenSchema,
  email: z.email().toLowerCase(),
});

export type PasswordResetRequestInput = z.infer<
  typeof passwordResetRequestInputSchema
>;

const recoveryTokenSchema = z
  .string()
  .min(RECOVERY_TOKEN_MIN_LENGTH)
  .max(RECOVERY_TOKEN_MAX_LENGTH)
  .regex(RECOVERY_TOKEN_PATTERN);

export const changePasswordInputSchema = z.object({
  password: z.string().refine(acceptsNewPassword),
  token: recoveryTokenSchema,
  userId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});

export type ChangePasswordInput = z.infer<typeof changePasswordInputSchema>;

export type SignUpResult =
  | { email: string; emailVerified: boolean; ok: true }
  | {
      ok: false;
      reason:
        | "banned"
        | "conflict"
        | "email_exists"
        | "invalid"
        | "name_exists"
        | "name_filtered"
        | "rate_limited"
        | "server_error"
        | "terms_changed";
    };

export type PasswordResetRequestResult =
  | { ok: false; reason: "invalid" | "rate_limited" | "server_error" }
  | { ok: true };

export type ChangePasswordResult =
  | { ok: false; reason: "invalid_token" | "rate_limited" | "server_error" }
  | { ok: true };

export const signUpResultFromStatus = (
  status: number,
  { body, conflict }: { body?: unknown; conflict?: string } = {},
): SignUpResult => {
  if (status === 201) {
    const parsed = signUpSuccessSchema.safeParse(body);

    if (!parsed.success) return { ok: false, reason: "server_error" };

    return {
      email: parsed.data.email,
      emailVerified: parsed.data.emailVerified,
      ok: true,
    };
  }

  if (status === 400) return { ok: false, reason: "invalid" };
  if (status === 403 && isBannedBody(body)) {
    return { ok: false, reason: "banned" };
  }
  // `TERMS_ACCEPTANCE_REQUIRED` (Terms took effect after the form loaded) or
  // `TERMS_VERSION_SUPERSEDED` (a newer version did): show the new text.
  // Any other 403 (e.g. password sign-in turned off) is not about the Terms.
  if (status === 403) {
    return isTermsAcceptanceRequiredError(body)
      ? { ok: false, reason: "terms_changed" }
      : { ok: false, reason: "server_error" };
  }
  if (status === 422) return { ok: false, reason: "name_filtered" };
  if (status === 409) {
    if (conflict?.includes("TERMS_VERSION_SUPERSEDED")) {
      return { ok: false, reason: "terms_changed" };
    }
    const reason = signUpConflictReason(conflict ?? "");

    return {
      ok: false,
      reason: reason === "unknown" ? "conflict" : reason,
    };
  }
  if (status === RATE_LIMIT_STATUS)
    return { ok: false, reason: "rate_limited" };

  return { ok: false, reason: "server_error" };
};

export const passwordResetRequestResultFromStatus = (
  status: number,
): PasswordResetRequestResult => {
  if (status === 201) return { ok: true };
  if (status === 400) return { ok: false, reason: "invalid" };
  if (status === RATE_LIMIT_STATUS)
    return { ok: false, reason: "rate_limited" };

  return { ok: false, reason: "server_error" };
};

export const changePasswordResultFromStatus = (
  status: number,
): ChangePasswordResult => {
  if (status === 201) return { ok: true };
  if (status === 400) return { ok: false, reason: "invalid_token" };
  if (status === RATE_LIMIT_STATUS)
    return { ok: false, reason: "rate_limited" };

  return { ok: false, reason: "server_error" };
};

export const verifyEmailInputSchema = z.object({
  token: recoveryTokenSchema,
});

export type VerifyEmailInput = z.infer<typeof verifyEmailInputSchema>;

export type VerifyEmailResult =
  | { email: string; ok: true }
  | { ok: false; reason: "invalid_token" | "rate_limited" | "server_error" };

const verifyEmailSuccessSchema = z.object({ email: z.string() });

export const verifyEmailResultFromStatus = (
  status: number,
  body?: unknown,
): VerifyEmailResult => {
  if (status === 200) {
    const parsed = verifyEmailSuccessSchema.safeParse(body);

    return parsed.success
      ? { email: parsed.data.email, ok: true }
      : { ok: false, reason: "server_error" };
  }
  if (status === 400) return { ok: false, reason: "invalid_token" };
  if (status === RATE_LIMIT_STATUS)
    return { ok: false, reason: "rate_limited" };

  return { ok: false, reason: "server_error" };
};

export const resendEmailVerificationInputSchema =
  passwordResetRequestInputSchema;

export type ResendEmailVerificationInput = z.infer<
  typeof resendEmailVerificationInputSchema
>;

export type ResendEmailVerificationResult = PasswordResetRequestResult;

export const resendEmailVerificationResultFromStatus =
  passwordResetRequestResultFromStatus;

export { shouldSaveApiCookies } from "@vitnode/api/lib/fetcher/set-cookie";
