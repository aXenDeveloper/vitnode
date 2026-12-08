import { PrinterIcon } from "lucide-react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";

/** Opens the browser's print dialog; the page's `print:` styles do the rest. */
export const LegalPrintButton = () => {
  const t = useTranslations("core.legal");

  return (
    <Button
      onClick={() => {
        window.print();
      }}
      size="sm"
      variant="outline"
    >
      <PrinterIcon aria-hidden="true" />
      {t("print")}
    </Button>
  );
};
