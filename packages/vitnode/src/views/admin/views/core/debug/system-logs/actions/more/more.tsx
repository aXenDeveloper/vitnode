import { MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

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
import { TooltipWithContent } from "@/components/ui/tooltip";

const ContentMoreActionSystemLogs = React.lazy(async () =>
  import("./content").then(module => ({
    default: module.ContentMoreActionSystemLogs,
  })),
);

export const MoreActionSystemLogs = (
  props: React.ComponentProps<typeof ContentMoreActionSystemLogs>,
) => {
  const t = useTranslations("admin.debug.logs.more");

  return (
    <Dialog>
      <TooltipWithContent text={t("title")}>
        <DialogTrigger
          render={
            <Button aria-label={t("title")} size="icon" variant="ghost" />
          }
        >
          <MagnifyingGlassIcon aria-hidden weight="duotone" />
        </DialogTrigger>
      </TooltipWithContent>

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
            <div className="flex items-center justify-center">
              <Spinner size="xl" />
            </div>
          }
        >
          <ContentMoreActionSystemLogs {...props} />
        </React.Suspense>
      </DialogContent>
    </Dialog>
  );
};
