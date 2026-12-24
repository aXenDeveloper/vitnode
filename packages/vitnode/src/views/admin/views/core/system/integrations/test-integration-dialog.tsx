import React from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";

/** The button and dialog that try one integration out; `children` load lazily. */
export const TestIntegrationDialog = ({
  children,
  description,
  icon: Icon,
  label,
  title,
}: {
  children: React.ReactNode;
  description: string;
  icon: React.ElementType<{ className?: string; weight?: "duotone" }>;
  label: string;
  title: string;
}) => (
  <Dialog>
    <DialogTrigger render={<Button size="sm" variant="outline" />}>
      <Icon aria-hidden weight="duotone" />
      {label}
    </DialogTrigger>

    <DialogContent>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Icon aria-hidden className="size-5" weight="duotone" />
          {title}
        </DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>

      <React.Suspense
        fallback={
          <div className="flex items-center justify-center">
            <Spinner size="xl" />
          </div>
        }
      >
        {children}
      </React.Suspense>
    </DialogContent>
  </Dialog>
);
