import { PlayCircleIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";

const YoutubeForm = React.lazy(async () =>
  import("./youtube/youtube-form").then(module => ({
    default: module.YoutubeForm,
  })),
);

export const YoutubeDialog = ({
  open,
  onOpenChange,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => {
  const t = useTranslations("core.global.editor.youtube");

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PlayCircleIcon aria-hidden className="size-5" weight="duotone" />
            {t("title")}
          </DialogTitle>
          <DialogDescription>{t("desc")}</DialogDescription>
        </DialogHeader>

        <React.Suspense
          fallback={
            <div className="flex items-center justify-center">
              <Spinner size="xl" />
            </div>
          }
        >
          <YoutubeForm />
        </React.Suspense>
      </DialogContent>
    </Dialog>
  );
};
