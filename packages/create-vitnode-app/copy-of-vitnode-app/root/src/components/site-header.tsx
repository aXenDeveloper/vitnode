import {
  SiteActions,
  SiteLogo,
  SiteNav,
  SiteSearch,
  SiteUserBar,
} from "@vitnode/core/tanstack/layout";
import { HEADER_VIEW_TRANSITION_NAMES } from "@vitnode/core/tanstack/view-transitions";

/**
 * The public site's header. Each part is a ready component from VitNode -
 * move, restyle or remove them to change the layout. Docs and recipes (split
 * header, centered logo, sidebar): https://vitnode.com/docs/ui/site/layout
 *
 * - `SiteLogo`: the logo, linking home.
 * - `SiteNav`: the menus from AdminCP → System → Navigation.
 *   `orientation="vertical"` lists them for a sidebar.
 * - `SiteSearch`: the search; `variant="field"` or `"button"` fixes its look.
 * - `SiteActions`: plugin buttons such as notifications.
 * - `SiteUserBar`: the member's menu, or Sign in and Sign up for guests.
 */
export const SiteHeader = () => (
  <header className="sticky top-0 z-20 w-full sm:top-2 sm:mt-2 sm:px-4">
    <div
      className="bg-card/75 dark:bg-background/75 container mx-auto flex h-14 items-center gap-4 border-b px-4 py-2 backdrop-blur sm:rounded-xl sm:border sm:shadow-sm"
      style={{ viewTransitionName: HEADER_VIEW_TRANSITION_NAMES.bar }}
    >
      <SiteLogo />
      <SiteNav className="min-w-0 flex-1" />
      <div className="ms-auto flex shrink-0 items-center gap-2">
        <SiteSearch />
        <SiteActions />
        <SiteUserBar />
      </div>
    </div>
  </header>
);
