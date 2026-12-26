import { CaretRightIcon, ListIcon } from "@phosphor-icons/react/ssr";
import { useRouterState } from "@tanstack/react-router";
import { cn } from "cn";
import { useState } from "react";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { HrefLink } from "@/tanstack/link";

import type { AdminNavItem } from "./nav-model";

import { keptNavSearch, navItemActivity } from "./nav-active";
import {
  NavBadge,
  NavBadgeDot,
  sumAdminNavBadges,
  useAdminNavBadges,
} from "./nav-badges";

export interface ItemNavAdminContentProps extends AdminNavItem {
  pathname: string;
}

const rowClass =
  "gap-2.5 group-data-[collapsible=icon]:w-full! pointer-coarse:h-11";

export const navPanelClass =
  "ease-fluid h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-200 outline-none data-ending-style:h-0 data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:h-0 data-starting-style:opacity-0 peer-focus-visible/nav:transition-none motion-reduce:transition-none";

const externalProps = (isOpenInNewTab?: boolean) =>
  isOpenInNewTab ? { rel: "noopener noreferrer", target: "_blank" } : undefined;

export const ItemNavAdminContent = ({
  href,
  title,
  icon,
  items = [],
  isOpenInNewTab,
  keepSearch,
  pathname,
}: ItemNavAdminContentProps) => {
  const { isMobile, state, toggleSidebar } = useSidebar();
  const { activeChild, hasActiveChild, isActive } = navItemActivity(pathname, {
    href,
    items,
  });
  const badges = useAdminNavBadges();
  const search = useRouterState({
    select: ({ location }) =>
      keptNavSearch({
        folder: items.length ? href : href.slice(0, href.lastIndexOf("/")),
        keepSearch,
        pathname,
        search: location.searchStr,
      }),
  });

  const [open, setOpen] = useState(hasActiveChild);
  // Expand when navigation lands on a child, adjusted during render.
  const [previousChild, setPreviousChild] = useState(activeChild);
  if (activeChild !== previousChild) {
    setPreviousChild(activeChild);
    if (hasActiveChild) setOpen(true);
  }

  const closeOnMobile = () => {
    if (isMobile) toggleSidebar();
  };

  const isIconOnly = state === "collapsed" && !isMobile;
  const badge = items.length
    ? isIconOnly || !open
      ? sumAdminNavBadges(
          badges,
          items.map(item => item.href),
        )
      : undefined
    : badges[href];

  const content = (
    <>
      <span className="text-muted-foreground group-data-active/menu-button:text-sidebar-accent-foreground group-hover/menu-button:text-sidebar-accent-foreground relative flex shrink-0 [&>svg]:size-4">
        {icon ?? <ListIcon aria-hidden />}
        {isIconOnly && badge ? <NavBadgeDot badge={badge} /> : null}
      </span>
      <span
        className="ease-fluid min-w-0 truncate transition-opacity duration-150 group-data-[collapsible=icon]:opacity-0 motion-reduce:transition-none motion-safe:starting:opacity-0"
        title={title}
      >
        {title}
      </span>
      {isIconOnly ? null : <NavBadge badge={badge} />}
    </>
  );

  if (!items.length) {
    return (
      <SidebarMenuItem>
        <SidebarMenuButton
          className={rowClass}
          isActive={isActive}
          render={
            <HrefLink
              activeOptions={{ exact: true }}
              href={`${href}${search}`}
              onClick={closeOnMobile}
              {...externalProps(isOpenInNewTab)}
            />
          }
          tooltip={title}
        >
          {content}
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  }

  return (
    <Collapsible
      onOpenChange={setOpen}
      open={open && !isIconOnly}
      render={<SidebarMenuItem />}
    >
      {isIconOnly ? (
        <DropdownMenu>
          <SidebarMenuButton
            className={rowClass}
            isActive={isActive || hasActiveChild}
            render={<DropdownMenuTrigger />}
            tooltip={title}
          >
            {content}
          </SidebarMenuButton>
          <DropdownMenuContent
            align="start"
            className="w-auto min-w-48"
            side="right"
            sideOffset={8}
          >
            <DropdownMenuLabel>{title}</DropdownMenuLabel>
            {items.map(item => (
              <DropdownMenuItem
                className="data-current:bg-accent data-current:font-medium"
                data-current={item.href === activeChild || undefined}
                key={item.href}
                render={
                  <HrefLink
                    activeOptions={{ exact: item.href !== activeChild }}
                    href={`${item.href}${search}`}
                    {...externalProps(item.isOpenInNewTab)}
                  />
                }
              >
                {item.icon ?? icon ?? <ListIcon aria-hidden />}
                {item.title}
                <NavBadge badge={badges[item.href]} />
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <CollapsibleTrigger
          className="group/collapsible peer/nav"
          render={
            <SidebarMenuButton
              className={rowClass}
              isActive={!open && (isActive || hasActiveChild)}
              tooltip={title}
            />
          }
        >
          {content}
          <CaretRightIcon
            aria-hidden
            className={cn(
              "ease-fluid size-3! transition-transform duration-200 group-focus-visible/collapsible:transition-none group-data-panel-open/collapsible:rotate-90 motion-reduce:transition-none rtl:-scale-x-100",
              !badge && "ms-auto",
            )}
          />
        </CollapsibleTrigger>
      )}

      <CollapsibleContent className={navPanelClass}>
        <SidebarMenuSub className="mx-0 translate-x-0 gap-0.5 border-s-0 p-0 pt-0.5 group-data-[collapsible=icon]:flex rtl:translate-x-0">
          {items.map(item => (
            <SidebarMenuSubItem
              className="before:border-sidebar-foreground/20 after:border-sidebar-foreground/20 before:pointer-events-none before:absolute before:start-4 before:top-0 before:bottom-1/2 before:w-2.5 before:rounded-es-lg before:border-s before:border-b after:pointer-events-none after:absolute after:start-4 after:top-1/2 after:bottom-0 after:border-s last:after:hidden"
              key={item.href}
            >
              <SidebarMenuSubButton
                className="h-8 translate-x-0 gap-2.5 ps-7.5 pe-2 group-data-[collapsible=icon]:flex rtl:translate-x-0 pointer-coarse:h-11"
                isActive={item.href === activeChild}
                render={
                  <HrefLink
                    activeOptions={{ exact: item.href !== activeChild }}
                    href={`${item.href}${search}`}
                    onClick={closeOnMobile}
                    {...externalProps(item.isOpenInNewTab)}
                  />
                }
              >
                {item.icon ?? icon ?? <ListIcon aria-hidden />}
                <span className="min-w-0 truncate" title={item.title}>
                  {item.title}
                </span>
                <NavBadge badge={badges[item.href]} />
              </SidebarMenuSubButton>
            </SidebarMenuSubItem>
          ))}
        </SidebarMenuSub>
      </CollapsibleContent>
    </Collapsible>
  );
};
