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
import type {
  MfaRotationInput,
  MfaRotationResult,
  MfaSignInInput,
  MfaSignInResult,
} from "./mfa-contract";

import { callUsersApi, readJson, readText } from "./api-helpers";
import {
  adminPasskeySignInResultFromStatus,
  cancelDeletionSignInResultFromStatus,
  changePasswordResultFromStatus,
  completeSsoResultFromStatus,
  passkeySignInResultFromStatus,
  passkeySignInStartResultFromStatus,
  passwordResetRequestResultFromStatus,
  resendEmailVerificationResultFromStatus,
  signInResultFromStatus,
  signUpResultFromStatus,
  ssoLinkResultFromStatus,
  ssoStartResultFromStatus,
  verifyEmailResultFromStatus,
} from "./contract";
import {
  MFA_LOCKED_STATUS,
  mfaRotationResultFromStatus,
  mfaSignInResultFromStatus,
} from "./mfa-contract";
import { createSessionOperations } from "./session-operations";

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
 * The calls an auth transport makes, as requests rather than as results. A
 * requester picks the fetcher and whether the answer's cookies may be relayed;
 * this module maps every answer, so the browser and server adapters cannot
 * drift apart.
 *
 * Generic in the session payload, so `SessionApi` stays inferred from the route
 * the adapter calls.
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
  finishMfaRotation: (input: MfaRotationInput) => Promise<AuthApiJson<unknown>>;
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

export interface AuthActions {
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
  /** Finishes a sign-in that answered `rotation_required` with the new app's code. */
  finishMfaRotation: (input: MfaRotationInput) => Promise<MfaRotationResult>;
  /** Finishes a sign-in that answered `mfa_required` with a code. */
  finishMfaSignIn: (input: MfaSignInInput) => Promise<MfaSignInResult>;
  finishPasskeySignIn: (
    input: PasskeySignInInput,
  ) => Promise<PasskeySignInResult>;
  linkSso: (input: SsoLinkInput) => Promise<SsoLinkResult>;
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

export interface AuthOperations<TSession> extends AuthActions {
  readSession: () => Promise<TSession>;
}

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
  ...createSessionOperations(request),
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

    if ([202, 400, 401, 403, 409].includes(response.status)) {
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

  finishMfaRotation: async data => {
    const response = await callUsersApi(async () =>
      request.finishMfaRotation(data),
    );

    if (!response) return { ok: false, reason: "server_error" };

    return mfaRotationResultFromStatus(
      response.status,
      response.status === 201 ? await readJson(response) : undefined,
    );
  },

  finishMfaSignIn: async data => {
    const response = await callUsersApi(async () =>
      request.finishMfaSignIn(data),
    );

    if (!response) return { ok: false, reason: "server_error" };
    if (
      response.status === 201 ||
      response.status === 401 ||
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

    // `json()` throws on purpose: a 200 without the documented body is a broken
    // API, not a missing provider.
    return ssoStartResultFromStatus(
      response.status,
      (await response.json()).url,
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
