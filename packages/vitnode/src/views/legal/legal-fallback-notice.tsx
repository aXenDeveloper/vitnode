import { useLocale, useTranslations } from "use-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";

import { languageName } from "./format";

/**
 * Says plainly that a version is shown in its frozen fallback language,
 * because it was never published in the reader's.
 */
export const LegalFallbackNotice = ({
  languageCode,
}: {
  languageCode: string;
}) => {
  const t = useTranslations("core.legal");
  const locale = useLocale();

  return (
    <Alert className="print:hidden" variant="info">
      <AlertDescription>
        {t("fallback_notice", { language: languageName(languageCode, locale) })}
      </AlertDescription>
    </Alert>
  );
};
