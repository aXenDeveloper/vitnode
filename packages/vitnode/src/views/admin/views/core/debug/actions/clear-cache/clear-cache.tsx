import { BroomIcon } from "@phosphor-icons/react/ssr";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { Button } from "@/components/ui/button";

export const ClearCacheAction = ({
  onClearCache,
}: {
  onClearCache: () => Promise<void>;
}) => {
  const t = useTranslations("admin.debug.actions.clear_cache");
  const tErrors = useTranslations("core.global.errors");

  return (
    <ConfirmActionAlertDialog
      description={t("desc")}
      icon={<BroomIcon aria-hidden weight="duotone" />}
      onSubmit={async ({ onClose }) => {
        try {
          await onClearCache();
        } catch {
          toast.error(t("error"), {
            description: tErrors("internal_server_error"),
          });

          return;
        }

        onClose();
        toast.success(t("success.title"), {
          description: t("success.desc"),
        });
      }}
      textSubmit={t("confirm")}
      title={t("title")}
    >
      <Button>
        <BroomIcon aria-hidden weight="duotone" />
        {t("label")}
      </Button>
    </ConfirmActionAlertDialog>
  );
};
