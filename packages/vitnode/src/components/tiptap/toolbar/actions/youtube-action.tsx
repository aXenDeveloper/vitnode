import { PlayCircleIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { InsertDialog, type InsertDialogProps } from "./utils/insert-dialog";

const YoutubeForm = React.lazy(async () =>
  import("./youtube/youtube-form").then(module => ({
    default: module.YoutubeForm,
  })),
);

export const YoutubeDialog = (props: InsertDialogProps) => {
  const t = useTranslations("core.global.editor.youtube");

  return (
    <InsertDialog
      {...props}
      description={t("desc")}
      icon={<PlayCircleIcon aria-hidden className="size-5" weight="duotone" />}
      title={t("title")}
    >
      <YoutubeForm />
    </InsertDialog>
  );
};
