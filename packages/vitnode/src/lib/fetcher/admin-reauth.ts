/**
 * The browser side of "confirm your identity before this change". When an
 * AdminCP request is refused with `403 { code: "ADMIN_REAUTH_REQUIRED" }`,
 * nothing was written on the server. The mounted host (the AdminCP dialog)
 * asks the administrator to confirm and then to apply the change; only then
 * is the very same request sent once more. Nothing is replayed after a
 * network failure, a different refusal, or without that final confirmation.
 */

/** How the administrator can confirm, as the server listed it. */
export type AdminReauthMethod = "passkey" | "password";

/** What the dialog is told about the change waiting on it. */
export interface AdminReauthRequest {
  method: string;
  methods: AdminReauthMethod[];
  module: string;
  /** Path parameters of the pending request, such as a target `id`. */
  params: Record<string, unknown>;
  path: string;
  plugin: string;
}

/**
 * `confirmed`: identity confirmed and the change explicitly approved, so send
 * it again. `declined`: cancelled, failed, or no method to confirm with.
 */
export type AdminReauthOutcome = "confirmed" | "declined";

export type AdminReauthHost = (
  request: AdminReauthRequest,
) => Promise<AdminReauthOutcome>;

let host: AdminReauthHost | null = null;
let pending = false;

/**
 * Mounts the confirmation UI. Returns the function that unmounts it. One host
 * at a time; without one, a refused change simply stays refused.
 */
export const registerAdminReauthHost = (
  next: AdminReauthHost,
): (() => void) => {
  host = next;

  return () => {
    if (host === next) host = null;
  };
};

const REAUTH_REQUIRED = "ADMIN_REAUTH_REQUIRED";

/**
 * The `methods` of an `ADMIN_REAUTH_REQUIRED` refusal, or `null` for any other
 * response. Reads a clone, so the caller can still read the body.
 */
export const readAdminReauthRequired = async (
  response: Response,
): Promise<AdminReauthMethod[] | null> => {
  if (response.status !== 403) return null;
  if (!response.headers.get("content-type")?.includes("application/json")) {
    return null;
  }
  try {
    const body = (await response.clone().json()) as unknown;
    if (
      typeof body !== "object" ||
      body === null ||
      (body as { code?: unknown }).code !== REAUTH_REQUIRED
    ) {
      return null;
    }
    const methods = (body as { methods?: unknown }).methods;

    return Array.isArray(methods)
      ? methods.filter(
          (method): method is AdminReauthMethod =>
            method === "password" || method === "passkey",
        )
      : [];
  } catch {
    return null;
  }
};

/**
 * Sends `send()`; when the answer asks for a confirmation and a host is
 * mounted, waits for it and, on `confirmed`, sends the identical request once
 * more. Only one confirmation runs at a time: a second refused request while
 * the dialog is open stays refused rather than stacking dialogs.
 */
export const withAdminReauth = async (
  send: () => Promise<Response>,
  describe: () => Omit<AdminReauthRequest, "methods">,
): Promise<Response> => {
  const response = await send();
  const current = host;
  if (!current || pending) return response;

  const methods = await readAdminReauthRequired(response);
  if (methods === null) return response;

  pending = true;
  try {
    const outcome = await current({ ...describe(), methods });

    return outcome === "confirmed" ? await send() : response;
  } finally {
    pending = false;
  }
};
