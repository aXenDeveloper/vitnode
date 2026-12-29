import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { HeaderSearchVariant } from "@/tanstack/search/header-search";

import { useLogo } from "@/components/logo-context";
import { LOGO_VIEW_TRANSITION_NAME } from "@/tanstack/view-transitions";
import { HEADER_HREF } from "@/views/layouts/theme/header/header-nav";
import { HeaderNavMenu } from "@/views/layouts/theme/header/header-nav-menu";
import { NavActionHeaderButton } from "@/views/layouts/theme/header/nav-action";
import { VerticalNav } from "@/views/layouts/theme/header/vertical-nav";
import { getVitNodeConfig } from "@/vitnode.config";

import { HeaderSearch } from "../search/header-search";
import { SearchFirstSourceContext, searchNavItem } from "../search/nav-item";
import { registeredHeaderActions } from "../site-navigation/items";
import { useMainShell } from "./main-shell";
import { MobileUserMenu } from "./mobile-user-menu";
import { UserHeader } from "./user-header";

/**
 * The site's logo, linking home. Carries the logo's view-transition name, so
 * it stays put while pages change; pass `viewTransition={false}` on a second
 * visible logo, since a name may appear once per page. Inside `MainShell`.
 */
export const SiteLogo = ({
  className,
  viewTransition = true,
}: {
  className?: string;
  viewTransition?: boolean;
}) => {
  const logo = useLogo();

  return (
    <Link
      className={cn("flex shrink-0 items-center", className)}
      style={
        viewTransition
          ? { viewTransitionName: LOGO_VIEW_TRANSITION_NAME }
          : undefined
      }
      to={HEADER_HREF.home}
    >
      {logo}
    </Link>
  );
};

/**
 * The site's menus: published in AdminCP → System → Navigation when there are
 * any, otherwise the configured `navigation`. `horizontal` is the header's
 * dropdown bar, hidden on phones and folding what does not fit into "More";
 * `vertical` is a list for a sidebar. On phones the bottom bar and the user
 * menu carry the menus. Inside `MainShell`.
 */
export const SiteNav = ({
  className,
  orientation = "horizontal",
}: {
  className?: string;
  orientation?: "horizontal" | "vertical";
}) => {
  const { navigation } = useMainShell();
  const t = useTranslations("core.global");

  if (orientation === "vertical") {
    return (
      <VerticalNav
        className={className}
        label={t("mobile_nav.navigation")}
        navigation={navigation}
      />
    );
  }

  return (
    <HeaderNavMenu
      className={className}
      moreLabel={t("more_navigation")}
      navigation={navigation}
    />
  );
};

/**
 * The search trigger; ⌘K, Ctrl+K and `/` open the same dialog from anywhere.
 * `auto` is an icon on phones and a field from `md` up, `field` always the
 * field (size it with `className`), `button` always the icon. Hidden on phones
 * while the bottom bar has a Search tab. Inside `MainShell`.
 */
export const SiteSearch = ({
  className,
  variant = "auto",
}: {
  /** Classes for the field, e.g. `w-full` or `w-72`. */
  className?: string;
  variant?: HeaderSearchVariant;
}) => {
  const { inBar } = useMainShell();
  const firstSourceId = React.use(SearchFirstSourceContext);

  return (
    <div
      className={cn(
        "contents",
        inBar.has(searchNavItem.action) && "max-sm:hidden",
      )}
    >
      <HeaderSearch
        className={className}
        firstSourceId={firstSourceId}
        variant={variant}
      />
    </div>
  );
};

/**
 * The plugins' header buttons (`navigation.headerActions` in `buildPlugin`,
 * core's first), such as notifications. Each is hidden on phones while it is a
 * tab of the bottom bar. Renders the buttons only - wrap them in your own
 * `flex gap-*` row. Inside `MainShell`.
 */
export const SiteActions = () => {
  const { inBar, translate } = useMainShell();
  const { plugins } = getVitNodeConfig();

  return registeredHeaderActions(plugins).map(({ item, key }) => (
    <NavActionHeaderButton
      className={inBar.has(item.action) ? "max-sm:hidden" : undefined}
      item={{
        action: item.action,
        icon: item.icon,
        id: item.id,
        label: translate(item.title) ?? item.title,
      }}
      key={key}
    />
  ));
};

/**
 * The signed-in member's menu, or Sign in and Sign up for a guest, with the
 * language switcher. On phones it becomes one button opening a drawer that
 * also lists the menus when the site has no bottom bar; `mobile={false}`
 * keeps the desktop bar on every screen. Inside `MainShell`.
 */
export const SiteUserBar = ({
  className,
  mobile = true,
}: {
  className?: string;
  mobile?: boolean;
}) => {
  const { bottomBar, navigation } = useMainShell();

  return (
    <>
      <div
        className={cn(
          "flex items-center gap-2",
          mobile && "max-sm:hidden",
          className,
        )}
      >
        <UserHeader />
      </div>
      {mobile ? (
        <div className="flex sm:hidden">
          <MobileUserMenu
            hasNavigation={bottomBar.length === 0}
            navigation={navigation}
          />
        </div>
      ) : null}
    </>
  );
};
