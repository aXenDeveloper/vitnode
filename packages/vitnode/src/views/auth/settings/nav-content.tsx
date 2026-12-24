import { useLinkProps } from "@tanstack/react-router";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { SettingsHighlight } from "@/components/settings-panel/search";
import { SideNav } from "@/components/side-nav";

import type { SettingsNavItem } from "./settings-nav";

import {
  groupSettingsNavItems,
  isSettingsNavItemActive,
  SETTINGS_NAV_ITEMS,
} from "./settings-nav";
import { SETTINGS_NAV_ICONS } from "./settings-nav-icons";

/** The same grouped links in the desktop sidebar and mobile drawer. */
export const SettingsNavContent = ({
  isSearching = false,
  items = SETTINGS_NAV_ITEMS,
  onNavigate,
  pathname,
}: {
  /** No page is current while the pane lists search results. */
  isSearching?: boolean;
  items?: readonly SettingsNavItem[];
  onNavigate?: (item: SettingsNavItem) => void;
  pathname: string;
}) => {
  const t = useTranslations("core.auth.settings");
  const tGroups = useTranslations("core.auth.settings.nav_groups");

  return (
    <SideNav
      aria-label={t("title")}
      className="flex flex-col gap-4 md:gap-5 [&>[data-sidebar=active-indicator]]:shadow-none [&>[data-sidebar=active-indicator]]:inset-ring-0 [&>[data-sidebar]]:rounded-md"
      glideActive
      variant="raised"
    >
      {groupSettingsNavItems(items).map(group => (
        <div className="flex flex-col gap-1" key={group.key}>
          <p
            aria-hidden
            className="text-muted-foreground px-2 text-xs font-medium"
          >
            {tGroups(group.key)}
          </p>
          <ul aria-label={tGroups(group.key)} className="flex flex-col gap-0.5">
            {group.items.map(item => {
              const isActive =
                !isSearching && isSettingsNavItemActive(item, pathname);

              return (
                <li key={item.key}>
                  <SettingsLink
                    isActive={isActive}
                    item={item}
                    onNavigate={onNavigate}
                  />
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </SideNav>
  );
};

// The visible section can differ from the route that started the scroll.
const SettingsLink = ({
  item,
  isActive,
  onNavigate,
}: {
  isActive: boolean;
  item: SettingsNavItem;
  onNavigate?: (item: SettingsNavItem) => void;
}) => {
  const tNav = useTranslations("core.auth.settings.nav");
  const Icon = SETTINGS_NAV_ICONS[item.key];
  const link = useLinkProps({
    to: item.href,
    onClick: event => {
      if (
        !onNavigate ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      event.preventDefault();
      onNavigate(item);
    },
  });
  return (
    <a
      {...link}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "focus-visible:ring-ring/50 relative flex min-h-11 items-center gap-2.5 rounded-md px-2 text-sm wrap-anywhere transition-[color,scale] duration-150 ease-out outline-none focus-visible:ring-3 active:scale-98 motion-reduce:transition-none md:pointer-fine:min-h-8",
        isActive
          ? "bg-foreground/10 text-foreground"
          : "text-foreground/85 hover:text-foreground [&>svg]:text-muted-foreground hover:[&>svg]:text-foreground",
        // The gliding indicators draw the background once they run.
        "group-data-glide/side-nav:bg-transparent group-data-glide/side-nav:shadow-none group-data-glide/side-nav:inset-ring-0 group-data-glide/side-nav:active:scale-100",
      )}
      data-active={isActive ? "" : undefined}
      data-page-transition="fade"
      data-sidebar="menu-button"
    >
      <Icon aria-hidden className="size-4 shrink-0" weight="duotone" />
      <span>
        <SettingsHighlight text={tNav(item.key)} />
      </span>
    </a>
  );
};
