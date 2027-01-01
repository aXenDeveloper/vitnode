import React from "react";
import { useTranslations } from "use-intl";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

import { WhoReactedPending, type WhoReactedProps } from "./who-reacted-pending";

const WhoReacted = React.lazy(async () => await import("./who-reacted"));

/**
 * Who reacted to one item, filterable by reaction. The list's code loads on
 * first open, under a skeleton.
 */
export const WhoReactedSheet = ({
  onOpenChange,
  onOpenChangeComplete,
  open,
  ...props
}: WhoReactedProps & {
  onOpenChange: (open: boolean) => void;
  /** Runs once the open or close animation ends; unmount the sheet here. */
  onOpenChangeComplete: (open: boolean) => void;
  open: boolean;
}) => {
  const t = useTranslations("core.reactions");

  return (
    <Sheet
      onOpenChange={onOpenChange}
      onOpenChangeComplete={onOpenChangeComplete}
      open={open}
    >
      <SheetContent className="flex flex-col gap-0 p-0 data-[side=right]:w-full">
        <SheetHeader className="border-b p-4">
          <SheetTitle>{t("who.title")}</SheetTitle>
          <SheetDescription>
            {t("who.desc", { count: props.total })}
          </SheetDescription>
        </SheetHeader>

        <React.Suspense
          fallback={<WhoReactedPending reactions={props.counts.length} />}
        >
          <WhoReacted {...props} />
        </React.Suspense>
      </SheetContent>
    </Sheet>
  );
};
