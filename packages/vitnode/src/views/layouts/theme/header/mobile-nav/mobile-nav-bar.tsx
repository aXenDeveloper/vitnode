import { ListIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import type { HeaderNavItem, MobileNavBarItem } from "../header-nav";

import { bottomBarLinks, isHeaderNavAction } from "../header-nav";
import { NavActionTab } from "../nav-action";
import { useIsNavHrefActive } from "../use-is-nav-href-active";
import { MobileNavDrawer, prepareMobileNavDrawer } from "./mobile-nav-drawer";
import { MobileNavLensProvider, MobileNavTabLens } from "./mobile-nav-lens";
import { MobileNavIcon, MobileNavLink } from "./mobile-nav-parts";

// The floating bar is 4rem tall and sits 1rem (or the safe area) above the edge.
// Other bars fixed to the bottom add `--mobile-nav-offset` to clear it.
const BODY_CLEARANCE_CSS = `@media (width < 40rem){body:has([data-slot="mobile-nav"]){--mobile-nav-offset:4.5rem;padding-bottom:calc(4.5rem + max(env(safe-area-inset-bottom, 0px), 1rem))}}`;

// Frosted glass, the same as the default tooltip: the popover color at 70%,
// blurred, with a hairline and a soft shadow. Solid when blur is unsupported or
// transparency is reduced.
const GLASS_CSS = `.vn-mobile-nav-glass{background:color-mix(in oklab,var(--popover) 70%,transparent);-webkit-backdrop-filter:blur(16px) saturate(200%);backdrop-filter:blur(16px) saturate(200%);box-shadow:0 0 0 1px color-mix(in oklab,var(--foreground) 10%,transparent),0 10px 15px -3px rgb(0 0 0/.1),0 4px 6px -4px rgb(0 0 0/.1)}
.vn-mobile-nav-lens{background:color-mix(in oklab,var(--foreground) 9%,transparent)}
.dark .vn-mobile-nav-lens{background:color-mix(in oklab,var(--foreground) 12%,transparent)}
@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){.vn-mobile-nav-glass{background:var(--popover)}}
@media (prefers-reduced-transparency:reduce){.vn-mobile-nav-glass{background:var(--popover);-webkit-backdrop-filter:none;backdrop-filter:none}}`;

// The selected tab keeps the normal text color; the glass lens marks it and
// its icon takes the primary color.
const tabClassName =
  "relative isolate flex h-14 w-full min-w-0 touch-manipulation flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-foreground/75 group-data-[crowded=true]/mobile-nav:px-0 transition-colors duration-150 ease-out outline-none select-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-[current=page]:text-foreground aria-expanded:text-foreground data-[current=true]:text-foreground [&_svg]:transition-transform [&_svg]:duration-150 [&_svg]:ease-out motion-safe:active:[&_svg]:scale-90";

// Five tabs leave about 70px each on a common phone, so long labels need the
// smaller size to stay whole.
const tabLabelClassName =
  "w-full truncate text-center text-xs font-medium group-data-[crowded=true]/mobile-nav:text-[0.6875rem] group-data-[crowded=true]/mobile-nav:tracking-tight";

/** The bar's built-in Menu tab, which opens the rest of the navigation. */
export const MobileNavMenuButton = ({
  isCurrent,
  onOpen,
  onPrepare,
  open,
}: {
  isCurrent: boolean;
  onOpen: () => void;
  onPrepare?: () => void;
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
      onFocus={onPrepare}
      onPointerDown={onPrepare}
      type="button"
    >
      <MobileNavTabLens current={isCurrent} id="menu" open={open} />
      <ListIcon
        aria-hidden
        className={isCurrent ? "text-primary size-6" : "size-6"}
      />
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
  open: boolean | null;
}) => {
  const t = useTranslations("core.global.mobile_nav");

  return (
    <>
      <MobileNavMenuButton
        isCurrent={isCurrent}
        onOpen={() => {
          onOpenChange(true);
        }}
        onPrepare={prepareMobileNavDrawer}
        open={!!open}
      />

      {open !== null && (
        <MobileNavDrawer
          menuNavigation={menuNavigation}
          onOpenChange={onOpenChange}
          open={open}
          title={t("menu")}
        />
      )}
    </>
  );
};

/**
 * The bar's tabs in a floating glass bar: the shortcuts (links, and
 * actions that open a drawer), then `menuTab` when there is one. A glass lens
 * slides to the current page's tab, or to the tab whose drawer is open. What
 * `MobileNavBar` renders inside its fixed bar, and what the AdminCP preview
 * renders in place.
 */
export const MobileNavTabs = ({
  items,
  menuTab,
}: {
  items: MobileNavBarItem[];
  menuTab?: React.ReactNode;
}) => {
  const isActive = useIsNavHrefActive();
  const isCrowded = items.length + (menuTab ? 1 : 0) > 4;

  return (
    <MobileNavLensProvider>
      <style href="vitnode-mobile-nav-glass" precedence="default">
        {GLASS_CSS}
      </style>
      <ul
        className="group/mobile-nav vn-mobile-nav-glass pointer-events-auto mx-auto flex max-w-md items-stretch rounded-xl p-1"
        data-crowded={isCrowded}
        data-page-chrome="mobile-nav"
      >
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
                draggable={false}
                item={item}
              >
                <MobileNavTabLens current={isActive(item.href)} id={item.id} />
                <MobileNavIcon
                  className={
                    isActive(item.href) ? "text-primary size-6" : "size-6"
                  }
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
    </MobileNavLensProvider>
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
  const [isMenuOpen, setIsMenuOpen] = React.useState<boolean | null>(null);

  if (items.length === 0) return null;

  return (
    <>
      <style href="vitnode-mobile-nav" precedence="default">
        {BODY_CLEARANCE_CSS}
      </style>
      <nav
        aria-label={t("label")}
        className="text-foreground pointer-events-none fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(env(safe-area-inset-bottom),1rem)] transition-[top,bottom,translate] transition-discrete delay-200 duration-0 group-data-active/indent:delay-0 motion-safe:group-data-active/indent:top-(--page-indent-bottom) motion-safe:group-data-active/indent:bottom-auto motion-safe:group-data-active/indent:-translate-y-full sm:hidden"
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
