import type React from "react";

import type { NavItemPanelProps } from "@/lib/nav-items";

import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";

import type { HeaderNavItem } from "../header-nav";

import { MobileNavLinks } from "./mobile-nav-links";

export type MobileNavDrawerProps = {
  onOpenChange: (open: boolean) => void;
  open: boolean;
} & (
  | { children: (Title: NavItemPanelProps["Title"]) => React.ReactNode }
  | { menuNavigation: HeaderNavItem[]; title: string }
);

export const MobileNavDrawerContent = (props: MobileNavDrawerProps) => (
  <Drawer onOpenChange={props.onOpenChange} open={props.open}>
    {"children" in props ? (
      <DrawerContent
        aria-describedby={undefined}
        // The sheet takes the panel's frame color; its handle stays visible on it.
        className="bg-muted *:data-[slot=drawer-handle]:bg-foreground/20 max-h-[90dvh]"
      >
        {props.children(DrawerTitle)}
      </DrawerContent>
    ) : (
      <DrawerContent
        aria-describedby={undefined}
        className="max-h-[85dvh]"
        data-page-transition="fade"
      >
        <DrawerTitle className="sr-only">{props.title}</DrawerTitle>
        <div className="overflow-y-auto overscroll-contain px-2 pt-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
          <MobileNavLinks
            navigation={props.menuNavigation}
            onNavigate={() => {
              props.onOpenChange(false);
            }}
          />
        </div>
      </DrawerContent>
    )}
  </Drawer>
);
