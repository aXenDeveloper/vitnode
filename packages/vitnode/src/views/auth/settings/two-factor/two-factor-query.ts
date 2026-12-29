import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import { isIdentityConfirmationCancelled } from "@/lib/fetcher/identity-confirmation";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import { errorCodeOf } from "@/views/auth/sso/error-code-of";

const CREDENTIALS = { credentials: "include" } as const;

export class TwoFactorRequestError extends Error {
  constructor(status: number) {
    super(`The two-factor API answered ${status}.`);
    this.name = "TwoFactorRequestError";
    this.status = status;
  }

  readonly status: number;
}

export const fetchTwoFactorStatus = async () => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "users/mfa",
    path: "/",
  });

  if (!response.ok) throw new TwoFactorRequestError(response.status);

  return await response.json();
};

export type TwoFactorStatus = Awaited<ReturnType<typeof fetchTwoFactorStatus>>;

export const twoFactorQueryKey = (userId: number) =>
  ["mfa", "user", userId] as const;

export const twoFactorQueryOptions = ({ userId }: { userId: number }) =>
  queryOptions({
    queryFn: fetchTwoFactorStatus,
    queryKey: twoFactorQueryKey(userId),
    retry: false,
    /** {@link RECORD_STALE_TIME} - staff can reset it from the AdminCP. */
    staleTime: RECORD_STALE_TIME,
  });

/** Why proving who the member is failed. */
export type TwoFactorProofError =
  | "invalid_password"
  | "password_required"
  | "reauthentication_required"
  | "too_many_attempts";

export type TwoFactorSetupResult =
  | {
      error: "already_enabled" | "server_error" | TwoFactorProofError;
      ok: false;
    }
  | { ok: true; secret: string; uri: string };

export const isProofError = (
  value: string | undefined,
): value is TwoFactorProofError =>
  value === "invalid_password" ||
  value === "password_required" ||
  value === "reauthentication_required" ||
  value === "too_many_attempts";

/** Creates a pending authenticator secret. Browser-only. */
export const setupTwoFactor = async ({
  password,
}: {
  password?: string;
}): Promise<TwoFactorSetupResult> => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { body: { password } },
      method: "post",
      module: "users/mfa",
      options: CREDENTIALS,
      path: "/totp/setup",
    });

    if (response.status === 200) {
      const { secret, uri } = await response.json();

      return { ok: true, secret, uri };
    }

    const error = await errorCodeOf(response);
    if (isProofError(error) || error === "already_enabled") {
      return { error, ok: false };
    }

    return { error: "server_error", ok: false };
  } catch {
    return { error: "server_error", ok: false };
  }
};

export type TwoFactorChangeResult =
  | { error: "cancelled" | "not_enabled" | "server_error"; ok: false }
  | { ok: true; secret: string; uri: string };

/**
 * Creates the secret for another authenticator app; the current one keeps
 * working. `"cancelled"` when the member closed "Confirm it's you".
 * Browser-only.
 */
export const startTwoFactorChange =
  async (): Promise<TwoFactorChangeResult> => {
    try {
      const response = await fetcherClient({
        plugin: manifest.id,
        method: "post",
        module: "users/mfa",
        options: CREDENTIALS,
        path: "/totp/change",
      });

      if (response.status === 200) {
        const { secret, uri } = await response.json();

        return { ok: true, secret, uri };
      }
      if (response.status === 404) return { error: "not_enabled", ok: false };

      return {
        error: isIdentityConfirmationCancelled(response)
          ? "cancelled"
          : "server_error",
        ok: false,
      };
    } catch {
      return { error: "server_error", ok: false };
    }
  };

export type TwoFactorChangeConfirmResult =
  | { error: "mfa_invalid" | "server_error" | "setup_required"; ok: false }
  | { ok: true };

/** Switches to the new authenticator app with its first code. Browser-only. */
export const confirmTwoFactorChange = async ({
  code,
}: {
  code: string;
}): Promise<TwoFactorChangeConfirmResult> => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { body: { code } },
      method: "post",
      module: "users/mfa",
      options: CREDENTIALS,
      path: "/totp/change/confirm",
    });

    if (response.status === 200) return { ok: true };

    const error = await errorCodeOf(response);
    if (error === "mfa_invalid" || error === "setup_required") {
      return { error, ok: false };
    }

    return { error: "server_error", ok: false };
  } catch {
    return { error: "server_error", ok: false };
  }
};

/** Too many wrong authenticator codes: they are refused until `retryAt`. */
export interface TwoFactorLocked {
  error: "mfa_locked";
  ok: false;
  retryAt: string;
}

export type TwoFactorCodesResult =
  | { error: "mfa_invalid" | "server_error"; ok: false }
  | { ok: true; recoveryCodes: string[] };

export type TwoFactorEnableResult =
  | TwoFactorCodesResult
  | { error: "setup_required"; ok: false };

/** The failure behind a `/totp/enable` answer other than `201`. */
export const enableErrorOf = async (
  response: Response,
): Promise<Extract<TwoFactorEnableResult, { ok: false }>> => {
  if (response.status === 400) return { error: "mfa_invalid", ok: false };

  return {
    error:
      (await errorCodeOf(response)) === "setup_required"
        ? "setup_required"
        : "server_error",
    ok: false,
  };
};

/** Confirms the pending secret with a code; answers the recovery codes. Browser-only. */
export const enableTwoFactor = async ({
  code,
}: {
  code: string;
}): Promise<TwoFactorEnableResult> => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { body: { code } },
      method: "post",
      module: "users/mfa",
      options: CREDENTIALS,
      path: "/totp/enable",
    });

    if (response.status === 201) {
      const { recoveryCodes } = await response.json();

      return { ok: true, recoveryCodes };
    }

    return await enableErrorOf(response);
  } catch {
    return { error: "server_error", ok: false };
  }
};

/** Replaces the recovery codes, confirmed with an authenticator code. Browser-only. */
export const regenerateRecoveryCodes = async ({
  code,
}: {
  code: string;
}): Promise<TwoFactorCodesResult | TwoFactorLocked> => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { body: { code } },
      method: "post",
      module: "users/mfa",
      options: CREDENTIALS,
      path: "/recovery-codes",
    });

    if (response.status === 201) {
      const { recoveryCodes } = await response.json();

      return { ok: true, recoveryCodes };
    }
    if (response.status === 423) {
      const { retryAt } = await response.json();

      return { error: "mfa_locked", ok: false, retryAt };
    }

    return {
      error: response.status === 400 ? "mfa_invalid" : "server_error",
      ok: false,
    };
  } catch {
    return { error: "server_error", ok: false };
  }
};

export type TwoFactorDisableResult =
  | TwoFactorLocked
  | {
      error: "mfa_invalid" | "required" | "server_error" | TwoFactorProofError;
      ok: false;
    }
  | { ok: true };

/** Turns two-factor sign-in off. Browser-only. */
export const disableTwoFactor = async (body: {
  code: string;
  password?: string;
}): Promise<TwoFactorDisableResult> => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { body },
      method: "post",
      module: "users/mfa",
      options: CREDENTIALS,
      path: "/totp/disable",
    });

    if (response.status === 200) return { ok: true };
    if (response.status === 423) {
      const { retryAt } = await response.json();

      return { error: "mfa_locked", ok: false, retryAt };
    }

    const error = await errorCodeOf(response);
    if (
      isProofError(error) ||
      error === "mfa_invalid" ||
      error === "required"
    ) {
      return { error, ok: false };
    }

    return { error: "server_error", ok: false };
  } catch {
    return { error: "server_error", ok: false };
  }
};
