import { PlayIcon } from "@phosphor-icons/react/ssr";
import { coreStaffPermissions } from "@vitnode/api/lib/core-staff-permissions";
import { useActionState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { IconAction } from "@/views/admin/views/core/shared/icon-action";

import type { RunCron } from "./run-cron";

export const RunActionCronTable = ({
  id,
  name,
  onRun,
}: {
  id: number;
  name: string;
  onRun: RunCron;
}) => {
  const t = useTranslations("admin.advanced.cron.list.actions.runNow");
  const canRun = useAdminStaffPermission(
    coreStaffPermissions.admin.cron.canRun,
  );
  const [_, formAction, isPending] = useActionState(async () => {
    const mutation = await onRun(id);
    if (mutation?.error) {
      toast.error(t("error.title", { name }), {
        description: t("error.desc"),
      });

      return;
    }

    toast.success(t("success.title"), {
      description: t("success.desc", { name }),
    });
  }, null);

  if (!canRun) {
    return null;
  }

  return (
    <form action={formAction}>
      <IconAction isLoading={isPending} tooltip={t("label")} type="submit">
        <PlayIcon aria-hidden weight="duotone" />
      </IconAction>
    </form>
  );
};
