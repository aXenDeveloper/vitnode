import { manifest } from "@vitnode/api/manifest";

import { fetcher, type UniversalFetcher } from "@/tanstack/fetcher";

import type { SessionApi } from "./session-api";
import type { AuthTransport } from "./transport";
import type { AuthApiRequester } from "./transport-operations";

import { createSessionOperations } from "./session-operations";

let registered: AuthTransport | undefined;

export const setAuthTransport = (transport: AuthTransport): void => {
  registered = transport;
};

/** Drops a registered override, so the built-in default answers again. */
export const resetAuthTransport = (): void => {
  registered = undefined;
};

/** Whether an application registered a transport of its own. */
export const hasAuthTransport = (): boolean => registered !== undefined;

export const registeredAuthTransport = () => registered;

export const createSessionRequests = (
  send: UniversalFetcher,
  relay?: { allowSaveCookies: true },
): Pick<AuthApiRequester<SessionApi>, "readSession" | "signOut"> => ({
  readSession: async () =>
    await send({
      plugin: manifest.id,
      method: "get",
      module: "users",
      path: "/session",
    }),

  signOut: async data =>
    await send({
      plugin: manifest.id,
      ...relay,
      args: { body: { isAdmin: data.isAdmin ?? false } },
      method: "delete",
      module: "users",
      path: "/sign_out",
    }),
});

// The shared shell only needs these two operations. Keep sign-in, MFA and
// registration form schemas in the routes that actually use them.
const defaults = createSessionOperations(createSessionRequests(fetcher));

export const sessionTransport = () => registered ?? defaults;
