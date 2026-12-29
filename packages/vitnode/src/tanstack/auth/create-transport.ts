import { manifest } from "@vitnode/api/manifest";

import type { UniversalFetcher } from "@/tanstack/fetcher";

import type { SessionApi } from "./session-api";

import { createSessionRequests } from "./session-transport";
import { createAuthOperations } from "./transport-operations";

/** Only session-changing routes may relay cookies, and only on the server. */
export const createAuthTransport = (
  fetcher: UniversalFetcher,
  relay?: { allowSaveCookies: true },
) => {
  const session = { plugin: manifest.id, ...relay } as const;

  return createAuthOperations<SessionApi>({
    ...createSessionRequests(fetcher, relay),
    cancelDeletionSignIn: async data =>
      await fetcher({
        ...session,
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
      "assertion" in data
        ? await fetcher({
            ...session,
            args: {
              body: { assertion: data.assertion, state: data.state },
              params: { providerId: data.providerId },
            },
            method: "post",
            module: "users/sso",
            path: "/{providerId}/callback",
          })
        : await fetcher({
            ...session,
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
        ...session,
        args: { body: data },
        method: "post",
        module: "users/passkeys",
        path: "/admin-sign-in",
      }),

    finishMfaRotation: async data =>
      await fetcher({
        ...session,
        args: { body: data },
        method: "post",
        module: "users",
        path: "/sign_in/mfa/rotation",
      }),

    finishMfaSignIn: async data =>
      await fetcher({
        ...session,
        args: { body: data },
        method: "post",
        module: "users",
        path: "/sign_in/mfa",
      }),

    finishPasskeySignIn: async data =>
      await fetcher({
        ...session,
        args: { body: data },
        method: "post",
        module: "users/passkeys",
        path: "/sign-in",
      }),

    linkSso: async data =>
      await fetcher({
        ...session,
        args: {
          body: { password: data.password, token: data.token },
          params: { providerId: data.providerId },
        },
        method: "post",
        module: "users/sso",
        path: "/{providerId}/link",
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
        ...session,
        args: { body: data },
        method: "post",
        module: "users",
        path: "/sign_in",
      }),

    signUp: async ({ captchaToken, ...body }) =>
      await fetcher({
        ...session,
        captchaToken,
        args: { body },
        method: "post",
        module: "users",
        path: "/sign_up",
      }),

    startAdminPasskeySignIn: async () =>
      await fetcher({
        ...session,
        method: "post",
        module: "users/passkeys",
        path: "/admin-sign-in/options",
      }),

    startPasskeySignIn: async () =>
      await fetcher({
        ...session,
        method: "post",
        module: "users/passkeys",
        path: "/sign-in/options",
      }),

    startSso: async data =>
      await fetcher({
        ...session,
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
};
