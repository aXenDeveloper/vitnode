import type { AnyRequestMiddleware } from "@tanstack/react-start";
import type { LocaleConfig } from "@vitnode/api/lib/i18n/types";

import {
  createCsrfMiddleware,
  createMiddleware,
  createStart,
} from "@tanstack/react-start";
import { localeRoutingFromConfig } from "@vitnode/api/lib/i18n/locale-routing";

import type { VitNodeConfig } from "@/vitnode.config";

import type { DocumentSecurityHeaders } from "./document-headers";

import { resolveDocumentSecurityHeaders } from "./document-headers";
import { createLocaleRequestMiddleware } from "./locale-middleware";
import { runSsoAssertion } from "./sso-assertion";
import { runSsoFormPost } from "./sso-form-post";

export interface VitNodeStartOptions<
  AppLocales extends LocaleConfig[] = LocaleConfig[],
> {
  /** The app's `vitNodeConfig`; its `i18n` drives locale redirects. */
  config: VitNodeConfig<AppLocales>;

  /** The app's own request middleware, run after VitNode's. */
  requestMiddleware?: readonly AnyRequestMiddleware[];
  /**
   * Runtime overrides by header name. Use config.documentSecurity for shared defaults.
   * `false` removes a default. Defaults include `x-frame-options: SAMEORIGIN`
   * and `referrer-policy: strict-origin-when-cross-origin`.
   */
  securityHeaders?: DocumentSecurityHeaders;
}

/**
 * The app's TanStack Start instance with VitNode's request middleware: CSRF
 * protection for server functions; a provider's `form_post` sign-in callback
 * (Apple) turned into the `GET` the callback page reads, and an OpenID 2.0
 * answer (Steam) into one parameter of it; locale redirects and the locale cookie;
 * `private, no-store` caching and security headers on HTML documents (the
 * page cache sets its own cache headers on pages it serves); then
 * `requestMiddleware`.
 *
 * @example
 * ```ts
 * // src/start.ts
 * import { createVitNodeStart } from "@vitnode/core/tanstack/start";
 *
 * import { vitNodeConfig } from "@/vitnode.config";
 *
 * export const startInstance = createVitNodeStart({ config: vitNodeConfig });
 * ```
 */
export const createVitNodeStart = <AppLocales extends LocaleConfig[]>({
  config,
  requestMiddleware = [],
  securityHeaders,
}: VitNodeStartOptions<AppLocales>) => {
  const localeRouting = localeRoutingFromConfig(config.i18n);
  const documentHeaders = resolveDocumentSecurityHeaders({
    ...config.documentSecurity?.headers,
    ...securityHeaders,
  });

  return createStart(() => ({
    requestMiddleware: [
      createCsrfMiddleware({ filter: ctx => ctx.handlerType === "serverFn" }),
      createMiddleware().server(runSsoFormPost),
      createMiddleware().server(runSsoAssertion),
      createLocaleRequestMiddleware(
        localeRouting,
        documentHeaders,
        config.documentSecurity?.strictCsp,
      ),
      ...requestMiddleware,
    ],
  }));
};
