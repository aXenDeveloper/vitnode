import type React from "react";

import { ChecksIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";

export const MarkAllReadConfirm = ({
  children,
  onConfirm,
  unread,
}: {
  children: React.ReactElement;
  onConfirm: () => Promise<void>;
  unread: number;
}) => {
  const t = useTranslations("core.global.notifications");

  return (
    <ConfirmActionAlertDialog
      description={t("mark_all_read_confirm.desc")}
      icon={<ChecksIcon aria-hidden="true" weight="duotone" />}
      onSubmit={async ({ onClose }) => {
        await onConfirm();
        onClose();
      }}
      submitVariant="default"
      textSubmit={
        <>
          <ChecksIcon aria-hidden="true" weight="duotone" />
          {t("mark_all_read")}
        </>
      }
      title={t("mark_all_read_confirm.title", { count: unread })}
    >
      {children}
    </ConfirmActionAlertDialog>
  );
};
