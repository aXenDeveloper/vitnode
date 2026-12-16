import { z } from "zod";

/** Typed `403` codes of the two-factor policy. Browser-safe. */
export const MFA_ERROR_CODES = {
  /** The account must set up two-factor sign-in before it can go on. */
  enrollmentRequired: "MFA_ENROLLMENT_REQUIRED",
  /** The action needs a fresh "confirm it's you" with a second factor. */
  identityConfirmationRequired: "IDENTITY_CONFIRMATION_REQUIRED",
} as const;

/** How a member can confirm it is them. */
export const zodIdentityConfirmationMethod = z.enum([
  "totp",
  "recovery",
  "passkey",
]);

export type IdentityConfirmationMethod = z.output<
  typeof zodIdentityConfirmationMethod
>;

/**
 * The `403` body of an action behind `confirmIdentity`, when the member has
 * two-factor sign-in on and has not confirmed with it in the last 10 minutes.
 */
export const zodIdentityConfirmationRequiredError = z.object({
  code: z.literal(MFA_ERROR_CODES.identityConfirmationRequired),
  methods: z.array(zodIdentityConfirmationMethod),
});

export type IdentityConfirmationRequiredError = z.output<
  typeof zodIdentityConfirmationRequiredError
>;

/** Whether a response body is {@link IdentityConfirmationRequiredError}. */
export const isIdentityConfirmationRequiredError = (
  body: unknown,
): body is IdentityConfirmationRequiredError =>
  zodIdentityConfirmationRequiredError.safeParse(body).success;
