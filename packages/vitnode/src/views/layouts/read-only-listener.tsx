import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { READ_ONLY_EVENT } from "@/lib/fetcher/read-only";

/** Lands on top of the general error toast the refused action shows itself. */
const SHOW_AFTER_MS = 100;

export const ReadOnlyListener = () => {
  const t = useTranslations("core.global.read_only");

  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const handler = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        toast.info(t("title"), {
          id: "vitnode-read-only",
          description: t("desc"),
        });
      }, SHOW_AFTER_MS);
    };

    window.addEventListener(READ_ONLY_EVENT, handler);

    return () => {
      clearTimeout(timer);
      window.removeEventListener(READ_ONLY_EVENT, handler);
    };
  }, [t]);

  return null;
};
