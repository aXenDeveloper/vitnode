import { createFileRoute, Outlet } from '@tanstack/react-router'
import { MainBreadcrumb } from '@vitnode/core/tanstack/breadcrumb'
import { intlQueryOptions, RouteMessages } from '@vitnode/core/tanstack/i18n'
import {
  loadMainShell,
  MainHeader,
  ThemeLayoutContent,
} from '@vitnode/core/tanstack/layout'

import { withoutHmrTimestamp } from '@/lib/without-hmr-timestamp'
import { SiteFooter } from '@/site/marketing/footer'
import { FOOTER_NAMESPACES } from '@/site/marketing/footer-namespaces'
import marketingCss from '@/site/marketing/marketing.css?url'

const MainLayout = () => (
  <>
    <ThemeLayoutContent breadcrumb={<MainBreadcrumb />} header={<MainHeader />}>
      <Outlet />
    </ThemeLayoutContent>
    <RouteMessages namespaces={FOOTER_NAMESPACES}>
      <SiteFooter />
    </RouteMessages>
  </>
)

export const Route = createFileRoute('/_main')({
  loader: async ({ context, location }) => {
    await Promise.all([
      loadMainShell(context, { location }),
      context.queryClient.query({
        ...intlQueryOptions({
          locale: context.locale,
          namespaces: FOOTER_NAMESPACES,
        }),
        staleTime: 'static',
      }),
    ])
  },
  // Marketing-only keyframes and layouts stay out of the global stylesheet,
  // so admin and docs never download them.
  head: () => ({
    links: [{ href: withoutHmrTimestamp(marketingCss), rel: 'stylesheet' }],
  }),
  component: MainLayout,
})
