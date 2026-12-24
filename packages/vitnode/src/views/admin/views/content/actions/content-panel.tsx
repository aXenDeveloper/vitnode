import { WarningCircleIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { PendingFrame } from "@/tanstack/pending/route-pending-skeleton";
import { LoadErrorEmpty } from "@/views/error/load-error";

export interface ContentPanelProps {
  finalFocus?: React.RefObject<HTMLElement | null>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}

/** Holds a panel's place while its code or data loads. */
export const ContentPanelSkeleton = ({ label }: { label?: string }) => {
  const t = useTranslations("core.global");

  return (
    <PendingFrame className="gap-3 p-0" label={label ?? t("loading")}>
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-4 w-1/2" />
    </PendingFrame>
  );
};

/** Shown in place of what a panel could not load. */
export const ContentPanelError = ({
  description,
  isRetrying,
  onRetry,
}: {
  description: string;
  isRetrying?: boolean;
  onRetry: () => void;
}) => {
  const t = useTranslations("core.global.errors");

  return (
    <LoadErrorEmpty
      description={description}
      icon={<WarningCircleIcon aria-hidden weight="duotone" />}
      retry={{
        isLoading: isRetrying,
        label: t("try_again"),
        onClick: onRetry,
        size: "sm",
      }}
      title={t("title")}
    />
  );
};

export const ContentPanel = ({
  children,
  className,
  description,
  finalFocus,
  onOpenChange,
  open,
  title,
}: ContentPanelProps & {
  children: React.ReactNode;
  className?: string;
  description: React.ReactNode;
  title: React.ReactNode;
}) => (
  <Dialog onOpenChange={onOpenChange} open={open}>
    <DialogContent className={className} finalFocus={finalFocus}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>

      <React.Suspense fallback={<ContentPanelSkeleton />}>
        {children}
      </React.Suspense>
    </DialogContent>
  </Dialog>
);
