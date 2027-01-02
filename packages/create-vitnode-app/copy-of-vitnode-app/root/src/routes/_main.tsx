import { createFileRoute, Outlet } from "@tanstack/react-router";
import { MainBreadcrumb } from "@vitnode/core/tanstack/breadcrumb";
import {
  loadMainShell,
  MainShell,
  ThemeLayoutContent,
} from "@vitnode/core/tanstack/layout";

import { MainFooter } from "@/components/main-footer";
import { SiteHeader } from "@/components/site-header";

export const Route = createFileRoute("/_main")({
  loader: async ({ context, location }) =>
    await loadMainShell(context, { location }),
  component: MainLayout,
});

function MainLayout() {
  return (
    <MainShell>
      <div className="site flex min-h-svh flex-col [&>main]:flex-1">
        <ThemeLayoutContent
          breadcrumb={<MainBreadcrumb />}
          header={<SiteHeader />}
        >
          <Outlet />
        </ThemeLayoutContent>

        <MainFooter />
      </div>
    </MainShell>
  );
}
