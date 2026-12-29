import { cn } from "cn";
import React from "react";

import {
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { FormFieldsPendingSkeleton } from "@/tanstack/pending/shapes";

/** The sheet around a lazy form: its title, and a skeleton while it loads. */
export const FormSheetContent = ({
  children,
  className,
  description,
  rows,
  title,
}: {
  children: React.ReactNode;
  className?: string;
  description?: React.ReactNode;
  /** How many fields the skeleton draws. */
  rows?: number;
  title: React.ReactNode;
}) => (
  <SheetContent
    className={cn(
      "w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg",
      className,
    )}
  >
    <SheetHeader>
      <SheetTitle className="text-balance">{title}</SheetTitle>
      {description ? (
        <SheetDescription className="leading-relaxed text-pretty">
          {description}
        </SheetDescription>
      ) : null}
    </SheetHeader>
    <React.Suspense
      fallback={<FormFieldsPendingSkeleton footer="sheet" rows={rows} />}
    >
      {children}
    </React.Suspense>
  </SheetContent>
);
