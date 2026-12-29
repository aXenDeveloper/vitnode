import {
  ArrowClockwiseIcon,
  ProhibitIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { ActionSwapIcon, ActionSwapText } from "@/components/ui/action-swap";
import { Button } from "@/components/ui/button";
import { lineIcon } from "@/lib/line-icon";

import type { AdminMutationResult } from "../../shared/admin-mutation";

import {
  isAdminConfirmationCancelled,
  isAdminMutationError,
} from "../../shared/admin-mutation";

const ArrowClockwiseLineIcon = lineIcon(ArrowClockwiseIcon);

export interface AccountDeletionActionsProps {
  onCancel: (deletionId: number) => Promise<AdminMutationResult<true>>;
  onErase: (
    deletionId: number,
  ) => Promise<AdminMutationResult<{ status: "completed" | "failed" }>>;
}

export const AccountDeletionActions = ({
  deletionId,
  onCancel,
  onErase,
  size = "sm",
  status,
}: AccountDeletionActionsProps & {
  deletionId: number;
  size?: "default" | "sm";
  status: "failed" | "pending";
}) => {
  const t = useTranslations("admin.user.deletions");
  const tErrors = useTranslations("core.global.errors");
  const failed = status === "failed";
  const EraseIcon = failed ? ArrowClockwiseLineIcon : TrashIcon;

  return (
    <div className="flex flex-wrap gap-2">
      <ConfirmActionAlertDialog
        description={t("retry.desc")}
        icon={<EraseIcon aria-hidden weight="duotone" />}
        onSubmit={async ({ onClose }) => {
          const result = await onErase(deletionId);
          if (
            isAdminMutationError(result) &&
            isAdminConfirmationCancelled(result.error)
          ) {
            return;
          }
          onClose();
          if (isAdminMutationError(result)) {
            if (isAdminConfirmationCancelled(result.error)) return;
            toast.error(tErrors("title"), {
              description: tErrors("internal_server_error"),
            });

            return;
          }
          if (result.data.status === "failed") {
            toast.error(t("retry.failed"), {
              description: t("retry.failed_desc"),
            });

            return;
          }
          toast.success(t("retry.success"), {
            description: t("retry.success_desc"),
          });
        }}
        textSubmit={
          <>
            <EraseIcon aria-hidden="true" weight="duotone" />
            {t("retry.confirm")}
          </>
        }
        title={t("retry.title")}
      >
        <Button size={size} variant={failed ? "destructive" : "outline"}>
          <ActionSwapIcon value={status}>
            <EraseIcon aria-hidden="true" weight="duotone" />
          </ActionSwapIcon>
          <ActionSwapText value={status}>
            {t(failed ? "retry.action" : "retry.now")}
          </ActionSwapText>
        </Button>
      </ConfirmActionAlertDialog>

      <ConfirmActionAlertDialog
        description={t("cancel.desc")}
        icon={<ProhibitIcon aria-hidden weight="duotone" />}
        onSubmit={async ({ onClose }) => {
          const result = await onCancel(deletionId);
          onClose();
          if (isAdminMutationError(result)) {
            toast.error(tErrors("title"), {
              description: tErrors("internal_server_error"),
            });

            return;
          }
          toast.success(t("cancel.success"), {
            description: t("cancel.success_desc"),
          });
        }}
        submitVariant="default"
        textSubmit={
          <>
            <ProhibitIcon aria-hidden="true" weight="duotone" />
            {t("cancel.confirm")}
          </>
        }
        title={t("cancel.title")}
      >
        <Button size={size} variant="ghost">
          <ProhibitIcon aria-hidden="true" weight="duotone" />
          {t("cancel.action")}
        </Button>
      </ConfirmActionAlertDialog>
    </div>
  );
};
