import { createFileRoute, Outlet, useLocation } from '@tanstack/react-router'
import { intlQueryOptions } from '@vitnode/core/tanstack/i18n'
import {
  loadMainShell,
  MainHeader,
  ThemeLayoutContent,
} from '@vitnode/core/tanstack/layout'
import { lazy } from 'react'

import { demoAccount, demoMessages } from '@/home/config'

const DemoLogin = demoAccount
  ? lazy(async () => await import('@/home/login'))
  : undefined

const MainLayout = () => {
  const login = useLocation({
    select: (location) => location.pathname === '/login',
  })
  return (
    <ThemeLayoutContent header={<MainHeader />}>
      {DemoLogin && login ? (
        <DemoLogin>
          <Outlet />
        </DemoLogin>
      ) : (
        <Outlet />
      )}
    </ThemeLayoutContent>
  )
}

export const Route = createFileRoute('/_main')({
  loader: async ({ context, location }) => {
    const needsDemoMessages =
      location.pathname === '/' ||
      (demoAccount && location.pathname === '/login')
    await Promise.all([
      loadMainShell(context, { location }),
      needsDemoMessages &&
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
