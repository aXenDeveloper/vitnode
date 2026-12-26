import type { AnyRouter } from '@tanstack/react-router'

import { createRouter as createTanStackRouter } from '@tanstack/react-router'
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import { createVitNodeQueryClient } from '@vitnode/core/lib/query-client'
import { createLocaleRewrite } from '@vitnode/core/tanstack/i18n'
import { setupPhosphorIconSsr } from '@vitnode/core/tanstack/icons'
import {
  ErrorActions,
  getDocumentNonce,
  NotFound,
  RouteErrorPage,
} from '@vitnode/core/tanstack/layout'
import { RoutePendingSpinner } from '@vitnode/core/tanstack/pending'
import {
  configureContentRegistry,
  pluginRouteSpecs,
  withVitNodeRoutes,
} from '@vitnode/core/tanstack/plugin-routes'
import { configureSearchSources } from '@vitnode/core/tanstack/search'
import { navigationViewTransition } from '@vitnode/core/tanstack/view-transitions'
import { docsSearchSource as helpSearchSource } from '@vitnode/docs/public/search-source'

// Imported for its side effect: this module calls `configureIntl`, which is
// what registers the locale rules every route's redirects are rewritten by.
import './lib/i18n'
import { dehydrateDocsPage, hydrateDocsPage } from './docs/hydration'
import { docsSearchSource } from './docs/search-source'
import { pluginRouteSources } from './generated/plugin-routes.gen'
import { Route as adminShellRoute } from './routes/_admin'
import { Route as mainShellRoute } from './routes/_main'
import { routeTree as fileRouteTree } from './routeTree.gen'
import { vitNodeConfig } from './vitnode.config'

configureContentRegistry(
  async () =>
    (await import('@/generated/content-registry.gen')).contentRegistry,
)

configureSearchSources([docsSearchSource, helpSearchSource])

const routeTree = withVitNodeRoutes(
  fileRouteTree,
  pluginRouteSpecs(pluginRouteSources),
  {
    mountUnder: {
      admin: adminShellRoute,
      blank: fileRouteTree,
      main: mainShellRoute,
    },
  },
)

export function getRouter() {
  const queryClient = createVitNodeQueryClient()
  const holder: { current?: AnyRouter } = {}

  const router = createTanStackRouter({
    context: { queryClient },
    ssr: vitNodeConfig.documentSecurity?.strictCsp
      ? { nonce: getDocumentNonce() }
      : undefined,
    // The suspense fallback of a route without its own `pendingComponent`.
    defaultPendingComponent: RoutePendingSpinner,
    // Client navigations keep the current page on screen; `NavigationProgress`
    // (mounted by `VitNodeRootProviders`) is their loading feedback.
    defaultPendingMs: Infinity,
    defaultPreload: 'intent',
    defaultPreloadDelay: 250,
    defaultPreloadStaleTime: 0,
    defaultViewTransition: navigationViewTransition(
      vitNodeConfig.viewTransitions,
    ),
    defaultStaleReloadMode: 'blocking',
    scrollRestoration: true,
    dehydrate: () => dehydrateDocsPage(holder.current),
    hydrate: hydrateDocsPage,
    rewrite: createLocaleRewrite(() => holder.current),
    routeTree,
    defaultNotFoundComponent: () => <NotFound actions={<ErrorActions />} />,
    defaultErrorComponent: ({ error }) => (
      <RouteErrorPage actions={<ErrorActions />} error={error} />
    ),
  })

  holder.current = router

  setupPhosphorIconSsr({ router })
  setupRouterSsrQueryIntegration({ queryClient, router })

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
