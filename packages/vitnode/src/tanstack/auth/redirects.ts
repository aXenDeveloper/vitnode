import type { LocaleRouting } from "@vitnode/api/lib/i18n/locale-routing";

import { sanitizeReturnTo } from "./return-to";

export const LOGIN_PATH = "/login";

/** The search parameter carrying where a blocked visitor was heading. */
export const RETURN_TO_PARAM = "returnTo";

/**
 * A base for `URL` to resolve an already-validated path against. Never
 * requested; only `pathname`, `search` and `hash` are read back off it.
 */
const RELATIVE_BASE = "https://vitnode.invalid";

/** A destination in the shape TanStack Router's `redirect`/`navigate` take. */
export interface InternalDestination {
  hash?: string;
  search?: Record<string, string>;
  to: string;
}

export const parseInternalDestination = (
  target: string,
): InternalDestination => {
  const url = new URL(target, RELATIVE_BASE);
  const search = Object.fromEntries(url.searchParams);
  const hash = url.hash.slice(1);

  return {
    ...(hash ? { hash } : {}),
    ...(Object.keys(search).length > 0 ? { search } : {}),
    to: url.pathname,
  };
};

const isLoginTarget = (target: string): boolean => {
  const { pathname } = new URL(target, RELATIVE_BASE);

  return pathname === LOGIN_PATH || pathname.startsWith(`${LOGIN_PATH}/`);
};

/**
 * Where a visitor who is already signed in should go instead of the login page.
 * Every input has an answer: `sanitizeReturnTo` rejects anything that names an
 * origin or a scheme and falls back to `/`, and the loop guard rejects the
 * login page itself. The result is an internal path; the router applies the
 * locale prefix.
 */
export const postAuthDestination = (returnTo: unknown): string => {
  const target = sanitizeReturnTo(returnTo);

  return isLoginTarget(target) ? sanitizeReturnTo(undefined) : target;
};

/**
 * The `returnTo` to attach when bouncing an anonymous visitor to the login
 * page, or `undefined` for the front page, which is the default. Built from the
 * internal location, so it carries no locale prefix.
 */
export const returnToFor = ({
  hash = "",
  pathname,
  searchStr = "",
}: {
  hash?: string;
  pathname: string;
  searchStr?: string;
}): string | undefined => {
  const suffix = `${searchStr}${hash && !hash.startsWith("#") ? `#${hash}` : hash}`;
  const target = sanitizeReturnTo(`${pathname}${suffix}`);

  if (target === sanitizeReturnTo(undefined) || isLoginTarget(target)) {
    return undefined;
  }

  return target;
};

/**
 * Programmatic navigation to a path that may have come from a visitor
 * (`?returnTo=`), bound to the app's languages: after a sign-in, from the login
 * and `/admin` guards, and from the AdminCP's command palette.
 *
 * `sanitizeReturnTo` decides whether the app may send a browser there and is
 * applied where the value is used; nothing here relaxes it. This only shapes
 * the target for the router.
 *
 * The route tree has no locale in it, and `/pl/login?returnTo=/pl/discover` is
 * a safe path, so the prefix is stripped with the app's own `localeRouting`
 * rule, the same one the router's `rewrite.input` applies. The router writes it
 * back when it builds the location. Paths without a locale (`/admin`, `/api`)
 * come back untouched.
 */
export const createAuthNavigation = ({
  localeRouting,
  readHost,
}: {
  localeRouting: Pick<LocaleRouting, "deLocalizeUrl">;
  readHost?: () => string | undefined;
}) => {
  /** An href without its locale prefix, the query and hash intact. */
  const internalHref = (href: string): string => {
    const { hash, pathname, search } = localeRouting.deLocalizeUrl(
      new URL(href, RELATIVE_BASE),
      { host: readHost?.() },
    );

    return `${pathname}${search}${hash}`;
  };

  /**
   * A validated internal path, split into the fields a router navigation takes.
   *
   * Not `href`: `Router.resolveRedirect` uses it verbatim and skips
   * `buildLocation`, so the locale rewrite would not run and a Polish visitor
   * would land on the English page.
   *
   * Pure, because `redirect()` on the server and `router.navigate()` in the
   * browser both take this shape.
   */
  const internalDestination = (href: string): InternalDestination =>
    parseInternalDestination(internalHref(href));

  return { internalDestination };
};
