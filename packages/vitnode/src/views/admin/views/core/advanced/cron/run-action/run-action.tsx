import { PlayIcon } from "@phosphor-icons/react/ssr";
import { coreStaffPermissions } from "@vitnode/api/lib/core-staff-permissions";
import { useActionState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { Button } from "@/components/ui/button";
import { TooltipWithContent } from "@/components/ui/tooltip";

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
      <TooltipWithContent text={t("label")}>
        <Button
          aria-label={t("label")}
          isLoading={isPending}
          size="icon"
          type="submit"
          variant="ghost"
        >
          <PlayIcon aria-hidden weight="duotone" />
        </Button>
      </TooltipWithContent>
    </form>
  );
};
