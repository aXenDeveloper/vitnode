import { legalCurrentQueryOptions } from "@/views/legal/legal-query";

import type { AuthLoaderContext } from "./login-route";

import { loadAuthCard } from "./login-route";

export const REGISTER_NAMESPACES = [
  "core.global",
  "core.auth.sign_up",
  "core.auth.sso",
] as const;

/** The deployment configuration `/register` needs. Its title is in `head`. */
export const loadRegisterRoute = async (
  context: AuthLoaderContext,
): Promise<void> => {
  await Promise.all([
    loadAuthCard(context),
    // Warmed, never fatal: without them the form keeps the host's own links.
    context.queryClient
      .query(legalCurrentQueryOptions("terms", context.locale))
      .catch(() => undefined),
    context.queryClient
      .query(legalCurrentQueryOptions("privacy", context.locale))
      .catch(() => undefined),
  ]);
};
