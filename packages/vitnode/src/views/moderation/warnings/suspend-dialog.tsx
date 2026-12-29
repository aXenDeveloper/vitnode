import { ProhibitIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

import type { SuspendDialogContentProps } from "./suspend-dialog-content";

const SuspendDialogContent = React.lazy(
  async () => await import("./suspend-dialog-content"),
);

/** Mirrors the loaded form block for block, so the dialog opens at its final size. */
const SuspendDialogSkeleton = () => (
  <div aria-busy="true" className="flex flex-col gap-5 p-6" role="status">
    <div className="flex flex-col gap-2">
      <Skeleton className="h-7 w-1/2" />
      <Skeleton className="h-4 w-3/4" />
    </div>
    <Skeleton className="h-15 w-full" />
    <Skeleton className="h-36 w-full" />
    <Skeleton className="h-28 w-full" />
    <Skeleton className="h-16 w-full" />
    <Skeleton className="h-16 w-full" />
  </div>
);

/**
 * A **Suspend** button for the ModCP member band, opening the suspend form in
 * a Dialog. Render it only when the standing route allows `suspend`; the API
 * checks everything again.
 */
export const SuspendMemberButton = ({
  user,
}: Pick<SuspendDialogContentProps, "user">) => {
  const t = useTranslations("core.moderation.suspend");
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <Button
        onClick={() => {
          setOpen(true);
        }}
        size="sm"
        variant="destructive"
      >
        <ProhibitIcon aria-hidden="true" />
        {t("button")}
      </Button>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-2xl">
          {open ? (
            <React.Suspense fallback={<SuspendDialogSkeleton />}>
              <SuspendDialogContent
                onClose={() => {
                  setOpen(false);
                }}
                user={user}
              />
            </React.Suspense>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
};
