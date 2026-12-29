import React from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";

export interface InsertDialogProps {
  onOpenChange: (open: boolean) => void;
  open: boolean;
}

/** The dialog around a lazily loaded insert form. */
export const InsertDialog = ({
  children,
  description,
  icon,
  onOpenChange,
  open,
  title,
}: InsertDialogProps & {
  children: React.ReactNode;
  description: string;
  icon: React.ReactNode;
  title: string;
}) => (
  <Dialog onOpenChange={onOpenChange} open={open}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          {icon}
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
