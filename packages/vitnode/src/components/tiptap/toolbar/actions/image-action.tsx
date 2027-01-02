import { ImageIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { TooltipWithContent } from "@/components/ui/tooltip";

import { useEditorUploadRuntime } from "../../uploads/runtime";
import { InsertDialog, type InsertDialogProps } from "./utils/insert-dialog";

const ImageDialogContent = React.lazy(async () =>
  import("./image/image-dialog-content").then(module => ({
    default: module.ImageDialogContent,
  })),
);

const ImageDialog = (props: InsertDialogProps) => {
  const t = useTranslations("core.global.editor.image");

  return (
    <InsertDialog
      {...props}
      description={t("desc")}
      icon={<ImageIcon aria-hidden className="size-5" weight="duotone" />}
      title={t("title")}
    >
      <ImageDialogContent />
    </InsertDialog>
  );
};

/** The photo button. Hidden from members who may not upload images here. */
export const ImageAction = () => {
  const t = useTranslations("core.global.editor.image");
  const uploadRuntime = useEditorUploadRuntime();
  const [open, setOpen] = React.useState(false);

  if (!uploadRuntime?.kinds.has("image")) return null;

  return (
    <>
      <TooltipWithContent text={t("label")}>
        <Button
          aria-label={t("label")}
          onClick={() => setOpen(true)}
          size="icon-sm"
          variant="ghost"
        >
          <ImageIcon aria-hidden weight="duotone" />
        </Button>
      </TooltipWithContent>
      <ImageDialog onOpenChange={setOpen} open={open} />
    </>
  );
};
