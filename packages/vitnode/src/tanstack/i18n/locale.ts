import type { AnyRouter, LocationRewrite } from "@tanstack/react-router";

import { useRouterState } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest, getRequestHeader } from "@tanstack/react-start/server";

import { readLocaleCookie } from "@/lib/i18n/locale-cookie";

import { browserHostOf, requestHostOf } from "./host";
import { getIntlRuntime } from "./runtime";

const RELATIVE_BASE = "https://vitnode.invalid";

export type LocaleHostReader = () => string | undefined;

export interface LocaleHostOptions {
  readHost?: LocaleHostReader;
}

const readCookieLocale = createIsomorphicFn()
  .server(() => {
    try {
      return readLocaleCookie(getRequestHeader("cookie"));
    } catch {
      // `getRequestHeader` throws outside a request scope (a prerender pass, a
      // test). No request means no stored preference.
      return undefined;
    }
  })
  // The locale cookie is not `HttpOnly`, because the switcher writes it in the
  // browser. `globalThis.document?.` because this branch is bundled into the
  // server too.
  .client(() => readLocaleCookie(globalThis.document?.cookie));

export const readRequestHost: LocaleHostReader = createIsomorphicFn()
  .server(() => {
    try {
      return requestHostOf(getRequest());
    } catch {
      return undefined;
    }
  })
  .client(() => browserHostOf(globalThis.location));

// A page can render hundreds of links. Read the host only for domain routing,
// once for both the current locale and the link destination.
const routingFor = (readHost: LocaleHostReader) => {
  const { localeRouting } = getIntlRuntime();
  return {
    localeRouting,
    host: localeRouting.domains.length ? readHost() : undefined,
  };
};

const localeFor = (
  pathname: string,
  { localeRouting, host }: ReturnType<typeof routingFor>,
) =>
  localeRouting.resolveLocale(pathname, {
    // Only ignored paths such as /admin need the cookie.
    get cookieLocale() {
      return readCookieLocale();
    },
    host,
  });

/**
 * The locale a request renders in. On a public path: the locale prefix, else
 * the host's domain default, else the default locale. Only on paths without a
 * locale (`/admin`, `/api`) do the locale cookie and `Accept-Language` decide.
 * Universal: reads the request on the server and `document`/`location` in the
 * browser.
 *
 * @throws When `configureIntl` has not run yet.
 */
export const resolveLocale = <TLocale extends string = string>(
  publicPathname: string,
  { readHost = readRequestHost }: LocaleHostOptions = {},
): TLocale => localeFor(publicPathname, routingFor(readHost)) as TLocale;

/** The pathname of a public href - prefix included, search and hash dropped. */
export const publicPathnameOf = ({
  publicHref,
}: {
  publicHref: string;
}): string => new URL(publicHref, RELATIVE_BASE).pathname;

/**
 * An internal href in `locale`'s public form - with its prefix, or as an
 * absolute URL when the locale lives on another domain.
 */
export const localizeHref = (
  href: string,
  locale: string,
  { readHost = readRequestHost }: LocaleHostOptions = {},
): string => {
  const { localeRouting, host } = routingFor(readHost);
  const url = localeRouting.localizeUrl(new URL(href, RELATIVE_BASE), locale, {
    host,
  });

  return url.origin === RELATIVE_BASE
    ? `${url.pathname}${url.search}${url.hash}`
    : url.href;
};

/**
 * The router's half of locale routing: one route tree, two public URL shapes.
 *
 *     browser  /pl/discover  --input-->  /discover      route tree
 *     <Link to="/discover">  --output->  /pl/discover   rendered href
 *
 * `input` strips only a prefix the app actually writes, so `/xx/discover` still
 * 404s.
 *
 * `output` reads the locale from the router's own current location, which is
 * the same on the server and in the browser, so an `href` hydrates as it was
 * rendered.
 */
export const createLocaleRewrite = (
  getRouter: () => AnyRouter | undefined,
  { readHost = readRequestHost }: LocaleHostOptions = {},
): LocationRewrite => ({
  input: ({ url }) => {
    const { localeRouting, host } = routingFor(readHost);

    return localeRouting.deLocalizeUrl(url, { host });
  },
  output: ({ url }) => {
    const location = getRouter()?.latestLocation;
    // Before the router has parsed a location, no link has been built either.
    if (!location) return url;

    const routing = routingFor(readHost);
    const locale = localeFor(publicPathnameOf(location), routing);

    return routing.localeRouting.localizeUrl(url, locale, {
      host: routing.host,
    });
  },
});

/**
 * The language the page is currently in, as reactive state: subscribed to the
 * router's location, so a language switch re-renders everything downstream.
 */
export const useLocale = <TLocale extends string = string>(): TLocale =>
  // `useRouterState`'s own generic cannot be proven equal to `TLocale`; the
  // selector above guarantees it.
  useRouterState({
    select: state => resolveLocale<TLocale>(publicPathnameOf(state.location)),
  }) as TLocale;
