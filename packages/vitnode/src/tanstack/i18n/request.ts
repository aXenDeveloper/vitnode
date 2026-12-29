import "@tanstack/react-start/server-only";
import type { LocaleRouting } from "@vitnode/api/lib/i18n/locale-routing";

import { normalizeHost } from "@vitnode/api/lib/i18n/locale-domains";

import { serializeLocaleCookie } from "@/lib/i18n/locale-cookie";
import { urlLocaleToRemember } from "@/lib/i18n/remembered-locale";

export interface LocaleRequestPlan {
  /** A finished response to send instead of rendering. */
  redirect?: Response;
  /** A `Set-Cookie` value to append to whatever the app renders. */
  setCookie?: string;
}

const API_PATH = "/api";

const isApiPath = (pathname: string): boolean =>
  pathname === API_PATH || pathname.startsWith(`${API_PATH}/`);

/**
 * Everything about a request's locale that has to be decided before rendering.
 *
 * - Remembers an explicit choice: `/pl/...` updates the cookie `/admin` reads.
 *   An unprefixed URL does not, or every such visit would undo the switcher.
 * - Canonicalises `/en/discover` to `/discover` with a permanent redirect,
 *   query string and hash intact, so one page has one URL.
 * - Redirects `/pl/admin` to `/admin`, which never carries a locale.
 *
 * `/pl/admin` is both a choice and a redirect, so the cookie has to be attached
 * to the redirect or the choice is lost. `/api/*` gets none of this, see
 * {@link isApiPath} and `shouldIgnoreLocalePath`. 308 rather than 301, because it
 * forbids replaying the request as a `GET`.
 *
 * `localeRouting` is an argument because Start runs the host's global request
 * middleware before anything else here has necessarily been evaluated.
 */
export const handleLocaleRequest = (
  request: Request,
  localeRouting: LocaleRouting,
  url = new URL(request.url),
): LocaleRequestPlan => {
  const { pathname } = url;

  if (localeRouting.shouldIgnoreLocalePath(pathname)) return {};

  const host = localeRouting.domains.length
    ? normalizeHost(url.host)
    : undefined;

  // Read before anything redirects. `/en/admin`, the default locale spelled
  // out, is a URL to canonicalise rather than a choice to record.
  const rememberedLocale = urlLocaleToRemember({
    cookieHeader: request.headers.get("cookie"),
    host,
    localeRouting,
    pathname,
  });
  // Only when it changes something: a `Set-Cookie` on every prefixed request
  // would make each response individually cacheable.
  const setCookie = rememberedLocale
    ? serializeLocaleCookie(rememberedLocale, {
        secure: url.protocol === "https:",
      })
    : undefined;

  const redirectTo = localeRouting.redirectUrlFor(url, { host });
  if (redirectTo === undefined) return setCookie ? { setCookie } : {};

  const location = locationHeaderFor(redirectTo, url, localeRouting);
  if (location === undefined) return setCookie ? { setCookie } : {};

  const headers = new Headers({ location: location.value });

  // The API learns nothing from a prefix: `/pl/api/foo` is a mistake to
  // correct, not a language to remember.
  if (setCookie && !location.crossOrigin && !isApiPath(redirectTo.pathname)) {
    headers.append("set-cookie", setCookie);
  }

  // `Response.redirect` has immutable headers, so it could not carry the
  // cookie.
  return { redirect: new Response(null, { headers, status: 308 }) };
};

const locationHeaderFor = (
  target: URL,
  requested: URL,
  localeRouting: LocaleRouting,
): undefined | { crossOrigin: boolean; value: string } => {
  // Leading slashes collapsed to exactly one: a `Location` of `//evil.com` is a
  // protocol-relative URL, so canonicalising `/en//evil.com` would redirect to
  // somebody else's host. Browsers treat a backslash as a separator here too.
  const pathname = target.pathname.replace(/^[/\\]+/, "/");
  const path = pathname + target.search + target.hash;

  if (target.origin === requested.origin) {
    return { crossOrigin: false, value: path };
  }

  if (!localeRouting.domains.some(domain => domain.origin === target.origin)) {
    return undefined;
  }

  return { crossOrigin: true, value: target.origin + path };
};
