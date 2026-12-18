import { CaretRightIcon, ListIcon } from "@phosphor-icons/react/ssr";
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
import { useIsMobile } from "@/hooks/use-mobile";

import type { AdminNavItem, AdminNavSubItem } from "./nav-model";

import { AdminLink } from "../../admin-link";
import { navItemActivity } from "./nav-active";
import {
  NavBadge,
  NavBadgeDot,
  sumAdminNavBadges,
  useAdminNavBadges,
} from "./nav-badges";

export interface ItemNavAdminContentProps extends AdminNavItem {
  pathname: string;
}

const externalProps = (isOpenInNewTab?: boolean) =>
  isOpenInNewTab
    ? { rel: "noopener noreferrer", target: "_blank" }
    : { rel: undefined, target: undefined };

export const ItemNavAdminContent = ({
  href,
  title,
  icon,
  items = [],
  isOpenInNewTab,
  pathname,
}: ItemNavAdminContentProps) => {
  const { state, toggleSidebar } = useSidebar();
  const isMobile = useIsMobile();
  const { activeChild, hasActiveChild, isActive } = navItemActivity(pathname, {
    href,
    items,
  });
  const badges = useAdminNavBadges();

  const [open, setOpen] = useState(hasActiveChild);
  // Expand when navigation lands on a child, adjusted during render.
  const [hadActiveChild, setHadActiveChild] = useState(hasActiveChild);
  if (hasActiveChild !== hadActiveChild) {
    setHadActiveChild(hasActiveChild);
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
      {/* The active item's icon takes the primary color; the label does not. */}
      <span
        className={cn(
          "relative flex shrink-0 [&>svg]:size-4",
          (isActive || hasActiveChild) && "text-primary",
        )}
      >
        {icon ?? <ListIcon aria-hidden weight="duotone" />}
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
          className="group-data-[collapsible=icon]:w-full!"
          isActive={isActive}
          render={
            <AdminLink
              href={href}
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
            className="group-data-[collapsible=icon]:w-full!"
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
            {items.map((item: AdminNavSubItem) => (
              <DropdownMenuItem
                className="data-current:bg-accent data-current:font-medium"
                data-current={item.href === activeChild || undefined}
                key={item.href}
                render={
                  <AdminLink
                    href={item.href}
                    {...externalProps(item.isOpenInNewTab)}
                  />
                }
              >
                {item.title}
                <NavBadge badge={badges[item.href]} />
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <CollapsibleTrigger
          className="group/collapsible"
          render={
            <SidebarMenuButton
              className="group-data-[collapsible=icon]:w-full!"
              isActive={isActive || hasActiveChild}
              tooltip={title}
            />
          }
        >
          {content}
          <CaretRightIcon
            aria-hidden
            className={cn(
              "ease-fluid transition-transform duration-250 group-data-panel-open/collapsible:rotate-90 motion-reduce:transition-none",
              !badge && "ms-auto",
            )}
            weight="duotone"
          />
        </CollapsibleTrigger>
      )}

      <CollapsibleContent className="text-popover-foreground ease-fluid h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-250 outline-none data-ending-style:h-0 data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none">
        <SidebarMenuSub className="group-data-[collapsible=icon]:flex">
          {items.map((item: AdminNavSubItem) => (
            <SidebarMenuSubItem key={item.href}>
              <SidebarMenuSubButton
                className="group-data-[collapsible=icon]:flex"
                isActive={item.href === activeChild}
                render={
                  <AdminLink
                    href={item.href}
                    onClick={closeOnMobile}
                    {...externalProps(item.isOpenInNewTab)}
                  />
                }
              >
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
