import { CaretRightIcon } from "@phosphor-icons/react/ssr";
import { useState } from "react";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  useSidebar,
} from "@/components/ui/sidebar";

import type { NavAdminParent } from "./nav-model";

import { ItemNavAdminContent, navPanelClass } from "./item-content";
import { navItemActivity } from "./nav-active";

const NavGroup = ({
  parent,
  pathname,
}: {
  parent: NavAdminParent;
  pathname: string;
}) => {
  const { isMobile, state } = useSidebar();
  const iconOnly = !isMobile && state === "collapsed";
  const [open, setOpen] = useState(true);
  const [previousPath, setPreviousPath] = useState(pathname);
  if (previousPath !== pathname) {
    setPreviousPath(pathname);
    if (
      !open &&
      parent.items.some(item => {
        const { isActive, hasActiveChild } = navItemActivity(pathname, item);
        return isActive || hasActiveChild;
      })
    )
      setOpen(true);
  }

  return (
    <Collapsible
      onOpenChange={setOpen}
      open={iconOnly || open}
      render={<SidebarGroup className="py-1" />}
    >
      <SidebarGroupLabel
        className="group/section peer/nav hover:text-sidebar-foreground h-auto min-h-8 gap-1.5 py-1 text-start font-normal transition-[color,margin,opacity] duration-200 group-data-[collapsible=icon]:pointer-events-none group-data-[collapsible=icon]:h-8 group-data-[collapsible=icon]:min-h-0 motion-reduce:transition-none pointer-coarse:min-h-11 [&>svg]:size-3"
        render={<CollapsibleTrigger disabled={iconOnly} />}
      >
        <span className="min-w-0 wrap-anywhere whitespace-normal">
          {parent.title}
        </span>
        <CaretRightIcon
          aria-hidden
          className="ease-fluid transition-transform duration-200 group-focus-visible/section:transition-none group-data-panel-open/section:rotate-90 motion-reduce:transition-none rtl:-scale-x-100"
        />
      </SidebarGroupLabel>
      <CollapsibleContent className={navPanelClass} keepMounted>
        <SidebarMenu className="gap-0.5">
          {parent.items.map(item => (
            <ItemNavAdminContent
              key={item.href}
              {...item}
              pathname={pathname}
            />
          ))}
        </SidebarMenu>
      </CollapsibleContent>
    </Collapsible>
  );
};

export const NavSidebarAdminContent = ({
  nav,
  pathname,
}: {
  nav: NavAdminParent[];
  pathname: string;
}) =>
  nav.map(parent => (
    <NavGroup key={parent.id} parent={parent} pathname={pathname} />
  ));
