import { ThemeLayoutContent as ThemeLayoutFrame } from "@/views/layouts/theme/layout-content";

import { AnnouncementSlot } from "../announcements/slot";
import {
  SiteOfflineScreen,
  SiteOfflineStaffBanner,
  useSiteOfflineView,
} from "../site-status/gate";
import { usePageRegion } from "../view-transitions/region";
import { MainShellChrome, useOptionalMainShell } from "./main-shell";

/**
 * The public site's page frame: `listeners`, then `header`, then the page's
 * announcement (see `loadAnnouncements`), then `breadcrumb`, then the page
 * inside `<main>`. While the site is offline, visitors who may
 * not use it get the offline page instead (see `SiteOfflineGate`); pair it
 * with `loadMainShell` in the route's loader. Inside a `MainShell` it also
 * renders `MainShellChrome` after the header: the phone bottom bar and the
 * suspension and Terms gates.
 *
 * @example
 * ```tsx
 * import { Outlet } from "@tanstack/react-router";
 * import { MainBreadcrumb } from "@vitnode/core/tanstack/breadcrumb";
 * import { MainHeader, ThemeLayoutContent } from "@vitnode/core/tanstack/layout";
 *
 * const MainLayout = () => (
 *   <ThemeLayoutContent breadcrumb={<MainBreadcrumb />} header={<MainHeader />}>
 *     <Outlet />
 *   </ThemeLayoutContent>
 * );
 * ```
 */
export const ThemeLayoutContent = ({
  breadcrumb,
  header,
  ...props
}: React.ComponentProps<typeof ThemeLayoutFrame>) => {
  const view = useSiteOfflineView();
  const shell = useOptionalMainShell();
  const region = usePageRegion();
  if (view === "closed") return <SiteOfflineScreen />;

  return (
    <ThemeLayoutFrame
      breadcrumb={
        <>
          {view === "staff" ? <SiteOfflineStaffBanner /> : null}
          <AnnouncementSlot />
          {breadcrumb}
        </>
      }
      header={
        shell ? (
          <>
            {header}
            <MainShellChrome />
          </>
        ) : (
          header
        )
      }
      region={region}
      {...props}
    />
  );
};
