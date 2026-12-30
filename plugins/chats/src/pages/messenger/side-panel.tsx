import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@vitnode/core/components/ui/drawer";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@vitnode/core/components/ui/sheet";
import { useIsMobile } from "@vitnode/core/hooks/use-mobile";
import React from "react";
import { useTranslations } from "use-intl";

import type { SidePane } from "./state";

import { SearchPane } from "./search-pane";

const ConversationDetails = React.lazy(
  async () => await import("@/ui/group/details"),
);

interface SidePanelProps {
  conversationId: number;
  isWide: boolean;
  onClose: () => void;
  onGone: () => void;
  onJump: (sequence: number) => void;
  side: SidePane;
  viewerId: number;
}

const Content = ({
  conversationId,
  isWide,
  onClose,
  onGone,
  onJump,
  side,
  viewerId,
}: SidePanelProps) =>
  side === "search" ? (
    <SearchPane
      conversationId={conversationId}
      key={conversationId}
      onClose={isWide ? onClose : undefined}
      onJump={onJump}
      viewerId={viewerId}
    />
  ) : (
    <React.Suspense fallback={null}>
      <ConversationDetails
        conversationId={conversationId}
        onClose={isWide ? onClose : undefined}
        onGone={onGone}
        onJump={onJump}
      />
    </React.Suspense>
  );

/** Details or search: a third column on wide screens, a sheet beside or, on phones, a drawer below. */
export const SidePanel = (
  props: Omit<SidePanelProps, "side"> & { side: null | SidePane },
) => {
  const t = useTranslations("@vitnode/chats.pages");
  const isMobile = useIsMobile();
  const { isWide, onClose, side } = props;
  // Closing keeps the last content on screen while it slides away.
  const [last, setLast] = React.useState<SidePane>("details");
  if (side && side !== last) setLast(side);
  const shown = side ?? last;

  if (isWide) {
    return side ? (
      <aside
        aria-label={t(side === "search" ? "search.label" : "details.title")}
        className="w-80 shrink-0 border-s"
      >
        <Content {...props} side={side} />
      </aside>
    ) : null;
  }

  const title = t(shown === "search" ? "search.label" : "details.title");
  const description = t(shown === "search" ? "search.hint" : "details.desc");
  const jumpAndClose = (sequence: number) => {
    onClose();
    props.onJump(sequence);
  };
  const onOpenChange = (isOpen: boolean) => {
    if (!isOpen) onClose();
  };
  const content = <Content {...props} onJump={jumpAndClose} side={shown} />;

  return isMobile ? (
    <Drawer onOpenChange={onOpenChange} open={side !== null}>
      <DrawerContent className="h-[88dvh]">
        <DrawerHeader>
          <DrawerTitle>{title}</DrawerTitle>
          <DrawerDescription className="sr-only">
            {description}
          </DrawerDescription>
        </DrawerHeader>
        <div className="min-h-0 flex-1">{content}</div>
      </DrawerContent>
    </Drawer>
  ) : (
    <Sheet onOpenChange={onOpenChange} open={side !== null}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription className="sr-only">{description}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1">{content}</div>
      </SheetContent>
    </Sheet>
  );
};
