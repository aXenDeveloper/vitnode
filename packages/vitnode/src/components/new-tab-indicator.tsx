import { useTranslations } from "use-intl";

import { ArrowSquareOutIcon } from "@/icons/arrow-square-out";

export const NewTabIndicator = () => {
  const t = useTranslations("core.global");

  return (
    <>
      <ArrowSquareOutIcon
        aria-hidden
        className="text-muted-foreground ms-auto size-3.5"
      />
      <span className="sr-only">{t("opens_in_new_tab")}</span>
    </>
  );
};
