import { createFileRoute } from '@tanstack/react-router'
import { adminBreadcrumb } from '@vitnode/core/tanstack/admin'
import {
  AdminDashboardRouteContent,
  loadAdminDashboardRoute,
} from '@vitnode/core/tanstack/admin/dashboard'
import { pageHead } from '@vitnode/core/tanstack/metadata'
import { CardsPendingSkeleton } from '@vitnode/core/tanstack/pending'

export const Route = createFileRoute('/_admin/admin/core/')({
  loader: async ({ context }) => await loadAdminDashboardRoute(context),
  head: ({ loaderData, match }) =>
    pageHead({ locale: match.context.locale, title: loaderData?.title }),
  component: AdminDashboardRoute,
  pendingComponent: CardsPendingSkeleton,

  staticData: {
    breadcrumb: adminBreadcrumb({ pageCrumb: true, segments: ['core'] }),
  },
})

function AdminDashboardRoute() {
  return <AdminDashboardRouteContent {...Route.useLoaderData()} />
}
