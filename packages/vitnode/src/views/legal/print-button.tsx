import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { PrinterIcon } from "@/icons/printer";

/** Opens the browser's print dialog; the page's `print:` styles do the rest. */
export const LegalPrintButton = () => {
  const t = useTranslations("core.legal");

  return (
    <TooltipWithContent text={t("print")}>
      <Button
        aria-label={t("print")}
        className="print:hidden"
        onClick={() => {
          window.print();
        }}
        size="icon-sm"
        variant="ghost"
      >
        <PrinterIcon aria-hidden="true" />
      </Button>
    </TooltipWithContent>
  );
};
