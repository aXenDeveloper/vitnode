import React from "react";
import { useTranslations } from "use-intl";

import {
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogSurface,
  DialogTitle,
} from "@/components/ui/dialog-surface";

import type { useSearchDialog } from "./use-search-dialog";

import { HeaderSearchContent } from "./header-search-content";
export { prepareHeaderSearch } from "./header-search-content";

/** The palette and its modal are loaded together on search intent. */
export const HeaderSearchDialog = ({
  changeOpen,
  dialogProps,
  fallback,
  finalFocus,
  onOpenChangeComplete,
  ...props
}: React.ComponentProps<typeof HeaderSearchContent> &
  Pick<ReturnType<typeof useSearchDialog>, "changeOpen" | "dialogProps"> & {
    fallback: React.ReactNode;
    finalFocus: () => HTMLElement | true;
    onOpenChangeComplete: (open: boolean) => void;
  }) => {
  const t = useTranslations("core.global");

  return (
    <DialogSurface
      onOpenChange={changeOpen}
      onOpenChangeComplete={onOpenChangeComplete}
      open={props.open}
    >
      <DialogContent
        {...dialogProps}
        finalFocus={finalFocus}
        showCloseButton={false}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{t("search_dialog.title")}</DialogTitle>
          <DialogDescription>{t("search_dialog.desc")}</DialogDescription>
        </DialogHeader>
        <React.Suspense fallback={fallback}>
          <HeaderSearchContent {...props} />
        </React.Suspense>
      </DialogContent>
    </DialogSurface>
  );
};
