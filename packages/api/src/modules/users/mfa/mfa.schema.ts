import { z } from "zod";

/** The `error` of a sign-in that needs a second factor before any session. */
export const MFA_REQUIRED = "mfa_required" as const;

/** The `error` of a wrong code, or an expired, spent or unknown challenge. */
export const MFA_INVALID = "mfa_invalid" as const;

export const zodMfaMethod = z.enum(["totp", "recovery"]);

/**
 * The `401` body of every sign-in route (password, SSO) when the member has
 * two-factor sign-in on. Finish with `POST /users/sign_in/mfa`. Browser-safe.
 */
export const zodMfaRequired = z.object({
  error: z.literal(MFA_REQUIRED),
  challengeToken: z.string(),
  methods: z.array(zodMfaMethod),
});

export type MfaRequiredBody = z.infer<typeof zodMfaRequired>;

/** A 6-digit authenticator code or a recovery code; spaces and dashes are ignored. */
export const zodMfaCode = z.string().trim().min(6).max(32);

/** The `error` while an account's authenticator codes are refused. */
export const MFA_LOCKED = "mfa_locked" as const;

/** A new authenticator secret, shown once. */
export const zodTotpSecret = z.object({
  /** Base32, for typing the key in by hand. */
  secret: z.string(),
  /** The `otpauth://` link the QR code encodes. */
  uri: z.string(),
});

/** The `423` response entry of every route that accepts an authenticator code. */
export const MFA_LOCKED_RESPONSE = {
  423: {
    content: {
      "application/json": {
        schema: z.object({
          error: z.literal(MFA_LOCKED),
          retryAt: z.iso.datetime(),
        }),
      },
    },
    description:
      "Too many wrong authenticator codes for this account. They are refused until `retryAt`; recovery codes and passkeys still work",
  },
};

/** The `401` response entry a sign-in route spreads into `responses`. */
export const MFA_REQUIRED_RESPONSE = {
  401: {
    content: { "application/json": { schema: zodMfaRequired } },
    description:
      "The password or provider was accepted but the member has two-factor sign-in on. No session started; finish with `POST /users/sign_in/mfa` and `challengeToken` (5 minutes, this browser only)",
  },
};

/** The `401` body for a `mfa_required` sign-in result. */
export const mfaRequiredBody = ({
  challengeToken,
  methods,
}: {
  challengeToken: string;
  methods: z.infer<typeof zodMfaMethod>[];
}): MfaRequiredBody => ({ challengeToken, error: MFA_REQUIRED, methods });
