import type {
  AdminPasskeySignInResult,
  CancelDeletionSignInInput,
  CancelDeletionSignInResult,
  ChangePasswordInput,
  ChangePasswordResult,
  CompleteSsoResult,
  PasskeySignInInput,
  PasskeySignInOptionsBody,
  PasskeySignInResult,
  PasskeySignInStartResult,
  PasswordResetRequestInput,
  PasswordResetRequestResult,
  ResendEmailVerificationInput,
  ResendEmailVerificationResult,
  SignInInput,
  SignInResult,
  SignOutInput,
  SignOutResult,
  SignUpInput,
  SignUpResult,
  SsoCallbackInput,
  SsoLinkInput,
  SsoLinkResult,
  SsoStartInput,
  SsoStartResult,
  VerifyEmailInput,
  VerifyEmailResult,
} from "./contract";
import type { MfaSignInInput, MfaSignInResult } from "./mfa-contract";

import { callUsersApi, readJson, readText } from "./api-helpers";
import {
  adminPasskeySignInResultFromStatus,
  cancelDeletionSignInResultFromStatus,
  changePasswordResultFromStatus,
  completeSsoResultFromStatus,
  isUsableSessionStatus,
  passkeySignInResultFromStatus,
  passkeySignInStartResultFromStatus,
  passwordResetRequestResultFromStatus,
  resendEmailVerificationResultFromStatus,
  SESSION_UNAVAILABLE,
  signInResultFromStatus,
  signOutResultFromStatus,
  signUpResultFromStatus,
  ssoLinkResultFromStatus,
  ssoStartResultFromStatus,
  verifyEmailResultFromStatus,
} from "./contract";
import { MFA_LOCKED_STATUS, mfaSignInResultFromStatus } from "./mfa-contract";

/** The only thing a status-mapped operation reads off its answer. */
export interface AuthApiStatus {
  status: number;
}

export interface AuthApiJson<TBody> extends AuthApiStatus {
  json: () => Promise<TBody>;
}

export interface AuthApiJsonOrText<TBody> extends AuthApiJson<TBody> {
  text: () => Promise<string>;
}

/**
 * The calls an auth transport makes, as requests rather than as results.
 *
 * A requester says *where* a call goes and *how* it travels - which fetcher,
 * and whether the answer's cookies may be relayed. Everything after the answer
 * arrives - the status mapping, the bodies read off the finite cases, the
 * failures that must not throw - is this module's, so the browser adapter and
 * the server one cannot drift apart.
 *
 * Generic in the session payload alone: `SessionApi` is inferred from the route
 * the adapter actually calls, and a requester that erased it would erase that
 * type for every consumer of `readSession`.
 */
export interface AuthApiRequester<TSession> {
  cancelDeletionSignIn: (
    input: CancelDeletionSignInInput,
  ) => Promise<AuthApiStatus>;
  changePasswordFromReset: (
    input: ChangePasswordInput,
  ) => Promise<AuthApiStatus>;
  completeSso: (input: SsoCallbackInput) => Promise<AuthApiJson<unknown>>;
  finishAdminPasskeySignIn: (
    input: PasskeySignInInput,
  ) => Promise<AuthApiJson<unknown>>;
  finishMfaSignIn: (input: MfaSignInInput) => Promise<AuthApiJson<unknown>>;
  finishPasskeySignIn: (
    input: PasskeySignInInput,
  ) => Promise<AuthApiJson<unknown>>;
  linkSso: (input: SsoLinkInput) => Promise<AuthApiJson<unknown>>;
  readSession: () => Promise<AuthApiJson<TSession>>;
  requestPasswordReset: (
    input: PasswordResetRequestInput,
  ) => Promise<AuthApiStatus>;
  resendEmailVerification: (
    input: ResendEmailVerificationInput,
  ) => Promise<AuthApiStatus>;
  signIn: (input: SignInInput) => Promise<AuthApiJson<unknown>>;
  signOut: (input: SignOutInput) => Promise<AuthApiStatus>;
  signUp: (input: SignUpInput) => Promise<AuthApiJsonOrText<unknown>>;
  startAdminPasskeySignIn: () => Promise<AuthApiJson<PasskeySignInOptionsBody>>;
  startPasskeySignIn: () => Promise<AuthApiJson<PasskeySignInOptionsBody>>;
  startSso: (input: SsoStartInput) => Promise<AuthApiJson<{ url?: unknown }>>;
  verifyEmail: (input: VerifyEmailInput) => Promise<AuthApiJson<unknown>>;
}

