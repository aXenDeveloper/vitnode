import type {
  AppMessagesMap,
  LocaleConfig,
  LocaleMessagesMap,
  VitNodeI18nConfig,
} from "@vitnode/api/lib/i18n/types";
import type { VitNodeMetadata } from "@vitnode/api/lib/metadata";
import type { PageCacheConfig } from "@vitnode/api/page-cache/config";

import type { VitNodeEditorConfig } from "./components/editor-provider";
import type { VitNodeLogo } from "./components/logo-context";
import type { ThemeProviderProps } from "./components/theme-provider";
import type { CookieConsentBrowserIntegration } from "./lib/cookie-consent/types";
import type { NavigationConfig } from "./lib/navigation";
import type { BuildPluginReturn } from "./lib/plugin";
import type { RedirectRule } from "./tanstack/redirects/types";
import type { VitNodeSeoConfig } from "./tanstack/seo/types";
import type { VitNodeWebAppConfig } from "./tanstack/site-settings/web-app";
import type { DocumentSecurity } from "./tanstack/start/document-headers";

import { assertNavigationConfig } from "./lib/navigation";

export type {
  LocaleConfig,
  RedirectRule,
  VitNodeSeoConfig,
  VitNodeWebAppConfig,
};

/**
 * An app's frontend configuration, written in `src/vitnode.config.ts` with
 * {@link buildConfig}. It reaches the browser, so it must not hold secrets;
 * server-only settings go in {@link VitNodeServerConfig} and, for the API,
 * `VitNodeApiConfig` from `@vitnode/api/vitnode.config`.
 */
export interface VitNodeConfig<
  AppLocales extends LocaleConfig[] = LocaleConfig[],
> {
  /** Document headers and optional strict script CSP. Also pass to vitnode() for prerendering. */
  documentSecurity?: DocumentSecurity;
  /** Editor settings shared by every `Editor` in the app. */
  editor?: VitNodeEditorConfig;
  /** Languages and locale routing. */
  i18n: VitNodeI18nConfig<AppLocales>;
  /** The site logo component. Defaults to the VitNode logo. */
  logo?: VitNodeLogo;
  /** The site title, used in page titles as `{page} - {shortTitle ?? title}`. */
  metadata: VitNodeMetadata;
  /**
   * The header menu and the mobile bottom bar. Titles are message keys, and
   * `buildConfig` checks them along with the links.
   */
  navigation?: NavigationConfig;
  /**
   * The server-rendered HTML cache: where it is stored, and per-route
   * overrides of the policies plugins declare. See `PageCacheConfig`.
   */
  pageCache?: PageCacheConfig;
  /**
   * The installed plugins' frontend halves, each a plugin's `buildPlugin()`
   * result. The VitNode Vite plugin reads this list to generate the app's plugin
   * routes, API registry, AdminCP registries and message loaders.
   */
  plugins: BuildPluginReturn[];
  /**
   * Cookie preferences: the browser halves of the integrations registered in
   * the API config's `privacy.integrations`, each from
   * `defineCookieConsentBrowserIntegration`. Their code is loaded with
   * `import()` only after a visitor allows their purposes and an
   * administrator enabled them in AdminCP → System → Cookies & privacy.
   * Plugins add theirs with `buildPlugin({ privacyIntegrations })`.
   */
  privacy?: {
    integrations?: CookieConsentBrowserIntegration[];
  };
  /** Theme provider options, e.g. `defaultTheme: "system"`. */
  theme?: Omit<
    ThemeProviderProps,
    "attribute" | "children" | "disableTransitionOnChange" | "enableSystem"
  >;
  /**
   * `false` turns off page view transitions (the page fade and the header
   * morph). The app's router reads it through `navigationViewTransition()`
   * from `@vitnode/core/tanstack/view-transitions`. Defaults to on.
   */
  viewTransitions?: boolean;
  /**
   * The installable web app and the document's icons and chrome colors: the
   * defaults of the runtime `/site.webmanifest` and of the favicon and
   * `theme-color` tags. AdminCP → System → General can override the name,
   * colors, favicon and app icon at runtime; `id`, `startUrl`, `scope` and
   * `display` stay here. See {@link VitNodeWebAppConfig}.
   */
  webApp?: VitNodeWebAppConfig;
}

