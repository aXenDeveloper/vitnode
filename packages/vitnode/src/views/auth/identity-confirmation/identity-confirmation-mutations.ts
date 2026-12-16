import { manifest } from "@vitnode/api/manifest";

import type { IdentityConfirmationSession } from "@/lib/fetcher/identity-confirmation";

import { fetcherClient } from "@/lib/fetcher-client";
import { isRateLimited } from "@/lib/fetcher/rate-limit";

import { getPasskeyInBrowser } from "../passkeys/webauthn";

export type ConfirmIdentityFailure =
  | { failure: "cancelled" }
  | { failure: "invalid" | "passkey" | "rate_limited" }
  | { failure: "locked"; retryAt: Date }
  | { failure: "server_error" };

/** `null` once confirmed, else why not. */
export type ConfirmIdentityResult = ConfirmIdentityFailure | null;

const sendCode = async (session: IdentityConfirmationSession, code: string) =>
  session === "admin"
    ? await fetcherClient({
        plugin: manifest.id,
        args: { body: { code } },
        method: "post",
        module: "admin/mfa",
        path: "/confirm",
      })
    : await fetcherClient({
        plugin: manifest.id,
        args: { body: { code } },
        method: "post",
        module: "users/mfa",
        path: "/confirm",
      });

/** Confirms with an authenticator or recovery code. */
export const confirmIdentityWithCode = async (
  session: IdentityConfirmationSession,
  code: string,
): Promise<ConfirmIdentityResult> => {
  try {
    const response = await sendCode(session, code);

    // `404`: two-factor sign-in was turned off meanwhile, so nothing asks.
    if (response.status === 200 || response.status === 404) return null;
    if (response.status === 400) return { failure: "invalid" };
    if (response.status === 423) {
      const { retryAt } = await response.json();

      return { failure: "locked", retryAt: new Date(retryAt) };
    }
    if (isRateLimited(response)) return { failure: "rate_limited" };

    return { failure: "server_error" };
  } catch {
    return { failure: "server_error" };
  }
};

const startPasskey = async (session: IdentityConfirmationSession) =>
  session === "admin"
    ? await fetcherClient({
        plugin: manifest.id,
        method: "post",
        module: "admin/mfa",
        path: "/confirm/passkey/options",
      })
    : await fetcherClient({
        plugin: manifest.id,
        method: "post",
        module: "users/mfa",
        path: "/confirm/passkey/options",
      });

type PasskeyAnswer = Extract<
  Awaited<ReturnType<typeof getPasskeyInBrowser>>,
  { ok: true }
>["response"];

const finishPasskey = async (
  session: IdentityConfirmationSession,
  answer: PasskeyAnswer,
) =>
  session === "admin"
    ? await fetcherClient({
        plugin: manifest.id,
        args: { body: { response: answer } },
        method: "post",
        module: "admin/mfa",
        path: "/confirm/passkey",
      })
    : await fetcherClient({
        plugin: manifest.id,
        args: { body: { response: answer } },
        method: "post",
        module: "users/mfa",
        path: "/confirm/passkey",
      });

const passkeyFailureOf = (response: Response): ConfirmIdentityFailure => {
  if (isRateLimited(response)) return { failure: "rate_limited" };

  return {
    failure: response.status < 500 ? "passkey" : "server_error",
  };
};

/** Confirms with one of the member's passkeys. */
export const confirmIdentityWithPasskey = async (
  session: IdentityConfirmationSession,
): Promise<ConfirmIdentityResult> => {
  try {
    const started = await startPasskey(session);
    if (started.status !== 200) return passkeyFailureOf(started);

    const ceremony = await getPasskeyInBrowser(await started.json());
    if (!ceremony.ok) {
      return {
        failure: ceremony.failure === "cancelled" ? "cancelled" : "passkey",
      };
    }

    const finished = await finishPasskey(session, ceremony.response);

    return finished.status === 200 ? null : passkeyFailureOf(finished);
  } catch {
    return { failure: "server_error" };
  }
};
