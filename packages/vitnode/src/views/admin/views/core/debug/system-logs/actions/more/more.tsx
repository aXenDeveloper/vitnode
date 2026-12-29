import { MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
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
import { IconDialogTrigger } from "@/views/admin/views/core/shared/icon-dialog-trigger";

const ContentMoreActionSystemLogs = React.lazy(async () =>
  import("./content").then(module => ({
    default: module.ContentMoreActionSystemLogs,
  })),
);

export const MoreActionSystemLogs = (
  props: React.ComponentProps<typeof ContentMoreActionSystemLogs>,
) => {
  const t = useTranslations("admin.debug.logs.more");
  const tGlobal = useTranslations("core.global");

  return (
    <Dialog>
      <IconDialogTrigger
        aria-label={`${t("title")} #${props.id}`}
        size="icon"
        tooltip={t("title")}
      >
        <MagnifyingGlassIcon aria-hidden weight="duotone" />
      </IconDialogTrigger>

      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MagnifyingGlassIcon
              aria-hidden
              className="size-5"
              weight="duotone"
            />
            {t("title")}
          </DialogTitle>
          <DialogDescription>
            {t.rich("desc", {
              logId: () => <span className="font-semibold">#{props.id}</span>,
            })}
          </DialogDescription>
        </DialogHeader>

        <React.Suspense
          fallback={
            <PendingFrame className="p-0" label={tGlobal("loading")}>
              <Skeleton className="h-52 rounded-xl" />
              <Skeleton className="h-64 rounded-xl" />
              <Skeleton className="h-48 rounded-xl" />
            </PendingFrame>
          }
        >
          <ContentMoreActionSystemLogs {...props} />
        </React.Suspense>
      </DialogContent>
    </Dialog>
  );
};
