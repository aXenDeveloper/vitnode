import { ADMIN_RETURN_TO_PARAM } from "./state";

export interface AdminSignInSearch {
  returnTo?: string;
}

/**
 * The AdminCP sign-in page's query string. Its own module because
 * `src/routes.ts` imports it: the build reads that file in Node, and importing
 * a screen from it would put the screen in the initial bundle.
 */
export const normalizeAdminSignInSearch = (
  input: Record<string, unknown>,
): AdminSignInSearch => ({
  returnTo:
    typeof input[ADMIN_RETURN_TO_PARAM] === "string"
      ? input[ADMIN_RETURN_TO_PARAM]
      : undefined,
});
