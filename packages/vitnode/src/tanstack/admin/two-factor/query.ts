import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type {
  TwoFactorCodesResult,
  TwoFactorSetupResult,
} from "@/views/auth/settings/two-factor/two-factor-query";

import { fetcher } from "@/tanstack/fetcher";
import {
  isProofError,
  TwoFactorRequestError,
} from "@/views/auth/settings/two-factor/two-factor-query";
import { errorCodeOf } from "@/views/auth/sso/error-code-of";

/*
 * The same calls as the member's `two-factor-query`, on the AdminCP session:
 * an administrator may have no normal one.
 */

/** The signed-in administrator's own two-factor status. */
export const adminTwoFactorQueryOptions = ({ userId }: { userId: number }) =>
  queryOptions({
    queryFn: async () => {
      const response = await fetcher({
        plugin: manifest.id,
        method: "get",
        module: "admin/mfa",
        path: "/",
      });

      if (!response.ok) throw new TwoFactorRequestError(response.status);

      return await response.json();
    },
    queryKey: ["mfa", "admin", userId] as const,
    retry: false,
  });

/** Creates a pending authenticator secret for the signed-in administrator. */
export const setupAdminTwoFactor = async ({
  password,
}: {
  password?: string;
}): Promise<TwoFactorSetupResult> => {
  try {
    const response = await fetcher({
      plugin: manifest.id,
      args: { body: { password } },
      method: "post",
      module: "admin/mfa",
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

/** Confirms the pending secret with a code; answers the recovery codes. */
export const enableAdminTwoFactor = async ({
  code,
}: {
  code: string;
}): Promise<TwoFactorCodesResult> => {
  try {
    const response = await fetcher({
      plugin: manifest.id,
      args: { body: { code } },
      method: "post",
      module: "admin/mfa",
      path: "/totp/enable",
    });

    if (response.status === 201) {
      const { recoveryCodes } = await response.json();

      return { ok: true, recoveryCodes };
    }

    return {
      error: response.status === 400 ? "mfa_invalid" : "server_error",
      ok: false,
    };
  } catch {
    return { error: "server_error", ok: false };
  }
};
