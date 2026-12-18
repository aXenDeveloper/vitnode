import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import { isValidElement } from "react";

import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** Matches the auth card heading while keeping the dialog's accessible name and description. */
export const AuthDialogHeader = ({
  description,
  icon: Icon,
  title,
}: {
  description: React.ReactNode;
  icon: PhosphorIcon | React.ReactElement;
  title: React.ReactNode;
}) => (
  <DialogHeader className="items-center gap-3 text-center">
    {isValidElement(Icon) ? (
      Icon
    ) : (
      <Icon
        aria-hidden
        className="text-muted-foreground size-10"
        weight="duotone"
      />
    )}
    <div className="flex w-full flex-col gap-1">
      <DialogTitle className="text-2xl tracking-tight">{title}</DialogTitle>
      <DialogDescription className="leading-relaxed text-pretty">
        {description}
      </DialogDescription>
    </div>
  </DialogHeader>
);
