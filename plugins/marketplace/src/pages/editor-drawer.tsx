import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@vitnode/core/components/ui/sheet";
import { FormFieldsPendingSkeleton } from "@vitnode/core/tanstack/pending";
import { Suspense } from "react";

export const EditorDrawer = ({
  title,
  subtitle,
  children,
  finalFocus,
  onOpenChange,
  open,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  finalFocus: React.RefObject<HTMLElement | null>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => (
  <Sheet onOpenChange={onOpenChange} open={open}>
    <SheetContent
      className="gap-0 max-sm:data-[side=right]:w-full"
      finalFocus={finalFocus}
    >
      <SheetHeader>
        <SheetTitle>{title}</SheetTitle>
        {subtitle && <SheetDescription>{subtitle}</SheetDescription>}
      </SheetHeader>
      <Suspense fallback={<FormFieldsPendingSkeleton rows={2} />}>
        {children}
      </Suspense>
    </SheetContent>
  </Sheet>
);
