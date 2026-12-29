import { sanitizeReturnTo } from "../auth/return-to";
import { ADMIN_ENTRY_PATH, ADMIN_HOME_PATH } from "./state";

const isAdminTarget = (target: string): boolean =>
  target.startsWith(`${ADMIN_ENTRY_PATH}/`);

/**
 * `value` as an AdminCP path this app may navigate to, or the AdminCP's home.
 * Every input has an answer.
 *
 * Narrower than the public `postAuthDestination`: signing in at `/admin` mints
 * only the admin session, so a destination outside `/admin/*` may be locked for
 * the credentials just typed. It also closes a phishing seam: `?returnTo=` is
 * attacker-supplied, and the AdminCP's sign-in form must not become a credible
 * hop to a page of somebody else's choosing.
 *
 * `/admin` itself is rejected: it is the sign-in screen, so accepting it would
 * bounce a signed-in administrator through a form they already filled in.
 */
export const sanitizeAdminReturnTo = (
  value: unknown,
  { fallback = ADMIN_HOME_PATH }: { fallback?: string } = {},
): string => {
  const target = sanitizeReturnTo(value, { fallback });

  if (isAdminTarget(target)) return target;

  // The fallback is held to the same rule, so a caller cannot supply a default
  // that points outside the AdminCP.
  const fallbackTarget = sanitizeReturnTo(fallback, {
    fallback: ADMIN_HOME_PATH,
  });

  return isAdminTarget(fallbackTarget) ? fallbackTarget : ADMIN_HOME_PATH;
};

export const isSafeAdminReturnTo = (value: unknown): value is string =>
  typeof value === "string" &&
  sanitizeAdminReturnTo(value, { fallback: ADMIN_HOME_PATH }) === value;

export const adminReturnToFor = ({
  hash = "",
  pathname,
  searchStr = "",
}: {
  hash?: string;
  pathname: string;
  searchStr?: string;
}): string | undefined => {
  const suffix = `${searchStr}${hash && !hash.startsWith("#") ? `#${hash}` : hash}`;
  const target = sanitizeAdminReturnTo(`${pathname}${suffix}`);

  return target === ADMIN_HOME_PATH ? undefined : target;
};
