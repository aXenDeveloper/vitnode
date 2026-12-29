import { useTranslations } from "use-intl";

import {
  RecoveryCodeActions as CodeActions,
  RecoveryCodes as CodeList,
} from "@/components/ui/recovery-codes";

export const RecoveryCodeActions = ({ codes }: { codes: string[] }) => {
  const t = useTranslations("core.auth.settings.two_factor.recovery_codes");

  return (
    <CodeActions
      codes={codes}
      copyLabel={t("copy")}
      downloadLabel={t("download")}
    />
  );
};

/** The one-time codes and the acknowledgement required before continuing. */
export const RecoveryCodes = ({
  codes,
  onDone,
  standalone = false,
  isLeaving,
}: {
  codes: string[];
  isLeaving?: boolean;
  onDone: () => void;
  /** The standalone page already explains how to save the codes. */
  standalone?: boolean;
}) => {
  const t = useTranslations("core.auth.settings.two_factor.recovery_codes");

  return (
    <CodeList
      codes={codes}
      description={standalone ? undefined : t("desc")}
      doneLabel={t("done")}
      isLeaving={isLeaving}
      listLabel={t("list_label")}
      onDone={onDone}
      savedLabel={t("saved")}
    />
  );
};
