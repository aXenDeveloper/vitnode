import { ArrowsClockwiseIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { coreStaffPermissions } from "@vitnode/api/lib/core-staff-permissions";
import { useActionState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { ActionSwapText } from "@/components/ui/action-swap";
import { Button } from "@/components/ui/button";

import type { CheckPluginUpdates } from "./plugin-updates-query";

import { pluginUpdatesQueryKey } from "./plugin-updates-query";

export const CheckUpdatesButton = ({
  onCheck,
  retry = false,
}: {
  onCheck: CheckPluginUpdates;
  retry?: boolean;
}) => {
  const t = useTranslations("admin.system.plugins.updates.check");
  const queryClient = useQueryClient();
  const canCheck = useAdminStaffPermission(
    coreStaffPermissions.admin.plugins.canCheckUpdates,
  );
  const [, formAction, isPending] = useActionState(async () => {
    const result = await onCheck();

    switch (result.status) {
      case "completed":
        await queryClient.invalidateQueries({
          queryKey: pluginUpdatesQueryKey,
        });
        if (result.failedSources > 0) {
          toast.warning(t("partial.title"), {
            description: t("partial.desc", { count: result.failedSources }),
          });
        } else {
          toast.success(t("success.title"), {
            description: t("success.desc", {
              securityUpdates: result.securityUpdates,
              updates: result.updates,
            }),
          });
        }

        return;
      case "cooldown":
        toast.info(t("cooldown.title"), {
          description: t("cooldown.desc", {
            seconds: result.retryAfterSeconds ?? 60,
          }),
        });

        return;
      case "disabled":
        toast.error(t("disabled.title"), { description: t("disabled.desc") });

        return;
      case "interrupted":
        await queryClient.invalidateQueries({
          queryKey: pluginUpdatesQueryKey,
        });
        toast.warning(t("interrupted.title"), {
          description: t("interrupted.desc"),
        });

        return;
      case "running":
        await queryClient.invalidateQueries({
          queryKey: pluginUpdatesQueryKey,
        });
        toast.info(t("running.title"), { description: t("running.desc") });

        return;
      case "error":
        toast.error(t("error.title"), { description: t("error.desc") });
    }
  }, null);

  if (!canCheck) return null;

  return (
    <form action={formAction}>
      <Button isLoading={isPending} type="submit" variant="outline">
        <ArrowsClockwiseIcon aria-hidden weight="duotone" />
        <ActionSwapText value={retry ? "retry" : "check"}>
          {retry ? t("retry") : t("button")}
        </ActionSwapText>
      </Button>
    </form>
  );
};
