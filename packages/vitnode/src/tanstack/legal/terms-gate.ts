import type { QueryClient } from "@tanstack/react-query";

import { redirect } from "@tanstack/react-router";

import type { SessionApi } from "../auth/session-api";

import { returnToFor } from "../auth/redirects";
import { sessionQueryOptions } from "../auth/session-query";
import { TWO_FACTOR_SETUP_PATH } from "../two-factor/route";

/** The acceptance screen's path (internal, without a locale prefix). */
export const TERMS_ACCEPT_PATH = "/terms/accept";

/**
 * Pages a member with outstanding Terms, or without the two-factor sign-in
 * their role requires, can still open: the legal pages themselves, and the
 * personal-data and device controls whose API routes are exempt from both
 * requirements (export, deletion, revoking a device). Every other page sends
 * them to the screen that resolves it.
 */
const OPEN_PATHS = [
  "/terms",
  "/privacy",
  "/settings/privacy",
  "/settings/devices",
];

/** Whether an internal (locale-free) pathname stays open while Terms or a required two-factor setup are outstanding. */
export const isTermsGateOpenPath = (pathname: string): boolean =>
  OPEN_PATHS.some(path => pathname === path || pathname.startsWith(`${path}/`));

/** Whether the session's member must accept the effective Terms before going on. */
export const isTermsAcceptanceRequired = (
  session: SessionApi | undefined,
): boolean => session?.legal?.terms.status === "required";

/** Whether the session's member must set up two-factor sign-in before going on. */
export const isTwoFactorSetupRequired = (
  session: SessionApi | undefined,
): boolean => session?.mfaEnrollmentRequired === true;

/**
 * The screen a member must get through before `pathname`, or `null` when the
 * page may render. Terms come first, then two-factor setup. Pure.
 */
const gatePathFor = (
  session: SessionApi | undefined,
  pathname: string,
): null | string => {
  if (isTermsGateOpenPath(pathname)) return null;
  if (isTermsAcceptanceRequired(session)) return TERMS_ACCEPT_PATH;

  return isTwoFactorSetupRequired(session) && pathname !== TWO_FACTOR_SETUP_PATH
    ? TWO_FACTOR_SETUP_PATH
    : null;
};

const gateHref = (path: string, returnTo?: string): string =>
  returnTo ? `${path}?returnTo=${encodeURIComponent(returnTo)}` : path;

/** `/terms/accept`, resuming at `returnTo` (an internal path) afterwards. */
export const termsAcceptHref = (returnTo?: string): string =>
  gateHref(TERMS_ACCEPT_PATH, returnTo);

const pathnameOf = (href: string): string => href.split(/[?#]/u, 1)[0] ?? href;

/**
 * Where a sign-in should land: `destination`, or first the acceptance screen
 * when the member signing in has outstanding Terms, or the two-factor setup
 * screen when their role requires it. The UI half of both policies - the API
 * refuses their other writes regardless.
 */
export const termsAwareDestination = async (
  queryClient: QueryClient,
  destination: string,
): Promise<string> => {
  const session = await queryClient
    .query(sessionQueryOptions())
    .catch(() => undefined);

  const gate = gatePathFor(session, pathnameOf(destination));

  return gate ? gateHref(gate, destination) : destination;
};

/** A route location, as `beforeLoad` and loaders receive it. */
interface GateLocation {
  hash?: string;
  pathname: string;
  searchStr?: string;
}

/**
 * Where a member must go instead of `location`: the Terms acceptance screen,
 * then the two-factor setup screen (resuming at `location` afterwards), or
 * `null` when the page may render. Every page outside
 * {@link isTermsGateOpenPath} waits behind them - public ones too. Pure.
 */
export const termsGateTarget = (
  session: SessionApi | undefined,
  location: GateLocation,
): null | { search: { returnTo?: string }; to: string } => {
  const to = gatePathFor(session, location.pathname);

  return to ? { search: { returnTo: returnToFor(location) }, to } : null;
};

/**
 * For the main layout's loader: with the session already loaded, sends a
 * member with outstanding Terms to the acceptance screen, and one who must
 * still set up two-factor sign-in to its screen.
 *
 * @throws A TanStack Router redirect to `/terms/accept` or `/two-factor/setup`.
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
  throw redirect({ ...target, replace: true });
};
