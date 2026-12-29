import { WarningIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { LoadErrorEmpty } from "@/views/error/load-error";

/**
 * Stands in for the form while the record's languages cannot be read: empty
 * fields would pass for the stored text, and a live document could be seeded
 * from them.
 */
export const ContentTranslationsError = ({
  isRetrying,
  onRetry,
}: {
  isRetrying: boolean;
  onRetry: () => void;
}) => {
  const t = useTranslations("core.global.errors");

  return (
    <LoadErrorEmpty
      description={t("internal_server_error")}
      icon={<WarningIcon aria-hidden weight="duotone" />}
      retry={{ isLoading: isRetrying, label: t("try_again"), onClick: onRetry }}
      title={t("title")}
    />
  );
};
