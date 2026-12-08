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
import {
  isTermsAcceptanceRequired,
  isTermsGateOpenPath,
  TERMS_ACCEPT_PATH,
} from "../legal/terms-gate";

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
        // Outstanding Terms: member-only pages wait behind the acceptance
        // screen. Public pages stay readable (with a banner), and the API
        // refuses the member's writes either way.
        if (
          isTermsAcceptanceRequired(auth.session) &&
          !isTermsGateOpenPath(location.pathname)
        ) {
          // oxlint-disable-next-line typescript/only-throw-error
          throw redirect({
            search: { returnTo: returnToFor(location) },
            to: TERMS_ACCEPT_PATH,
          });
        }

        return { auth };
      }

      // TanStack Router's own control-flow signal: `redirect()` returns a typed
      // redirect object the router catches and turns into a navigation, or a
      // 302 during SSR. Throwing it is what stops the guard.
      // oxlint-disable-next-line typescript/only-throw-error
      throw redirect({
        // The *internal* path - the locale has already been stripped by the
        // rewrite - so the value that round-trips through the login URL carries
        // no language, and the prefix is written back exactly once, by the
        // rewrite, when the router builds the way home.
        search: { returnTo: returnToFor(location) },
        to: LOGIN_PATH,
      });
    };
  }

  if (requires === "admin-guest") {
    return async ({ context, search }) => {
      // `prefetch` rather than `ensure`, and the difference is the whole guard:
      // this is the page somebody lands on *because* they have no admin session,
      // so a read that throws when there is none would break the only route that
      // can fix it. No session, or one that cannot enter, means stay here.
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

    // `to`/`search`/`hash` rather than `href`: a redirect carrying `href` is
    // used verbatim by `Router.resolveRedirect`, so it never reaches
    // `buildLocation` and never runs the locale rewrite - a Polish visitor would
    // land on the English page. `postAuthDestination` has already refused every
    // origin, scheme and login-loop spelling, and falls back to `/`.
    // oxlint-disable-next-line typescript/only-throw-error
    throw redirect(parseInternalDestination(postAuthDestination(returnTo)));
  };
};
