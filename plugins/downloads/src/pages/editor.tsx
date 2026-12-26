import { Button } from "@vitnode/core/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
} from "@vitnode/core/components/ui/sheet";
import { FormFieldsPendingSkeleton } from "@vitnode/core/tanstack/pending";
import { Suspense, useState } from "react";

export const Editor = ({
  title,
  subtitle,
  icon,
  children,
  primary = false,
}: {
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  primary?: boolean;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <SheetTrigger
        render={
          <Button
            className="h-auto min-h-10 max-w-full whitespace-normal"
            variant={primary ? "default" : "outline"}
          />
        }
      >
        {icon}
        {title}
      </SheetTrigger>
      <SheetContent className="gap-0 max-sm:data-[side=right]:w-full">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          {subtitle && <SheetDescription>{subtitle}</SheetDescription>}
        </SheetHeader>
        <Suspense fallback={<FormFieldsPendingSkeleton rows={2} />}>
          {children(() => setOpen(false))}
        </Suspense>
      </SheetContent>
    </Sheet>
  );
};
