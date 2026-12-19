import { ArrowSquareOutIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

export const NewTabIndicator = () => {
  const t = useTranslations("core.global");

  return (
    <>
      <ArrowSquareOutIcon
        aria-hidden
        className="text-muted-foreground ms-auto size-3.5"
        weight="duotone"
      />
      <span className="sr-only">{t("opens_in_new_tab")}</span>
    </>
  );
};