export interface AuthOperations<TSession> {
  cancelDeletionSignIn: (
    input: CancelDeletionSignInInput,
  ) => Promise<CancelDeletionSignInResult>;
  changePasswordFromReset: (
    input: ChangePasswordInput,
  ) => Promise<ChangePasswordResult>;
  completeSso: (input: SsoCallbackInput) => Promise<CompleteSsoResult>;
  finishAdminPasskeySignIn: (
    input: PasskeySignInInput,
  ) => Promise<AdminPasskeySignInResult>;
  finishMfaSignIn: (input: MfaSignInInput) => Promise<MfaSignInResult>;
  finishPasskeySignIn: (
    input: PasskeySignInInput,
  ) => Promise<PasskeySignInResult>;
  linkSso: (input: SsoLinkInput) => Promise<SsoLinkResult>;
  readSession: () => Promise<TSession>;
  requestPasswordReset: (
    input: PasswordResetRequestInput,
  ) => Promise<PasswordResetRequestResult>;
  resendEmailVerification: (
    input: ResendEmailVerificationInput,
  ) => Promise<ResendEmailVerificationResult>;
  signIn: (input: SignInInput) => Promise<SignInResult>;
  signOut: (input: SignOutInput) => Promise<SignOutResult>;
  signUp: (input: SignUpInput) => Promise<SignUpResult>;
  startAdminPasskeySignIn: () => Promise<PasskeySignInStartResult>;
  startPasskeySignIn: () => Promise<PasskeySignInStartResult>;
  startSso: (input: SsoStartInput) => Promise<SsoStartResult>;
  verifyEmail: (input: VerifyEmailInput) => Promise<VerifyEmailResult>;
}

/** The `url` a start answer carries, with no assumption that it carries one. */
const startUrlOf = (body: { url?: unknown }): unknown => body.url;

const startPasskeyCeremony = async (
  call: () => Promise<AuthApiJson<PasskeySignInOptionsBody>>,
): Promise<PasskeySignInStartResult> => {
  const response = await callUsersApi(call);

  if (!response) return { ok: false, reason: "server_error" };
  if (response.status !== 200) {
    return passkeySignInStartResultFromStatus(response.status);
  }

  const body = await callUsersApi(async () => response.json());

  return passkeySignInStartResultFromStatus(response.status, body ?? undefined);
};

