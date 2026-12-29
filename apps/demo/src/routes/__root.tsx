// `DocumentScripts` renders `<Scripts />`.
// react-doctor-disable-next-line react-doctor/tanstack-start-missing-scripts
import type { QueryClient } from '@tanstack/react-query'

import geistLatinExt from '@fontsource-variable/geist/files/geist-latin-ext-wght-normal.woff2?url'
import geistLatin from '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url'
import {
  createRootRouteWithContext,
  Outlet,
  useLocation,
  useRouter,
} from '@tanstack/react-router'
import { ThemeScript } from '@vitnode/core/components/theme-script'
import {
  intlQueryOptions,
  publicPathnameOf,
  resolveLocale,
  useLocale,
} from '@vitnode/core/tanstack/i18n'
import {
  DocumentHead,
  DocumentScripts,
  VitNodeRootProviders,
} from '@vitnode/core/tanstack/layout'
import { documentSocialMeta } from '@vitnode/core/tanstack/metadata'
import {
  loadSiteSettings,
  siteDocumentHead,
  SiteThemeColorMeta,
} from '@vitnode/core/tanstack/site-settings'
import { SignInPrefill } from '@vitnode/core/views/auth/sign-in/sign-in-prefill'

import type { Locale } from '@/vitnode.config'

import { adminPrefill } from '@/home/admin-prefill'
import { demoAccount } from '@/home/config'
import { withoutHmrTimestamp } from '@/lib/without-hmr-timestamp'
import { vitNodeConfig } from '@/vitnode.config'

import appCss from '../styles.css?url'

const { editor, i18n, logo, theme } = vitNodeConfig

interface FontPreload {
  as: 'font'
  crossOrigin: 'anonymous'
  href: string
  rel: 'preload'
  type: 'font/woff2'
}

const preloadFont = (href: string): FontPreload => ({
  as: 'font',
  crossOrigin: 'anonymous',
  href,
  rel: 'preload',
  type: 'font/woff2',
})

/**
 * The Geist subsets a page needs at first paint. Polish letters (ą, ę, ł, ż…)
 * live in latin-ext; without a preload they swap in late and the text reflows.
 */
const fontPreloads = (locale: string): FontPreload[] =>
  locale === i18n.defaultLocale
    ? [preloadFont(geistLatin)]
    : [preloadFont(geistLatin), preloadFont(geistLatinExt)]

export interface RootRouterContext {
  queryClient: QueryClient
}

export const Route = createRootRouteWithContext<RootRouterContext>()({
  beforeLoad: ({ location }) => {
    const publicPathname = publicPathnameOf(location)

    return {
      locale: resolveLocale<Locale>(publicPathname),
      publicPathname,
    }
  },
  component: RootComponent,
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.query({
        ...intlQueryOptions({ locale: context.locale }),
        staleTime: 'static',
      }),
      // One public snapshot of AdminCP → System → General per render, shared
      // by the title, icons, logo, theme color and hydration.
      loadSiteSettings(context),
    ])
  },
  head: ({ match }) => {
    const site = siteDocumentHead(vitNodeConfig, match.context.locale)

    return {
      links: [
        { href: withoutHmrTimestamp(appCss), rel: 'stylesheet' },
        ...fontPreloads(match.context.locale),
        ...site.links,
      ],
      meta: [
        { charSet: 'utf-8' },
        {
          content: 'width=device-width, initial-scale=1, viewport-fit=cover',
          name: 'viewport',
        },
        ...site.meta,
        ...documentSocialMeta({
          locale: match.context.locale,
          pathname: match.context.publicPathname,
        }),
      ],
    }
  },
  shellComponent: RootDocument,
})

function RootComponent() {
  // Admin sign-in uses the blank layout, outside the public member provider.
  const prefill = useLocation({
    select: ({ pathname }) =>
      adminPrefill(pathname, import.meta.env.DEV, demoAccount),
  })

  return (
    <VitNodeRootProviders
      config={{ editor, locales: i18n.locales, logo, theme }}
    >
      <SignInPrefill value={prefill}>
        <Outlet />
      </SignInPrefill>
    </VitNodeRootProviders>
  )
}

function RootDocument({ children }: { children: React.ReactNode }) {
  const nonce = useRouter().options.ssr?.nonce
  const locale = useLocale()

  return (
    <html dir="ltr" lang={locale} suppressHydrationWarning>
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
  )
}
