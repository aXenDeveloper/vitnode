import type {
  IdentityConfirmationMethod,
  IdentityConfirmationRequiredError,
} from "@vitnode/api/lib/mfa/errors";

import { isAdminApiPath } from "@vitnode/api/lib/route-metadata";

/** Which session has to be confirmed: the AdminCP one or the normal one. */
export type IdentityConfirmationSession = "admin" | "user";

export interface IdentityConfirmationRequest {
  methods: IdentityConfirmationMethod[];
  session: IdentityConfirmationSession;
}

/** `unavailable` when the prompt could not be shown at all. */
export type IdentityConfirmationOutcome =
  | "cancelled"
  | "confirmed"
  | "unavailable";

/** Asks the member to confirm it is them. Rejecting counts as `unavailable`. */
export type IdentityConfirmationHost = (
  request: IdentityConfirmationRequest,
) => Promise<IdentityConfirmationOutcome>;

interface PendingConfirmation {
  outcome: Promise<IdentityConfirmationOutcome>;
  session: IdentityConfirmationSession;
}

let activeHost: IdentityConfirmationHost | null = null;
let pending: null | PendingConfirmation = null;
const confirmedAt: Partial<Record<IdentityConfirmationSession, number>> = {};
const cancelledResponses = new WeakSet<Response>();

/**
 * Sets who shows the "Confirm it's you" prompt; `VitNodeRootProviders` does.
 * Returns a function that removes it.
 */
export const registerIdentityConfirmationHost = (
  host: IdentityConfirmationHost,
): (() => void) => {
  activeHost = host;

  return () => {
    if (activeHost === host) activeHost = null;
  };
};

const askHost = async (
  request: IdentityConfirmationRequest,
): Promise<IdentityConfirmationOutcome> => {
  if (!activeHost) return "unavailable";

  try {
    const outcome = await activeHost(request);
    if (outcome === "confirmed") confirmedAt[request.session] = Date.now();

    return outcome;
  } catch (error) {
    // The caller only sees the original `403`; this says why nobody was asked.
    // oxlint-disable-next-line no-console
    console.error("[VitNode] the identity confirmation failed to open", error);

    return "unavailable";
  }
};

/** Parallel requests of one session share a prompt; the other session waits. */
const requestConfirmation = async (
  request: IdentityConfirmationRequest,
): Promise<IdentityConfirmationOutcome> => {
  const current = pending;
  if (current) {
    const outcome = await current.outcome;

    return current.session === request.session
      ? outcome
      : await requestConfirmation(request);
  }

  const outcome = askHost(request).finally(() => {
    pending = null;
  });
  pending = { outcome, session: request.session };

  return await outcome;
};

const requiredConfirmationOf = async (
  response: Response,
): Promise<IdentityConfirmationRequiredError | null> => {
  if (response.status !== 403) return null;
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null);

  if (!body) return null;
  // If the chunk is unavailable, preserve the original 403 without replay.
  const errors = await import("@vitnode/api/lib/mfa/errors").catch(() => null);
  return errors?.isIdentityConfirmationRequiredError(body) ? body : null;
};

interface RequestedRoute {
  module: string;
  path: string;
  prefixPath?: string;
}

const isConfirmRoute = ({ module, path }: RequestedRoute) =>
  /(^|\/)mfa$/.test(module) && path.startsWith("/confirm");

// The same test the API uses to pick the session, on the same URL parts.
const sessionOf = ({
  module,
  path,
  prefixPath = "",
}: RequestedRoute): IdentityConfirmationSession =>
  isAdminApiPath(`${prefixPath}/${module}/${path}`) ? "admin" : "user";

/**
 * Sends a browser request and, when the API answers
 * `403 IDENTITY_CONFIRMATION_REQUIRED`, asks the member to confirm it is them
 * and sends it once more. Resolves with the original `403`, body unread, when
 * they cancel or nothing can ask them. On the server it only sends.
 */
export const withIdentityConfirmation = async <TResponse extends Response>(
  route: RequestedRoute,
  send: () => Promise<TResponse>,
): Promise<TResponse> => {
  const sentAt = Date.now();
  const response = await send();
  if (typeof window === "undefined" || isConfirmRoute(route)) return response;

  const required = await requiredConfirmationOf(response);
  if (!required) return response;

  const session = sessionOf(route);
  // Confirmed for another request while this one was on its way.
  if ((confirmedAt[session] ?? 0) > sentAt) return await send();

  const outcome = await requestConfirmation({
    methods: required.methods,
    session,
  });
  if (outcome === "confirmed") return await send();
  if (outcome === "cancelled") cancelledResponses.add(response);

  return response;
};

/**
 * Whether a response is the `403` left after the member closed the "Confirm
 * it's you" prompt. Nothing was changed and they know why, so show no error.
 *
 * @example
 * ```ts
 * const res = await fetcher({ ... });
 * if (isIdentityConfirmationCancelled(res)) return;
 * ```
 */
export const isIdentityConfirmationCancelled = (response: Response): boolean =>
  cancelledResponses.has(response);
