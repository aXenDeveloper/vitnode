import { WaveformIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { InsertDialog, type InsertDialogProps } from "./utils/insert-dialog";

const AudioForm = React.lazy(async () =>
  import("./audio/audio-form").then(module => ({
    default: module.AudioForm,
  })),
);

export const AudioDialog = (props: InsertDialogProps) => {
  const t = useTranslations("core.global.editor.audio");

  return (
    <InsertDialog
      {...props}
      description={t("desc")}
      icon={<WaveformIcon aria-hidden className="size-5" />}
      title={t("title")}
    >
      <AudioForm />
    </InsertDialog>
  );
};
