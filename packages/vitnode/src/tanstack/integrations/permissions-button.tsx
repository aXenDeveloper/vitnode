import { ShieldCheckIcon, ShieldSlashIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { Button } from "@/components/ui/button";

import { INTEGRATION_QUERY_ROOT, removeAccess, updateAccess } from "./query";

interface PermissionsButtonProps {
  providerId: string;
  providerName: string;
}

/**
 * Asks the provider for everything plugins need, in one go. Finishes in
 * place when the account already covers it.
 */
export const UpdatePermissionsButton = ({
  providerId,
  providerName,
}: PermissionsButtonProps) => {
  const t = useTranslations("core.auth.settings.integrations");
  const client = useQueryClient();
  const [isPending, setIsPending] = React.useState(false);

  return (
    <Button
      aria-label={t("update.aria", { provider: providerName })}
      isLoading={isPending}
      onClick={async () => {
        setIsPending(true);
        let isLeaving = false;
        try {
          const result = await updateAccess(providerId);
          if (result.kind === "redirect") {
            isLeaving = true;
            globalThis.location.assign(result.url);
            return;
          }
          if (result.kind === "updated") {
            toast.success(t("update.success"), {
              description: t("update.success_desc", { provider: providerName }),
            });
          } else if (result.kind === "failed") {
            toast.error(t("update.error"), {
              description: t("update.error_desc", { provider: providerName }),
            });
          }
          await client.invalidateQueries({ queryKey: INTEGRATION_QUERY_ROOT });
        } finally {
          // Stays busy until the provider's page opens.
          // react-doctor-disable-next-line react-doctor/no-loading-flag-reset-outside-finally
          if (!isLeaving) setIsPending(false);
        }
      }}
      size="sm"
    >
      <ShieldCheckIcon aria-hidden weight="duotone" />
      {t("update.action")}
    </Button>
  );
};

/** For an account that only plugins use. Disconnecting a sign-in account removes its access too. */
export const RemoveAccessButton = ({
  providerId,
  providerName,
}: PermissionsButtonProps) => {
  const t = useTranslations("core.auth.settings.integrations");
  const client = useQueryClient();

  return (
    <ConfirmActionAlertDialog
      description={t("remove.desc", { provider: providerName })}
      onSubmit={async ({ onClose }) => {
        const result = await removeAccess(providerId);
        if (result === "cancelled") return;
        if (result === "removed") {
          toast.success(t("remove.success"), {
            description: t("remove.success_desc", { provider: providerName }),
          });
        } else {
          toast.error(t("remove.error"), {
            description: t("remove.error_desc", { provider: providerName }),
          });
        }
        onClose();
        await client.invalidateQueries({ queryKey: INTEGRATION_QUERY_ROOT });
      }}
      submitVariant="destructive"
      textSubmit={t("remove.action")}
      title={t("remove.title", { provider: providerName })}
    >
      <Button
        aria-label={t("remove.aria", { provider: providerName })}
        size="sm"
        variant="outline"
      >
        <ShieldSlashIcon aria-hidden weight="duotone" />
        {t("remove.action")}
      </Button>
    </ConfirmActionAlertDialog>
  );
};