export const createAuthOperations = <TSession>(
  request: AuthApiRequester<TSession>,
): AuthOperations<TSession> => ({
  cancelDeletionSignIn: async data => {
    const response = await callUsersApi(async () =>
      request.cancelDeletionSignIn(data),
    );

    if (!response) return { ok: false, reason: "server_error" };

    return cancelDeletionSignInResultFromStatus(response.status);
  },

  changePasswordFromReset: async data => {
    const response = await callUsersApi(async () =>
      request.changePasswordFromReset(data),
    );

    if (!response) return { ok: false, reason: "server_error" };

    return changePasswordResultFromStatus(response.status);
  },

  completeSso: async data => {
    const response = await callUsersApi(async () => request.completeSso(data));

    if (!response) return { ok: false, reason: "server_error" };

    if (
      response.status === 409 ||
      response.status === 202 ||
      response.status === 403 ||
      response.status === 401
    ) {
      return completeSsoResultFromStatus(
        response.status,
        await readJson(response),
      );
    }

    return completeSsoResultFromStatus(response.status);
  },

  finishAdminPasskeySignIn: async data => {
    const response = await callUsersApi(async () =>
      request.finishAdminPasskeySignIn(data),
    );

    if (!response) return { ok: false, reason: "server_error" };
    if (response.status === 403 || response.status === 401) {
      return adminPasskeySignInResultFromStatus(
        response.status,
        await readJson(response),
      );
    }

    return adminPasskeySignInResultFromStatus(response.status);
  },

  finishMfaSignIn: async data => {
    const response = await callUsersApi(async () =>
      request.finishMfaSignIn(data),
    );

    if (!response) return { ok: false, reason: "server_error" };
    if (
      response.status === 201 ||
      response.status === 403 ||
      response.status === MFA_LOCKED_STATUS
    ) {
      return mfaSignInResultFromStatus(
        response.status,
        await readJson(response),
      );
    }

    return mfaSignInResultFromStatus(response.status);
  },

  finishPasskeySignIn: async data => {
    const response = await callUsersApi(async () =>
      request.finishPasskeySignIn(data),
    );

    if (!response) return { ok: false, reason: "server_error" };
    if (response.status === 403 || response.status === 401) {
      return passkeySignInResultFromStatus(
        response.status,
        await readJson(response),
      );
    }

    return passkeySignInResultFromStatus(response.status);
  },

  linkSso: async data => {
    const response = await callUsersApi(async () => request.linkSso(data));

    if (!response) return { ok: false, reason: "server_error" };
    if (response.status === 403 || response.status === 401) {
      return ssoLinkResultFromStatus(response.status, await readJson(response));
    }

    return ssoLinkResultFromStatus(response.status);
  },

  readSession: async () => {
    try {
      const response = await request.readSession();

      if (isUsableSessionStatus(response.status)) return await response.json();

      throw new Error(`the session route answered ${response.status}`);
    } catch (error) {
      // oxlint-disable-next-line no-console
      console.error(`[auth] ${SESSION_UNAVAILABLE}`, error);

      // oxlint-disable-next-line preserve-caught-error
      throw new Error(SESSION_UNAVAILABLE);
    }
  },

  requestPasswordReset: async data => {
    const response = await callUsersApi(async () =>
      request.requestPasswordReset(data),
    );

    if (!response) return { ok: false, reason: "server_error" };

    return passwordResetRequestResultFromStatus(response.status);
  },

  resendEmailVerification: async data => {
    const response = await callUsersApi(async () =>
      request.resendEmailVerification(data),
    );

    if (!response) return { ok: false, reason: "server_error" };

    return resendEmailVerificationResultFromStatus(response.status);
  },

  signIn: async data => {
    const response = await callUsersApi(async () => request.signIn(data));

    if (!response) return { ok: false, reason: "server_error" };
    if (response.status === 403 || response.status === 401) {
      return signInResultFromStatus(response.status, await readJson(response));
    }

    return signInResultFromStatus(response.status);
  },

  signOut: async data => {
    const response = await callUsersApi(async () => request.signOut(data));

    if (!response) return { ok: false, reason: "server_error" };

    return signOutResultFromStatus(response.status);
  },

  signUp: async data => {
    const response = await callUsersApi(async () => request.signUp(data));

    if (!response) return { ok: false, reason: "server_error" };

    if (response.status === 201) {
      return signUpResultFromStatus(201, { body: await readJson(response) });
    }

    if (response.status === 409) {
      return signUpResultFromStatus(409, {
        conflict: await readText(response),
      });
    }

    if (response.status === 403) {
      return signUpResultFromStatus(403, { body: await readJson(response) });
    }

    return signUpResultFromStatus(response.status);
  },

  startAdminPasskeySignIn: async () =>
    await startPasskeyCeremony(async () => request.startAdminPasskeySignIn()),

  startPasskeySignIn: async () =>
    await startPasskeyCeremony(async () => request.startPasskeySignIn()),

  startSso: async data => {
    const response = await callUsersApi(async () => request.startSso(data));

    if (!response) return { ok: false, reason: "server_error" };

    if (response.status !== 200) {
      return ssoStartResultFromStatus(response.status, undefined);
    }

    // `json()` rather than a swallowing read: a 200 whose body is not the
    // documented one is a broken API, not a missing provider, and the throw is
    // what the caller has always seen.
    return ssoStartResultFromStatus(
      response.status,
      startUrlOf(await response.json()),
    );
  },

  verifyEmail: async data => {
    const response = await callUsersApi(async () => request.verifyEmail(data));

    if (!response) return { ok: false, reason: "server_error" };
    if (response.status === 200) {
      return verifyEmailResultFromStatus(200, await readJson(response));
    }

    return verifyEmailResultFromStatus(response.status);
  },
});
