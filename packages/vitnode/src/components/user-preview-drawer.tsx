import type React from "react";

import { Drawer, DrawerContent } from "./ui/drawer";
import { PreviewContent } from "./user-preview-popup";

export const UserPreviewDrawer = ({
  id,
  nameCode,
  onOpenChange,
  open,
  triggerRef,
}: {
  id: string;
  nameCode: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}) => (
  <Drawer onOpenChange={onOpenChange} open={open}>
    <DrawerContent
      aria-describedby={undefined}
      className="overflow-hidden"
      finalFocus={triggerRef}
      handle={false}
      id={id}
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-2.5 z-10 mx-auto h-1.5 w-12 rounded-full bg-white/85 ring-1 ring-black/15"
      />
      <div className="mx-auto w-full max-w-md overflow-y-auto overscroll-contain">
        <PreviewContent nameCode={nameCode} surface="sheet" />
      </div>
    </DrawerContent>
  </Drawer>
);
