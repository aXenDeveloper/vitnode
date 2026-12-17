import { MenuIcon } from "lucide-react";
import React from "react";
import { useTranslations } from "use-intl";

import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";

import type { HeaderNavItem, MobileNavBarItem } from "../header-nav";

import { bottomBarLinks, isHeaderNavAction } from "../header-nav";
import { NavActionTab } from "../nav-action";
import { useIsNavHrefActive } from "../use-is-nav-href-active";
import { MobileNavLensProvider, MobileNavTabLens } from "./mobile-nav-lens";
import { MobileNavLinks } from "./mobile-nav-links";
import { MobileNavIcon, MobileNavLink } from "./mobile-nav-parts";

// The floating bar is 4rem tall and sits 1rem (or the safe area) above the edge.
// On touch, the bar steps aside while a text field has focus, as native tab
// bars do under the keyboard: otherwise it rides on top of the keyboard (or
// floats mid-screen on iOS) and covers the field being typed in. The body keeps
// its clearance, so nothing on the page moves.
const TEXT_FIELD_FOCUSED = `:is(input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=submit],[type=reset],[type=file],[type=color],[type=image]),textarea,[contenteditable]:not([contenteditable=false])):focus`;
const BODY_CLEARANCE_CSS = `@media (width < 40rem){body:has([data-slot="mobile-nav"]){padding-bottom:calc(4.5rem + max(env(safe-area-inset-bottom, 0px), 1rem))}}
@media (width < 40rem) and (pointer:coarse){[data-slot="mobile-nav"]>ul{transition:translate 300ms var(--ease-fluid,cubic-bezier(.22,1,.36,1)),opacity 200ms ease-out,visibility 0s}
body:has(${TEXT_FIELD_FOCUSED}) [data-slot="mobile-nav"]>ul{translate:0 calc(100% + 1.5rem);opacity:0;visibility:hidden;transition:translate 300ms var(--ease-fluid,cubic-bezier(.22,1,.36,1)),opacity 200ms ease-out,visibility 0s 300ms}}
@media (width < 40rem) and (pointer:coarse) and (prefers-reduced-motion:reduce){body:has(${TEXT_FIELD_FOCUSED}) [data-slot="mobile-nav"]>ul{translate:none}}`;

// Frosted glass, the same as the default tooltip: the popover color at 70%,
// blurred, with a hairline and a soft shadow. Solid when blur is unsupported or
// transparency is reduced.
const GLASS_CSS = `.vn-mobile-nav-glass{background:color-mix(in oklab,var(--popover) 70%,transparent);-webkit-backdrop-filter:blur(16px) saturate(200%);backdrop-filter:blur(16px) saturate(200%);box-shadow:0 0 0 1px color-mix(in oklab,var(--foreground) 10%,transparent),0 10px 15px -3px rgb(0 0 0/.1),0 4px 6px -4px rgb(0 0 0/.1)}
.vn-mobile-nav-lens{background:color-mix(in oklab,var(--foreground) 9%,transparent)}
.dark .vn-mobile-nav-lens{background:color-mix(in oklab,var(--foreground) 12%,transparent)}
@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){.vn-mobile-nav-glass{background:var(--popover)}}
@media (prefers-reduced-transparency:reduce){.vn-mobile-nav-glass{background:var(--popover);-webkit-backdrop-filter:none;backdrop-filter:none}}`;

// The selected tab keeps the normal text color; the glass lens marks it.
const tabClassName =
  "relative isolate flex h-14 w-full min-w-0 touch-manipulation flex-col items-center justify-center gap-0.5 rounded-lg text-foreground/75 transition-colors duration-150 ease-out outline-none select-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-[current=page]:text-foreground aria-expanded:text-foreground data-[current=true]:text-foreground [&_svg]:transition-transform [&_svg]:duration-150 [&_svg]:ease-out motion-safe:active:[&_svg]:scale-90";

// Tight tracking, as native tab bars set their labels, so "Notifications" fits
// a quarter of a 320px screen instead of truncating.
const tabLabelClassName =
  "w-full truncate text-center text-xs font-medium tracking-tight";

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
      <MobileNavTabLens current={isCurrent} id="menu" open={open} />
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

  return (
    <MobileNavLensProvider>
      <style href="vitnode-mobile-nav-glass" precedence="default">
        {GLASS_CSS}
      </style>
      <ul className="vn-mobile-nav-glass pointer-events-auto mx-auto flex max-w-md items-stretch rounded-xl p-1">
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
  const [isMenuOpen, setIsMenuOpen] = React.useState(false);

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
