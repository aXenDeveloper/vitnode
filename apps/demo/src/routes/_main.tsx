import { createFileRoute, Outlet } from '@tanstack/react-router'
import {
  loadMainShell,
  MainHeader,
  ThemeLayoutContent,
} from '@vitnode/core/tanstack/layout'

import '@/generated/blocks.gen'

const MainLayout = () => (
  <ThemeLayoutContent header={<MainHeader />}>
    <Outlet />
  </ThemeLayoutContent>
)

export const Route = createFileRoute('/_main')({
  loader: async ({ context, location }) =>
    await loadMainShell(context, { location }),
  component: MainLayout,
})
