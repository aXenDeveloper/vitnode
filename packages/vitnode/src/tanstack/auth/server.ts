import { manifest } from "@vitnode/api/manifest";
import "@tanstack/react-start/server-only";

import { fetcher } from "@/tanstack/fetcher/server";

import type { SessionApi } from "./session-api";

import { createAuthOperations } from "./transport-operations";

/**
 * The server's own transport: the server fetcher, and the cookie relay.
 *
 * `allowSaveCookies: true` on exactly the flows whose answer carries the
 * session cookie - sign-in, its second-factor step and its deletion-hold
 * confirmation, every passkey sign-in step, sign-out, the three SSO steps and
 * sign-up. A password reset request, a token-based password change
 * and both email confirmation calls never mint a session, so none of them
 * relays a cookie.
 */
const operations = createAuthOperations<SessionApi>({
  cancelDeletionSignIn: async data =>
    await fetcher({
      plugin: manifest.id,
      allowSaveCookies: true,
      args: { body: data },
      method: "post",
      module: "users",
      path: "/sign_in/cancel-deletion",
    }),

  changePasswordFromReset: async data =>
    await fetcher({
      plugin: manifest.id,
      args: { body: data },
      method: "post",
      module: "users",
      path: "/change-password",
    }),

  completeSso: async data =>
    await fetcher({
      plugin: manifest.id,
      allowSaveCookies: true,
      args: {
        params: { providerId: data.providerId },
        query: {
          code: data.code,
          state: data.state,
          ...(data.user ? { user: data.user } : {}),
        },
      },
      method: "get",
      module: "users/sso",
      path: "/{providerId}/callback",
    }),

  finishAdminPasskeySignIn: async data =>
    await fetcher({
      plugin: manifest.id,
      allowSaveCookies: true,
      args: { body: data },
      method: "post",
      module: "users/passkeys",
      path: "/admin-sign-in",
    }),

  finishMfaSignIn: async data =>
    await fetcher({
      plugin: manifest.id,
      allowSaveCookies: true,
      args: { body: data },
      method: "post",
      module: "users",
      path: "/sign_in/mfa",
    }),

  finishPasskeySignIn: async data =>
    await fetcher({
      plugin: manifest.id,
      allowSaveCookies: true,
      args: { body: data },
      method: "post",
      module: "users/passkeys",
      path: "/sign-in",
    }),

  linkSso: async data =>
    await fetcher({
      plugin: manifest.id,
      allowSaveCookies: true,
      args: {
        body: { password: data.password, token: data.token },
        params: { providerId: data.providerId },
      },
      method: "post",
      module: "users/sso",
      path: "/{providerId}/link",
    }),

  readSession: async () =>
    await fetcher({
      plugin: manifest.id,
      method: "get",
      module: "users",
      path: "/session",
    }),

  requestPasswordReset: async ({ captchaToken, email }) =>
    await fetcher({
      plugin: manifest.id,
      captchaToken,
      args: { body: { email } },
      method: "post",
      module: "users",
      path: "/reset-password",
    }),

  resendEmailVerification: async ({ captchaToken, email }) =>
    await fetcher({
      plugin: manifest.id,
      captchaToken,
      args: { body: { email } },
      method: "post",
      module: "users",
      path: "/verify-email/resend",
    }),

  signIn: async data =>
    await fetcher({
      plugin: manifest.id,
      allowSaveCookies: true,
      args: { body: data },
      method: "post",
      module: "users",
      path: "/sign_in",
    }),

  signOut: async data =>
    await fetcher({
      plugin: manifest.id,
      allowSaveCookies: true,
      args: { body: { isAdmin: data.isAdmin ?? false } },
      method: "delete",
      module: "users",
      path: "/sign_out",
    }),

  signUp: async ({ captchaToken, ...body }) =>
    await fetcher({
      plugin: manifest.id,
      allowSaveCookies: true,
      captchaToken,
      args: { body },
      method: "post",
      module: "users",
      path: "/sign_up",
    }),

  startAdminPasskeySignIn: async () =>
    await fetcher({
      plugin: manifest.id,
      allowSaveCookies: true,
      method: "post",
      module: "users/passkeys",
      path: "/admin-sign-in/options",
    }),

  startPasskeySignIn: async () =>
    await fetcher({
      plugin: manifest.id,
      allowSaveCookies: true,
      method: "post",
      module: "users/passkeys",
      path: "/sign-in/options",
    }),

  startSso: async data =>
    await fetcher({
      plugin: manifest.id,
      allowSaveCookies: true,
      args: { params: { providerId: data.providerId } },
      method: "post",
      module: "users/sso",
      path: "/{providerId}",
    }),

  verifyEmail: async data =>
    await fetcher({
      plugin: manifest.id,
      args: { body: data },
      method: "post",
      module: "users",
      path: "/verify-email",
    }),
});

export const cancelDeletionSignInOnApi = operations.cancelDeletionSignIn;
export const changePasswordFromResetOnApi = operations.changePasswordFromReset;
export const completeSsoOnApi = operations.completeSso;
export const finishAdminPasskeySignInOnApi =
  operations.finishAdminPasskeySignIn;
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
