import type { QueryClient } from "@tanstack/react-query";

import { redirect } from "@tanstack/react-router";

import type { PluginRouteRequirement } from "@/routing";

import type { AuthState } from "../auth/state";

import { sanitizeAdminReturnTo } from "../admin/return-to";
import { prefetchAdminAccess } from "../admin/session-query";
import { canEnterAdmin } from "../admin/state";
import { internalDestination } from "../auth/navigation";
import {
  LOGIN_PATH,
  parseInternalDestination,
  postAuthDestination,
  returnToFor,
} from "../auth/redirects";
import { ensureAuthState } from "../auth/session-query";
import {
  canAccessAuthenticatedRoute,
  canAccessGuestRoute,
} from "../auth/state";
import { termsGateTarget } from "../legal/terms-gate";

/** The narrowest slice of a route's context these guards read. */
export interface PluginRouteGuardContext {
  queryClient: QueryClient;
}

/** The narrowest slice of `beforeLoad`'s arguments these guards read. */
export interface PluginRouteGuardArgs {
  context: PluginRouteGuardContext;
  location: { hash?: string; pathname: string; searchStr?: string };
  search: unknown;
}

export const pluginRouteGuard = (
  requires: null | PluginRouteRequirement,
):
  | ((args: PluginRouteGuardArgs) => Promise<undefined | { auth: AuthState }>)
  | undefined => {
  if (requires === null) return undefined;

  if (requires === "authenticated") {
    return async ({ context, location }) => {
      const auth = await ensureAuthState(context.queryClient);

      if (canAccessAuthenticatedRoute(auth)) {
        // Outstanding Terms or a required two-factor setup: every page waits
        // behind its screen (the main layout sends public pages there too),
        // and the API refuses the member's writes either way.
        const gate = termsGateTarget(auth.session, location);
        // oxlint-disable-next-line typescript/only-throw-error
        if (gate) throw redirect(gate);

        return { auth };
      }

      // `redirect()` returns an object the router turns into a navigation, or a
      // 302 during SSR.
      // oxlint-disable-next-line typescript/only-throw-error
      throw redirect({
        // The internal path carries no locale prefix, so the rewrite writes it
        // back exactly once, on the way home.
        search: { returnTo: returnToFor(location) },
        to: LOGIN_PATH,
      });
    };
  }

  if (requires === "admin-guest") {
    return async ({ context, search }) => {
      // `prefetch` rather than `ensure`: this is the page somebody lands on
      // because they have no admin session, so a read that throws when there is
      // none would break the only route that can fix it.
      const access = await prefetchAdminAccess(context.queryClient);

      if (!access || !canEnterAdmin(access)) return undefined;

      const { returnTo } = (search ?? {}) as { returnTo?: unknown };

      // oxlint-disable-next-line typescript/only-throw-error
      throw redirect(
        internalDestination(
          sanitizeAdminReturnTo(
            typeof returnTo === "string" ? returnTo : undefined,
          ),
        ),
      );
    };
  }

  return async ({ context, search }) => {
    const auth = await ensureAuthState(context.queryClient);

    if (canAccessGuestRoute(auth)) return undefined;

    const { returnTo } = (search ?? {}) as { returnTo?: unknown };

    // Not `href`: `Router.resolveRedirect` uses it verbatim and skips the
    // locale rewrite. `postAuthDestination` has already refused every origin,
    // scheme and login-loop spelling.
    // oxlint-disable-next-line typescript/only-throw-error
    throw redirect(parseInternalDestination(postAuthDestination(returnTo))); // react-doctor-disable-line react-doctor/clickjacking-redirect-risk
  };
};
