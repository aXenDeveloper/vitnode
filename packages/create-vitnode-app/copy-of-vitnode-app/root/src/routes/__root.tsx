// `DocumentScripts` below loads the client JavaScript.
// react-doctor-disable-next-line react-doctor/tanstack-start-missing-scripts
import type { QueryClient } from "@tanstack/react-query";

import { createRootRouteWithContext, Outlet, useRouter } from "@tanstack/react-router";
import { ThemeScript } from "@vitnode/core/components/theme-script";
import {
  intlQueryOptions,
  publicPathnameOf,
  resolveLocale,
  useLocale,
} from "@vitnode/core/tanstack/i18n";
import {
  DocumentHead,
  DocumentScripts,
  VitNodeRootProviders,
} from "@vitnode/core/tanstack/layout";
import {
  loadSiteSettings,
  siteDocumentHead,
  SiteThemeColorMeta,
} from "@vitnode/core/tanstack/site-settings";

import type { Locale } from "@/vitnode.config";

import { Logo } from "@/components/logo";
import { vitNodeConfig } from "@/vitnode.config";

import geistLatin from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";

import appCss from "../styles.css?url";

const { editor, i18n, theme } = vitNodeConfig;

export interface RootRouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RootRouterContext>()({
  beforeLoad: ({ location }) => ({
    locale: resolveLocale<Locale>(publicPathnameOf(location)),
  }),
  component: RootComponent,
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.query({
        ...intlQueryOptions({ locale: context.locale }),
        staleTime: "static",
      }),
      // AdminCP → System → General: name, icons, logo and theme color.
      loadSiteSettings(context),
    ]);
  },
  head: ({ match }) => {
    const site = siteDocumentHead(vitNodeConfig, match.context.locale);

    return {
      links: [
        { href: appCss, rel: "stylesheet" },
        {
          as: "font",
          crossOrigin: "anonymous",
          href: geistLatin,
          rel: "preload",
          type: "font/woff2",
        },
        ...site.links,
      ],
      meta: [
        { charSet: "utf-8" },
        { content: "width=device-width, initial-scale=1, viewport-fit=cover", name: "viewport" },
        ...site.meta,
      ],
    };
  },
  shellComponent: RootDocument,
});

function RootComponent() {
  return (
    <VitNodeRootProviders
      config={{ editor, locales: i18n.locales, logo: Logo, theme }}
    >
      <Outlet />
    </VitNodeRootProviders>
  );
}

function RootDocument({ children }: { children: React.ReactNode }) {
  const nonce = useRouter().options.ssr?.nonce;
  const locale = useLocale();

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <DocumentHead />
        <SiteThemeColorMeta />
        <ThemeScript {...theme} nonce={nonce ?? theme?.nonce} />
      </head>

      <body suppressHydrationWarning>
        {children}

        <DocumentScripts />
      </body>
    </html>
  );
}
