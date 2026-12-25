import "@tanstack/react-start/server-only";
import { fetcher } from "@/tanstack/fetcher/server";

import { createAuthTransport } from "./create-transport";

/**
 * The server's own transport: the server fetcher, and the cookie relay.
 *
 * `allowSaveCookies: true` on exactly the flows whose answer carries the
 * session cookie - sign-in, its second-factor steps and its deletion-hold
 * confirmation, every passkey sign-in step, sign-out, the three SSO steps and
 * sign-up. A password reset request, a token-based password change
 * and both email confirmation calls never mint a session, so none of them
 * relays a cookie.
 */
const operations = createAuthTransport(fetcher, { allowSaveCookies: true });

export const cancelDeletionSignInOnApi = operations.cancelDeletionSignIn;
export const changePasswordFromResetOnApi = operations.changePasswordFromReset;
export const completeSsoOnApi = operations.completeSso;
export const finishAdminPasskeySignInOnApi =
  operations.finishAdminPasskeySignIn;
export const finishMfaRotationOnApi = operations.finishMfaRotation;
export const finishMfaSignInOnApi = operations.finishMfaSignIn;
export const finishPasskeySignInOnApi = operations.finishPasskeySignIn;
export const linkSsoOnApi = operations.linkSso;
export const readSessionOnApi = operations.readSession;
export const requestPasswordResetOnApi = operations.requestPasswordReset;
export const resendEmailVerificationOnApi = operations.resendEmailVerification;
export const signInOnApi = operations.signIn;
export const signOutOnApi = operations.signOut;
export const signUpOnApi = operations.signUp;
export const startAdminPasskeySignInOnApi = operations.startAdminPasskeySignIn;
export const startPasskeySignInOnApi = operations.startPasskeySignIn;
export const startSsoOnApi = operations.startSso;
export const verifyEmailOnApi = operations.verifyEmail;
