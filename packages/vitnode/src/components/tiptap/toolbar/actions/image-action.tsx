import { ImageIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { InsertDialog, type InsertDialogProps } from "./utils/insert-dialog";

const ImageDialogContent = React.lazy(async () =>
  import("./image/image-dialog-content").then(module => ({
    default: module.ImageDialogContent,
  })),
);

export const ImageDialog = (props: InsertDialogProps) => {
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