/**
 * The frontend settings only the server reads, written with
 * {@link buildServerConfig} in a module the browser bundle never imports.
 */
export interface VitNodeServerConfig<
  AppLocales extends LocaleConfig[] = LocaleConfig[],
> {
  /** The shared config this app also serves to the browser. */
  config: VitNodeConfig<AppLocales>;

  /**
   * The app's own translations, merged over the packages' strings: keyed by
   * locale, then by namespace - a package id to override that package, or the
   * app's own namespace.
   */
  messages?: AppMessagesMap;

  /** Each package's message loaders - the generated `src/generated/package-messages.gen.ts`. */
  packageMessages?: Record<string, LocaleMessagesMap | undefined>;

  /** Legacy paths resolved by withRedirects before page rendering. Defaults to none. */
  redirects?: readonly RedirectRule[];

  /**
   * Search indexing, `/robots.txt`, the sitemap and AI crawler rules, served
   * by `withSeo` from `@vitnode/core/tanstack/seo/server`. Defaults to
   * `{ indexing: true }`: the site is indexable, the sitemap is on while
   * indexing is on, and each omitted crawler follows `User-agent: *`. Set
   * `indexing: false` on preview deployments. Read when the server starts, so
   * a change takes effect with the next deployment. See
   * {@link VitNodeSeoConfig}.
   *
   * @example
   * ```ts
   * seo: {
   *   indexing: true,
   *   sitemap: { paths: ["/", "/about"] },
   *   crawlers: { openai: { search: true, training: false } },
   * }
   * ```
   */
  seo?: VitNodeSeoConfig;
}

const DEFAULT_TIME_ZONE = "UTC";

let registeredVitNodeConfig: undefined | VitNodeConfig;

/**
 * Declares the app's frontend configuration and registers it for core's own
 * screens ({@link getVitNodeConfig}). Fills `i18n.localePrefix` with
 * `"as-needed"` and `i18n.timeZone` with `"UTC"` when unset.
 *
 * Universal: the browser loads it too.
 *
 * @throws `NavigationConfigError` when `navigation` has an invalid link or
 * message key, more than three bottom-bar links, or too many message
 * namespaces.
 *
 * @example
 * ```ts
 * // src/vitnode.config.ts
 * import { blogPlugin } from "@vitnode/blog/config";
 * import { buildConfig } from "@vitnode/core/vitnode.config";
 *
 * export const vitNodeConfig = buildConfig({
 *   i18n: {
 *     defaultLocale: "en",
 *     locales: [{ code: "en", name: "English" }],
 *   },
 *   metadata: { title: "My community" },
 *   plugins: [blogPlugin()],
 * });
 * ```
 */
export function buildConfig<const AppLocales extends LocaleConfig[]>(
  args: VitNodeConfig<AppLocales>,
): VitNodeConfig<AppLocales> {
  assertNavigationConfig(args.navigation);

  const config = {
    ...args,
    i18n: {
      ...args.i18n,
      localePrefix: args.i18n.localePrefix ?? "as-needed",
      timeZone: args.i18n.timeZone ?? DEFAULT_TIME_ZONE,
    },
  };

  // Register the app config so framework-owned modules - core's own route
  // screens and breadcrumbs among them - can read it without prop-drilling.
  registeredVitNodeConfig = config;

  return config;
}

/**
 * Declares the server-only part of the frontend configuration: app message
 * overrides, the generated package message loaders, redirects and the site's
 * `seo` policy. Import it only from server code.
 */
export function buildServerConfig<const AppLocales extends LocaleConfig[]>(
  args: VitNodeServerConfig<AppLocales>,
): VitNodeServerConfig<AppLocales> {
  return args;
}

/**
 * The config {@link buildConfig} registered, for framework code that cannot
 * receive it as a prop.
 *
 * @throws When `buildConfig` has not run yet in this runtime.
 */
export const getVitNodeConfig = (): VitNodeConfig => {
  if (!registeredVitNodeConfig) {
    throw new Error(
      "VitNode config not initialized - ensure `buildConfig` runs in your vitnode.config.ts.",
    );
  }

  return registeredVitNodeConfig;
};
