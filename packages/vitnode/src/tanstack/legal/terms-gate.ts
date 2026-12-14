import type { QueryClient } from "@tanstack/react-query";

import { redirect } from "@tanstack/react-router";

import type { SessionApi } from "../auth/session-api";

import { returnToFor } from "../auth/redirects";
import { sessionQueryOptions } from "../auth/session-query";

/** The acceptance screen's path (internal, without a locale prefix). */
export const TERMS_ACCEPT_PATH = "/terms/accept";

/**
 * Pages a member with outstanding Terms can still open: the legal pages
 * themselves, and the personal-data and device controls whose API routes are
 * exempt from the requirement (export, deletion, revoking a device). Every
 * other page sends them to the acceptance screen.
 */
const OPEN_PATHS = [
  "/terms",
  "/privacy",
  "/settings/privacy",
  "/settings/devices",
];

/** Whether an internal (locale-free) pathname stays open while Terms are outstanding. */
export const isTermsGateOpenPath = (pathname: string): boolean =>
  OPEN_PATHS.some(path => pathname === path || pathname.startsWith(`${path}/`));

/** Whether the session's member must accept the effective Terms before going on. */
export const isTermsAcceptanceRequired = (
  session: SessionApi | undefined,
): boolean => session?.legal?.terms.status === "required";

/** `/terms/accept`, resuming at `returnTo` (an internal path) afterwards. */
export const termsAcceptHref = (returnTo?: string): string =>
  returnTo
    ? `${TERMS_ACCEPT_PATH}?returnTo=${encodeURIComponent(returnTo)}`
    : TERMS_ACCEPT_PATH;

const pathnameOf = (href: string): string => href.split(/[?#]/u, 1)[0] ?? href;

/**
 * Where a sign-in should land: `destination`, or the acceptance screen first
 * when the member signing in has outstanding Terms. The UI half of the
 * policy - the API refuses their other writes regardless.
 */
export const termsAwareDestination = async (
  queryClient: QueryClient,
  destination: string,
): Promise<string> => {
  const session = await queryClient
    .query(sessionQueryOptions())
    .catch(() => undefined);

  return isTermsAcceptanceRequired(session) &&
    !isTermsGateOpenPath(pathnameOf(destination))
    ? termsAcceptHref(destination)
    : destination;
};

/** A route location, as `beforeLoad` and loaders receive it. */
interface GateLocation {
  hash?: string;
  pathname: string;
  searchStr?: string;
}

/**
 * Where a member with outstanding Terms must go instead of `location`: the
 * acceptance screen (resuming at `location` afterwards), or `null` when the
 * page may render. Every page outside {@link isTermsGateOpenPath} waits
 * behind the screen - public ones too. Pure.
 */
export const termsGateTarget = (
  session: SessionApi | undefined,
  location: GateLocation,
): null | { returnTo?: string } =>
  isTermsAcceptanceRequired(session) && !isTermsGateOpenPath(location.pathname)
    ? { returnTo: returnToFor(location) }
    : null;

/**
 * For the main layout's loader: with the session already loaded, sends a
 * member with outstanding Terms to the acceptance screen.
 *
 * @throws A TanStack Router redirect to `/terms/accept`.
 */
export const redirectPendingTerms = (
  queryClient: QueryClient,
  location: GateLocation,
): void => {
  const target = termsGateTarget(
    queryClient.getQueryData(sessionQueryOptions().queryKey),
    location,
  );
  if (!target) return;

  // oxlint-disable-next-line typescript/only-throw-error
  throw redirect({ replace: true, search: target, to: TERMS_ACCEPT_PATH });
};
