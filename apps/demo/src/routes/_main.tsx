import { createFileRoute, Outlet, useLocation } from '@tanstack/react-router'
import { intlQueryOptions } from '@vitnode/core/tanstack/i18n'
import {
  loadMainShell,
  MainHeader,
  ThemeLayoutContent,
} from '@vitnode/core/tanstack/layout'
import { SignInPrefill } from '@vitnode/core/views/auth/sign-in/sign-in-prefill'

import { demoAccount, demoMessages } from '@/home/config'
import { DemoFooter } from '@/home/footer'

const MainLayout = () => {
  const home = useLocation({ select: (location) => location.pathname === '/' })

  return (
    <>
      <ThemeLayoutContent header={<MainHeader />}>
        <SignInPrefill value={demoAccount}>
          <Outlet />
        </SignInPrefill>
      </ThemeLayoutContent>
      {/* The home page shows the same links under its introduction. */}
      {!home && <DemoFooter />}
    </>
  )
}

export const Route = createFileRoute('/_main')({
  loader: async ({ context, location }) => {
    await Promise.all([
      loadMainShell(context, { location }),
      context.queryClient.query({
        ...intlQueryOptions({
          locale: context.locale,
          namespaces: demoMessages,
        }),
        staleTime: 'static',
      }),
    ])
  },
  component: MainLayout,
})
