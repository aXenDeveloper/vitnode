import {
  Drawer,
  DrawerContent,
  DrawerTitle,
} from "@vitnode/core/components/ui/drawer";
import { RouteMessages } from "@vitnode/core/tanstack/i18n";
import React from "react";

import { InboxPanel } from "./inbox-panel";
import { setInboxSheetOpen, useInboxView } from "./inbox-view";
import { INBOX_NAMESPACES } from "./namespaces";

/**
 * The Messages sheet a full-screen thread goes back to. It is the bottom bar's
 * own sheet in looks and content, but the bar keeps that one closed to others.
 */
const InboxSheet = () => {
  const { isSheetOpen } = useInboxView();

  return (
    <Drawer onOpenChange={setInboxSheetOpen} open={isSheetOpen}>
      <DrawerContent
        aria-describedby={undefined}
        className="bg-muted *:data-[slot=drawer-handle]:bg-foreground/20 max-h-[90dvh]"
      >
        <React.Suspense fallback={<div className="h-[60dvh]" />}>
          <RouteMessages inherit namespaces={INBOX_NAMESPACES}>
            <InboxPanel
              close={() => setInboxSheetOpen(false)}
              surface="drawer"
              Title={DrawerTitle}
            />
          </RouteMessages>
        </React.Suspense>
      </DrawerContent>
    </Drawer>
  );
};

export default InboxSheet;
