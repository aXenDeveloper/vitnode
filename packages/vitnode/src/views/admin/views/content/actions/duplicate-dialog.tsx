import { CopySimpleIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";

import { contentNounArgs } from "../content-labels";

export const ContentDuplicateDialog = ({
  finalFocus,
  onConfirm,
  onOpenChange,
  open,
  singular,
  title,
}: {
  finalFocus: React.RefObject<HTMLElement | null>;
  onConfirm: () => Promise<boolean>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  singular: string;
  title: string;
}) => {
  const t = useTranslations("core.content.duplicate");

  return (
    <ConfirmActionAlertDialog
      description={t("desc")}
      finalFocus={finalFocus}
      icon={<CopySimpleIcon aria-hidden weight="duotone" />}
      onOpenChange={onOpenChange}
      onSubmit={async ({ onClose }) => {
        if (await onConfirm()) onClose();
      }}
      open={open}
      submitVariant="default"
      textSubmit={t("confirm", contentNounArgs(singular))}
      title={t("title", { title })}
    />
  );
};
