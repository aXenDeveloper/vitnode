import { MenuIcon } from "lucide-react";
import React from "react";
import { useTranslations } from "use-intl";

import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";

import type { HeaderNavItem, MobileNavBarItem } from "../header-nav";

import { bottomBarLinks, isHeaderNavAction } from "../header-nav";
import { NavActionTab } from "../nav-action";
import { useIsNavHrefActive } from "../use-is-nav-href-active";
import { MobileNavLinks } from "./mobile-nav-links";
import { MobileNavIcon, MobileNavLink } from "./mobile-nav-parts";

const BODY_CLEARANCE_CSS = `@media (width < 40rem){body:has([data-slot="mobile-nav"]){padding-bottom:calc(4rem + env(safe-area-inset-bottom, 0px))}}`;

const tabClassName =
  "flex h-16 w-full min-w-0 touch-manipulation flex-col items-center justify-center gap-1 px-1 text-muted-foreground transition-colors duration-150 ease-out select-none active:text-foreground aria-[current=page]:text-primary aria-expanded:text-primary data-[current=true]:text-primary";

const tabLabelClassName = "w-full truncate text-center text-xs font-medium";

/** The bar's built-in Menu tab, which opens the rest of the navigation. */
export const MobileNavMenuButton = ({
  isCurrent,
  onOpen,
  open,
}: {
  isCurrent: boolean;
  onOpen: () => void;
  open: boolean;
}) => {
  const t = useTranslations("core.global.mobile_nav");

  return (
    <button
      aria-expanded={open}
      aria-haspopup="dialog"
      className={tabClassName}
      data-current={isCurrent}
      onClick={onOpen}
      type="button"
    >
      <MenuIcon aria-hidden className="size-6" />
      <span className={tabLabelClassName}>{t("menu")}</span>
    </button>
  );
};

const MenuTab = ({
  isCurrent,
  menuNavigation,
  onOpenChange,
  open,
}: {
  isCurrent: boolean;
  menuNavigation: HeaderNavItem[];
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => {
  const t = useTranslations("core.global.mobile_nav");

  return (
    <>
      <MobileNavMenuButton
        isCurrent={isCurrent}
        onOpen={() => {
          onOpenChange(true);
        }}
        open={open}
      />

      <Drawer onOpenChange={onOpenChange} open={open}>
        <DrawerContent aria-describedby={undefined} className="max-h-[85dvh]">
          <DrawerTitle className="sr-only">{t("menu")}</DrawerTitle>
          <div className="overflow-y-auto overscroll-contain px-2 pt-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
            <MobileNavLinks
              navigation={menuNavigation}
              onNavigate={() => {
                onOpenChange(false);
              }}
            />
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
};

/**
 * The bar's tabs: the shortcuts (links, and actions that open a drawer), then
 * `menuTab` when there is one. What `MobileNavBar` renders inside its fixed
 * bar, and what the AdminCP preview renders in place.
 */
export const MobileNavTabs = ({
  items,
  menuTab,
}: {
  items: MobileNavBarItem[];
  menuTab?: React.ReactNode;
}) => {
  const isActive = useIsNavHrefActive();

  return (
    <ul className="mx-auto flex max-w-lg items-stretch">
      {items.map(item =>
        isHeaderNavAction(item) ? (
          <NavActionTab
            className={tabClassName}
            item={item}
            key={item.id}
            labelClassName={tabLabelClassName}
          />
        ) : (
          <li className="flex min-w-0 flex-1" key={item.id}>
            <MobileNavLink
              aria-current={isActive(item.href) ? "page" : undefined}
              className={tabClassName}
              data-nav-id={item.id}
              item={item}
            >
              <MobileNavIcon
                className="size-6"
                icon={item.icon}
                label={item.label}
              />
              <span className={tabLabelClassName}>{item.label}</span>
            </MobileNavLink>
          </li>
        ),
      )}
      {menuTab ? <li className="flex min-w-0 flex-1">{menuTab}</li> : null}
    </ul>
  );
};

/** Whether the visitor's page is a Menu link rather than a shortcut. */
const isMenuCurrent = (
  items: readonly MobileNavBarItem[],
  menuNavigation: readonly HeaderNavItem[],
  isActive: (href: string) => boolean,
): boolean =>
  menuNavigation.length > 0 &&
  !bottomBarLinks(items).some(item => isActive(item.href)) &&
  menuNavigation.some(
    item =>
      isActive(item.href) || item.items?.some(child => isActive(child.href)),
  );

export const MobileNavBar = ({
  items,
  menuNavigation,
}: {
  items: MobileNavBarItem[];
  menuNavigation: HeaderNavItem[];
}) => {
  const t = useTranslations("core.global.mobile_nav");
  const isActive = useIsNavHrefActive();
  const [isMenuOpen, setIsMenuOpen] = React.useState(false);

  if (items.length === 0) return null;

  return (
    <>
      <style href="vitnode-mobile-nav" precedence="default">
        {BODY_CLEARANCE_CSS}
      </style>
      <nav
        aria-label={t("label")}
        className="bg-card text-card-foreground fixed inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)] transition-[top,bottom,translate] transition-discrete delay-200 duration-0 group-data-active/indent:delay-0 motion-safe:group-data-active/indent:top-(--page-indent-bottom) motion-safe:group-data-active/indent:bottom-auto motion-safe:group-data-active/indent:-translate-y-full sm:hidden"
        data-slot="mobile-nav"
      >
        <MobileNavTabs
          items={items}
          menuTab={
            menuNavigation.length > 0 ? (
              <MenuTab
                isCurrent={isMenuCurrent(items, menuNavigation, isActive)}
                menuNavigation={menuNavigation}
                onOpenChange={setIsMenuOpen}
                open={isMenuOpen}
              />
            ) : null
          }
        />
      </nav>
    </>
  );
};
