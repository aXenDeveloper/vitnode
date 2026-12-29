import type React from "react";

import { CheckIcon, XIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerTitle,
} from "@/components/ui/drawer";

export const SearchFiltersDrawer = ({
  children,
  id,
  onOpenChange,
  open,
  reset,
  triggerRef,
}: {
  children: React.ReactNode;
  id: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  reset: React.ReactNode;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}) => {
  const t = useTranslations("core.search");
  const global = useTranslations("core.global");

  return (
    <Drawer onOpenChange={onOpenChange} open={open}>
      <DrawerContent
        aria-describedby={undefined}
        finalFocus={triggerRef}
        id={id}
      >
        <div className="flex items-center gap-2 border-b py-1 ps-4 pe-2">
          <DrawerTitle>{t("filters.title")}</DrawerTitle>
          {reset}
          <DrawerClose asChild>
            <Button
              className={reset ? "size-11" : "ms-auto size-11"}
              size="icon"
              aria-label={global("close")}
              variant="ghost"
            >
              <XIcon aria-hidden />
            </Button>
          </DrawerClose>
        </div>
        <div className="min-h-0 divide-y overflow-y-auto overscroll-contain px-2">
          {children}
        </div>
        <div className="border-t p-3 pb-[max(--spacing(3),env(safe-area-inset-bottom))]">
          <DrawerClose asChild>
            <Button className="w-full">
              <CheckIcon aria-hidden />
              {global("filters_panel.apply")}
            </Button>
          </DrawerClose>
        </div>
      </DrawerContent>
    </Drawer>
  );
};
