import React from "react";

import type { ContentMoveFormProps } from "@/views/admin/views/content/actions/move-form";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormFieldsPendingSkeleton } from "@/tanstack/pending";

const ContentMoveForm = React.lazy(async () =>
  import("@/views/admin/views/content/actions/move-form").then(module => ({
    default: module.ContentMoveForm,
  })),
);

/**
 * The Move action's dialog: picks the container or category one record - or a
 * selection of them - is filed under next.
 */
export const ContentMoveDialog = ({
  description,
  finalFocus,
  onOpenChange,
  open,
  title,
  ...form
}: Omit<ContentMoveFormProps, "onSaved"> & {
  description: React.ReactNode;
  finalFocus?: React.RefObject<HTMLElement | null>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  title: string;
}) => {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent finalFocus={finalFocus}>
        <DialogHeader>
          <DialogTitle className="text-balance">{title}</DialogTitle>
          <DialogDescription className="text-pretty">
            {description}
          </DialogDescription>
        </DialogHeader>

        <React.Suspense
          fallback={<FormFieldsPendingSkeleton footer="dialog" rows={1} />}
        >
          <ContentMoveForm
            {...form}
            onSaved={() => {
              onOpenChange(false);
            }}
          />
        </React.Suspense>
      </DialogContent>
    </Dialog>
  );
};
