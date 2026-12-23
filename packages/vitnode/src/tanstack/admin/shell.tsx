import { Outlet, useRouterState } from "@tanstack/react-router";
import React from "react";

import type { AdminUserSearch } from "@/views/admin/layouts/search/search-users";
import type { AdminNavBundle } from "@/views/admin/layouts/sidebar/nav/nav-model";

import { MAIN_CONTENT_ID, SkipToContent } from "@/components/skip-to-content";
import { Separator } from "@/components/ui/separator";
import {
  SidebarInset,
  SidebarProvider,
  useSidebar,
} from "@/components/ui/sidebar";
import { NavSidebarAdminContent } from "@/views/admin/layouts/sidebar/nav/nav-content";
import { AdminUpdateNavBadges } from "@/views/admin/layouts/sidebar/nav/update-nav-badges";
import { SidebarAdminContent } from "@/views/admin/layouts/sidebar/sidebar-content";
import { AdminSidebarToggle } from "@/views/admin/layouts/sidebar/sidebar-toggle";
import { AdminUpdateSecurityPill } from "@/views/admin/layouts/update-security-pill";

import { RouteMessages } from "../i18n/route-messages";
import { RouteGuardPending } from "../pending/guard-pending";
import { PageRegion } from "../view-transitions/region";
import { useAdminBreadcrumb } from "./breadcrumb";
import { adminShellNamespaces } from "./intl";
import { AdminNavProvider, useAdminNav } from "./nav";
import { AdminPermissionsProvider } from "./permissions";
import { AdminSearch } from "./search";
import { AdminSessionGuard } from "./session-guard";
import { readAdminSidebarOpen } from "./sidebar-state";
import { AdminTwoFactorGate } from "./two-factor/gate";
import { AdminUserBar } from "./user-bar";

export const AdminShellContent = ({
  nav,
  onNavigate,
  searchUsers,
}: {
  nav?: AdminNavBundle;
  onNavigate?: (href: string) => void;
  searchUsers?: AdminUserSearch;
}) => {
  // Memoised on the bundle rather than recomputed per render: this list is the
  // `RouteMessages` query's input, and a host holds its bundle at module scope,
  // so one array identity per bundle is one provider that never re-mounts.
  const namespaces = React.useMemo(
    () => adminShellNamespaces(nav?.namespaces),
    [nav],
  );

  return (
    <RouteMessages namespaces={namespaces}>
      <AdminPermissionsProvider>
        <AdminSessionGuard />
        <AdminTwoFactorGate />
        <AdminNavProvider
          dashboardWidgets={nav?.dashboardWidgets}
          declarations={nav?.declarations}
          namespaces={nav?.namespaces}
        >
          <AdminShellFrame onNavigate={onNavigate} searchUsers={searchUsers}>
            <RouteGuardPending>
              <Outlet />
            </RouteGuardPending>
          </AdminShellFrame>
        </AdminNavProvider>
      </AdminPermissionsProvider>
    </RouteMessages>
  );
};

const AdminShellFrame = ({
  children,
  onNavigate,
  searchUsers,
}: {
  children: React.ReactNode;
  onNavigate?: (href: string) => void;
  searchUsers?: AdminUserSearch;
}) => {
  const nav = useAdminNav();
  const breadcrumb = useAdminBreadcrumb();

  const pathname = useRouterState({ select: state => state.location.pathname });

  const [defaultSidebarOpen] = React.useState(readAdminSidebarOpen);

  return (
    <SidebarProvider data-admin-shell="" defaultOpen={defaultSidebarOpen}>
      <SkipToContent />
      <SidebarAdminContent userBar={<AdminUserBar />}>
        <AdminUpdateNavBadges>
          <NavSidebarAdminContent nav={nav} pathname={pathname} />
        </AdminUpdateNavBadges>
      </SidebarAdminContent>

      <SidebarInset className="min-w-0 transition-[margin] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] [--admin-aside-width:clamp(18rem,26vw,24rem)] motion-reduce:transition-none lg:has-data-[admin-aside=open]:me-[calc(var(--admin-aside-width)+1rem)]">
        <header
          className="bg-background flex h-16 shrink-0 items-center rounded-t-[inherit] border-b px-4"
          data-page-chrome="admin-header"
        >
          <TopbarSidebarToggle withSeparator={breadcrumb != null} />
          <div className="min-w-0 flex-1">{breadcrumb}</div>

          <div className="ml-auto flex shrink-0 items-center justify-center gap-2 px-2">
            <AdminUpdateSecurityPill />
            <AdminSearch onNavigate={onNavigate} searchUsers={searchUsers} />
          </div>
        </header>

        {/* Past the sidebar and the top bar: where "Skip to content" lands. */}
        <span className="outline-none" id={MAIN_CONTENT_ID} tabIndex={-1} />
        <PageRegion className="flex min-w-0 flex-1 flex-col">
          {children}
        </PageRegion>
      </SidebarInset>
    </SidebarProvider>
  );
};

const TopbarSidebarToggle = ({ withSeparator }: { withSeparator: boolean }) => {
  const { state } = useSidebar();

  return (
    <div
      className="group/topbar-toggle ease-fluid flex w-12 shrink-0 transition-[width] duration-300 motion-reduce:transition-none md:data-[state=expanded]:w-0"
      data-state={state}
    >
      <div className="ease-fluid flex shrink-0 items-center gap-2 transition-[opacity,visibility] delay-100 duration-150 motion-reduce:transition-none md:group-data-[state=expanded]/topbar-toggle:invisible md:group-data-[state=expanded]/topbar-toggle:opacity-0 md:group-data-[state=expanded]/topbar-toggle:delay-0 md:group-data-[state=expanded]/topbar-toggle:duration-100">
        <AdminSidebarToggle placement="topbar" />
        {withSeparator && (
          <Separator
            className="data-[orientation=vertical]:h-4"
            orientation="vertical"
          />
        )}
      </div>
    </div>
  );
};
