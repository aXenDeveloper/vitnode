import type { SignOutResult } from "./contract";
import type { AuthApiRequester, AuthOperations } from "./transport-operations";

import { callUsersApi } from "./api-helpers";

export const isUsableSessionStatus = (status: number): boolean =>
  status === 200;

export const SESSION_UNAVAILABLE = "The session could not be read.";

export const signOutResultFromStatus = (status: number): SignOutResult =>
  status === 200 ? { ok: true } : { ok: false, reason: "server_error" };

type SessionMethod = "readSession" | "signOut";

/** Session handling shared by the shell, auth forms and server adapter. */
export const createSessionOperations = <TSession>(
  request: Pick<AuthApiRequester<TSession>, SessionMethod>,
): Pick<AuthOperations<TSession>, SessionMethod> => ({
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

  signOut: async data => {
    const response = await callUsersApi(async () => request.signOut(data));

    if (!response) return { ok: false, reason: "server_error" };

    return signOutResultFromStatus(response.status);
  },
});
