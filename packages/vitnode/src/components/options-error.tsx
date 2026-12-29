import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { Button } from "./ui/button";

/** Shown in place of a picker's options when they could not be loaded. */
export const OptionsError = ({ onRetry }: { onRetry: () => void }) => {
  const t = useTranslations("core.global");

  return (
    <div
      className="flex flex-col items-center gap-3 px-3 py-4 text-center"
      role="alert"
    >
      <p className="text-destructive text-sm leading-relaxed text-pretty">
        {t("options_error")}
      </p>
      <Button
        onClick={onRetry}
        onKeyDown={event => {
          // The surrounding list would take Enter as picking an option.
          if (event.key === "Enter") event.stopPropagation();
        }}
        size="sm"
        type="button"
        variant="outline"
      >
        <ArrowCounterClockwiseIcon aria-hidden />
        {t("errors.try_again")}
      </Button>
    </div>
  );
};
